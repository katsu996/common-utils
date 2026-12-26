import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createInitCommand } = require("../bin/cli/commands/init");
const { setGlobalOptions, resetGlobalOptions } = require("../bin/cli/utils/global-options");

describe("initCommand", () => {
  let prompts, project, display, processRef, handleErrorFn, outroFn, init;
  beforeEach(() => {
    prompts = {
      getProjectNameInput: vi.fn().mockResolvedValue("sample-app"),
      getConfigFileSelection: vi.fn().mockResolvedValue(["typescript"]),
    };
    project = {
      createViteProject: vi.fn().mockResolvedValue({ name: "demo" }),
      applyProject: vi
        .fn()
        .mockResolvedValue({ results: [], packageUpdateResult: { success: true } }),
    };
    display = { showIntro: vi.fn(), showProjectResults: vi.fn(), showCompletionMessage: vi.fn() };
    processRef = { cwd: () => "/workspace" };
    handleErrorFn = vi.fn();
    outroFn = vi.fn();
    init = createInitCommand({ prompts, project, display, processRef, handleErrorFn, outroFn });
  });
  afterEach(resetGlobalOptions);

  it.each(["getProjectNameInput", "getConfigFileSelection"])(
    "%s をキャンセルした場合は作成しない",
    async (method) => {
      prompts[method].mockResolvedValue(null);
      await init();
      if (method === "getProjectNameInput")
        expect(prompts.getConfigFileSelection).not.toHaveBeenCalled();
      expect(project.createViteProject).not.toHaveBeenCalled();
      expect(project.applyProject).not.toHaveBeenCalled();
    },
  );

  it.each([true, false])(
    "テンプレートの情報を渡して初期化し、通常実行だけ開始方法を表示する: dryRun=%s",
    async (dryRun) => {
      setGlobalOptions({ dryRun });
      expect(await init()).toBe(true);
      expect(project.applyProject).toHaveBeenCalledWith(
        path.join("/workspace", "sample-app"),
        ["typescript"],
        { name: "demo" },
      );
      expect(display.showProjectResults).toHaveBeenCalledOnce();
      expect(display.showCompletionMessage).toHaveBeenCalledTimes(dryRun ? 0 : 1);
      expect(outroFn).toHaveBeenCalledWith(expect.stringContaining("設定が完了しました!"));
    },
  );

  it("設定失敗を表示して終了コードを設定する", async () => {
    project.applyProject.mockResolvedValue({
      results: [{ success: false, file: ".gitignore", error: "write failed" }],
    });
    expect(await init()).toBe(false);
    expect(processRef.exitCode).toBe(1);
    expect(display.showProjectResults).toHaveBeenCalledOnce();
    expect(display.showCompletionMessage).not.toHaveBeenCalled();
    expect(outroFn).toHaveBeenCalledWith(expect.stringContaining("一部の設定処理に失敗"));
  });

  it("package.json の失敗をエラーとして扱う", async () => {
    project.applyProject.mockResolvedValue({
      results: [],
      packageUpdateResult: { success: false, error: "write failed" },
    });
    await init();
    expect(handleErrorFn).toHaveBeenCalledWith(
      expect.objectContaining({ message: "package.json: write failed" }),
    );
    expect(display.showCompletionMessage).not.toHaveBeenCalled();
  });

  it("初期化中の例外を handleError に委譲する", async () => {
    const error = new Error("create failed");
    project.createViteProject.mockRejectedValue(error);
    await init();
    expect(handleErrorFn).toHaveBeenCalledWith(error);
  });
});
