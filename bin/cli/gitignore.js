/** @returns {import('./config-files').FileChange & {added: string[]}} */
function planGitignore(template, content) {
  // Git は先頭の BOM を無視する。追記先のバイト列は変更しない。
  const normalized = (content ?? "").replace(/^\uFEFF/, "");
  const existing = new Set(normalized.split(/\r?\n/));
  const added = template
    .split(/\r?\n/)
    .filter((line) => line && !line.startsWith("#") && !existing.has(line));
  if (!added.length) return { action: "keep", added };
  // ディレクトリの除外は配下の否定パターンも無効にするため、競合を推測しない。
  if (/^!/m.test(normalized)) {
    return {
      action: "keep",
      added: [],
      warning: `否定パターンがあるため .gitignore への追記を保留しました。手動で確認してください: ${added.join(", ")}`,
    };
  }
  if (content === undefined) return { action: "create", added, content: template };
  const separator = normalized && !normalized.endsWith("\n") ? "\n" : "";
  return { action: "append", added, content: `${separator}${added.join("\n")}\n` };
}

module.exports = { planGitignore };
