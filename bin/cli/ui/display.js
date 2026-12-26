const { intro, log } = require("@clack/prompts");
const { theme } = require("./theme");
const { CONFIG_FILES } = require("../config-files-data");
const { globalOptions } = require("../utils/global-options");

function showIntro() {
  intro(theme.title("@katsu996/common-utils 設定ツール"));
}

function showConfigFileStatus(fileStatus) {
  log.info("現在の設定ファイル状況:");
  for (const file of fileStatus) {
    const status = file.exists ? theme.success("✓ 存在") : theme.muted("✗ 未存在");
    console.log(`  ${status} ${file.destination}`);
  }
}

function showSuccessfulFiles(files, action) {
  const tense = globalOptions.dryRun ? "される" : "された";
  log.success(`${action}${tense}ファイル:`);
  for (const file of files) {
    const prefix = file.dryRun ? `${theme.warning("[DRY RUN]")} ` : "";
    console.log(`  ${prefix}${theme.success("✓")} ${file.file}`);
    if (file.dryRun && file.added?.length) log.info(`追加予定: ${file.added.join(", ")}`);
  }
}

function showResults(results) {
  const successFiles = results.filter((r) => r.success && !r.skipped);
  for (const result of results.filter((r) => r.skipped)) {
    if (result.warning) log.warning(result.warning);
    else log.info(`既存設定を保持: ${result.file}`);
  }
  const updatedFiles = successFiles.filter((r) => r.wasExisting);
  const createdFiles = successFiles.filter((r) => !r.wasExisting);
  const failedFiles = results.filter((r) => !r.success);

  if (updatedFiles.length > 0) showSuccessfulFiles(updatedFiles, "更新");
  if (updatedFiles.length > 0 && createdFiles.length > 0) console.log();
  if (createdFiles.length > 0) showSuccessfulFiles(createdFiles, "作成");

  if (failedFiles.length > 0) {
    console.log();
    log.error("エラーが発生したファイル:");
    for (const r of failedFiles) {
      console.log(`  ${theme.error("✗")} ${r.file}: ${r.error}`);
    }
  }
}

function showProjectResults(projectDir, results, packageUpdateResult) {
  log.info(
    globalOptions.dryRun ? "設定ファイルの適用プレビュー [DRY RUN]" : "設定ファイルの適用結果",
  );
  console.log();
  log.info(`Viteプロジェクト: ${theme.path(projectDir)}`);
  console.log();

  showResults(results);

  if (packageUpdateResult?.success && packageUpdateResult?.scripts) {
    showAvailableCommands(packageUpdateResult);
  }
}

function showAvailableCommands(packageUpdateResult) {
  const scripts = packageUpdateResult.scripts;
  if (!scripts || Object.keys(scripts).length === 0) return;

  console.log();
  log.info("利用可能なコマンド:");

  const descriptions = {
    "type-check": "TypeScript型チェック",
    lint: "lintを実行",
    "lint:fix": "lint問題を自動修正",
    check: "総合チェック",
    "check:fix": "check問題を自動修正",
    format: "コードフォーマット",
    "format:check": "フォーマット確認",
    test: "テスト実行",
    "test:watch": "テスト監視モード",
    "test:coverage": "テストカバレッジ",
  };

  for (const name of Object.keys(scripts)) {
    const desc = descriptions[name] || "カスタムスクリプト";
    console.log(`  ${theme.command(`pnpm ${name}`).padEnd(22)} ${theme.muted(desc)}`);
  }
  console.log();
}

function showCompletionMessage(projectName) {
  console.log();
  log.success("Viteプロジェクトを作成しました");
  console.log(`  ${theme.command(`cd ${projectName}`)}`);
  if (globalOptions.skipInstall) {
    log.info("必要な依存関係を導入してから pnpm dev を実行してください");
  } else {
    console.log(`  ${theme.command("pnpm dev")}`);
  }
}

function showConfigList() {
  console.log(`\n${theme.title("利用可能な設定ファイル")}\n`);
  for (const file of CONFIG_FILES) {
    console.log(`${theme.highlight(file.id).padEnd(14)} ${file.label}`);
    console.log(`              ${theme.muted(`-> ${file.destination}`)}`);
    if (file.dependencies?.length > 0) {
      console.log(`              ${theme.warning(`依存関係: ${file.dependencies.join(", ")}`)}`);
    }
    console.log();
  }
}

module.exports = {
  showIntro,
  showConfigFileStatus,
  showResults,
  showProjectResults,
  showAvailableCommands,
  showCompletionMessage,
  showConfigList,
};
