import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { createTempDirectory } from "./temp-directory";

const require = createRequire(import.meta.url);
const { createUpdateCommand } = require("../bin/cli/commands/update");
const { createPrompts } = require("../bin/cli/ui/prompts");
const { setGlobalOptions, resetGlobalOptions } = require("../bin/cli/utils/global-options");
const { log } = require("@clack/prompts");

describe("updateCommand", () => {
  let dir, project, display, processRef, handleErrorFn, outroFn;
  beforeEach(() => {
    dir = createTempDirectory();
    fs.writeFileSync(path.join(dir, "package.json"), '{"name":"demo"}');
    project = {
      applyProject: vi
        .fn()
        .mockResolvedValue({ results: [], packageUpdateResult: { success: true } }),
    };
    display = {
      showIntro: vi.fn(),
      showConfigFileStatus: vi.fn(),
      showResults: vi.fn(),
      showAvailableCommands: vi.fn(),
    };
    processRef = { cwd: () => dir };
    handleErrorFn = vi.fn();
    outroFn = vi.fn();
  });

  function update(prompts = { getConfigFileSelection: async () => ["typescript", "gitignore"] }) {
    return createUpdateCommand({ prompts, project, display, processRef, handleErrorFn, outroFn })();
  }

  it.each(["selectFn", "multiselectFn"])(
    "%s でのキャンセルを一度だけ通知し、変更しない",
    async (method) => {
      const cancelled = Symbol("cancel");
      const cancelFn = vi.fn();
      const multiselectFn = vi.fn().mockResolvedValue(cancelled);
      const prompts = createPrompts({
        selectFn: async () => (method === "selectFn" ? cancelled : "none"),
        multiselectFn,
        isCancelFn: (value) => value === cancelled,
        cancelFn,
      });
      await update(prompts);
      expect(cancelFn).toHaveBeenCalledOnce();
      if (method === "selectFn") expect(multiselectFn).not.toHaveBeenCalled();
      expect(project.applyProject).not.toHaveBeenCalled();
      expect(handleErrorFn).not.toHaveBeenCalled();
      expect(outroFn).not.toHaveBeenCalled();
    },
  );

  it("既存設定と選択内容をプロジェクトに渡して結果を表示する", async () => {
    fs.writeFileSync(path.join(dir, "tsconfig.json"), "{}");
    await update();
    expect(project.applyProject).toHaveBeenCalledWith(
      dir,
      ["typescript", "gitignore"],
      { name: "demo" },
      new Set(["typescript"]),
    );
    expect(display.showAvailableCommands).toHaveBeenCalledOnce();
    expect(outroFn).toHaveBeenCalledWith(expect.stringContaining("設定が完了しました!"));
  });

  afterEach(() => {
    resetGlobalOptions();
    vi.restoreAllMocks();
  });

  it("dry-run では変更していないことを案内する", async () => {
    setGlobalOptions({ dryRun: true });
    const info = vi.spyOn(log, "success").mockImplementation(() => {});
    await update();
    expect(info).toHaveBeenCalledWith(expect.stringContaining("実際には変更は行われませんでした"));
  });

  it("gitignore 更新の失敗を結果として表示する", async () => {
    const results = [{ file: ".gitignore", success: false, error: "write failed" }];
    project.applyProject.mockResolvedValue({ results });
    await update();
    expect(display.showResults).toHaveBeenCalledWith(results);
    expect(processRef.exitCode).toBe(1);
    expect(display.showAvailableCommands).not.toHaveBeenCalled();
  });

  it("package.json の書き込み失敗をエラーとして扱う", async () => {
    project.applyProject.mockResolvedValue({
      results: [],
      packageUpdateResult: { success: false, error: "write failed" },
    });
    await update();
    expect(handleErrorFn).toHaveBeenCalledWith(
      expect.objectContaining({ message: "package.json: write failed" }),
    );
    expect(outroFn).not.toHaveBeenCalled();
  });

  it("更新中の例外を handleError に委譲する", async () => {
    const error = new Error("install failed");
    project.applyProject.mockRejectedValue(error);
    await update();
    expect(handleErrorFn).toHaveBeenCalledWith(error);
  });
});
