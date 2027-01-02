import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { createTempDirectory, installMockDependency } from "./temp-directory";

const require = createRequire(import.meta.url);
const { planDependencies } = require("../bin/cli/dependencies");
const collectDependencies = (...args) => planDependencies(...args).missing;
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

  it.each(["5.4.5", "5.5.4", "^5"])(
    "古い TypeScript %s には Node 24 互換の型を導入する",
    (typescript) => {
      expect(
        collectDependencies(
          ["typescript"],
          { devDependencies: { typescript } },
          createTempDirectory(),
        ),
      ).toEqual(["@types/node@24.19.5"]);
    },
  );

  it("既存の依存バージョンをすべての宣言欄で保持する", () => {
    const pkg = {
      dependencies: { typescript: "^5" },
      devDependencies: { "@types/node": "22" },
      optionalDependencies: { vite: "8" },
      peerDependencies: { vitest: "3.2.6" },
    };
    expect(
      collectDependencies(["typescript", "vite", "vitest"], pkg, createTempDirectory()),
    ).toEqual(["@vitest/coverage-v8@3.2.6"]);
  });

  it("Vitest 3 で新規の TypeScript のみ互換版を選び、既存の 7 は維持して警告する", () => {
    const dir = createTempDirectory();
    const warn = vi.fn();
    const devDependencies = { vitest: "3.2.6" };
    expect(collectDependencies(["typescript"], { devDependencies }, dir, { warn })).toContain(
      "typescript@6.0.3",
    );
    expect(
      collectDependencies(["typescript"], { devDependencies: { vitest: "^3.2.6" } }, dir),
    ).toContain("typescript@6.0.3");
    expect(warn).not.toHaveBeenCalled();
    devDependencies.typescript = "7.0.2";
    expect(collectDependencies(["typescript"], { devDependencies }, dir, { warn })).toEqual([
      `@types/node@${versions["@types/node"]}`,
    ]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("containSubset"));
  });

  it.each([
    ["^3 || ^4", "3.2.6"],
    ["3.2.6", "^3 || ^4"],
  ])("導入省略時も範囲より確定版を優先する: %s / %s", (vitest, provider) => {
    const warn = vi.fn();
    const devDependencies = { vitest, "@vitest/coverage-v8": provider, typescript: "7.0.2" };
    collectDependencies(["vitest"], { devDependencies }, createTempDirectory(), {
      skipInstall: true,
      warn,
    });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("containSubset"));
  });

  it.each(["catalog:", "catalog:legacy"])("%s は導入済みの実体で互換版を決定する", (vitest) => {
    const dir = createTempDirectory();
    const pkg = { devDependencies: { vitest } };
    expect(() => collectDependencies(["typescript"], pkg, dir)).toThrow("pnpm install");
    installMockDependency(dir, "vitest", "3.2.6");
    expect(collectDependencies(["typescript"], pkg, dir)).toContain("typescript@6.0.3");
    expect(collectDependencies(["vitest"], pkg, dir)).toEqual(["@vitest/coverage-v8@3.2.6"]);
  });

  it("TypeScript 単独でも Vitest の宣言と異なる実体から互換版を選ばない", () => {
    const dir = createTempDirectory();
    installMockDependency(dir, "vitest", "3.2.6");
    const pkg = { devDependencies: { vitest: "4.1.12" } };
    expect(() => collectDependencies(["typescript"], pkg, dir)).toThrow(/vitest.*pnpm install/);
  });

  it.each([
    ["4.1.12", "3.2.6"],
    ["^3", "^4"],
    ["^3", "4.1.12"],
  ])("導入を省いても不一致の宣言を拒否する: %s / %s", (vitest, provider) => {
    const pkg = { devDependencies: { vitest, "@vitest/coverage-v8": provider } };
    expect(() =>
      collectDependencies(["vitest"], pkg, createTempDirectory(), { skipInstall: true }),
    ).toThrow("揃えて");
  });

  it.each([true, false])(
    "両方の実体が一致しても宣言より古ければ拒否する: skipInstall=%s",
    (skipInstall) => {
      const dir = createTempDirectory();
      const devDependencies = { vitest: "4.1.12", "@vitest/coverage-v8": "4.1.12" };
      for (const name of Object.keys(devDependencies)) installMockDependency(dir, name, "3.2.6");
      expect(() =>
        collectDependencies(["vitest"], { devDependencies }, dir, { skipInstall }),
      ).toThrow("pnpm install");
    },
  );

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
