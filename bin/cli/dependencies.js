const fs = require("node:fs");
const path = require("node:path");
const semver = require("semver");
const { devDependencies: versions } = require("../../package.json");
const { getConfig } = require("./config-files-data");

const coverage = "@vitest/coverage-v8";

/**
 * @typedef {"devDependencies" | "dependencies" | "optionalDependencies" | "peerDependencies"} DependencyKey
 * @typedef {Partial<Record<DependencyKey | "scripts", Record<string, string>>> & {type?: string | null}} Manifest
 * @typedef {{skipInstall?: boolean, warn?: (message: string) => void}} DependencyOptions
 */
// 複数の欄に同じ依存があるときの優先順。
/** @type {DependencyKey[]} */
const dependencyKeys = [
  "devDependencies",
  "dependencies",
  "optionalDependencies",
  "peerDependencies",
];

/** @param {Manifest} pkg @param {string} name @returns {string | undefined} */
function dependencySpec(pkg, name) {
  for (const key of dependencyKeys) {
    const spec = pkg[key]?.[name];
    if (spec != null) return spec;
  }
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

/**
 * @typedef {Object} DependencyInfo
 * @property {string | undefined} spec package.json の指定
 * @property {string | undefined} installed node_modules の実体
 * @property {string | undefined} version 固定指定または宣言と整合する実体
 * @returns {DependencyInfo}
 */
function dependencyVersion(pkg, projectDir, name, { checkUndeclared = false } = {}) {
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

/** @param {Manifest} pkg @param {string} projectDir @param {string} [plannedVersion] */
function supportsBuildMode(pkg, projectDir, plannedVersion) {
  const { spec, version } = dependencyVersion(pkg, projectDir, "typescript");
  if (spec === undefined) return !!plannedVersion && semver.gte(plannedVersion, "5.6.0");
  if (version) return semver.gte(version, "5.6.0");
  return !!semver.validRange(spec) && semver.subset(spec, ">=5.6.0");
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
  const runner = dependencyVersion(pkg, projectDir, "vitest", { checkUndeclared: true });
  const provider = dependencyVersion(pkg, projectDir, coverage, { checkUndeclared: true });
  if (required && (!runner.installed || !provider.installed))
    throw new Error(`vitest と ${coverage} の導入を確認できません`);
  checkPair(runner.installed, provider.installed);
  checkPair(runner.version ?? runner.spec, provider.version ?? provider.spec);
  return { runner, provider };
}

function matchesMajor(spec, major) {
  return spec && semver.validRange(spec) && semver.subset(spec, major);
}

/** @param {{runner: DependencyInfo, provider?: DependencyInfo}} pair */
function resolveVitestVersion({ runner, provider }, { skipInstall }) {
  if (!provider) {
    if (!skipInstall && runner.spec?.startsWith("catalog:") && !runner.version) {
      throw new Error("vitest のカタログ指定を解決できません。pnpm install 後に再実行してください");
    }
    return runner.version ?? runner.spec;
  }
  const resolved = runner.version ?? provider.version;
  if (skipInstall) return resolved ?? runner.spec ?? provider.spec;
  if ([runner, provider].some(({ spec, version }) => spec !== undefined && !version)) {
    throw new Error(
      `vitest と ${coverage} のバージョンを特定できません。pnpm install 後に再実行してください`,
    );
  }
  return resolved ?? versions.vitest;
}

/** @param {string[]} selected @param {Manifest} pkg @param {string} projectDir @param {Required<DependencyOptions>} options */
function compatibleVersions(selected, pkg, projectDir, { skipInstall, warn }) {
  const includeCoverage = selected.includes("vitest");
  if (!selected.includes("typescript") && !includeCoverage) return versions;
  const ts = selected.includes("typescript")
    ? dependencyVersion(pkg, projectDir, "typescript")
    : {};
  // Node 26 declarations require the iterator types introduced by TypeScript 5.6.
  // Preserve older compiler support and existing declarations.
  const compatible =
    ts.spec &&
    (ts.version
      ? semver.lt(ts.version, "5.6.0")
      : !semver.validRange(ts.spec) || !semver.subset(ts.spec, ">=5.6.0"))
      ? { ...versions, "@types/node": "24.19.5" }
      : versions;
  const pair = includeCoverage
    ? verifyInstalledVitest(projectDir, pkg, { required: false })
    : { runner: dependencyVersion(pkg, projectDir, "vitest") };
  const vitest = resolveVitestVersion(pair, { skipInstall });
  const pinned =
    includeCoverage && vitest && !skipInstall
      ? { ...compatible, vitest, [coverage]: vitest }
      : compatible;
  if (!matchesMajor(vitest, "3")) return pinned;

  // Vitest 3 と @types/chai の containSubset 宣言は TypeScript 7 で衝突する。
  const { spec, version } = dependencyVersion(pkg, projectDir, "typescript");
  if (matchesMajor(version ?? spec, "7")) {
    warn(
      "Vitest 3 と TypeScript 7 では containSubset の型定義が衝突します。Vitest 4 または TypeScript 6.0.3 を検討してください",
    );
  }
  return { ...pinned, typescript: "6.0.3" };
}

/** @param {string[]} selected @param {Manifest} pkg @param {DependencyOptions} options */
function planDependencies(selected, pkg = {}, projectDir = process.cwd(), options = {}) {
  const { skipInstall = false, warn = console.warn } = options;
  const pinned = compatibleVersions(selected, pkg, projectDir, { skipInstall, warn });
  if (skipInstall) return { missing: [], plannedTypeScript: undefined };
  const missing = new Set();
  for (const id of selected) {
    const file = getConfig(id);
    for (const dep of file.dependencies) {
      if (dependencySpec(pkg, dep) !== undefined) continue;
      if (!pinned[dep]) throw new Error(`依存関係 "${dep}" のバージョンを解決できませんでした`);
      missing.add(dep);
    }
  }
  return {
    missing: [...missing].map((name) => `${name}@${pinned[name]}`),
    plannedTypeScript: missing.has("typescript") ? pinned.typescript : undefined,
  };
}

module.exports = {
  planDependencies,
  dependencyKeys,
  dependencySpec,
  supportsBuildMode,
  verifyInstalledVitest,
};
