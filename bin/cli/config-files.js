const fs = require("node:fs");
const path = require("node:path");
const { parse } = require("jsonc-parser");
const { CONFIG_FILES, getConfig } = require("./config-files-data");

function validateConfigIds(configIds) {
  const validIds = CONFIG_FILES.map((file) => file.id);
  const invalid = configIds.filter((id) => !validIds.includes(id));
  if (invalid.length) {
    throw new Error(
      `無効な設定ファイルID: ${invalid.join(", ")}\n  利用可能なID: ${validIds.join(", ")}`,
    );
  }
  if (configIds.filter((id) => getConfig(id).category === "linter").length > 1) {
    throw new Error("OXCとBiomeは同時に選択できません");
  }
}

function existingDestination(file, projectDir) {
  return [file.destination, ...(file.alternatives || [])].find((name) =>
    fs.lstatSync(path.join(projectDir, name), { throwIfNoEntry: false }),
  );
}

function checkConfigFileStatus(projectDir, { overwrite = false } = {}) {
  return CONFIG_FILES.map((file) => {
    const existing = existingDestination(file, projectDir);
    let action = "create";
    if (existing) {
      if (file.id === "gitignore") action = "append";
      else action = overwrite && existing === file.destination ? "overwrite" : "keep";
    }
    return { id: file.id, destination: existing || file.destination, exists: !!existing, action };
  });
}

// 選択されていない設定は --overwrite でも保持する。
function planConfigFiles(projectDir, selected, status = checkConfigFileStatus(projectDir)) {
  const byId = new Map(status.map((entry) => [entry.id, entry]));
  const files = selected.map((id) => ({ ...byId.get(id) }));
  const plan = { selected, files };
  if (!selected.includes("typescript") && !selected.includes("vitest")) return plan;

  function retained(id) {
    const entry = byId.get(id);
    if (!entry?.exists || (selected.includes(id) && entry.action === "overwrite")) return;
    const name = entry.destination;
    const config = path.join(projectDir, name);
    if (!fs.lstatSync(config).isFile()) return { name };
    return { name, content: fs.readFileSync(config, "utf8"), source: getConfig(id).source };
  }

  function isTemplate(config) {
    return (
      config.content !== undefined &&
      config.content.replaceAll("\r\n", "\n") ===
        fs.readFileSync(config.source, "utf8").replaceAll("\r\n", "\n")
    );
  }

  const vitest = retained("vitest");
  const testFile = files.find((file) => file.id === "vitest");
  if (vitest) plan.vitestGlobals = isTemplate(vitest);
  else if (testFile?.action === "overwrite") plan.vitestGlobals = true;
  else if (testFile) {
    const vite = retained("vite");
    if (vite && !isTemplate(vite)) {
      testFile.action = "keep";
      testFile.warning = `${vite.name} を引き続き Vitest で使うため ${testFile.destination} は生成しません。必要な test 設定は ${vite.name} に追加してください`;
    } else plan.vitestGlobals = true;
  }

  if (!selected.includes("typescript") && !plan.vitestGlobals) return plan;
  const ts = retained("typescript");
  if (ts?.content !== undefined) {
    const errors = [];
    const config = parse(ts.content.replace(/^\uFEFF/, ""), errors, { allowTrailingComma: true });
    if (errors.length && selected.includes("typescript"))
      throw new Error(`${ts.name} の JSONC を解析できません`);
    plan.hasReferences = Array.isArray(config?.references) && config.references.length > 0;
    const types = config?.compilerOptions?.types;
    if (plan.vitestGlobals && !(Array.isArray(types) && types.includes("vitest/globals"))) {
      plan.warning =
        "既存の tsconfig.json を保持します。Vitest のグローバル API を使う場合は対象の compilerOptions.types に vitest/globals を追加してください";
    }
  }
  return plan;
}

function applyConfigFile(
  { id, destination, action, exists, warning },
  projectDir,
  { vitestGlobals, dryRun },
) {
  const file = getConfig(id);
  const result = { file: destination, action, success: true };
  try {
    const existing = existingDestination(file, projectDir);
    if (existing && !fs.lstatSync(path.join(projectDir, existing)).isFile()) {
      throw new Error(`${existing} が通常ファイルではありません`);
    }
    if (existing !== (exists ? destination : undefined)) {
      throw new Error("選択後に設定ファイルの状態が変わりました。再実行してください");
    }
    if (action === "keep") return { ...result, warning };
    if (!file.source) throw new Error("テンプレートが未定義です");
    let content = fs.readFileSync(file.source, "utf8");
    if (file.contentModifier) content = file.contentModifier(content, projectDir, vitestGlobals);
    if (dryRun) return { ...result, dryRun: true };
    fs.writeFileSync(path.join(projectDir, destination), content, { flag: existing ? "w" : "wx" });
    return result;
  } catch (error) {
    return { success: false, file: destination, error: error.message };
  }
}

module.exports = { validateConfigIds, checkConfigFileStatus, planConfigFiles, applyConfigFile };
