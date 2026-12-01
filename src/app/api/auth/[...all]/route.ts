import { toNextJsHandler } from "better-auth/next-js";
import { getAuth } from "@/lib/server/auth";

const allowed = new Set([
  "sign-in/social",
  "callback/github",
  "get-session",
  "sign-out",
  "error",
]);
async function handle(request: Request) {
  const path = new URL(request.url).pathname.replace(/^\/api\/auth\//, "");
  if (!allowed.has(path))
    return Response.json({ error: "Não encontrado." }, { status: 404 });
  try {
    const handlers = toNextJsHandler(getAuth());
    return request.method === "GET"
      ? await handlers.GET(request)
      : await handlers.POST(request);
  } catch {
    return Response.json(
      { error: "Autenticação indisponível. Tente novamente mais tarde." },
      { status: 503 },
    );
  }
}
export const GET = handle;
export const POST = handle;
