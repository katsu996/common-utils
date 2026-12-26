#!/usr/bin/env node
const fs = require("node:fs");
const path = require("node:path");
const { Command } = require("commander");
const { setupProcessHandlers, handleError } = require("./cli/utils/errors");
const { validateConfigIds } = require("./cli/config-files");
const { initCommand } = require("./cli/commands/init");
const { updateCommand } = require("./cli/commands/update");
const { showConfigList } = require("./cli/ui/display");
const packageJson = require("../package.json");

function createProgram(dependencies = {}) {
  const {
    fsModule = fs,
    programRef = new Command(),
    setupProcessHandlersFn = setupProcessHandlers,
    initCommandFn = initCommand,
    updateCommandFn = updateCommand,
    listCommandFn = showConfigList,
    processRef = process,
  } = dependencies;

  let options;
  setupProcessHandlersFn();
  programRef
    .name("katsu-config")
    .description("@katsu996/common-utils 設定ツール")
    .version(packageJson.version, "-V, --version", "バージョン番号を表示")
    .helpOption("-h, --help", "ヘルプを表示")
    .option("-c, --config <ids>", "設定ファイルIDをカンマ区切りで指定")
    .option("-n, --dry-run", "変更を実行せずプレビュー")
    .option("--skip-install", "依存関係のインストールをスキップ")
    .option("--overwrite", "update で選択した既存設定を上書き（.gitignore は追記のみ）")
    .hook("preAction", (thisCommand) => {
      const opts = thisCommand.optsWithGlobals();
      const configIds =
        opts.config !== undefined
          ? opts.config
              .split(",")
              .map((id) => id.trim())
              .filter(Boolean)
          : null;
      if (configIds?.length === 0) thisCommand.error("エラー: 設定ファイルIDを指定してください");
      const config = configIds && [...new Set(configIds)];
      if (config) validateConfigIds(config);
      options = {
        config,
        overwrite: !!opts.overwrite,
        dryRun: !!opts.dryRun,
        skipInstall: !!opts.skipInstall,
      };
    });

  programRef
    .command("init")
    .description("新規プロジェクトを作成（Vite + 設定ファイル）")
    .action(() => initCommandFn(options));
  programRef
    .command("update")
    .description("既存プロジェクトの設定ファイルを更新")
    .action(() => updateCommandFn(options));
  programRef
    .command("list")
    .description("利用可能な設定ファイル一覧を表示")
    .action(() => listCommandFn());
  programRef.action(async () => {
    const hasPackage = fsModule.existsSync(path.join(processRef.cwd(), "package.json"));
    await (hasPackage ? updateCommandFn : initCommandFn)(options);
  });

  return programRef;
}

async function runCli(dependencies = {}) {
  const { processRef = process, handleErrorFn = handleError, argv = process.argv } = dependencies;
  const cli = createProgram(dependencies);
  try {
    await cli.parseAsync(argv);
  } catch (error) {
    if (error?.code === "commander.missingMandatoryOptionValue") processRef.exit(1);
    else handleErrorFn(error);
  }
}

if (require.main === module) {
  void runCli();
}

module.exports = { createProgram, runCli };
