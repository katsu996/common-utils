const fs = require("node:fs");
const path = require("node:path");
const semver = require("semver");
const { devDependencies: versions } = require("../../package.json");
const { getConfig } = require("./config-files-data");

const coverage = "@vitest/coverage-v8";

function dependencySpec(pkg, name) {
  return (
    pkg.devDependencies?.[name] ??
    pkg.dependencies?.[name] ??
    pkg.optionalDependencies?.[name] ??
    pkg.peerDependencies?.[name]
  );
}

function installedVersion(projectDir, name) {
  const manifest = path.join(projectDir, "node_modules", name, "package.json");
  if (!fs.existsSync(manifest)) return;
  try {
    const version = semver.valid(JSON.parse(fs.readFileSync(manifest, "utf8")).version);
    if (!version) throw new Error("バージョンが不正です。pnpm install 後に再実行してください");
    return version;
  } catch (error) {
    throw new Error(`${manifest}: ${error.message}`, { cause: error });
  }
}

function dependencyVersion(pkg, projectDir, name, checkUndeclared = false) {
  const spec = dependencySpec(pkg, name);
  const installed =
    spec !== undefined || checkUndeclared ? installedVersion(projectDir, name) : undefined;
  const range = semver.validRange(spec);
  if (installed && range && !semver.satisfies(installed, range)) {
    throw new Error(
      `${name} の宣言 (${spec}) と実体 (${installed}) のバージョンを揃えてください。pnpm install 後に再実行してください`,
    );
  }
  // catalog: と catalog:名前 は宣言自体にバージョンを含まない。
  const version =
    semver.valid(spec) ?? (range || spec?.startsWith("catalog:") ? installed : undefined);
  return { spec, installed, version };
}

function supportsBuildMode(pkg, projectDir) {
  const { spec, version } = dependencyVersion(pkg, projectDir, "typescript");
  if (version) return semver.gte(version, "5.6.0");
  return spec === undefined || (semver.validRange(spec) && semver.subset(spec, ">=5.6.0"));
}

function checkPair(runner, provider) {
  if (!runner || !provider || runner === provider) return;
  if (
    semver.validRange(runner) &&
    semver.validRange(provider) &&
    !semver.intersects(runner, provider)
  ) {
    throw new Error(`vitest (${runner}) と ${coverage} (${provider}) のバージョンを揃えてください`);
  }
}

function verifyInstalledVitest(projectDir, pkg, { required = true } = {}) {
  const runner = dependencyVersion(pkg, projectDir, "vitest", true);
  const provider = dependencyVersion(pkg, projectDir, coverage, true);
  if (required && (!runner.installed || !provider.installed))
    throw new Error(`vitest と ${coverage} の導入を確認できません`);
  checkPair(runner.installed, provider.installed);
  checkPair(runner.version ?? runner.spec, provider.version ?? provider.spec);
  return { runner, provider };
}

function matchesMajor(spec, major) {
  return spec && semver.validRange(spec) && semver.subset(spec, major);
}

function resolveVitestVersion(pkg, projectDir, includeCoverage, skipInstall) {
  if (!includeCoverage) {
    const runner = dependencyVersion(pkg, projectDir, "vitest");
    if (!skipInstall && runner.spec?.startsWith("catalog:") && !runner.version) {
      throw new Error("vitest のカタログ指定を解決できません。pnpm install 後に再実行してください");
    }
    return runner.version ?? runner.spec;
  }
  const { runner, provider } = verifyInstalledVitest(projectDir, pkg, { required: false });
  if (
    !skipInstall &&
    [runner, provider].some(({ spec, version }) => spec !== undefined && !version)
  ) {
    throw new Error(
      `vitest と ${coverage} のバージョンを特定できません。pnpm install 後に再実行してください`,
    );
  }
  return runner.version ?? runner.spec ?? provider.version ?? provider.spec ?? versions.vitest;
}

function compatibleVersions(selected, pkg, projectDir, skipInstall, warn) {
  const includeCoverage = selected.includes("vitest");
  if (!selected.includes("typescript") && !includeCoverage) return versions;
  const vitest = resolveVitestVersion(pkg, projectDir, includeCoverage, skipInstall);
  const pinned = { ...versions };
  if (includeCoverage && !skipInstall) pinned.vitest = pinned[coverage] = vitest;
  if (!matchesMajor(vitest, "3")) return pinned;

  // Vitest 3 と @types/chai の containSubset 宣言は TypeScript 7 で衝突する。
  const { spec, version } = dependencyVersion(pkg, projectDir, "typescript");
  pinned.typescript = "6.0.3";
  if (matchesMajor(version ?? spec, "7")) {
    warn(
      "Vitest 3 と TypeScript 7 では containSubset の型定義が衝突します。Vitest 4 または TypeScript 6.0.3 を検討してください",
    );
  }
  return pinned;
}

/** @param {string[]} selected @param {{skipInstall?: boolean, warn?: (message: string) => void}} options */
function collectDependencies(selected, pkg = {}, projectDir = process.cwd(), options = {}) {
  const { skipInstall = false, warn = console.warn } = options;
  const pinned = compatibleVersions(selected, pkg, projectDir, skipInstall, warn);
  if (skipInstall) return [];
  const missing = new Set();
  for (const id of selected) {
    const file = getConfig(id);
    for (const dep of file.dependencies) {
      if (dependencySpec(pkg, dep) !== undefined) continue;
      if (!pinned[dep]) throw new Error(`依存関係 "${dep}" のバージョンを解決できませんでした`);
      missing.add(`${dep}@${pinned[dep]}`);
    }
  }
  return [...missing];
}

module.exports = { collectDependencies, dependencySpec, supportsBuildMode, verifyInstalledVitest };
