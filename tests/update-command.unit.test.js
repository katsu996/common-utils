import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createUpdateCommand } = require("../bin/cli/commands/update");

function createDependencies(overrides = {}) {
  return {
    outroFn: vi.fn(),
    isCancelFn: vi.fn().mockReturnValue(false),
    cancelFn: vi.fn(),
    logRef: { success: vi.fn() },
    themeModule: {
      success: vi.fn((message) => message),
      warning: vi.fn((message) => message),
    },
    showIntroFn: vi.fn(),
    showConfigFileStatusFn: vi.fn(),
    showResultsFn: vi.fn(),
    showAvailableCommandsFn: vi.fn(),
    getExistingProjectConfigSelectionFn: vi.fn().mockResolvedValue(["typescript", "gitignore"]),
    installDependenciesFn: vi.fn().mockResolvedValue(undefined),
    readPackageJsonFn: vi.fn().mockReturnValue({}),
    checkConfigFileStatusFn: vi.fn().mockReturnValue([{ id: "typescript", exists: false }]),
    applyConfigFilesFn: vi
      .fn()
      .mockReturnValue([{ success: true, file: "tsconfig.json", wasExisting: false }]),
    updateGitignoreFn: vi.fn().mockReturnValue({ success: true }),
    collectDependenciesFn: vi.fn().mockReturnValue(["typescript", "@types/node"]),
    updatePackageJsonExistingFn: vi.fn().mockReturnValue({
      success: true,
      scripts: { "type-check": "tsc --noEmit" },
    }),
    globalOptionsRef: { dryRun: false },
    handleErrorFn: vi.fn(),
    processRef: { cwd: () => "/workspace" },
    consoleRef: { log: vi.fn() },
    ...overrides,
  };
}

describe("updateCommand", () => {
  let dependencies;

  beforeEach(() => {
    dependencies = createDependencies();
  });

  it("キャンセルされた選択では設定を変更しない", async () => {
    const cancellation = Symbol("cancelled");
    dependencies.getExistingProjectConfigSelectionFn.mockResolvedValue(cancellation);
    dependencies.isCancelFn.mockImplementation((value) => value === cancellation);

    await createUpdateCommand(dependencies)();

    expect(dependencies.cancelFn).toHaveBeenCalledWith("設定をキャンセルしました");
    expect(dependencies.applyConfigFilesFn).not.toHaveBeenCalled();
    expect(dependencies.outroFn).not.toHaveBeenCalled();
  });

  it("選択ヘルパーが null を返した場合は更新もエラー処理もしない", async () => {
    dependencies.getExistingProjectConfigSelectionFn.mockResolvedValue(null);

    await createUpdateCommand(dependencies)();

    expect(dependencies.cancelFn).toHaveBeenCalledWith("設定をキャンセルしました");
    expect(dependencies.applyConfigFilesFn).not.toHaveBeenCalled();
    expect(dependencies.updateGitignoreFn).not.toHaveBeenCalled();
    expect(dependencies.handleErrorFn).not.toHaveBeenCalled();
    expect(dependencies.outroFn).not.toHaveBeenCalled();
  });

  it("新規設定と gitignore を適用し、必要な依存関係を導入する", async () => {
    await createUpdateCommand(dependencies)();

    expect(dependencies.applyConfigFilesFn).toHaveBeenCalledWith(
      "/workspace",
      ["typescript"],
      new Set(),
    );
    expect(dependencies.updateGitignoreFn).toHaveBeenCalledWith("/workspace");
    expect(dependencies.collectDependenciesFn).toHaveBeenCalledWith(["typescript"], {});
    expect(dependencies.installDependenciesFn).toHaveBeenCalledWith("/workspace", [
      "typescript",
      "@types/node",
    ]);
    expect(dependencies.updatePackageJsonExistingFn).toHaveBeenCalledWith(["typescript"]);
    expect(dependencies.showAvailableCommandsFn).toHaveBeenCalledOnce();
    expect(dependencies.showResultsFn).toHaveBeenCalledWith([
      { success: true, file: "tsconfig.json", wasExisting: false },
      { success: true, file: ".gitignore", wasExisting: false },
    ]);
    expect(dependencies.outroFn).toHaveBeenCalledWith("設定が完了しました!");
  });

  it("既存と新規の両方で不足する依存関係とスクリプトを補う", async () => {
    dependencies.getExistingProjectConfigSelectionFn.mockResolvedValue(["typescript", "vitest"]);
    dependencies.checkConfigFileStatusFn.mockReturnValue([
      { id: "typescript", exists: true },
      { id: "vitest", exists: false },
    ]);
    await createUpdateCommand(dependencies)();

    expect(dependencies.collectDependenciesFn).toHaveBeenCalledWith(["typescript", "vitest"], {});
    expect(dependencies.updatePackageJsonExistingFn).toHaveBeenCalledWith(["typescript", "vitest"]);
    expect(dependencies.updateGitignoreFn).not.toHaveBeenCalled();
  });

  it("依存関係が揃っていればスクリプトだけを補う", async () => {
    dependencies.collectDependenciesFn.mockReturnValue([]);
    dependencies.getExistingProjectConfigSelectionFn.mockResolvedValue(["typescript"]);
    dependencies.checkConfigFileStatusFn.mockReturnValue([{ id: "typescript", exists: true }]);

    await createUpdateCommand(dependencies)();

    expect(dependencies.installDependenciesFn).not.toHaveBeenCalled();
    expect(dependencies.updatePackageJsonExistingFn).toHaveBeenCalledWith(["typescript"]);
    expect(dependencies.applyConfigFilesFn).toHaveBeenCalledWith(
      "/workspace",
      ["typescript"],
      new Set(["typescript"]),
    );
  });

  it("gitignore 更新の失敗を結果として表示する", async () => {
    dependencies.getExistingProjectConfigSelectionFn.mockResolvedValue(["gitignore"]);
    dependencies.applyConfigFilesFn.mockReturnValue([]);
    dependencies.updateGitignoreFn.mockReturnValue({
      success: false,
      error: "write failed",
    });

    await createUpdateCommand(dependencies)();

    expect(dependencies.showResultsFn).toHaveBeenCalledWith([
      {
        success: false,
        file: ".gitignore",
        error: "write failed",
        wasExisting: false,
      },
    ]);
    expect(dependencies.processRef.exitCode).toBe(1);
  });

  it("dry-run では注意メッセージを表示する", async () => {
    dependencies.globalOptionsRef.dryRun = true;

    await createUpdateCommand(dependencies)();

    expect(dependencies.consoleRef.log).toHaveBeenCalledOnce();
    expect(dependencies.logRef.success).toHaveBeenCalledWith(
      "[DRY RUN] 実際には変更は行われませんでした",
    );
  });

  it("package.json の書き込み失敗をエラーとして扱う", async () => {
    dependencies.updatePackageJsonExistingFn.mockReturnValue({
      success: false,
      error: "write failed",
    });
    await createUpdateCommand(dependencies)();
    expect(dependencies.handleErrorFn).toHaveBeenCalledWith(
      expect.objectContaining({ message: "package.json: write failed" }),
    );
    expect(dependencies.outroFn).not.toHaveBeenCalled();
  });

  it("更新中の例外を handleError に委譲する", async () => {
    const error = new Error("status failed");
    dependencies.checkConfigFileStatusFn.mockImplementation(() => {
      throw error;
    });

    await createUpdateCommand(dependencies)();

    expect(dependencies.handleErrorFn).toHaveBeenCalledWith(error);
  });
});
