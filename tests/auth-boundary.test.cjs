const assert = require("node:assert/strict");
const { test } = require("node:test");
const { betterAuth } = require("better-auth");
const { memoryAdapter } = require("better-auth/adapters/memory");
const { testUtils } = require("better-auth/plugins");
const { ObjectId } = require("mongodb");
const { loader } = require("./loader.cjs");

const origin = "https://portfolio.example.test";

function setup(t) {
  for (const [key, value] of Object.entries({
    BETTER_AUTH_URL: origin,
    BETTER_AUTH_SECRET: "test-only-secret-for-local-auth-boundary-checks",
    GITHUB_CLIENT_ID: "fixture-client",
    GITHUB_CLIENT_SECRET: "fixture-secret",
    ADMIN_GITHUB_ID: "123",
  })) {
    const old = process.env[key];
    t.after(() => {
      if (old === undefined) delete process.env[key];
      else process.env[key] = old;
    });
    process.env[key] = value;
  }
  const headers = new Headers();
  let auth;
  const load = loader({
    "./mongodb": {
      mongoConfigured: () => true,
      getDatabaseHandle: () => ({}),
      getMongoClient: () => ({ client: {} }),
    },
    "next/headers": { headers: async () => headers },
    "@better-auth/mongo-adapter": { mongodbAdapter: () => memoryAdapter({}) },
    "better-auth": {
      betterAuth: (options) =>
        betterAuth({
          ...options,
          plugins: [testUtils()],
          rateLimit: {
            ...options.rateLimit,
            customRules: { "/sign-in/social": { window: 60, max: 20 } },
          },
        }),
    },
    "@/lib/server/auth": {
      getAuth: () => auth.getAuth(),
    },
  });
  auth = load("src/lib/server/auth.ts");
  const route = load("src/app/api/auth/[...all]/route.ts");
  function post(endpoint, body, requestHeaders = headers) {
    const merged = new Headers(requestHeaders);
    merged.set("origin", origin);
    merged.set("content-type", "application/json");
    return route.POST(
      new Request(`${origin}/api/auth/${endpoint}`, {
        method: "POST",
        headers: merged,
        body: JSON.stringify(body),
      }),
    );
  }
  return { auth, route, headers, post };
}

test("início OAuth só aceita os escopos de login configurados", async (t) => {
  const { post } = setup(t);
  const payload = { provider: "github", callbackURL: "/admin" };
  const rejected = await post("sign-in/social", {
    ...payload,
    scopes: ["scope-fixture"],
  });
  assert.equal(rejected.status, 400);
  const response = await post("sign-in/social", payload);
  assert.equal(response.status, 200);
  const url = new URL((await response.json()).url);
  assert.equal(url.origin, "https://github.com");
  assert.deepEqual(url.searchParams.get("scope").split(" "), [
    "read:user",
    "user:email",
  ]);
  assert.ok(url.searchParams.has("state"));
  assert.equal(url.searchParams.get("code_challenge_method"), "S256");
});

test("OAuth rejeita destinos externos e cadastro/associação públicos", async (t) => {
  const { post, route } = setup(t);
  for (const field of [
    "callbackURL",
    "newUserCallbackURL",
    "errorCallbackURL",
  ]) {
    const response = await post("sign-in/social", {
      provider: "github",
      callbackURL: "/admin",
      [field]: "https://outside.example.test",
    });
    assert.equal(response.status, 403);
  }
  const callback = await route.GET(
    new Request(`${origin}/api/auth/callback/github?state=invalid`),
  );
  assert.ok(callback.status >= 300 && callback.status < 400);
  assert.equal(
    new URL(callback.headers.get("location"), origin).origin,
    origin,
  );
  assert.equal(
    callback.headers.get("set-cookie")?.includes("session_token") ?? false,
    false,
  );
  for (const endpoint of ["sign-up/email", "sign-in/email", "link-social"]) {
    assert.equal((await post(endpoint, {})).status, 404);
  }
});

test("Better Auth valida cookies e invalida a sessão assinada no logout", async (t) => {
  const { auth, post, headers } = setup(t);
  const context = await auth.getAuth().$context;
  const user = await context.adapter.create({
    model: "user",
    data: context.test.createUser(),
    forceAllowId: true,
  });
  await context.adapter.create({
    model: "account",
    data: {
      userId: user.id,
      accountId: "123",
      providerId: "github",
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  });
  const session = await context.test.login({ userId: user.id });
  assert.equal(session.cookies[0].httpOnly, true);
  assert.equal(session.cookies[0].secure, true);
  assert.equal(session.cookies[0].sameSite.toLowerCase(), "lax");
  headers.set("cookie", session.headers.get("cookie"));
  assert.equal(await auth.requireAdmin(), user.id);
  assert.equal((await post("sign-out", {})).status, 200);
  await assert.rejects(auth.requireAdmin(), /Sessão ausente/);
});

test("a leitura de /admin não executa limpeza de uploads", async () => {
  let cleanupCalls = 0;
  const adminPage = loader({
    "@/lib/server/auth": { requireAdminPage: async () => {} },
    "@/lib/server/project-uploads": {
      cleanupProjectUploads: async () => {
        cleanupCalls++;
      },
    },
    "@/lib/server/projects": { listAdminProjects: async () => [] },
    "@/components/admin/DeleteProjectButton": {},
    "@/components/admin/UploadCleanup": { UploadCleanup: () => null },
  })("src/app/admin/page.tsx");
  await adminPage.default({ searchParams: Promise.resolve({}) });
  assert.equal(cleanupCalls, 0);
});

test("dados de projeto públicos removem o ID administrativo do provedor", async () => {
  const image = {
    id: "fixture",
    src: "https://example.test/image.png",
    alt: "Imagem de teste",
    fileId: "internal_fixture",
  };
  const fixture = {
    _id: new ObjectId(),
    title: "Projeto de teste",
    images: [image],
    repositoryUrl: "https://github.com/example/fixture",
    technologies: ["TypeScript"],
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const repo = loader({
    "./auth": { requireAdmin: async () => {} },
    "./project-uploads": {},
    "next/cache": { cacheLife() {}, cacheTag() {} },
    "./mongodb": {
      getDatabase: async () => ({
        collection: () => ({
          find: () => ({
            sort: () => ({ toArray: async () => [fixture] }),
          }),
        }),
      }),
    },
  })("src/lib/server/projects.ts");
  assert.equal(
    (await repo.listPublicProjects())[0].images[0].fileId,
    undefined,
  );
  assert.equal(
    (await repo.listAdminProjects())[0].images[0].fileId,
    image.fileId,
  );
});
