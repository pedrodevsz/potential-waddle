const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { test } = require("node:test");
const ts = require("typescript");

// Isolate framework/network boundaries. These tests never claim real OAuth or persistence.
function loader(overrides = {}) {
  const cache = new Map();
  function load(file) {
    const absolute = path.resolve(file);
    if (cache.has(absolute)) return cache.get(absolute).exports;
    const module = { exports: {} };
    cache.set(absolute, module);
    const source = ts.transpileModule(fs.readFileSync(absolute, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText;
    const resolve = (specifier) => {
      if (Object.hasOwn(overrides, specifier)) return overrides[specifier];
      if (specifier === "server-only") return {};
      if (specifier.startsWith("@/"))
        return load(path.join("src", `${specifier.slice(2)}.ts`));
      if (specifier.startsWith("."))
        return load(path.resolve(path.dirname(absolute), `${specifier}.ts`));
      return require(specifier);
    };
    new Function("require", "module", "exports", source)(
      resolve,
      module,
      module.exports,
    );
    return module.exports;
  }
  return load;
}

const domain = loader()("src/lib/projects/schema.ts");
const policy = loader()("src/lib/auth/policy.ts");
function input() {
  return {
    title: "Projeto de teste",
    repositoryUrl: "https://github.com/example/test",
    technologies: ["TypeScript"],
    images: [
      {
        id: "image-one",
        src: "https://images.example.org/one.png",
        alt: "Tela inicial de teste",
      },
    ],
  };
}

test("projetos aceitam entre uma e cinco imagens e preservam IDs e ordem", () => {
  for (const count of [1, 2, 5]) {
    const value = input();
    value.images = Array.from({ length: count }, (_, index) => ({
      ...value.images[0],
      id: `image-${index}`,
    }));
    assert.deepEqual(
      domain.projectInputSchema.parse(value).images,
      value.images,
    );
  }
});

test("campos obrigatórios, limites, IDs e campos desconhecidos são rejeitados", () => {
  const invalid = [
    { ...input(), title: " " },
    { ...input(), title: "x".repeat(121) },
    { ...input(), images: [] },
    { ...input(), images: Array(6).fill(input().images[0]) },
    { ...input(), images: Array(2).fill(input().images[0]) },
    { ...input(), images: [{ ...input().images[0], alt: "" }] },
    { ...input(), images: [{ ...input().images[0], id: "$invalid" }] },
    { ...input(), repositoryUrl: "" },
    { ...input(), technologies: [] },
    { ...input(), technologies: ["React", " react "] },
    { ...input(), technologies: ["x".repeat(41)] },
    {
      ...input(),
      technologies: Array.from({ length: 21 }, (_, index) => `tech${index}`),
    },
    { ...input(), createdAt: new Date().toISOString() },
    { ...input(), updatedAt: new Date().toISOString() },
    { ...input(), _id: "client-id" },
    { ...input(), $set: { title: "injected" } },
    { ...input(), images: [{ ...input().images[0], token: "unknown-field" }] },
  ];
  for (const value of invalid)
    assert.equal(domain.projectInputSchema.safeParse(value).success, false);
});

test("URLs rejeitam HTTP, base64, credenciais, rede local e caminhos relativos", () => {
  for (const src of [
    "http://images.example.org/a.png",
    "data:image/png;base64,AAAA",
    "/local.png",
    "https://user:password@images.example.org/a.png",
    "https://localhost/a.png",
    "https://127.0.0.1/a.png",
    "https://10.0.0.1/a.png",
    "https://172.16.0.1/a.png",
    "https://192.168.1.1/a.png",
    "https://[::1]/a.png",
    "javascript:alert(1)",
    "https://images.example.org:8080/a.png",
  ]) {
    assert.equal(
      domain.projectInputSchema.safeParse({
        ...input(),
        images: [{ ...input().images[0], src }],
      }).success,
      false,
    );
    assert.equal(
      domain.projectInputSchema.safeParse({ ...input(), repositoryUrl: src })
        .success,
      false,
    );
  }
});

test("somente o ID estável GitHub configurado autoriza a identidade", () => {
  assert.equal(policy.isAdminProfile("github", { id: 123 }, "123"), true);
  assert.equal(policy.isAdminProfile("github", { id: "123" }, "123"), true);
  for (const adminId of [undefined, "", "username", "0"])
    assert.equal(policy.isAdminProfile("github", { id: 123 }, adminId), false);
  assert.equal(
    policy.isAdminProfile("github", { id: 456, login: "123" }, "123"),
    false,
  );
  assert.equal(policy.isAdminProfile("other", { id: 123 }, "123"), false);
  assert.equal(policy.isAdminProfile("github", { login: "123" }, "123"), false);
});

async function authScenario(
  { session = null, accounts = [], configured = true },
  callback,
) {
  const keys = [
    "MONGODB_URI",
    "MONGODB_DB",
    "BETTER_AUTH_URL",
    "BETTER_AUTH_SECRET",
    "GITHUB_CLIENT_ID",
    "GITHUB_CLIENT_SECRET",
    "ADMIN_GITHUB_ID",
  ];
  const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  const values = [
    "mongodb://127.0.0.1:27017",
    "test_only",
    "http://localhost:3000",
    "test-only-secret-not-for-real-auth-000000",
    "test-client",
    "test-client-secret",
    "123",
  ];
  keys.forEach((key, index) => {
    process.env[key] = values[index];
  });
  if (!configured) delete process.env.ADMIN_GITHUB_ID;
  let options;
  const load = loader({
    mongodb: {
      MongoClient: class {
        db() {
          return {};
        }
      },
    },
    "@better-auth/mongo-adapter": { mongodbAdapter: () => ({}) },
    "better-auth": {
      betterAuth: (config) => {
        options = config;
        return {
          api: {
            getSession: async () => session,
            listUserAccounts: async () => accounts,
          },
        };
      },
    },
    "next/headers": { headers: async () => new Headers() },
    "next/navigation": {
      redirect: () => {
        throw new Error("redirect");
      },
    },
  });
  try {
    await callback(load("src/lib/server/auth.ts"), () => options);
  } finally {
    for (const key of keys) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
}
const validSession = () => ({
  session: { expiresAt: new Date(Date.now() + 60000) },
  user: { id: "internal-user" },
});

test("guardas negam configuração ausente e visitantes", async () => {
  await authScenario({ configured: false }, async (auth) => {
    assert.equal(auth.authConfigured(), false);
    await assert.rejects(auth.requireAdmin(), /Sessão ausente/);
  });
  await authScenario({}, async (auth) => {
    await assert.rejects(auth.requireAdmin(), /Sessão ausente/);
  });
});

test("guardas negam sessões expiradas e contas de outro provedor/ID", async () => {
  await authScenario(
    { session: { ...validSession(), session: { expiresAt: new Date(0) } } },
    async (auth) => assert.rejects(auth.requireAdmin(), /Sessão ausente/),
  );
  await authScenario(
    { session: { ...validSession(), session: { expiresAt: "invalid" } } },
    async (auth) => assert.rejects(auth.requireAdmin(), /Sessão ausente/),
  );
  for (const accounts of [
    [],
    [{ providerId: "github", accountId: "456" }],
    [{ providerId: "other", accountId: "123" }],
  ]) {
    await authScenario({ session: validSession(), accounts }, async (auth) =>
      assert.rejects(auth.requireAdmin(), /Sessão ausente/),
    );
  }
});

test("guarda aceita sessão associada ao admin e callback rejeita outra identidade", async () => {
  await authScenario(
    {
      session: validSession(),
      accounts: [{ providerId: "github", accountId: "123" }],
    },
    async (auth, options) => {
      assert.equal(await auth.requireAdmin(), "internal-user");
      assert.equal(
        options().user.validateUserInfo({
          source: { oauth: { providerId: "github", profile: { id: 123 } } },
        }),
        undefined,
      );
      assert.equal(
        options().user.validateUserInfo({
          source: { oauth: { providerId: "github", profile: { id: 456 } } },
        }).error,
        "access_denied",
      );
      assert.equal(options().session.cookieCache.enabled, false);
      assert.equal(options().account.accountLinking.enabled, false);
    },
  );
});

test("cada leitura e escrita administrativa bloqueia antes de acessar o banco", async () => {
  let databaseCalls = 0;
  const denied = new Error("denied");
  const load = loader({
    "./auth": {
      requireAdmin: async () => {
        throw denied;
      },
    },
    "./mongodb": {
      getDatabase: async () => {
        databaseCalls++;
        throw new Error("Database should not be reached");
      },
    },
    "next/cache": { cacheLife() {}, cacheTag() {} },
  });
  const repository = load("src/lib/server/projects.ts");
  const id = "0123456789abcdef01234567";
  for (const operation of [
    () => repository.listAdminProjects(),
    () => repository.getAdminProject(id),
    () => repository.createAdminProject(input()),
    () => repository.updateAdminProject(id, input()),
    () => repository.deleteAdminProject(id, "Projeto de teste"),
  ]) {
    await assert.rejects(operation(), (error) => error === denied);
  }
  assert.equal(databaseCalls, 0);
});

test("ações diretas sem autorização não gravam nem invalidam caches", async () => {
  class UnauthorizedError extends Error {}
  let effects = 0;
  const load = loader({
    "@/lib/server/auth": {
      requireAdmin: async () => {
        throw new UnauthorizedError();
      },
    },
    "@/lib/server/errors": {
      UnauthorizedError,
      ProjectNotFoundError: class extends Error {},
    },
    "@/lib/server/projects": {
      createAdminProject: async () => {
        effects++;
      },
      updateAdminProject: async () => {
        effects++;
      },
      deleteAdminProject: async () => {
        effects++;
      },
    },
    "next/cache": {
      revalidatePath: () => {
        effects++;
      },
      updateTag: () => {
        effects++;
      },
    },
  });
  const actions = load("src/app/admin/actions.ts");
  for (const action of [
    () => actions.saveProjectAction(null, input()),
    () => actions.saveProjectAction("0123456789abcdef01234567", input()),
    () =>
      actions.deleteProjectAction(
        "0123456789abcdef01234567",
        "Projeto de teste",
      ),
  ]) {
    const result = await action();
    assert.equal(result.status, "error");
    assert.equal(result.code, "UNAUTHORIZED");
  }
  assert.equal(effects, 0);
});

test("banco vazio retorna vazio; falha pública propaga sem demonstrativos", async () => {
  const cache = { cacheLife() {}, cacheTag() {} };
  const empty = loader({
    "./mongodb": {
      getDatabase: async () => ({
        collection: () => ({
          find: () => ({ sort: () => ({ toArray: async () => [] }) }),
        }),
      }),
    },
    "./auth": {},
    "next/cache": cache,
  })("src/lib/server/projects.ts");
  assert.deepEqual(await empty.listPublicProjects(), []);
  const failure = loader({
    "./mongodb": {
      getDatabase: async () => {
        throw new Error("connection unavailable");
      },
    },
    "./auth": {},
    "next/cache": cache,
  })("src/lib/server/projects.ts");
  await assert.rejects(failure.listPublicProjects(), /indisponível/);
});

test("IDs de projeto são validados antes de serem usados como filtros", () => {
  assert.equal(
    domain.projectIdSchema.safeParse("0123456789abcdef01234567").success,
    true,
  );
  for (const value of ["", "invalid", { $ne: null }])
    assert.equal(domain.projectIdSchema.safeParse(value).success, false);
});

test("dados inválidos de um administrador também são rejeitados antes do banco", async () => {
  let databaseCalls = 0;
  const load = loader({
    "./auth": { requireAdmin: async () => "test-admin" },
    "./mongodb": {
      getDatabase: async () => {
        databaseCalls++;
        throw new Error("Database should not be reached");
      },
    },
    "next/cache": { cacheLife() {}, cacheTag() {} },
  });
  const repository = load("src/lib/server/projects.ts");
  const invalid = { ...input(), images: Array(6).fill(input().images[0]) };
  await assert.rejects(repository.createAdminProject(invalid));
  await assert.rejects(
    repository.updateAdminProject("0123456789abcdef01234567", invalid),
  );
  await assert.rejects(repository.getAdminProject("invalid"));
  await assert.rejects(
    repository.deleteAdminProject("0123456789abcdef01234567", ""),
  );
  assert.equal(databaseCalls, 0);
});
