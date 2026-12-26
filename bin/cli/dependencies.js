const fs = require("node:fs");
const path = require("node:path");
const { dependencies, devDependencies } = require("../../package.json");
const { CONFIG_FILES } = require("./config-files-data");
const { globalOptions } = require("./utils/global-options");

const versions = { ...dependencies, ...devDependencies };

function dependencySpec(pkg, name) {
  return (
    pkg.devDependencies?.[name] ??
    pkg.dependencies?.[name] ??
    pkg.optionalDependencies?.[name] ??
    pkg.peerDependencies?.[name]
  );
}

function resolvedVersion(projectDir, name, spec) {
  const exact = /^\d+\.\d+\.\d+(?:-[\w.-]+)?$/;
  if (spec === undefined) return;
  if (exact.test(spec)) return spec;
  const manifest = path.join(projectDir, "node_modules", name, "package.json");
  if (!fs.existsSync(manifest)) return;
  const { version } = JSON.parse(fs.readFileSync(manifest, "utf8"));
  if (typeof version === "string" && exact.test(version)) return version;
}

function vitestVersions(pkg, projectDir) {
  const coverage = "@vitest/coverage-v8";
  const runnerSpec = dependencySpec(pkg, "vitest");
  const providerSpec = dependencySpec(pkg, coverage);
  const runner = resolvedVersion(projectDir, "vitest", runnerSpec);
  const provider = resolvedVersion(projectDir, coverage, providerSpec);
  if (runnerSpec !== undefined && providerSpec !== undefined) {
    if (runner && provider && runner !== provider)
      throw new Error(
        `vitest (${runner}) と ${coverage} (${provider}) のバージョンを揃えてください`,
      );
  } else if (runnerSpec !== undefined || providerSpec !== undefined) {
    const version = runner ?? provider;
    if (!version)
      throw new Error(
        `vitest と ${coverage} のバージョンを特定できません。pnpm install 後に再実行してください`,
      );
    return { ...versions, vitest: version, [coverage]: version };
  }
  return versions;
}

function collectDependencies(selectedConfigs, pkg = {}, projectDir = process.cwd()) {
  const pinned =
    selectedConfigs.includes("vitest") && !globalOptions.skipInstall
      ? vitestVersions(pkg, projectDir)
      : versions;
  const missing = new Set();
  for (const id of selectedConfigs) {
    const file = CONFIG_FILES.find((entry) => entry.id === id);
    for (const dep of file.dependencies) {
      if (dependencySpec(pkg, dep) !== undefined) continue;
      if (!pinned[dep]) throw new Error(`依存関係 "${dep}" のバージョンを解決できませんでした`);
      missing.add(`${dep}@${pinned[dep]}`);
    }
  }
  return [...missing];
}

module.exports = { collectDependencies, dependencySpec, resolvedVersion };
