const assert = require("node:assert/strict");
const { randomBytes, randomUUID } = require("node:crypto");
const { createRequire } = require("node:module");
const { test } = require("node:test");
const { MongoClient } = require("mongodb");
const { loader } = require("./loader.cjs");

test(
  "solicitações reais no MongoDB: persistência, duplicação, autorização e atendimento",
  { skip: process.env.RUN_CONTACT_INTEGRATION !== "1", timeout: 60000 },
  async (t) => {
    createRequire(require.resolve("next/package.json"))(
      "@next/env",
    ).loadEnvConfig(process.cwd(), true, { info() {}, error() {} });
    for (const name of [
      "CONTACT_PHONE_ENCRYPTION_KEY",
      "CONTACT_PHONE_DEDUP_KEY",
    ]) {
      const previous = process.env[name];
      t.after(() => {
        if (previous === undefined) delete process.env[name];
        else process.env[name] = previous;
      });
      process.env[name] = randomBytes(32).toString("base64");
    }
    const client = new MongoClient(process.env.MONGODB_URI, {
      serverSelectionTimeoutMS: 5000,
      connectTimeoutMS: 5000,
    });
    try {
      await client.connect();
    } catch {
      await client.close();
      throw new Error(
        "Conexão Atlas indisponível. Verifique conectividade, TLS e a lista de acesso do cluster; nenhuma persistência foi validada.",
      );
    }
    const db = client.db(process.env.MONGODB_DB);
    const prefix = `contact_test_${randomUUID().replaceAll("-", "")}_`;
    const names = [
      "contactRequests",
      "contactRateLimits",
      "contactRequestDedup",
    ];
    let authorized = true;
    let failWrite = false;
    let insertedId;
    let dbCalls = 0;
    try {
      for (const name of names) await db.createCollection(prefix + name);
      const requests = db.collection(`${prefix}contactRequests`);
      const service = loader({
        "./auth": {
          requireAdmin: async () => {
            if (!authorized) throw new Error("denied");
            return "integration-test-only";
          },
        },
        "./mongodb": {
          getMongoClient: () => ({ client }),
          getDatabase: async () => {
            dbCalls++;
            return {
              collection: (name) => {
                const collection = db.collection(prefix + name);
                if (name !== "contactRequests") return collection;
                return new Proxy(collection, {
                  get(target, key) {
                    if (key === "insertOne")
                      return async (...args) => {
                        if (failWrite)
                          throw new Error("Injected write failure");
                        const result = await target.insertOne(...args);
                        assert.equal(result.acknowledged, true);
                        assert.ok(result.insertedId);
                        insertedId = result.insertedId;
                        return result;
                      };
                    const value = target[key];
                    return typeof value === "function"
                      ? value.bind(target)
                      : value;
                  },
                });
              },
            };
          },
        },
      })("src/lib/server/contact-requests.ts");
      const { requestContactAction } = loader({
        "@/lib/server/contact-requests": service,
        "next/headers": {
          cookies: async () => ({ get: () => undefined, set: () => {} }),
          headers: async () => new Headers(),
        },
      })("src/app/contact-actions.ts");
      const submit = (phone) => {
        const form = new FormData();
        form.set("phone", phone);
        form.set("website", "");
        return requestContactAction(form);
      };
      const fictional = "11987654321";
      assert.deepEqual(await submit(fictional), {
        status: "success",
        message: "Número enviado! Entrarei em contato com você.",
      });
      assert.ok(insertedId);
      let record = await requests.findOne({ _id: insertedId });
      assert.ok(!Object.hasOwn(record, "phone"));
      assert.equal(record.encryptedPhone.version, 1);
      assert.equal(record.status, "pendente");
      assert.ok(record.createdAt instanceof Date);
      await assert.rejects(
        service.createContactRequest(fictional, "", "integration-two"),
      );
      assert.equal(await requests.countDocuments(), 1);
      await assert.rejects(
        service.createContactRequest("invalid", "", "integration-three"),
      );
      await assert.rejects(
        service.createContactRequest(
          "21987654321",
          "filled",
          "integration-three",
        ),
      );
      assert.equal(await requests.countDocuments(), 1);
      authorized = false;
      const before = dbCalls;
      await assert.rejects(service.listContactRequests());
      await assert.rejects(
        service.markContactAttended(record._id.toHexString()),
      );
      assert.equal(dbCalls, before);
      authorized = true;
      const { items } = await service.listContactRequests();
      assert.equal(items.length, 1);
      assert.ok(items[0].phone === `+55${fictional}`);
      await service.markContactAttended(record._id.toHexString());
      record = await requests.findOne({});
      assert.equal(record.status, "atendida");
      assert.ok(record.attendedAt instanceof Date);
      await service.markContactAttended(record._id.toHexString());
      failWrite = true;
      assert.deepEqual(await submit("21987654321"), {
        status: "error",
        message:
          "Não foi possível salvar sua solicitação. Seu número foi preservado; tente novamente.",
      });
      assert.equal(await requests.countDocuments(), 1);
      failWrite = false;
      await service.createContactRequest("21987654321", "", "integration-five");
      assert.equal(
        await requests.countDocuments(),
        2,
        "failed transaction must not consume the dedup reservation",
      );
      const concurrent = await Promise.allSettled([
        service.createContactRequest("31987654321", "", "integration-six"),
        service.createContactRequest("31987654321", "", "integration-seven"),
      ]);
      assert.equal(
        concurrent.filter((result) => result.status === "fulfilled").length,
        1,
      );
      assert.equal(await requests.countDocuments(), 3);
    } finally {
      for (const name of names)
        await db
          .collection(prefix + name)
          .drop()
          .catch(() => undefined);
      await client.close();
    }
  },
);
