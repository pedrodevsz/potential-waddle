const assert = require("node:assert/strict");
const { test } = require("node:test");
const { loader } = require("./loader.cjs");
const { detectImage, MAX_IMAGE_BYTES } = loader()("src/lib/projects/upload.ts");

test("servidor verifica assinaturas JPEG, PNG e WebP, tamanho e arquivos disfarçados", () => {
  assert.equal(detectImage(Uint8Array.from([255, 216, 255, 0])), "image/jpeg");
  assert.equal(
    detectImage(Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10])),
    "image/png",
  );
  assert.equal(
    detectImage(new TextEncoder().encode("RIFF0000WEBP")),
    "image/webp",
  );
  for (const bytes of [
    new Uint8Array(),
    new Uint8Array(MAX_IMAGE_BYTES + 1),
    new TextEncoder().encode("<svg></svg>"),
    new TextEncoder().encode("GIF89a"),
  ])
    assert.throws(() => detectImage(bytes));
});

test("todas as operações de upload e limpeza negam antes do banco e provedor", async () => {
  const denied = new Error("unauthorized");
  let effects = 0;
  const service = loader({
    "./auth": {
      requireAdmin: async () => {
        throw denied;
      },
    },
    "./mongodb": {
      getDatabase: async () => {
        effects++;
      },
    },
    "./imagekit": {
      deleteImage: async () => {
        effects++;
      },
      uploadImage: async () => {
        effects++;
      },
    },
  })("src/lib/server/project-uploads.ts");
  for (const call of [
    () => service.createUploadDraft(null),
    () => service.receiveProjectImage("bad", "bad", [], new Uint8Array()),
    () => service.discardProjectUpload("bad", "bad"),
    () => service.cleanupProjectUploads(),
    () => service.saveManagedProject(null, {}),
    () => service.deleteManagedProject("bad", "bad"),
  ])
    await assert.rejects(call(), (error) => error === denied);
  assert.equal(effects, 0);
});

test("limite de cinco e assinatura inválida são rejeitados antes de reservar ou enviar", async () => {
  let effects = 0;
  const service = loader({
    "./auth": { requireAdmin: async () => "unit-admin" },
    "./mongodb": {
      getDatabase: async () => {
        effects++;
        throw Error("unexpected");
      },
    },
    "./imagekit": {},
  })("src/lib/server/project-uploads.ts");
  const draft = "4f94be32-5621-4561-933a-9acae983edfa";
  await assert.rejects(
    service.receiveProjectImage(
      draft,
      "one",
      ["one", "two", "three", "four", "five", "six"],
      new Uint8Array([255, 216, 255]),
    ),
  );
  await assert.rejects(
    service.receiveProjectImage(
      draft,
      "one",
      ["one"],
      new TextEncoder().encode("fake.png"),
    ),
  );
  assert.equal(effects, 0);
});

test("rota HTTP de upload rejeita visitante sem ler o arquivo", async () => {
  class UnauthorizedError extends Error {}
  let read = false;
  const route = loader({
    "@/lib/server/auth": {
      requireAdmin: async () => {
        throw new UnauthorizedError();
      },
    },
    "@/lib/server/errors": { UnauthorizedError },
    "@/lib/server/project-uploads": {},
  })("src/app/api/admin/images/route.ts");
  const result = await route.POST({
    get body() {
      read = true;
      throw Error("must not read");
    },
  });
  assert.equal(result.status, 401);
  assert.equal(read, false);
});

test("rota HTTP exige origem confiável mesmo com sessão administrativa", async () => {
  const before = process.env.BETTER_AUTH_URL;
  process.env.BETTER_AUTH_URL = "http://localhost:3000";
  try {
    const route = loader({
      "@/lib/server/auth": { requireAdmin: async () => "unit-admin" },
      "@/lib/server/project-uploads": {},
    })("src/app/api/admin/images/route.ts");
    const result = await route.POST(
      new Request("http://localhost:3000/api/admin/images", {
        method: "POST",
        headers: { Origin: "https://foreign.example.org" },
      }),
    );
    assert.equal(result.status, 403);
  } finally {
    if (before === undefined) delete process.env.BETTER_AUTH_URL;
    else process.env.BETTER_AUTH_URL = before;
  }
});
