import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const display = require("../bin/cli/ui/display");
const { log } = require("@clack/prompts");

describe("display", () => {
  let logSpy;

  beforeEach(() => {
    logSpy = vi.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("設定ファイルの存在状態を表示する", () => {
    display.showIntro();
    display.showConfigFileStatus([
      { id: "typescript", destination: "tsconfig.json", exists: true },
      { id: "vite", destination: "vite.config.ts", exists: false },
    ]);

    expect(logSpy).toHaveBeenCalled();
  });

  it("更新・作成・失敗の結果を区分して表示する", () => {
    display.showResults([
      { success: true, file: "existing.json", action: "overwrite" },
      { success: true, file: "new.json", action: "create" },
      { success: false, file: "failed.json", error: "write failed" },
    ]);

    expect(logSpy.mock.calls.flat().join("\n")).toMatch(
      /existing\.json[\s\S]*new\.json[\s\S]*failed\.json: write failed/,
    );
  });

  it("保持した設定は作成・更新の一覧に含めない", () => {
    const info = vi.spyOn(log, "info").mockImplementation(() => {});
    display.showResults([{ success: true, action: "keep", file: "tsconfig.json" }]);
    expect(info).toHaveBeenCalledWith("既存設定を保持: tsconfig.json");
    expect(logSpy).not.toHaveBeenCalled();
  });

  it("保留の理由と追記予定のパターンを表示する", () => {
    const info = vi.spyOn(log, "info").mockImplementation(() => {});
    const warning = vi.spyOn(log, "warning").mockImplementation(() => {});
    display.showResults([
      { success: true, action: "keep", warning: "保留" },
      {
        success: true,
        action: "append",
        file: ".gitignore",
        dryRun: true,
        added: ["dist", "coverage"],
      },
    ]);
    expect(warning).toHaveBeenCalledWith("保留");
    expect(info).toHaveBeenCalledWith("追加予定: dist, coverage");
  });

  it("インストールを省略した場合は開発開始前の依存導入を案内する", () => {
    const info = vi.spyOn(log, "info").mockImplementation(() => {});
    display.showCompletionMessage("demo", true);
    expect(info).toHaveBeenCalledWith(expect.stringContaining("依存関係を導入してから"));
    expect(logSpy.mock.calls.flat().join("\n")).not.toContain("pnpm dev");
  });

  it("dry-run の結果とプロジェクト結果を表示する", () => {
    display.showProjectResults(
      {
        results: [{ success: true, file: "preview.json", action: "create", dryRun: true }],
        packageUpdate: { scripts: { test: "vitest" }, warnings: [], changed: false },
      },
      { projectDir: "/workspace/demo", dryRun: true },
    );

    expect(logSpy.mock.calls.flat().join("\n")).toMatch(/\[DRY RUN\].*preview\.json/);
  });

  it.each([
    [true, {}, "ESモジュール設定"],
    [false, { test: "vitest" }, "スクリプト"],
    [true, { test: "vitest" }, "スクリプトとESモジュール設定"],
  ])("追加対象だけをプレビューする: %s / %j", (addType, additions, label) => {
    const info = vi.spyOn(log, "info").mockImplementation(() => {});
    display.showPackageUpdate({ addType, additions, changed: true, dryRun: true, warnings: [] });
    expect(info).toHaveBeenCalledExactlyOnceWith(`[DRY RUN] package.jsonに${label}を追加します`);
  });

  it("適用したスクリプトと保持したコマンドを区別して一度ずつ通知する", () => {
    const success = vi.spyOn(log, "success").mockImplementation(() => {});
    const warning = vi.spyOn(log, "warning").mockImplementation(() => {});
    display.showProjectResults(
      {
        results: [],
        packageUpdate: {
          changed: true,
          additions: { test: "vitest" },
          warnings: ["既存の lint を保持"],
        },
      },
      {},
    );
    expect(success).toHaveBeenCalledExactlyOnceWith("package.jsonにスクリプトを追加しました");
    expect(warning).toHaveBeenCalledExactlyOnceWith("既存の lint を保持");
  });

  it("プロジェクト参照に未対応の場合は変更がなくても一度だけ警告する", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    display.showPackageUpdate({
      changed: false,
      typeCheckWarning: "TypeScript 5.6 以上が必要です",
      warnings: [],
    });
    expect(warn).toHaveBeenCalledExactlyOnceWith(expect.stringContaining("TypeScript 5.6"));
  });

  it("利用可能なコマンドと完了メッセージを表示する", () => {
    display.showAvailableCommands({ test: "vitest", custom: "node custom.js" });
    display.showAvailableCommands({});
    display.showCompletionMessage("sample-app");
    expect(logSpy.mock.calls.flat().join("\n")).toContain("cd sample-app");
  });

  it("設定ファイル一覧を表示する", () => {
    display.showConfigList();

    expect(logSpy).toHaveBeenCalled();
  });
});
