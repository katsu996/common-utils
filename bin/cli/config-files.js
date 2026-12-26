const fs = require("node:fs");
const path = require("node:path");
const pc = require("picocolors");
const { parse } = require("jsonc-parser");
const { globalOptions } = require("./utils/global-options");
const { CONFIG_FILES } = require("./config-files-data");

function validateConfigIds(configIds) {
  const validIds = CONFIG_FILES.map((f) => f.id);
  const invalidIds = configIds.filter((id) => !validIds.includes(id));
  if (invalidIds.length > 0) {
    console.error(`${pc.red("エラー:")} 無効な設定ファイルID: ${invalidIds.join(", ")}`);
    console.error(`  利用可能なID: ${validIds.join(", ")}`);
    process.exit(1);
  }
  if (configIds.includes("oxc") && configIds.includes("biome")) {
    console.error(`${pc.red("エラー:")} OXCとBiomeは同時に選択できません`);
    process.exit(1);
  }
}

function existingDestination(file, projectDir) {
  return [file.destination, ...(file.alternatives || [])].find((name) =>
    fs.lstatSync(path.join(projectDir, name), { throwIfNoEntry: false }),
  );
}

function checkConfigFileStatus(projectDir = process.cwd()) {
  return CONFIG_FILES.map((file) => {
    const existing = existingDestination(file, projectDir);
    return { ...file, destination: existing || file.destination, exists: !!existing };
  });
}

// 選択順や dry-run によらず、保持する設定と生成予定の設定を区別する。
function planConfigFiles(projectDir, selected, existingIds) {
  const replacing =
    globalOptions.overwrite && existingIds
      ? selected.filter((id) => existingIds.has(id) && id !== "gitignore")
      : [];
  const plan = { selected, replacing };
  if (!selected.includes("typescript") && !selected.includes("vitest")) return plan;

  function retained(id) {
    const file = CONFIG_FILES.find((entry) => entry.id === id);
    const name = existingDestination(file, projectDir);
    if (!name || (name === file.destination && replacing.includes(id))) return;
    const config = path.join(projectDir, name);
    if (!fs.lstatSync(config).isFile()) return { name };
    return { name, content: fs.readFileSync(config, "utf8"), source: file.source };
  }

  function isTemplate(config) {
    return (
      config.content !== undefined &&
      config.content.replaceAll("\r\n", "\n") ===
        fs.readFileSync(config.source, "utf8").replaceAll("\r\n", "\n")
    );
  }

  const vitest = retained("vitest");
  if (vitest) plan.vitestGlobals = isTemplate(vitest);
  else if (replacing.includes("vitest")) plan.vitestGlobals = true;
  else if (selected.includes("vitest")) {
    const vite = retained("vite");
    if (vite && !isTemplate(vite)) plan.keepVite = vite.name;
    else plan.vitestGlobals = true;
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

function applyConfigFile(file, projectDir = process.cwd(), plan = {}) {
  const { source, destination, contentModifier } = file;
  const fullDestination = path.join(projectDir, destination);
  if (!source) return { success: false, file: destination, error: "source path is not defined" };

  try {
    const existing = existingDestination(file, projectDir);
    if (existing) {
      if (!fs.lstatSync(path.join(projectDir, existing)).isFile()) {
        throw new Error(`${existing} が通常ファイルではありません`);
      }
      if (!plan.replacing?.includes(file.id) || existing !== destination) {
        return { success: true, file: existing, skipped: true };
      }
    }
    if (file.id === "vitest" && plan.keepVite) {
      return {
        success: true,
        skipped: true,
        file: destination,
        warning: `${plan.keepVite} を引き続き Vitest で使うため ${destination} は生成しません。必要な test 設定は ${plan.keepVite} に追加してください`,
      };
    }
    let content = fs.readFileSync(source, "utf8");
    if (contentModifier) content = contentModifier(content, projectDir, plan.vitestGlobals);
    if (globalOptions.dryRun) {
      return {
        success: true,
        file: destination,
        dryRun: true,
        wouldCreate: !existing,
        wouldUpdate: !!existing,
      };
    }
    fs.writeFileSync(fullDestination, content, { flag: existing ? "w" : "wx" });
    return { success: true, file: destination };
  } catch (error) {
    return { success: false, file: destination, error: error.message };
  }
}

module.exports = { validateConfigIds, checkConfigFileStatus, planConfigFiles, applyConfigFile };
