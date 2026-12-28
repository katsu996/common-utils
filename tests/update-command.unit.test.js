import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { createTempDirectory } from "./temp-directory";

const require = createRequire(import.meta.url);
const { createUpdateCommand } = require("../bin/cli/commands/update");
const { createPrompts } = require("../bin/cli/ui/prompts");
const { log } = require("@clack/prompts");

describe("updateCommand", () => {
  let dir, project;
  beforeEach(() => {
    dir = createTempDirectory();
    fs.writeFileSync(path.join(dir, "package.json"), '{"name":"demo"}');
    project = {
      applyProject: vi.fn().mockResolvedValue({ results: [] }),
    };
    vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  function update(prompts = { getConfigFileSelection: async () => ["typescript", "gitignore"] }) {
    return createUpdateCommand({ prompts, project, processRef: { cwd: () => dir } });
  }

  it.each(["selectFn", "multiselectFn"])(
    "%s でのキャンセルを一度だけ通知し、変更しない",
    async (method) => {
      const cancelled = Symbol("cancel");
      const cancelFn = vi.fn();
      const prompts = createPrompts({
        selectFn: async () => (method === "selectFn" ? cancelled : "none"),
        multiselectFn: async () => cancelled,
        isCancelFn: (value) => value === cancelled,
        cancelFn,
      });
      await update(prompts)();
      expect(cancelFn).toHaveBeenCalledOnce();
      expect(project.applyProject).not.toHaveBeenCalled();
    },
  );

  it("画面で確認した状態をそのまま適用に使う", async () => {
    fs.writeFileSync(path.join(dir, "tsconfig.json"), "{}");
    const getConfigFileSelection = vi.fn().mockResolvedValue(["typescript"]);
    await update({ getConfigFileSelection })({ overwrite: true });
    const status = getConfigFileSelection.mock.calls[0][0];
    expect(status).toContainEqual(
      expect.objectContaining({ id: "typescript", action: "overwrite" }),
    );
    expect(project.applyProject).toHaveBeenCalledWith(
      dir,
      ["typescript"],
      { name: "demo" },
      { status, overwrite: true },
    );
  });

  it("選択中に追加された依存を最新の package.json から取得する", async () => {
    const pkg = { devDependencies: { typescript: "5.5.4" } };
    await update({
      async getConfigFileSelection() {
        fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify(pkg));
        return ["typescript"];
      },
    })();
    expect(project.applyProject.mock.calls[0][2]).toEqual(pkg);
  });

  it("dry-run では変更していないことを案内する", async () => {
    const info = vi.spyOn(log, "success").mockImplementation(() => {});
    await update()({ dryRun: true });
    expect(info).toHaveBeenCalledWith(expect.stringContaining("実際には変更は行われませんでした"));
  });

  it("package.json の書き込み失敗をエラーとして扱う", async () => {
    project.applyProject.mockResolvedValue({
      results: [],
      error: "package.json: write failed",
    });
    await expect(update()()).rejects.toThrow("package.json: write failed");
  });

  it("更新中の例外をCLIに伝える", async () => {
    project.applyProject.mockRejectedValue(new Error("install failed"));
    await expect(update()()).rejects.toThrow("install failed");
  });
});
