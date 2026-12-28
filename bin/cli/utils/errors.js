const { cancel } = require("@clack/prompts");
const { theme } = require("../ui/theme");

function createErrorHandlers(dependencies = {}) {
  const {
    cancelFn = cancel,
    themeModule = theme,
    processRef = process,
    consoleRef = console,
  } = dependencies;

  function handleError(error) {
    const source = error && typeof error === "object" ? error : {};
    const message =
      error instanceof Error || (typeof source.message === "string" && source.message)
        ? source.message
        : String(error ?? "Unknown error");

    if (source.name === "CancelError" || message === "cancel") {
      cancelFn(themeModule.warning("設定をキャンセルしました"));
      processRef.exit(0);
      return;
    }
    consoleRef.error(`\n${themeModule.error("予期しないエラー:")} ${message}`);
    processRef.exit(1);
  }

  function setupProcessHandlers() {
    processRef.on("SIGINT", () => {
      cancelFn(themeModule.warning("設定をキャンセルしました"));
      processRef.exit(0);
    });
    processRef.on("uncaughtException", handleError);
    processRef.on("unhandledRejection", handleError);
  }

  return { handleError, setupProcessHandlers };
}

const errorHandlers = createErrorHandlers();

module.exports = { createErrorHandlers, ...errorHandlers };
