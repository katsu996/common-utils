import { beforeEach, describe, expect, it, vi } from "vitest";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createErrorHandlers } = require("../bin/cli/utils/errors");

describe("error handlers", () => {
  let handlers;
  let dependencies;

  beforeEach(() => {
    dependencies = {
      cancelFn: vi.fn(),
      themeModule: {
        warning: vi.fn((text) => `warning:${text}`),
        error: vi.fn((text) => `error:${text}`),
      },
      processRef: { on: vi.fn(), exit: vi.fn() },
      consoleRef: { error: vi.fn() },
    };
    handlers = createErrorHandlers(dependencies);
  });

  it("キャンセル例外をキャンセル表示と正常終了に変換する", () => {
    handlers.handleError({ name: "CancelError", message: "cancelled" });

    expect(dependencies.cancelFn).toHaveBeenCalledWith("warning:設定をキャンセルしました");
    expect(dependencies.processRef.exit).toHaveBeenCalledWith(0);
    expect(dependencies.consoleRef.error).not.toHaveBeenCalled();
  });

  it.each([
    [new Error("boom"), "boom"],
    [new Error(""), ""],
    ["failure", "failure"],
    [{ message: "rejected" }, "rejected"],
    [null, "Unknown error"],
    [undefined, "Unknown error"],
  ])("例外と拒否理由をエラー表示と異常終了に変換する: %j", (error, message) => {
    handlers.handleError(error);

    expect(dependencies.consoleRef.error).toHaveBeenCalledWith(
      `\nerror:予期しないエラー: ${message}`,
    );
    expect(dependencies.processRef.exit).toHaveBeenCalledWith(1);
  });

  it("SIGINT・未処理例外・未処理 Promise 拒否のハンドラを登録する", () => {
    handlers.setupProcessHandlers();

    const registrations = Object.fromEntries(
      dependencies.processRef.on.mock.calls.map(([event, handler]) => [event, handler]),
    );
    expect(Object.keys(registrations)).toEqual([
      "SIGINT",
      "uncaughtException",
      "unhandledRejection",
    ]);

    registrations.SIGINT();
    expect(dependencies.cancelFn).toHaveBeenCalledWith("warning:設定をキャンセルしました");
    expect(dependencies.processRef.exit).toHaveBeenCalledWith(0);

    registrations.uncaughtException(new Error("uncaught"));
    expect(dependencies.processRef.exit).toHaveBeenCalledWith(1);

    registrations.unhandledRejection({ message: "rejected" });
    expect(dependencies.processRef.exit).toHaveBeenCalledWith(1);
  });
});
