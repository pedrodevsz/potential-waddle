const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { createRequire } = require("node:module");
const { test } = require("node:test");
const { MongoClient, ObjectId } = require("mongodb");
const { loader } = require("./loader.cjs");

// Opt-in: creates temporary collections and ImageKit files, then removes its own resources.
// OAuth is deliberately outside this service integration test; no route/auth bypass is added.
test(
  "ImageKit e MongoDB reais: upload, associação, remoção e recuperação",
  { skip: process.env.RUN_IMAGEKIT_INTEGRATION !== "1", timeout: 240000 },
  async () => {
    createRequire(require.resolve("next/package.json"))(
      "@next/env",
    ).loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
    for (const key of [
      "MONGODB_URI",
      "MONGODB_DB",
      "IMAGEKIT_PRIVATE_KEY",
      "IMAGEKIT_PUBLIC_KEY",
      "IMAGEKIT_URL_ENDPOINT",
    ])
      assert.ok(process.env[key], `Configuração ausente: ${key}`);
    const client = new MongoClient(process.env.MONGODB_URI, {
      serverSelectionTimeoutMS: 5000,
      connectTimeoutMS: 5000,
    });
    await client.connect();
    const db = client.db(process.env.MONGODB_DB);
    const namespace = `imagekit_test_${randomUUID().replaceAll("-", "")}_`;
    const names = ["projects", "projectUploads", "projectUploadDrafts"];
    for (const name of names) await db.createCollection(namespace + name);
    let failWrite = false;
    const isolated = {
      collection: (name) => {
        const collection = db.collection(namespace + name);
        if (name !== "projects") return collection;
        return new Proxy(collection, {
          get(target, key) {
            if (key === "insertOne")
              return (...args) => {
                if (failWrite)
                  throw new Error("Injected write failure before commit");
                return target.insertOne(...args);
              };
            const value = target[key];
            return typeof value === "function" ? value.bind(target) : value;
          },
        });
      },
    };
    const load = loader({
      "./auth": { requireAdmin: async () => "integration-only-identity" },
      "./mongodb": {
        getDatabase: async () => isolated,
        getMongoClient: () => ({ client }),
      },
    });
    const service = load("src/lib/server/project-uploads.ts");
    const provider = load("src/lib/server/imagekit.ts");
    const drafts = isolated.collection("projectUploadDrafts");
    const uploads = isolated.collection("projectUploads");
    const projects = isolated.collection("projects");
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=",
      "base64",
    );
    const image = {
      id: "integration-image",
      alt: "Imagem de teste temporário",
    };
    const base = {
      title: "Teste temporário isolado",
      repositoryUrl: "https://github.com/example/integration-test",
      technologies: ["TypeScript"],
    };
    try {
      const draftId = await service.createUploadDraft(null);
      const asset = await service.receiveProjectImage(
        draftId,
        image.id,
        [image.id],
        png,
      );
      assert.ok(asset.fileId);
      assert.equal(new URL(asset.src).protocol, "https:");
      let delivered = false;
      try {
        const preview = await fetch(asset.src, {
          signal: AbortSignal.timeout(15000),
        });
        delivered =
          preview.ok &&
          (preview.headers.get("content-type") ?? "").startsWith("image/") &&
          (await preview.arrayBuffer()).byteLength > 0;
      } catch {
        /* Keep endpoint values out of error output. */
      }
      assert.ok(
        delivered,
        "O endpoint configurado deve entregar a imagem enviada.",
      );
      assert.equal(
        await projects.countDocuments(),
        0,
        "upload must not create a project",
      );
      assert.deepEqual(
        await service.receiveProjectImage(draftId, image.id, [image.id], png),
        asset,
        "retry recovers without another upload",
      );
      const values = { ...base, images: [{ ...image, ...asset }] };
      failWrite = true;
      await assert.rejects(service.saveManagedProject(null, values, draftId));
      assert.equal(
        (await uploads.findOne({ fileId: asset.fileId })).state,
        "ready",
        "failed transaction preserves uploaded preview",
      );
      assert.equal((await drafts.findOne({ _id: draftId })).saved, false);
      failWrite = false;
      const id = await service.saveManagedProject(null, values, draftId);
      assert.equal(
        await service.saveManagedProject(null, values, draftId),
        id,
        "lost save response can be retried without duplicate projects",
      );
      assert.equal(await projects.countDocuments(), 1);
      const persisted = await projects.findOne({ _id: new ObjectId(id) });
      assert.deepEqual(persisted.images, values.images);
      assert.ok(persisted.createdAt instanceof Date);
      await assert.rejects(
        service.discardProjectUpload(draftId, image.id),
        "saved uploads cannot be discarded as temporary",
      );

      // A different draft cannot steal a provider fileId.
      const otherDraft = await service.createUploadDraft(null);
      await assert.rejects(
        service.saveManagedProject(null, values, otherDraft),
      );
      assert.equal(await projects.countDocuments(), 1);
      // Unknown IDs and URLs cannot authorize provider deletion or association.
      await assert.rejects(
        service.saveManagedProject(
          null,
          {
            ...base,
            images: [{ ...image, src: asset.src, fileId: "arbitrary-id" }],
          },
          otherDraft,
        ),
      );
      await assert.rejects(
        service.receiveProjectImage(
          otherDraft,
          "one",
          ["one", "two", "three", "four", "five", "six"],
          png,
        ),
      );

      const editDraft = await service.createUploadDraft(id);
      const external = {
        id: "legacy-image",
        src: "https://images.example.org/external.png",
        alt: "URL externa preservada",
      };
      const changed = {
        ...base,
        title: "Editado em teste isolado",
        images: [external],
      };
      // Failure before commit must leave the original preview/association available.
      await assert.rejects(
        service.saveManagedProject(id, { ...changed, title: "" }, editDraft),
      );
      assert.equal(
        (await uploads.findOne({ fileId: asset.fileId })).state,
        "attached",
      );
      assert.equal(
        (await projects.findOne({ _id: new ObjectId(id) })).images[0].fileId,
        asset.fileId,
      );
      await service.saveManagedProject(id, changed, editDraft);
      assert.equal(
        (await uploads.findOne({ fileId: asset.fileId })).state,
        "retained",
      );
      await service.cleanupProjectUploads();
      assert.equal(
        (await uploads.findOne({ fileId: asset.fileId })).state,
        "deleted",
      );
      assert.equal(
        (await projects.findOne({ _id: new ObjectId(id) })).images[0].src,
        external.src,
      );
      await service.deleteManagedProject(id, changed.title);
      assert.equal(await projects.countDocuments(), 0);

      const abandoned = await service.createUploadDraft(null);
      const uploaded = await service.receiveProjectImage(
        abandoned,
        image.id,
        [image.id],
        png,
      );
      await service.discardProjectUpload(abandoned, image.id);
      assert.equal(
        (await uploads.findOne({ fileId: uploaded.fileId })).state,
        "deleted",
      );

      const cancelled = await service.createUploadDraft(null);
      await service.discardProjectUpload(cancelled, image.id);
      await assert.rejects(
        service.receiveProjectImage(cancelled, image.id, [image.id], png),
        "a cancelled reservation cannot upload later",
      );

      const expired = await service.createUploadDraft(null);
      const orphan = await service.receiveProjectImage(
        expired,
        image.id,
        [image.id],
        png,
      );
      await uploads.updateOne(
        { fileId: orphan.fileId },
        { $set: { expiresAt: new Date(0) } },
      );
      await service.cleanupProjectUploads();
      assert.equal(
        (await uploads.findOne({ fileId: orphan.fileId })).state,
        "deleted",
      );
      assert.equal(await drafts.countDocuments({ saved: true }), 2);
    } finally {
      // Only resources with this test's random namespace are eligible for removal.
      let clean = true;
      for (const item of await uploads
        .find({ state: { $ne: "deleted" } })
        .toArray()) {
        try {
          const asset = item.fileId
            ? item
            : await provider.findUploadedImage(item.name, item.tag);
          if (asset) await provider.deleteImage(asset.fileId);
        } catch {
          clean = false;
        }
      }
      if (clean)
        for (const name of names) await db.collection(namespace + name).drop();
      else
        console.error(`Limpeza de teste pendente nas coleções: ${namespace}*`);
      await client.close();
      assert.ok(
        clean,
        "provider cleanup must finish before test collections can be removed",
      );
    }
  },
);
