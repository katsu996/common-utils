import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { setGlobalOptions } = require("../bin/cli/utils/global-options");
const display = require("../bin/cli/ui/display");
const { log } = require("@clack/prompts");

describe("display", () => {
  let logSpy;

  beforeEach(() => {
    setGlobalOptions({ dryRun: false, skipInstall: false, config: null });
    logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    setGlobalOptions({ dryRun: false, skipInstall: false, config: null });
    vi.restoreAllMocks();
  });

  it("設定ファイルの存在状態を表示する", () => {
    display.showConfigFileStatus([
      { id: "typescript", destination: "tsconfig.json", exists: true },
      { id: "vite", destination: "vite.config.ts", exists: false },
    ]);

    expect(logSpy).toHaveBeenCalled();
  });

  it("更新・作成・失敗の結果を区分して表示する", () => {
    display.showResults([
      { success: true, file: "existing.json", wasExisting: true },
      { success: true, file: "new.json", wasExisting: false },
      { success: false, file: "failed.json", error: "write failed" },
    ]);

    expect(logSpy.mock.calls.flat().join("\n")).toMatch(
      /existing\.json[\s\S]*new\.json[\s\S]*failed\.json: write failed/,
    );
  });

  it("保持した設定は作成・更新の一覧に含めない", () => {
    const info = vi.spyOn(log, "info").mockImplementation(() => {});
    display.showResults([
      { success: true, skipped: true, file: "tsconfig.json", wasExisting: true },
    ]);
    expect(info).toHaveBeenCalledWith("既存設定を保持: tsconfig.json");
    expect(logSpy).not.toHaveBeenCalled();
  });

  it("保留の理由と追記予定のパターンを表示する", () => {
    const info = vi.spyOn(log, "info").mockImplementation(() => {});
    const warning = vi.spyOn(log, "warning").mockImplementation(() => {});
    display.showResults([
      { success: true, skipped: true, warning: "保留" },
      { success: true, file: ".gitignore", dryRun: true, added: ["dist", "coverage"] },
    ]);
    expect(warning).toHaveBeenCalledWith("保留");
    expect(info).toHaveBeenCalledWith("追加予定: dist, coverage");
  });

  it("インストールを省略した場合は開発開始前の依存導入を案内する", () => {
    setGlobalOptions({ skipInstall: true });
    const info = vi.spyOn(log, "info").mockImplementation(() => {});
    display.showCompletionMessage("demo");
    expect(info).toHaveBeenCalledWith(expect.stringContaining("依存関係を導入してから"));
    expect(logSpy.mock.calls.flat().join("\n")).not.toContain("pnpm dev");
  });

  it("dry-run の結果とプロジェクト結果を表示する", () => {
    setGlobalOptions({ dryRun: true });
    display.showResults([
      { success: true, file: "preview.json", wasExisting: false, dryRun: true },
    ]);
    display.showProjectResults(
      "/workspace/demo",
      [
        {
          success: true,
          file: "preview.json",
          wasExisting: false,
          dryRun: true,
        },
      ],
      { success: true, scripts: { test: "vitest" } },
    );

    expect(logSpy.mock.calls.flat().join("\n")).toMatch(/\[DRY RUN\].*preview\.json/);
  });

  it("利用可能なコマンドと完了メッセージを表示する", () => {
    display.showAvailableCommands({
      scripts: { test: "vitest", custom: "node custom.js" },
    });
    display.showAvailableCommands({ scripts: {} });
    display.showCompletionMessage("sample-app");
    expect(logSpy.mock.calls.flat().join("\n")).toContain("cd sample-app");
  });

  it("設定ファイル一覧を表示する", () => {
    display.showConfigList();

    expect(logSpy).toHaveBeenCalled();
  });
});
