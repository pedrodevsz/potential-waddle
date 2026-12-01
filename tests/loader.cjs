const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

// Explicit boundary stubs keep unit/integration tests separate from OAuth verification.
exports.loader = function loader(overrides = {}) {
  const cache = new Map();
  function load(file) {
    const absolute = path.resolve(file);
    if (cache.has(absolute)) return cache.get(absolute).exports;
    const module = { exports: {} };
    cache.set(absolute, module);
    const source = ts.transpileModule(fs.readFileSync(absolute, "utf8"), {
      compilerOptions: {
        module: ts.ModuleKind.CommonJS,
        jsx: ts.JsxEmit.ReactJSX,
        target: ts.ScriptTarget.ES2022,
      },
    }).outputText;
    const resolve = (specifier) => {
      if (Object.hasOwn(overrides, specifier)) return overrides[specifier];
      if (specifier === "server-only") return {};
      if (specifier.startsWith("@/"))
        return load(path.join("src", `${specifier.slice(2)}.ts`));
      if (specifier.startsWith("."))
        return load(
          path.resolve(
            path.dirname(absolute),
            path.extname(specifier) ? specifier : `${specifier}.ts`,
          ),
        );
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
};
