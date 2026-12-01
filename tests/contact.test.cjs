const { ObjectId } = require("mongodb");
const assert = require("node:assert/strict");
const { createHmac, randomBytes } = require("node:crypto");
const { test } = require("node:test");
const { loader } = require("./loader.cjs");
const phone = loader()("src/lib/contact/phone.ts");

test("máscara progressiva, colagem internacional e validação de celular brasileiro", () => {
  const sample = "11987654321";
  for (let i = 0; i <= sample.length; i++) {
    const formatted = phone.formatPhone(sample.slice(0, i));
    assert.equal(formatted.replace(/\D/g, ""), sample.slice(0, i));
    assert.equal(phone.caretAfterDigits(formatted, i), formatted.length);
  }
  assert.equal(phone.formatPhone(sample), "(11) 98765-4321");
  assert.equal(phone.normalizePhone("+55 (11) 98765-4321"), `+55${sample}`);
  assert.equal(phone.formatPhone("+55 (11) 98765-4321"), "(11) 98765-4321");
  assert.equal(
    phone.formatPhone("559876543219"),
    "(55) 98765-4321",
    "excess digit cannot remove a 55 area code",
  );
  for (const invalid of [
    null,
    {},
    "",
    "abc11987654321",
    "1198765432",
    "11387654321",
    "00987654321",
    "23987654321",
    "551198765432100",
    "+1 212 987 6543",
  ])
    assert.equal(phone.normalizePhone(invalid), null);
});

test("leitura e atendimento exigem autorização antes do banco", async () => {
  const denied = new Error("denied");
  let calls = 0;
  const service = loader({
    "./auth": {
      requireAdmin: async () => {
        throw denied;
      },
    },
    "./mongodb": {
      getDatabase: async () => {
        calls++;
      },
    },
  })("src/lib/server/contact-requests.ts");
  await assert.rejects(
    service.listContactRequests(),
    (error) => error === denied,
  );
  await assert.rejects(
    service.markContactAttended("0123456789abcdef01234567"),
    (error) => error === denied,
  );
  assert.equal(calls, 0);
});

test("cotas persistidas contam tentativas, limitam navegadores, IP confiável e total global", async () => {
  const previous = process.env.BETTER_AUTH_SECRET;
  process.env.BETTER_AUTH_SECRET = "unit-test-secret-not-a-real-credential";
  try {
    const setup = () => {
      const counters = new Map();
      return loader({
        "./auth": {},
        "./mongodb": {
          getDatabase: async () => ({
            collection: () => ({
              createIndex: async () => {},
              findOneAndUpdate: async (query) => {
                const count = (counters.get(query._id) ?? 0) + 1;
                counters.set(query._id, count);
                return { count };
              },
            }),
          }),
        },
      })("src/lib/server/contact-requests.ts");
    };
    let service = setup();
    for (let i = 0; i < 5; i++) await service.checkContactRate("same-browser");
    await assert.rejects(
      service.checkContactRate("same-browser"),
      /Muitas tentativas/,
    );
    service = setup();
    for (let i = 0; i < 60; i++) await service.checkContactRate(`browser-${i}`);
    await assert.rejects(
      service.checkContactRate("new-cookie"),
      /Muitas tentativas/,
    );
    service = setup();
    for (let i = 0; i < 10; i++)
      await service.checkContactRate(`browser-${i}`, "192.0.2.1");
    await assert.rejects(
      service.checkContactRate("other-browser", "192.0.2.1"),
      /Muitas tentativas/,
    );
  } finally {
    if (previous === undefined) delete process.env.BETTER_AUTH_SECRET;
    else process.env.BETTER_AUTH_SECRET = previous;
  }
});

test("honeypot e dados inválidos não chegam à coleção de solicitações", async () => {
  const previous = process.env.BETTER_AUTH_SECRET;
  process.env.BETTER_AUTH_SECRET = "unit-test-secret-not-a-real-credential";
  let writes = 0;
  try {
    const service = loader({
      "./auth": {},
      "./mongodb": {
        getDatabase: async () => ({
          collection: (name) => {
            if (name !== "contactRateLimits") writes++;
            return {
              createIndex: async () => {},
              findOneAndUpdate: async () => ({ count: 1 }),
            };
          },
        }),
      },
    })("src/lib/server/contact-requests.ts");
    await assert.rejects(
      service.createContactRequest("11987654321", "spam", "unit-browser"),
    );
    await assert.rejects(
      service.createContactRequest("invalid", "", "unit-browser"),
    );
    assert.equal(writes, 0);
  } finally {
    if (previous === undefined) delete process.env.BETTER_AUTH_SECRET;
    else process.env.BETTER_AUTH_SECRET = previous;
  }
});

