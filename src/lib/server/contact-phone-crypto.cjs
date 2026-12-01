require("server-only");

const {
  createCipheriv,
  createDecipheriv,
  createHmac,
  randomBytes,
} = require("node:crypto");

function decode(value, size) {
  if (typeof value !== "string" || value.length !== Math.ceil(size / 3) * 4)
    throw new Error("Invalid contact encryption data");
  const bytes = Buffer.from(value, "base64");
  if (bytes.length !== size || bytes.toString("base64") !== value)
    throw new Error("Invalid contact encryption data");
  return bytes;
}

/** @param {string | undefined} value */
function withKeyPadding(value) {
  return value?.length === 43 ? `${value}=` : value;
}

function phoneEncryptionKey() {
  const value = withKeyPadding(process.env.CONTACT_PHONE_ENCRYPTION_KEY);
  const key = decode(value, 32);
  if (value === withKeyPadding(process.env.BETTER_AUTH_SECRET))
    throw new Error("Invalid contact encryption configuration");
  return key;
}

/** @param {string} phone @param {Buffer} key */
function encryptPhone(phone, key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv, { authTagLength: 16 });
  const ciphertext = Buffer.concat([
    cipher.update(phone, "utf8"),
    cipher.final(),
  ]);
  return {
    version: 1,
    ciphertext: ciphertext.toString("base64"),
    iv: iv.toString("base64"),
    tag: cipher.getAuthTag().toString("base64"),
  };
}

/** @param {ReturnType<typeof encryptPhone>} encrypted @param {Buffer} key */
function decryptPhone(encrypted, key) {
  if (encrypted?.version !== 1)
    throw new Error("Invalid contact encryption data");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    key,
    decode(encrypted.iv, 12),
    {
      authTagLength: 16,
    },
  );
  decipher.setAuthTag(decode(encrypted.tag, 16));
  return Buffer.concat([
    decipher.update(decode(encrypted.ciphertext, 14)),
    decipher.final(),
  ]).toString("utf8");
}

/** @param {string} phone @param {Buffer} encryptionKey */
function phoneDedupId(phone, encryptionKey) {
  const value = withKeyPadding(process.env.CONTACT_PHONE_DEDUP_KEY);
  const key = decode(value, 32);
  if (
    key.equals(encryptionKey) ||
    value === withKeyPadding(process.env.BETTER_AUTH_SECRET)
  )
    throw new Error("Invalid contact encryption configuration");
  return createHmac("sha256", key).update(`phone:${phone}`).digest("hex");
}

module.exports = {
  decryptPhone,
  encryptPhone,
  phoneDedupId,
  phoneEncryptionKey,
};
