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
  return semver.valid(JSON.parse(fs.readFileSync(manifest, "utf8")).version);
}

function resolvedVersion(projectDir, name, spec) {
  if (spec === undefined) return;
  const exact = semver.valid(spec);
  if (exact) return exact;
  const installed = installedVersion(projectDir, name);
  if (installed && semver.satisfies(installed, spec)) return installed;
}

function supportsBuildMode(pkg, projectDir) {
  const spec = dependencySpec(pkg, "typescript");
  const version = resolvedVersion(projectDir, "typescript", spec);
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

function verifyInstalledVitest(projectDir, { required = true } = {}) {
  const runner = installedVersion(projectDir, "vitest");
  const provider = installedVersion(projectDir, coverage);
  if (required && (!runner || !provider))
    throw new Error(`vitest と ${coverage} の導入を確認できません`);
  checkPair(runner, provider);
}

function matchesMajor(spec, major) {
  return spec && semver.validRange(spec) && semver.subset(spec, major);
}

function compatibleVersions(selected, pkg, projectDir, skipInstall, warn) {
  if (!selected.includes("typescript") && !selected.includes("vitest")) return versions;
  const pinned = { ...versions };
  const runnerSpec = dependencySpec(pkg, "vitest");
  let runner = resolvedVersion(projectDir, "vitest", runnerSpec);
  if (selected.includes("vitest")) {
    const providerSpec = dependencySpec(pkg, coverage);
    const provider = resolvedVersion(projectDir, coverage, providerSpec);
    checkPair(runner ?? runnerSpec, provider ?? providerSpec);
    // 固定バージョンの宣言が一致しても、古い node_modules が残っている場合がある。
    verifyInstalledVitest(projectDir, { required: false });
    if (
      !skipInstall &&
      ((runnerSpec !== undefined && !runner) || (providerSpec !== undefined && !provider))
    ) {
      throw new Error(
        `vitest と ${coverage} のバージョンを特定できません。pnpm install 後に再実行してください`,
      );
    }
    if (runnerSpec === undefined) runner = provider ?? providerSpec ?? versions.vitest;
    if (!skipInstall) pinned.vitest = pinned[coverage] = runner;
  }

  // Vitest 3 と @types/chai の containSubset 宣言は TypeScript 7 で衝突する。
  if (matchesMajor(runner ?? runnerSpec, "3")) {
    const spec = dependencySpec(pkg, "typescript");
    const ts = resolvedVersion(projectDir, "typescript", spec);
    pinned.typescript = "6.0.3";
    if (matchesMajor(ts ?? spec, "7")) {
      warn(
        "Vitest 3 と TypeScript 7 では containSubset の型定義が衝突します。Vitest 4 または TypeScript 6.0.3 を検討してください",
      );
    }
  }

  return pinned;
}

function collectDependencies(
  selected,
  pkg = {},
  projectDir = process.cwd(),
  { skipInstall = false, warn = console.warn } = {},
) {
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

module.exports = { collectDependencies, supportsBuildMode, verifyInstalledVitest };
