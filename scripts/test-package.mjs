import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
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

function expectFailure(cwd, pattern, ...args) {
  const result = spawnSync("pnpm", args, {
    cwd,
    encoding: "utf8",
    env: { ...process.env, NO_COLOR: "1" },
  });
  if (result.error) throw result.error;
  assert.ok(result.status && result.status > 0);
  const output = `${result.stdout}\n${result.stderr}`;
  assert.match(output, pattern);
  return output;
}

function packPackage() {
  run(process.cwd(), "pnpm", "pack", "--pack-destination", root);
  const archive = readdirSync(root).find((name) => name.endsWith(".tgz"));
  assert.ok(archive);
  return join(root, archive);
}

const name = "@katsu996/common-utils";
const cli = join(app, "node_modules", name, "bin/config.js");
const apply = (cwd, ids) => run(cwd, process.execPath, cli, "update", "-c", ids);

function setupConsumer(tarball) {
  mkdirSync(join(app, "src"), { recursive: true });
  writeFileSync(join(app, "package.json"), '{"name":"consumer","type":"module"}');
  run(app, "pnpm", "add", "-D", tarball);
}

function testPackageExports() {
  run(app, "pnpm", "exec", "katsu-config", "list");
  const require = createRequire(join(app, "package.json"));
  const pkg = require(`${name}/package.json`);
  const expected = [
    ".",
    "./math",
    "./package.json",
    "./biome",
    "./mise",
    "./oxlint",
    "./tsconfig",
    "./vite",
    "./vitest",
  ];
  for (const key of expected) assert.ok(Object.hasOwn(pkg.exports, key), `Missing export: ${key}`);
  for (const key of Object.keys(pkg.exports)) require.resolve(name + key.slice(1));
  assert.equal(require(name).add(2, 3), 5);
  run(
    app,
    process.execPath,
    "--input-type=module",
    "-e",
    `import {add} from '${name}'; import {sub} from '${name}/math'; if (sub(add(2,3),1)!==4) throw Error('ESM')`,
  );
  assert.ok(
    !readdirSync(join(app, "node_modules", name, "dist")).some((file) =>
      file.endsWith(".d.ts.map"),
    ),
  );
}

function testCliInit() {
  execFileSync(process.execPath, [cli, "init", "-c", "vite,typescript,mise"], {
    cwd: root,
    env: { ...process.env, CI: "true" },
    input: "demo\r",
    timeout: 120000,
  });
  const dir = join(root, "demo");
  assert.ok(readFileSync(join(dir, "mise.toml"), "utf8").includes("[tools]"));
  run(dir, "pnpm", "type-check");
  run(dir, "pnpm", "build");
}

function testGeneratedFormatting(linter) {
  const dir = join(root, linter);
  mkdirSync(dir);
  writeFileSync(join(dir, "package.json"), "{}\n");
  apply(dir, `${linter},typescript,vite,vitest`);
  run(dir, "pnpm", "format:check");
  if (linter === "biome") {
    mkdirSync(join(dir, "src"));
    mkdirSync(join(dir, "tests"));
    const tests = ["mts", "cts", "mjs", "cjs"].map((ext) => `tests/globals.test.${ext}`);
    for (const file of ["src/globals.test.ts", ...tests]) {
      writeFileSync(join(dir, file), 'test("one", () => {\n  expect(1).toBe(1);\n});\n');
    }
    run(dir, "pnpm", "check");
    for (const file of tests) writeFileSync(join(dir, file), "debugger;\n");
    const output = expectFailure(dir, /noDebugger/, "lint");
    for (const file of tests) assert.ok(output.includes(file), `Not linted: ${file}`);
    rmSync(join(dir, "tests"), { recursive: true });
    writeFileSync(join(dir, "src/app.ts"), "expect(1).toBe(1);\n");
    expectFailure(dir, /noUndeclaredVariables/, "lint");
  }
}

function testGeneratedConfigs() {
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
    'import { expect, test } from "vitest";\nimport { value } from "@/value";\ntest("add", () => expect(value).toBe(3));\n',
  );
  apply(app, "vite,vitest,biome");
  apply(app, "typescript");
  run(app, "pnpm", "type-check");
  run(app, "pnpm", "exec", "biome", "lint", "src");
  writeFileSync(
    join(app, "biome.jsonc"),
    JSON.stringify({ extends: [`${name}/biome`], vcs: { useIgnoreFile: false } }),
  );
  run(app, "pnpm", "exec", "biome", "lint", "src");
  apply(app, "oxc");
  const rules = JSON.parse(
    execFileSync("pnpm", ["exec", "oxlint", "--print-config"], { cwd: app, encoding: "utf8" }),
  ).rules;
  assert.equal(rules["no-debugger"], "deny");
  const vendor = join(app, "node_modules", "fixture");
  mkdirSync(vendor);
  const dependency = "debugger; export const x = 1; export {};\n";
  writeFileSync(join(vendor, "index.ts"), dependency);
  run(app, "pnpm", "exec", "oxlint", "--fix");
  assert.equal(readFileSync(join(vendor, "index.ts"), "utf8"), dependency);
  writeFileSync(join(app, "src/debug.ts"), "debugger;\n");
  expectFailure(app, /no-debugger/, "exec", "oxlint");
  rmSync(join(app, "src/debug.ts"));
}

