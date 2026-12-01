import "server-only";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { isAdminAccount, isAdminProfile } from "@/lib/auth/policy";
import { ConfigurationError, UnauthorizedError } from "./errors";
import { getDatabaseHandle, getMongoClient, mongoConfigured } from "./mongodb";

export function authConfigured() {
  try {
    const base = new URL(process.env.BETTER_AUTH_URL ?? "");
    const local = ["localhost", "127.0.0.1"].includes(base.hostname);
    return (
      mongoConfigured() &&
      /^[1-9]\d{0,19}$/.test(process.env.ADMIN_GITHUB_ID ?? "") &&
      (process.env.BETTER_AUTH_SECRET?.length ?? 0) >= 32 &&
      !!process.env.GITHUB_CLIENT_ID &&
      !!process.env.GITHUB_CLIENT_SECRET &&
      !base.username &&
      !base.password &&
      base.pathname === "/" &&
      !base.search &&
      !base.hash &&
      (base.protocol === "https:" || (local && base.protocol === "http:"))
    );
  } catch {
    return false;
  }
}

function createAuth() {
  if (!authConfigured()) throw new ConfigurationError();
  return betterAuth({
    appName: "Portfólio de Pedro",
    baseURL: process.env.BETTER_AUTH_URL,
    secret: process.env.BETTER_AUTH_SECRET,
    database: mongodbAdapter(getDatabaseHandle(), {
      client: getMongoClient().client,
    }),
    emailAndPassword: { enabled: false, disableSignUp: true },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path === "/sign-in/social" && ctx.body?.scopes !== undefined) {
          throw new APIError("BAD_REQUEST", {
            message: "Os escopos de login são definidos pelo servidor.",
          });
        }
      }),
    },
    socialProviders: {
      github: {
        clientId: process.env.GITHUB_CLIENT_ID as string,
        clientSecret: process.env.GITHUB_CLIENT_SECRET as string,
      },
    },
    user: {
      validateUserInfo: ({ source }) => {
        if (
          !isAdminProfile(
            source.oauth?.providerId,
            source.oauth?.profile,
            process.env.ADMIN_GITHUB_ID,
          )
        ) {
          return {
            error: "access_denied",
            errorDescription: "Acesso exclusivo do administrador.",
          };
        }
      },
    },
    account: { accountLinking: { enabled: false }, encryptOAuthTokens: true },
    session: {
      expiresIn: 60 * 60 * 8,
      updateAge: 60 * 60,
      cookieCache: { enabled: false },
    },
    advanced: {
      useSecureCookies: process.env.BETTER_AUTH_URL?.startsWith("https://"),
      defaultCookieAttributes: { httpOnly: true, sameSite: "lax" },
    },
    rateLimit: { enabled: true, window: 60, max: 30 },
    onAPIError: { errorURL: "/login" },
    logger: { disabled: true },
  });
}

let instance: ReturnType<typeof createAuth> | undefined;
export function getAuth() {
  if (!authConfigured()) throw new ConfigurationError();
  instance ??= createAuth();
  return instance;
}

export async function requireAdmin() {
  const requestHeaders = await headers();
  if (!authConfigured()) throw new UnauthorizedError();
  const auth = getAuth();
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (!session) throw new UnauthorizedError();
  const expiresAt = new Date(session.session.expiresAt).getTime();
  if (!Number.isFinite(expiresAt) || expiresAt <= Date.now())
    throw new UnauthorizedError();
  const accounts = await auth.api.listUserAccounts({ headers: requestHeaders });
  if (
    !accounts.some((account) =>
      isAdminAccount(account, process.env.ADMIN_GITHUB_ID),
    )
  )
    throw new UnauthorizedError();
  return session.user.id;
}

export async function requireAdminPage() {
  try {
    await requireAdmin();
  } catch (error) {
    if (error instanceof UnauthorizedError)
      redirect("/login?error=access_denied");
    redirect("/login?error=unavailable");
  }
}
