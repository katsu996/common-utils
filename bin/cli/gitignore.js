const fs = require("node:fs");
const path = require("node:path");
const { globalOptions } = require("./utils/global-options");
const { packageRoot } = require("./config-files-data");

function updateGitignore(projectDir) {
  try {
    const file = path.join(projectDir, ".gitignore");
    const stat = fs.lstatSync(file, { throwIfNoEntry: false });
    if (stat && !stat.isFile()) throw new Error(".gitignore が通常ファイルではありません");
    const template = fs.readFileSync(path.join(packageRoot, ".gitignore.template"), "utf8");
    const content = stat ? fs.readFileSync(file, "utf8") : "";
    const existing = new Set(content.split(/\r?\n/));
    const added = template
      .split(/\r?\n/)
      .filter((line) => line && !line.startsWith("#") && !existing.has(line));
    const result = { success: true, added, wasExisting: !!stat };
    if (!added.length) return { ...result, skipped: true };
    // ディレクトリの除外は配下の否定パターンも無効にするため、競合を推測しない。
    if (/^!/m.test(content)) {
      return {
        ...result,
        added: [],
        skipped: true,
        warning: `否定パターンがあるため .gitignore への追記を保留しました。手動で確認してください: ${added.join(", ")}`,
      };
    }
    if (globalOptions.dryRun) return { ...result, dryRun: true };
    if (stat) {
      const separator = content && !content.endsWith("\n") ? "\n" : "";
      fs.appendFileSync(file, `${separator}${added.join("\n")}\n`);
    } else {
      fs.writeFileSync(file, template, { flag: "wx" });
    }
    return result;
  } catch (error) {
    return { success: false, error: error.message };
  }
}

module.exports = { updateGitignore };
