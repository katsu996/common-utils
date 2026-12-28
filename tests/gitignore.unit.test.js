import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { createTempDirectory } from "./temp-directory";

const require = createRequire(import.meta.url);
const { planConfigFiles } = require("../bin/cli/config-plan");
const { checkConfigFileStatus, applyConfigFile } = require("../bin/cli/config-files");

function updateGitignore(dir, { dryRun = false } = {}) {
  const plan = planConfigFiles(dir, ["gitignore"], undefined, dryRun);
  return applyConfigFile(plan.files[0], dir, plan);
}

describe("gitignore", () => {
  let dir, file;
  beforeEach(() => {
    dir = createTempDirectory();
    file = path.join(dir, ".gitignore");
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it.each(["node_modules", "node_modules\n"])(
    "改行の有無によらず不足分だけを一度追加する: %j",
    (content) => {
      fs.writeFileSync(file, content);
      expect(updateGitignore(dir)).toMatchObject({
        success: true,
        action: "append",
        added: expect.arrayContaining(["coverage"]),
      });
      expect(fs.readFileSync(file, "utf8")).toMatch(/^node_modules\n\.DS_Store/);
      expect(updateGitignore(dir)).toMatchObject({ success: true, added: [], action: "keep" });
    },
  );

  it.each(["dist/*\n!dist/manifest.json\n", "\uFEFF!dist/manifest.json\n"])(
    "否定パターンがある場合は競合する追記を保留する: %j",
    (original) => {
      fs.writeFileSync(file, original);
      expect(updateGitignore(dir)).toMatchObject({
        action: "keep",
        added: [],
        warning: expect.stringContaining("dist"),
      });
      expect(fs.readFileSync(file, "utf8")).toBe(original);
    },
  );

  it("dry-run では作成せず、通常実行ではテンプレートから作成する", () => {
    expect(updateGitignore(dir, { dryRun: true })).toMatchObject({ success: true, dryRun: true });
    expect(fs.existsSync(file)).toBe(false);
    expect(updateGitignore(dir)).toMatchObject({ success: true, action: "create" });
    expect(fs.readFileSync(file, "utf8")).toContain("node_modules");
    const missing = path.join(dir, "missing");
    expect(updateGitignore(missing, { dryRun: true })).toMatchObject({ dryRun: true });
    expect(() => updateGitignore(missing)).toThrow("ENOENT");
  });

  it.each([".gitignore", ".gitignore.template"])(
    "%s の読み込み失敗を未存在と混同しない",
    (name) => {
      if (name === ".gitignore") fs.writeFileSync(file, "# 設定ファイル\ntsconfig.json\n");
      const original = fs.readFileSync;
      vi.spyOn(fs, "readFileSync").mockImplementation((target, ...args) => {
        if (path.basename(target) === name) throw new Error("permission denied");
        return original(target, ...args);
      });
      const exists = name === ".gitignore";
      expect(checkConfigFileStatus(dir).find((entry) => entry.id === "gitignore").exists).toBe(
        exists,
      );
      expect(() => updateGitignore(dir)).toThrow("permission denied");
      expect(fs.existsSync(file)).toBe(exists);
    },
  );
});
