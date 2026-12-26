import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

const root = mkdtempSync(join(tmpdir(), "common-utils-"));
const app = join(root, "app");
const react = join(root, "react");
const checkout = join(root, "checkout");
function run(cwd, command, ...args) {
  execFileSync(command, args, { cwd, stdio: "inherit" });
}

try {
  run(process.cwd(), "pnpm", "pack", "--pack-destination", root);
  const tarball = join(
    root,
    readdirSync(root).find((name) => name.endsWith(".tgz")),
  );
  mkdirSync(join(app, "src"), { recursive: true });
  writeFileSync(join(app, "package.json"), '{"name":"consumer","type":"module"}');
  run(app, "pnpm", "add", "-D", tarball);
  const require = createRequire(join(app, "package.json"));
  const name = "@katsu996/common-utils";
  const pkg = require(`${name}/package.json`);
  for (const key of Object.keys(pkg.exports)) require.resolve(name + key.slice(1));
  assert.equal(require(name).add(2, 3), 5);
  const cli = join(app, "node_modules", name, "bin/config.js");
  const apply = (cwd, ids) => run(cwd, process.execPath, cli, "update", "-c", ids);
  writeFileSync(
    join(app, "src/value.ts"),
    `import { add } from "${name}/math";\nexport const value = add(1, 2);\n`,
  );
  writeFileSync(
    join(app, "index.html"),
    '<script type="module">import {value} from "@/value"; console.log(value)</script>',
  );
  writeFileSync(
    join(app, "src/value.test.ts"),
    'import { expect, test } from "vitest";\nimport { value } from "./value";\ntest("add", () => expect(value).toBe(3));\n',
  );
  apply(app, "typescript,vite,vitest,biome");
  run(app, "pnpm", "type-check");
  run(app, "pnpm", "exec", "biome", "lint", "src");
  apply(app, "oxc,gitignore");
  const rules = JSON.parse(
    execFileSync("pnpm", ["exec", "oxlint", "--print-config"], { cwd: app }),
  ).rules;
  assert.equal(rules["no-debugger"], "deny");
  run(app, "git", "init", "-q");
  run(app, "git", "add", ".");
  run(app, "git", "checkout-index", "-a", `--prefix=${checkout}/`);
  for (const file of [
    "tsconfig.json",
    "vite.config.ts",
    "vitest.config.ts",
    ".oxlintrc.json",
    "biome.jsonc",
  ]) {
    assert.equal(readFileSync(join(checkout, file), "utf8"), readFileSync(join(app, file), "utf8"));
  }
  run(checkout, "pnpm", "install", "--frozen-lockfile");
  run(checkout, "pnpm", "type-check");
  run(checkout, "pnpm", "exec", "vite", "build");
  run(checkout, "pnpm", "exec", "vitest", "run");

  writeFileSync(join(app, "tsconfig.json"), JSON.stringify({ extends: `${name}/tsconfig` }));
  for (const tool of ["vite", "vitest"]) {
    const source = tool === "vite" ? "vite" : "vitest/config";
    writeFileSync(
      join(app, `${tool}.config.ts`),
      `import base from "${name}/${tool}";\nimport { mergeConfig } from "${source}";\nexport default mergeConfig(base, {});\n`,
    );
  }
  run(app, "pnpm", "type-check");
  run(app, "pnpm", "exec", "vite", "build");
  run(app, "pnpm", "exec", "vitest", "run");

  run(
    root,
    "pnpm",
    "dlx",
    "create-vite@9.4.2",
    "react",
    "--template",
    "react-ts",
    "--no-immediate",
    "--no-interactive",
  );
  const original = JSON.parse(readFileSync(join(react, "package.json")));
  apply(react, "typescript,vite,vitest,oxc,mise,gitignore");
  const updated = JSON.parse(readFileSync(join(react, "package.json")));
  for (const [dep, version] of Object.entries(original.devDependencies))
    assert.equal(updated.devDependencies[dep], version);
  run(react, "pnpm", "build");
} finally {
  rmSync(root, { recursive: true, force: true });
}
