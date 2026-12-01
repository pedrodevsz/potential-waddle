const assert = require("node:assert/strict");
const { createHmac, randomBytes } = require("node:crypto");
const { test } = require("node:test");
const { loader } = require("./loader.cjs");

const load = loader();
const { normalizePhone } = load("src/lib/contact/phone.ts");
const { decryptPhone, encryptPhone, phoneDedupId, phoneEncryptionKey } = load(
  "src/lib/server/contact-phone-crypto.cjs",
);
const { migrateContactPhones } = load("scripts/migrate-contact-phones.cjs");
const phone = normalizePhone("(11) 98765-4321");

test("as chaves Base64 sem padding mantêm os mesmos bytes de AES e HMAC", (t) => {
  const aes = Buffer.alloc(32, 255);
  const hmac = Buffer.alloc(32, 251);
  const aesBase64 = aes.toString("base64");
  const hmacBase64 = hmac.toString("base64");
  for (const name of [
    "CONTACT_PHONE_ENCRYPTION_KEY",
    "CONTACT_PHONE_DEDUP_KEY",
    "BETTER_AUTH_SECRET",
  ]) {
    const previous = process.env[name];
    t.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
  }
  delete process.env.BETTER_AUTH_SECRET;
  process.env.CONTACT_PHONE_ENCRYPTION_KEY = aesBase64.slice(0, -1);
  process.env.CONTACT_PHONE_DEDUP_KEY = hmacBase64.slice(0, -1);

  const key = phoneEncryptionKey();
  assert.ok(key.equals(aes));
  assert.ok(decryptPhone(encryptPhone(phone, key), aes) === phone);
  assert.equal(
    phoneDedupId(phone, key),
    createHmac("sha256", hmac).update(`phone:${phone}`).digest("hex"),
  );

  process.env.BETTER_AUTH_SECRET = aesBase64;
  assert.throws(() => phoneEncryptionKey());
  process.env.BETTER_AUTH_SECRET = hmacBase64;
  assert.throws(() => phoneDedupId(phone, key));
  delete process.env.BETTER_AUTH_SECRET;
  process.env.CONTACT_PHONE_DEDUP_KEY = aesBase64;
  assert.throws(() => phoneDedupId(phone, key));
  process.env.CONTACT_PHONE_ENCRYPTION_KEY = `${aesBase64.slice(0, -2)}!`;
  assert.throws(() => phoneEncryptionKey());
});

test("AES-GCM recupera o número normalizado com IV novo por operação", () => {
  const key = randomBytes(32);
  const first = encryptPhone(phone, key);
  const second = encryptPhone(phone, key);
  assert.equal(first.version, 1);
  assert.ok(first.iv !== second.iv);
  assert.ok(first.ciphertext !== second.ciphertext);
  assert.ok(decryptPhone(first, key) === phone);
  assert.ok(decryptPhone(second, key) === phone);
});

test("AES-GCM rejeita alterações no conteúdo cifrado, IV, tag ou versão", () => {
  const key = randomBytes(32);
  const encrypted = encryptPhone(phone, key);
  for (const field of ["ciphertext", "iv", "tag"]) {
    const bytes = Buffer.from(encrypted[field], "base64");
    bytes[0] ^= 1;
    assert.throws(() =>
      decryptPhone({ ...encrypted, [field]: bytes.toString("base64") }, key),
    );
  }
  assert.throws(() => decryptPhone({ ...encrypted, version: 2 }, key));
  assert.throws(() => decryptPhone(encrypted, randomBytes(32)));
});

test("migração troca apenas registros legados em uma atualização por documento", async () => {
  const key = randomBytes(32);
  const encryptedPhone = encryptPhone(phone, key);
  const records = [
    { _id: 1, phone, status: "atendida" },
    { _id: 2, encryptedPhone, status: "pendente" },
  ];
  let confirmWrite = false;
  let writes = 0;
  const collection = {
    async *find(query) {
      assert.deepEqual(query, { phone: { $exists: true } });
      yield* records.filter((record) => Object.hasOwn(record, "phone"));
    },
    async updateOne(query, update, options) {
      writes++;
      assert.deepEqual(query, {
        _id: 1,
        phone: { $exists: true },
        encryptedPhone: { $exists: false },
      });
      assert.deepEqual(options, { writeConcern: { w: "majority" } });
      assert.deepEqual(update.$unset, { phone: "" });
      assert.deepEqual(Object.keys(update.$set), ["encryptedPhone"]);
      if (!confirmWrite) return { acknowledged: false, modifiedCount: 0 };
      Object.assign(records[0], update.$set);
      delete records[0].phone;
      return { acknowledged: true, modifiedCount: 1 };
    },
  };
  await assert.rejects(migrateContactPhones(collection, key));
  assert.ok(records[0].phone === phone);
  confirmWrite = true;
  assert.equal(await migrateContactPhones(collection, key), 1);
  assert.ok(!Object.hasOwn(records[0], "phone"));
  assert.ok(decryptPhone(records[0].encryptedPhone, key) === phone);
  assert.equal(records[0].status, "atendida");
  const migratedPhone = records[0].encryptedPhone;
  assert.equal(await migrateContactPhones(collection, key), 0);
  assert.equal(writes, 2);
  assert.ok(records[0].encryptedPhone === migratedPhone);
  assert.ok(records[1].encryptedPhone === encryptedPhone);
});