function testCleanCheckout() {
  run(app, "git", "init", "-q");
  apply(app, "gitignore");
  writeFileSync(
    join(app, "src/globals.test.ts"),
    'import { sep } from "node:path"; test("globals", () => expect(sep).toBeTruthy());',
  );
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
  for (const dir of ["dist", "build", "node_modules/example"]) {
    const target = join(checkout, "packages/nested", dir);
    mkdirSync(target, { recursive: true });
    writeFileSync(join(target, "ignored.test.js"), 'throw Error("unexpected discovery")');
  }
  const tsx = join(checkout, "src/example.test.tsx");
  writeFileSync(tsx, 'test("tsx", () => { throw Error("tsx-detected") });');
  expectFailure(checkout, /tsx-detected/, "exec", "vitest", "run");
  writeFileSync(join(checkout, "src/example.tsx"), "export const value = 1;");
  writeFileSync(tsx, 'import {value} from "@/example"; test("tsx", () => expect(value).toBe(1));');
  run(checkout, "pnpm", "exec", "vitest", "run", "--coverage");
  const summary = JSON.parse(
    readFileSync(join(checkout, "coverage/coverage-summary.json"), "utf8"),
  );
  assert.ok(
    Object.entries(summary).some(
      ([file, data]) => file.endsWith("example.tsx") && data.lines.covered > 0,
    ),
  );
}

function testSharedConfigs() {
  writeFileSync(
    join(app, "tsconfig.json"),
    JSON.stringify({
      extends: `${name}/tsconfig`,
      compilerOptions: { types: ["node", "vitest/globals"] },
    }),
  );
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
}

function testReactTemplate() {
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
  const original = JSON.parse(readFileSync(join(react, "package.json"), "utf8"));
  apply(react, "typescript,vite,vitest,oxc,mise,gitignore");
  const updated = JSON.parse(readFileSync(join(react, "package.json"), "utf8"));
  for (const [dep, version] of Object.entries(original.devDependencies))
    assert.equal(updated.devDependencies[dep], version);
  run(react, "pnpm", "build");
  run(react, "pnpm", "type-check");
  writeFileSync(
    join(react, "src/App.test.tsx"),
    'import {test,expect} from "vitest"; test("react", () => expect((<div />).type).toBe("div"));',
  );
  run(react, "pnpm", "exec", "vitest", "run");
  writeFileSync(join(react, "src/broken.ts"), 'export const mustFail: number = "broken";');
  expectFailure(react, /TS2322/, "type-check");
}

function testLegacyTypeScript() {
  const dir = join(root, "ts54");
  mkdirSync(join(dir, "src"), { recursive: true });
  writeFileSync(join(dir, "package.json"), '{"name":"ts54","type":"module"}');
  run(dir, "pnpm", "add", "-D", "--save-exact", "typescript@5.4.5");
  writeFileSync(join(dir, "src/value.ts"), "export const value = 42;");
  writeFileSync(join(dir, "src/index.ts"), 'export {value} from "@/value";');
  apply(dir, "typescript");
  assert.equal(
    JSON.parse(readFileSync(join(dir, "package.json"), "utf8")).devDependencies["@types/node"],
    "24.19.5",
  );
  run(dir, "pnpm", "type-check");
}

function testLegacyVitest() {
  const legacy = join(root, "legacy");
  mkdirSync(join(legacy, "src"), { recursive: true });
  writeFileSync(join(legacy, "package.json"), '{"name":"legacy","type":"module"}');
  run(legacy, "pnpm", "add", "-D", "--ignore-scripts", "--save-exact", "vitest@3.2.6");
  writeFileSync(
    join(legacy, "vite.config.ts"),
    'export default {resolve:{alias:{"~":process.cwd()+"/src"}}};',
  );
  writeFileSync(join(legacy, "src/value.ts"), "export const value=1;");
  writeFileSync(
    join(legacy, "src/value.test.ts"),
    'import {test,expect} from "vitest";import {value} from "~/value";test("legacy",()=>expect(value).toBe(1));',
  );
  run(legacy, "pnpm", "exec", "vitest", "run");
  execFileSync(process.execPath, [cli, "update", "-c", "typescript,vitest"], {
    cwd: legacy,
    stdio: "inherit",
    env: { ...process.env, PNPM_CONFIG_IGNORE_SCRIPTS: "true" },
  });
  const { devDependencies } = JSON.parse(readFileSync(join(legacy, "package.json"), "utf8"));
  assert.equal(devDependencies.vitest, "3.2.6");
  assert.equal(devDependencies["@vitest/coverage-v8"], "3.2.6");
  assert.equal(devDependencies.typescript, "6.0.3");
  // Vite の独自エイリアスは TypeScript 側にも利用者が設定する。
  const config = JSON.parse(readFileSync(join(legacy, "tsconfig.json"), "utf8"));
  config.compilerOptions.paths["~/*"] = ["./src/*"];
  writeFileSync(join(legacy, "tsconfig.json"), JSON.stringify(config));
  run(legacy, "pnpm", "type-check");
  run(legacy, "pnpm", "exec", "vitest", "run", "--coverage");
  run(legacy, "git", "init", "-q");
  mkdirSync(join(legacy, "dist"));
  writeFileSync(join(legacy, "dist/manifest.json"), "{}");
  writeFileSync(join(legacy, ".gitignore"), "dist/*\n!dist/manifest.json\n");
  apply(legacy, "gitignore");
  run(legacy, "git", "add", "dist/manifest.json");
}

// 同じ利用側プロジェクトで、コピーした設定の再構築から継承への切り替えまでを確認する。
function testConsumerLifecycle() {
  testGeneratedConfigs();
  testCleanCheckout();
  testSharedConfigs();
}

try {
  setupConsumer(packPackage());
  testPackageExports();
  testCliInit();
  testGeneratedFormatting("biome");
  testGeneratedFormatting("oxc");
  testConsumerLifecycle();
  testReactTemplate();
  testLegacyTypeScript();
  testLegacyVitest();
} finally {
  rmSync(root, { recursive: true, force: true });
}
