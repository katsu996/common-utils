import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { createTempDirectory } from "./temp-directory";

const cli = path.resolve(import.meta.dirname, "../bin/config.js");

describe("katsu-config CLI", () => {
  let dir;
  const file = (name) => path.join(dir, name);
  const read = (name) => fs.readFileSync(file(name), "utf8");

  beforeEach(() => {
    dir = createTempDirectory();
    fs.writeFileSync(
      file("package.json"),
      JSON.stringify({ name: "test-project", version: "1.0.0" }),
    );
  });

  function run(...args) {
    const result = spawnSync(process.execPath, [cli, ...args], {
      cwd: dir,
      encoding: "utf8",
      timeout: 10000,
    });
    if (result.error) throw result.error;
    return result;
  }

  it("ヘルプに使用可能なオプションを表示する", () => {
    const { status, stdout } = run("--help");
    expect(status).toBe(0);
    for (const option of ["katsu-config", "--config", "--skip-install", "--dry-run"]) {
      expect(stdout).toContain(option);
    }
  });

  it("list ですべての設定 ID を表示する", () => {
    const { status, stdout } = run("list");
    expect(status).toBe(0);
    for (const id of ["typescript", "biome", "oxc", "mise", "vite", "vitest", "gitignore"]) {
      expect(stdout).toContain(id);
    }
  });

  it.each([
    ["typescript", ["tsconfig.json"]],
    ["typescript,biome", ["tsconfig.json", "biome.jsonc"]],
    ["typescript,vitest", ["tsconfig.json", "vitest.config.ts"]],
    ["typescript,typescript", ["tsconfig.json"]],
    ["typescript, biome", ["tsconfig.json", "biome.jsonc"]],
    ["typescript,,biome", ["tsconfig.json", "biome.jsonc"]],
    [
      "typescript,oxc,mise,vite,vitest,gitignore",
      [
        "tsconfig.json",
        "oxlint.json",
        "mise.toml",
        "vite.config.ts",
        "vitest.config.ts",
        ".gitignore",
      ],
    ],
  ])("自動更新では指定した設定だけを適用する: %s", (ids, files) => {
    const { status, stdout } = run("-c", ids, "--skip-install");
    expect(status).toBe(0);
    expect(stdout).toContain("依存関係のインストールをスキップしました");
    expect(fs.readdirSync(dir).sort()).toEqual(["package.json", ...files].sort());
  });

  it("既存設定を更新し、新規設定のスクリプトだけを追加する", () => {
    fs.writeFileSync(file("tsconfig.json"), "{}");
    const { status, stdout } = run("update", "-c", "typescript,vitest", "--skip-install");
    expect(status).toBe(0);
    expect(stdout).toMatch(
      /更新されたファイル:[\s\S]*tsconfig\.json[\s\S]*作成されたファイル:[\s\S]*vitest\.config\.ts/,
    );
    expect(read("tsconfig.json")).toBe(
      fs.readFileSync(path.resolve(import.meta.dirname, "../tsconfig.base.json"), "utf8"),
    );
    expect(fs.existsSync(file("vitest.config.ts"))).toBe(true);
    const pkg = JSON.parse(read("package.json"));
    expect(pkg.scripts.test).toBe("vitest");
    expect(pkg.scripts).not.toHaveProperty("type-check");
    expect(pkg).not.toHaveProperty("type");
  });

  it.each([
    [["-c", "invalid"], "無効な設定ファイルID: invalid"],
    [["-c"], "error"],
    [["-c", "oxc,biome"], "OXCとBiomeは同時に選択できません"],
  ])("不正な指定を拒否する: %j", (args, message) => {
    const { status, stderr } = run(...args);
    expect(status).toBe(1);
    expect(stderr).toContain(message);
    expect(fs.readdirSync(dir)).toEqual(["package.json"]);
  });

  it("dry-run では設定や package.json を書き換えない", () => {
    const before = read("package.json");
    const { status, stdout } = run("-c", "typescript,biome,gitignore", "--dry-run");
    expect(status).toBe(0);
    expect(stdout).toContain("[DRY RUN]");
    expect(fs.readdirSync(dir)).toEqual(["package.json"]);
    expect(read("package.json")).toBe(before);
  });

  it("gitignore 未選択時は既存の内容を保持する", () => {
    fs.writeFileSync(file(".gitignore"), "node_modules/\n");
    expect(run("-c", "typescript", "--skip-install").status).toBe(0);
    expect(read(".gitignore")).toBe("node_modules/\n");
  });

  it.each([undefined, "node_modules/\n", "node_modules/\n# 設定ファイル\ntsconfig.json\n"])(
    "gitignore 選択時は不足する設定だけを追加する: %j",
    (original) => {
      if (original) fs.writeFileSync(file(".gitignore"), original);
      expect(run("-c", "typescript,biome,vitest,gitignore", "--skip-install").status).toBe(0);
      const content = read(".gitignore");
      if (original) expect(content.startsWith(original)).toBe(true);
      const lines = content.split("\n");
      for (const pattern of [
        "# 設定ファイル",
        "tsconfig.json",
        "biome.jsonc",
        "vitest.config.ts",
      ]) {
        expect(lines.filter((line) => line === pattern)).toHaveLength(1);
      }
    },
  );
});
