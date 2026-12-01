const { createRequire } = require("node:module");
const { MongoClient } = require("mongodb");
const { normalizePhone } = require("../src/lib/contact/phone.ts");
const {
  encryptPhone,
  phoneEncryptionKey,
} = require("../src/lib/server/contact-phone-crypto.cjs");

const legacy = { phone: { $exists: true } };

async function migrateContactPhones(collection, key) {
  let migrated = 0;
  for await (const record of collection.find(legacy, {
    projection: { phone: 1, encryptedPhone: 1 },
  })) {
    const phone = normalizePhone(record.phone);
    if (!phone || Object.hasOwn(record, "encryptedPhone"))
      throw new Error("Invalid legacy contact document");
    const result = await collection.updateOne(
      { _id: record._id, ...legacy, encryptedPhone: { $exists: false } },
      {
        $set: { encryptedPhone: encryptPhone(phone, key) },
        $unset: { phone: "" },
      },
      { writeConcern: { w: "majority" } },
    );
    if (!result.acknowledged || result.modifiedCount !== 1)
      throw new Error("Contact migration write not confirmed");
    migrated++;
  }
  return migrated;
}

async function main() {
  const mode = process.argv[2];
  if (process.argv.length !== 3 || !["--check", "--apply"].includes(mode)) {
    console.error("Informe --check para contar ou --apply para migrar.");
    process.exitCode = 1;
    return;
  }
  createRequire(require.resolve("next/package.json"))(
    "@next/env",
  ).loadEnvConfig(process.cwd(), false, { info() {}, error() {} });
  const uri = process.env.MONGODB_URI;
  const db = process.env.MONGODB_DB;
  if (!uri || !db) throw new Error("Missing database configuration");
  const key = mode === "--apply" ? phoneEncryptionKey() : null;
  const client = new MongoClient(uri, {
    serverSelectionTimeoutMS: 5000,
    connectTimeoutMS: 5000,
  });
  try {
    const collection = client.db(db).collection("contactRequests");
    if (key) {
      const migrated = await migrateContactPhones(collection, key);
      console.log(`Solicitações migradas: ${migrated}.`);
    }
    const remaining = await collection.countDocuments(legacy, {
      maxTimeMS: 8000,
    });
    console.log(`Solicitações com campo legado: ${remaining}.`);
    if (key && remaining > 0) process.exitCode = 1;
  } finally {
    await client.close();
  }
}

module.exports = { migrateContactPhones };

if (require.main === module) {
  main().catch(() => {
    console.error(
      "Operação interrompida. Verifique a configuração, a conexão e os registros legados. Use --check para contar os registros restantes.",
    );
    process.exitCode = 1;
  });
}
