"use server";

import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import { cookies, headers } from "next/headers";
import {
  ContactError,
  createContactRequest,
} from "@/lib/server/contact-requests";

async function requestIdentity() {
  const secret = process.env.BETTER_AUTH_SECRET;
  if (!secret || secret.length < 32)
    throw new ContactError(
      "Serviço temporariamente indisponível. Tente novamente mais tarde.",
    );
  const sign = (id: string) =>
    createHmac("sha256", secret).update(`contact-browser:${id}`).digest("hex");
  const jar = await cookies();
  const existing = jar.get("contact-browser")?.value;
  if (existing && /^[a-f\d-]{36}\.[a-f\d]{64}$/.test(existing)) {
    const [id, signature] = existing.split(".");
    if (timingSafeEqual(Buffer.from(signature), Buffer.from(sign(id))))
      return id;
  }
  const id = randomUUID();
  jar.set("contact-browser", `${id}.${sign(id)}`, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.BETTER_AUTH_URL?.startsWith("https:"),
    path: "/",
    maxAge: 86400,
  });
  return id;
}

export async function requestContactAction(
  form: FormData,
): Promise<{ status: "success" | "error"; message: string }> {
  try {
    const identity = await requestIdentity();
    let ip: string | undefined;
    if (process.env.CONTACT_TRUST_PROXY === "true") {
      const candidate = (await headers())
        .get("x-forwarded-for")
        ?.split(",")[0]
        ?.trim();
      if (candidate && candidate.length <= 45 && isIP(candidate))
        ip = candidate;
    }
    await createContactRequest(
      form.get("phone"),
      form.get("website"),
      identity,
      ip,
    );
    return {
      status: "success",
      message: "Número enviado! Entrarei em contato com você.",
    };
  } catch (error) {
    return {
      status: "error",
      message:
        error instanceof ContactError
          ? error.message
          : "Não foi possível salvar sua solicitação. Seu número foi preservado; tente novamente.",
    };
  }
}
