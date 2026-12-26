import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { createTempDirectory } from "./temp-directory";

const require = createRequire(import.meta.url);
const { updateGitignore } = require("../bin/cli/gitignore");
const { checkConfigFileStatus } = require("../bin/cli/config-files");
const { setGlobalOptions, resetGlobalOptions } = require("../bin/cli/utils/global-options");

describe("gitignore", () => {
  let dir, file;
  beforeEach(() => {
    dir = createTempDirectory();
    file = path.join(dir, ".gitignore");
  });
  afterEach(() => {
    resetGlobalOptions();
    vi.restoreAllMocks();
  });

  it.each(["node_modules", "node_modules\n"])(
    "改行の有無によらず不足分だけを一度追加する: %j",
    (content) => {
      fs.writeFileSync(file, content);
      expect(updateGitignore(dir)).toMatchObject({
        success: true,
        wasExisting: true,
        added: expect.arrayContaining(["coverage"]),
      });
      expect(fs.readFileSync(file, "utf8")).toMatch(/^node_modules\n\.DS_Store/);
      expect(updateGitignore(dir)).toMatchObject({ success: true, added: [], skipped: true });
    },
  );

  it("否定パターンがある場合は競合する追記を保留する", () => {
    const original = "dist/*\n!dist/manifest.json\n";
    fs.writeFileSync(file, original);
    expect(updateGitignore(dir)).toMatchObject({
      skipped: true,
      added: [],
      warning: expect.stringContaining("dist"),
    });
    expect(fs.readFileSync(file, "utf8")).toBe(original);
  });

  it("dry-run では作成せず、通常実行ではテンプレートから作成する", () => {
    setGlobalOptions({ dryRun: true });
    expect(updateGitignore(dir)).toMatchObject({ success: true, dryRun: true });
    expect(fs.existsSync(file)).toBe(false);
    resetGlobalOptions();
    expect(updateGitignore(dir)).toMatchObject({ success: true, wasExisting: false });
    expect(fs.readFileSync(file, "utf8")).toContain("node_modules");
    expect(updateGitignore(path.join(dir, "missing"))).toMatchObject({ success: false });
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
      expect(updateGitignore(dir)).toMatchObject({ success: false, error: "permission denied" });
      expect(fs.existsSync(file)).toBe(exists);
    },
  );
});
