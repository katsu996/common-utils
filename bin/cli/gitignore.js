const fs = require("node:fs");
const path = require("node:path");
const { log } = require("@clack/prompts");
const { globalOptions } = require("./utils/global-options");
const { CONFIG_FILES, packageRoot } = require("./config-files-data");

const sectionHeader = "# 設定ファイル";

function hasGitignoreSection(gitignorePath) {
  try {
    return fs.readFileSync(gitignorePath, "utf8").includes(sectionHeader);
  } catch {
    return false;
  }
}

function getExistingGitignorePatterns(gitignoreContent) {
  const existingPatterns = new Set();
  for (const line of gitignoreContent.split("\n")) {
    const trimmed = line.trim();
    if (trimmed && !trimmed.startsWith("#")) {
      existingPatterns.add(trimmed);
    }
  }
  return existingPatterns;
}

function addPatternsToGitignore(content, newPatterns) {
  const sectionIndex = content.indexOf(sectionHeader);
  const patternText = newPatterns.join("\n");
  if (sectionIndex === -1) {
    const separator = content && !content.endsWith("\n") ? "\n" : "";
    return `${content}${separator}\n${sectionHeader}\n${patternText}\n`;
  }

  const afterSection = content.substring(sectionIndex);
  const nextSectionMatch = afterSection.match(/\n# [^\n]/);
  const sectionEnd = nextSectionMatch ? sectionIndex + nextSectionMatch.index : content.length;
  const sectionContent = content.substring(sectionIndex, sectionEnd);
  const newline = sectionContent.endsWith("\n") ? "" : "\n";
  return `${content.substring(0, sectionEnd)}${newline}${patternText}\n${content.substring(sectionEnd)}`;
}

function getTemplateGitignore() {
  try {
    const templateGitignorePath = path.join(packageRoot, ".gitignore.template");
    if (fs.existsSync(templateGitignorePath)) {
      return fs.readFileSync(templateGitignorePath, "utf8");
    }
  } catch (error) {
    console.warn(`警告: .gitignoreテンプレートの読み込みに失敗しました: ${error.message}`);
  }
  return "";
}

function updateGitignore(projectDir, selectedConfigs) {
  try {
    const gitignorePath = path.join(projectDir, ".gitignore");
    const gitignoreExists = fs.existsSync(gitignorePath);
    const content = gitignoreExists
      ? fs.readFileSync(gitignorePath, "utf8")
      : getTemplateGitignore();
    const existingPatterns = getExistingGitignorePatterns(content);
    const newPatterns = selectedConfigs
      .filter((id) => id !== "gitignore")
      .map((id) => CONFIG_FILES.find((file) => file.id === id)?.destination)
      .filter((pattern) => pattern && !existingPatterns.has(pattern));

    if (gitignoreExists && newPatterns.length === 0) return { success: true, added: [] };

    if (globalOptions.dryRun) {
      log.info(
        newPatterns.length > 0
          ? `[DRY RUN] .gitignoreに設定ファイルを追加します: ${newPatterns.join(", ")}`
          : "[DRY RUN] .gitignoreテンプレートから新規作成します",
      );
      return { success: true, added: newPatterns, dryRun: true };
    }

    const updatedContent =
      newPatterns.length > 0 ? addPatternsToGitignore(content, newPatterns) : content;
    fs.writeFileSync(gitignorePath, updatedContent, "utf8");
    if (newPatterns.length > 0) {
      log.success(`.gitignoreに設定ファイルを追加しました: ${newPatterns.join(", ")}`);
    }
    return { success: true, added: newPatterns };
  } catch (error) {
    return { success: false, error: error.message };
  }
}

module.exports = { hasGitignoreSection, updateGitignore };