test("ação pública só confirma após persistência e sanitiza falhas", async () => {
  const previous = process.env.BETTER_AUTH_SECRET;
  process.env.BETTER_AUTH_SECRET = "unit-test-secret-not-a-real-credential";
  try {
    let fail = true;
    let saved = false;
    const cookies = new Map();
    const actions = loader({
      "next/headers": {
        cookies: async () => ({
          get: (name) =>
            cookies.has(name) ? { value: cookies.get(name) } : undefined,
          set: (name, value) => cookies.set(name, value),
        }),
        headers: async () => new Headers(),
      },
      "@/lib/server/contact-requests": {
        ContactError: class extends Error {},
        createContactRequest: async () => {
          if (fail) throw new Error("private data must not leak");
          saved = true;
        },
      },
    })("src/app/contact-actions.ts");
    const form = new FormData();
    form.set("phone", "11987654321");
    form.set("website", "");
    const failed = await actions.requestContactAction(form);
    assert.equal(failed.status, "error");
    assert.equal(failed.message.includes("private"), false);
    assert.equal(saved, false);
    fail = false;
    assert.equal((await actions.requestContactAction(form)).status, "success");
    assert.equal(saved, true);
  } finally {
    if (previous === undefined) delete process.env.BETTER_AUTH_SECRET;
    else process.env.BETTER_AUTH_SECRET = previous;
  }
});

test("gravação cifra o número normalizado e mantém a reserva de duplicação na transação", async (t) => {
  const previousSecret = process.env.BETTER_AUTH_SECRET;
  process.env.BETTER_AUTH_SECRET = "unit-test-secret-not-a-real-credential";
  const key = randomBytes(32);
  const dedupKey = randomBytes(32);
  for (const name of [
    "CONTACT_PHONE_ENCRYPTION_KEY",
    "CONTACT_PHONE_DEDUP_KEY",
  ]) {
    const previous = process.env[name];
    t.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
  }
  process.env.CONTACT_PHONE_DEDUP_KEY = dedupKey.toString("base64");
  try {
    const reservations = new Map();
    const saved = [];
    const session = {
      withTransaction: async (callback) => callback(),
      endSession: async () => {},
    };
    const service = loader({
      "./auth": {},
      "./mongodb": {
        getMongoClient: () => ({ client: { startSession: () => session } }),
        getDatabase: async () => ({
          collection: (name) => {
            if (name === "contactRateLimits")
              return {
                createIndex: async () => {},
                findOneAndUpdate: async () => ({ count: 1 }),
              };
            if (name === "contactRequestDedup")
              return {
                createIndex: async () => {},
                findOne: async (query, options) => {
                  assert.equal(options.session, session);
                  return query._id.$in
                    .map((id) => reservations.get(id))
                    .find((item) => item?.expiresAt > query.expiresAt.$gt);
                },
                updateOne: async (query, update, options) => {
                  assert.equal(options.session, session);
                  assert.equal(
                    query._id,
                    createHmac("sha256", dedupKey)
                      .update("phone:+5511987654321")
                      .digest("hex"),
                  );
                  reservations.set(query._id, update.$set);
                },
              };
            return {
              createIndex: async () => {},
              insertOne: async (value, options) => {
                assert.equal(options.session, session);
                saved.push(value);
                return { acknowledged: true, insertedId: new ObjectId() };
              },
            };
          },
        }),
      },
    })("src/lib/server/contact-requests.ts");
    for (const value of [
      undefined,
      "invalid",
      randomBytes(31).toString("base64"),
      `${key.toString("base64").slice(0, -1)}!`,
    ]) {
      if (value === undefined) delete process.env.CONTACT_PHONE_ENCRYPTION_KEY;
      else process.env.CONTACT_PHONE_ENCRYPTION_KEY = value;
      await assert.rejects(
        service.createContactRequest("(11) 98765-4321", "", "unit-browser"),
      );
      assert.equal(saved.length, 0);
      assert.equal(reservations.size, 0);
    }
    process.env.CONTACT_PHONE_ENCRYPTION_KEY = key.toString("base64");
    const legacyId = createHmac("sha256", process.env.BETTER_AUTH_SECRET)
      .update("phone:+5511987654321")
      .digest("hex");
    reservations.set(legacyId, { expiresAt: new Date(Date.now() + 60_000) });
    await assert.rejects(
      service.createContactRequest("(11) 98765-4321", "", "unit-browser"),
      /solicitação recente/,
    );
    reservations.delete(legacyId);
    await service.createContactRequest("(11) 98765-4321", "", "unit-browser");
    assert.equal(saved.length, 1);
    assert.deepEqual(Object.keys(saved[0]).sort(), [
      "createdAt",
      "encryptedPhone",
      "status",
    ]);
    assert.ok(!JSON.stringify(saved[0]).includes("11987654321"));
    const crypto = loader()("src/lib/server/contact-phone-crypto.cjs");
    assert.ok(
      crypto.decryptPhone(saved[0].encryptedPhone, key) === "+5511987654321",
    );
    assert.ok(saved[0].createdAt instanceof Date);
    assert.equal(saved[0].status, "pendente");
    await assert.rejects(
      service.createContactRequest("+55 (11) 98765-4321", "", "other-browser"),
      /solicitação recente/,
    );
    assert.equal(saved.length, 1);
  } finally {
    if (previousSecret === undefined) delete process.env.BETTER_AUTH_SECRET;
    else process.env.BETTER_AUTH_SECRET = previousSecret;
  }
});
