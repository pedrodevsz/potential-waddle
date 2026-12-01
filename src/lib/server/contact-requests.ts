import "server-only";
import { createHmac } from "node:crypto";
import { ObjectId } from "mongodb";
import { normalizePhone } from "@/lib/contact/phone";
import { requireAdmin } from "./auth";
import {
  decryptPhone,
  encryptPhone,
  phoneDedupId,
  phoneEncryptionKey,
} from "./contact-phone-crypto.cjs";
import { getDatabase, getMongoClient } from "./mongodb";

export class ContactError extends Error {}
type ContactRequest = {
  phone?: string;
  encryptedPhone?: ReturnType<typeof encryptPhone>;
  createdAt: Date;
  status: "pendente" | "atendida";
  attendedAt?: Date;
};
const WINDOW = 15 * 60 * 1000;

function hash(value: string) {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32)
    throw new ContactError(
      "Serviço temporariamente indisponível. Tente novamente mais tarde.",
    );
  return createHmac("sha256", secret).update(value).digest("hex");
}

/** Persisted, atomic quotas shared by all processes. No raw IP or phone in rate keys. */
export async function checkContactRate(identity: string, trustedIp?: string) {
  const db = await getDatabase();
  const limits = db.collection<{ _id: string; count: number; expiresAt: Date }>(
    "contactRateLimits",
  );
  await limits.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  const window = Math.floor(Date.now() / WINDOW);
  const scopes: [string, number][] = [
    ["global", 60],
    [`browser:${identity}`, 5],
  ];
  if (trustedIp) scopes.push([`ip:${trustedIp}`, 10]);
  for (const [scope, maximum] of scopes) {
    const result = await limits.findOneAndUpdate(
      { _id: hash(`${scope}:${window}`) },
      {
        $inc: { count: 1 },
        $setOnInsert: { expiresAt: new Date((window + 2) * WINDOW) },
      },
      { upsert: true, returnDocument: "after" },
    );
    if (!result || result.count > maximum)
      throw new ContactError(
        "Muitas tentativas. Aguarde 15 minutos antes de tentar novamente.",
      );
  }
}

export async function createContactRequest(
  input: unknown,
  honeypot: unknown,
  identity: string,
  trustedIp?: string,
) {
  await checkContactRate(identity, trustedIp);
  const phone = normalizePhone(input);
  if (typeof honeypot !== "string" || honeypot.length !== 0)
    throw new ContactError("Não foi possível enviar a solicitação.");
  if (!phone)
    throw new ContactError(
      "Informe um celular válido com DDD e nove dígitos, começando por 9.",
    );
  const key = phoneEncryptionKey();
  const encryptedPhone = encryptPhone(phone, key);
  const _id = phoneDedupId(phone, key);
  // Honor outstanding reservations created before the dedicated HMAC key.
  const legacyId = hash(`phone:${phone}`);
  const db = await getDatabase();
  const requests = db.collection<ContactRequest>("contactRequests");
  const dedup = db.collection<{ _id: string; expiresAt: Date }>(
    "contactRequestDedup",
  );
  await dedup.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  await requests.createIndex({ createdAt: -1 });
  const session = getMongoClient().client.startSession();
  try {
    await session.withTransaction(async () => {
      const previous = await dedup.findOne(
        { _id: { $in: [_id, legacyId] }, expiresAt: { $gt: new Date() } },
        { session },
      );
      if (previous)
        throw new ContactError(
          "Já recebemos uma solicitação recente para este número. Aguarde antes de enviar novamente.",
        );
      await dedup.updateOne(
        { _id },
        { $set: { expiresAt: new Date(Date.now() + WINDOW) } },
        { upsert: true, session },
      );
      const result = await requests.insertOne(
        { encryptedPhone, createdAt: new Date(), status: "pendente" },
        { session },
      );
      if (!result.acknowledged || !result.insertedId)
        throw new Error("Unconfirmed write");
    });
  } finally {
    await session.endSession();
  }
}

export async function listContactRequests(before?: string) {
  await requireAdmin();
  if (before && !/^[a-f\d]{24}$/i.test(before))
    throw new ContactError("Página inválida.");
  const db = await getDatabase();
  const results = await db
    .collection<ContactRequest>("contactRequests")
    .find(before ? { _id: { $lt: new ObjectId(before) } } : {})
    .sort({ _id: -1 })
    .limit(51)
    .toArray();
  return {
    items: results.slice(0, 50).map((item) => ({
      id: item._id.toHexString(),
      phone: readContactPhone(item),
      createdAt: item.createdAt.toISOString(),
      status: item.status,
    })),
    next: results.length > 50 ? results[49]._id.toHexString() : null,
  };
}

function readContactPhone(item: ContactRequest) {
  if (item.encryptedPhone !== undefined)
    return decryptPhone(item.encryptedPhone, phoneEncryptionKey());
  const legacyPhone = normalizePhone(item.phone);
  if (!legacyPhone) throw new ContactError("Número de contato indisponível.");
  return legacyPhone;
}

export async function markContactAttended(id: string) {
  await requireAdmin();
  if (!/^[a-f\d]{24}$/i.test(id))
    throw new ContactError("Solicitação inválida.");
  const db = await getDatabase();
  const result = await db
    .collection<ContactRequest>("contactRequests")
    .updateOne(
      { _id: new ObjectId(id), status: "pendente" },
      { $set: { status: "atendida", attendedAt: new Date() } },
    );
  if (!result.acknowledged)
    throw new ContactError("Não foi possível confirmar a alteração.");
  if (!result.matchedCount) {
    const existing = await db
      .collection<ContactRequest>("contactRequests")
      .findOne({ _id: new ObjectId(id), status: "atendida" });
    if (!existing) throw new ContactError("Solicitação não encontrada.");
  }
}
