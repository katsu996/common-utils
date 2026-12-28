const { intro, log, outro } = require("@clack/prompts");
const { theme } = require("./theme");
const { CONFIG_FILES } = require("../config-files-data");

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
  const tense = files[0].dryRun ? "される" : "された";
  log.success(`${action}${tense}ファイル:`);
  for (const file of files) {
    const prefix = file.dryRun ? `${theme.warning("[DRY RUN]")} ` : "";
    console.log(`  ${prefix}${theme.success("✓")} ${file.file}`);
    if (file.dryRun && file.added?.length) log.info(`追加予定: ${file.added.join(", ")}`);
  }
}

function showResults(results, failed = false) {
  const successFiles = results.filter((r) => r.success && r.action !== "keep");
  for (const result of results.filter((r) => r.action === "keep")) {
    if (result.warning) log.warning(result.warning);
    else log.info(`既存設定を保持: ${result.file}`);
  }
  const updatedFiles = successFiles.filter(
    (r) => r.action === "overwrite" || r.action === "append",
  );
  const createdFiles = successFiles.filter((r) => r.action === "create");
  const failedFiles = results.filter((r) => !r.success);

  if (failed) {
    const applied = successFiles.filter((file) => !file.dryRun).map((file) => file.file);
    if (applied.length) log.warning(`適用済みの設定ファイル: ${applied.join(", ")}`);
  } else {
    if (updatedFiles.length > 0) showSuccessfulFiles(updatedFiles, "更新");
    if (updatedFiles.length > 0 && createdFiles.length > 0) console.log();
    if (createdFiles.length > 0) showSuccessfulFiles(createdFiles, "作成");
  }

  if (failedFiles.length > 0) {
    console.log();
    log.error("エラーが発生したファイル:");
    for (const r of failedFiles) {
      console.log(`  ${theme.error("✗")} ${r.file}: ${r.error}`);
    }
  }
}

/**
 * @param {import('../services/project').ProjectResult} result
 * @param {{projectDir?: string, projectName?: string, dryRun?: boolean, skipInstall?: boolean}} options
 */
function showProjectResults(result, options) {
  const { results, packageUpdate, error } = result;
  const { projectDir, projectName, dryRun, skipInstall } = options;
  if (projectDir) {
    log.info(dryRun ? "設定ファイルの適用プレビュー [DRY RUN]" : "設定ファイルの適用結果");
    log.info(`Viteプロジェクト: ${theme.path(projectDir)}`);
  }
  showResults(results, !!error);
  if (error) return;
  if (packageUpdate) {
    showPackageUpdate(packageUpdate);
    showAvailableCommands(packageUpdate.scripts);
  }
  if (dryRun) log.success(theme.warning("[DRY RUN] 実際には変更は行われませんでした"));
  else if (projectName) showCompletionMessage(projectName, skipInstall);
  outro(theme.success("設定が完了しました!"));
}

/** @param {Record<string, string> | undefined} scripts */
function showAvailableCommands(scripts) {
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

function showCompletionMessage(projectName, skipInstall) {
  console.log();
  log.success("Viteプロジェクトを作成しました");
  console.log(`  ${theme.command(`cd ${projectName}`)}`);
  if (skipInstall) {
    log.info("必要な依存関係を導入してから pnpm dev を実行してください");
  } else {
    console.log(`  ${theme.command("pnpm dev")}`);
  }
}

/** @param {import('../package').PackageUpdate} update */
function showPackageUpdate(update) {
  for (const warning of update.warnings) log.warning(warning);
  if (update.unsupported) {
    console.warn(
      "TypeScript 5.6 以上を確認できないため、プロジェクト参照用の type-check は追加しません",
    );
  }
  if (!update.changed) return;
  const changes = [];
  if (Object.keys(update.additions).length) changes.push("スクリプト");
  if (update.addType) changes.push("ESモジュール設定");
  const message = `package.jsonに${changes.join("と")}を追加`;
  if (update.dryRun) log.info(`[DRY RUN] ${message}します`);
  else log.success(`${message}しました`);
}

/** @param {import('../config-files').ConfigFileStatus} [status] */
function configLabel(file, status) {
  const verbs = { keep: "保持", create: "追加", overwrite: "更新", append: "追記" };
  const action = status ? `を${verbs[status.action]}` : "";
  const destination = status?.destination ?? file.destination;
  return `${file.name}設定${action}${file.name === destination ? "" : ` (${destination})`}`;
}

function showConfigList() {
  console.log(`\n${theme.title("利用可能な設定ファイル")}\n`);
  for (const file of CONFIG_FILES) {
    console.log(`${theme.highlight(file.id).padEnd(14)} ${configLabel(file)}`);
    console.log(`              ${theme.muted(`-> ${file.destination}`)}`);
    if (file.dependencies?.length > 0) {
      console.log(`              ${theme.warning(`依存関係: ${file.dependencies.join(", ")}`)}`);
    }
    console.log();
  }
}

module.exports = {
  configLabel,
  showIntro,
  showConfigFileStatus,
  showResults,
  showProjectResults,
  showPackageUpdate,
  showAvailableCommands,
  showCompletionMessage,
  showConfigList,
};
