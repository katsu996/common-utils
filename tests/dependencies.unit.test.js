import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { createTempDirectory } from "./temp-directory";

const require = createRequire(import.meta.url);
const { collectDependencies } = require("../bin/cli/dependencies");
const { devDependencies: versions } = require("../package.json");

describe("dependencies", () => {
  it("選択順に固定バージョンを重複なく収集する", () => {
    expect(collectDependencies(["typescript", "vitest", "typescript", "oxc", "mise"])).toEqual([
      `typescript@${versions.typescript}`,
      `@types/node@${versions["@types/node"]}`,
      `vitest@${versions.vitest}`,
      `@vitest/coverage-v8@${versions["@vitest/coverage-v8"]}`,
      `oxlint@${versions.oxlint}`,
      `oxfmt@${versions.oxfmt}`,
    ]);
  });

  it("既存の依存バージョンをすべての宣言欄で保持する", () => {
    const pkg = {
      dependencies: { typescript: "^5" },
      devDependencies: { "@types/node": "22" },
      optionalDependencies: { vite: "8" },
      peerDependencies: { vitest: "3.2.6" },
    };
    expect(collectDependencies(["typescript", "vite", "vitest"], pkg)).toEqual([
      "@vitest/coverage-v8@3.2.6",
    ]);
  });

  it("Vitest の解決済みバージョンを使い、不一致や未解決の組合せを拒否する", () => {
    const projectDir = createTempDirectory();
    const collect = (devDependencies) =>
      collectDependencies(["vitest"], { devDependencies }, projectDir);
    expect(() => collect({ vitest: "^3" })).toThrow("pnpm install");
    const dir = path.join(projectDir, "node_modules/vitest");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, "package.json"), '{"version":"invalid"}');
    expect(() => collect({ vitest: "^3" })).toThrow("pnpm install");
    fs.writeFileSync(path.join(dir, "package.json"), '{"version":"3.2.6"}');
    expect(collect({ vitest: "^3" })).toEqual(["@vitest/coverage-v8@3.2.6"]);
    expect(collect({ "@vitest/coverage-v8": "4.1.12" })).toEqual(["vitest@4.1.12"]);
    expect(() => collect({ vitest: "^3", "@vitest/coverage-v8": "4.1.12" })).toThrow("揃えて");
    expect(collect({ vitest: "^3", "@vitest/coverage-v8": "3.2.6" })).toEqual([]);
  });
});
