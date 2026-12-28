import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { createTempDirectory, installMockDependency, writePackageJson } from "./temp-directory";

const cli = path.resolve(import.meta.dirname, "../bin/config.js");

describe("katsu-config CLI", () => {
  let dir;
  const file = (name) => path.join(dir, name);
  const read = (name) => fs.readFileSync(file(name), "utf8");

  beforeEach(() => {
    dir = createTempDirectory();
    fs.writeFileSync(
      file("package.json"),
      JSON.stringify({ name: "test-project", version: "1.0.0" }),
    );
  });

  function run(...args) {
    const result = spawnSync(process.execPath, [cli, ...args], {
      cwd: dir,
      encoding: "utf8",
      timeout: 10000,
    });
    if (result.error) throw result.error;
    return result;
  }

  it("ヘルプに使用可能なオプションを表示する", () => {
    const { status, stdout } = run("--help");
    expect(status).toBe(0);
    for (const option of ["katsu-config", "--config", "--skip-install", "--dry-run"]) {
      expect(stdout).toContain(option);
    }
  });

  it("list ですべての設定 ID を表示する", () => {
    const { status, stdout } = run("list");
    expect(status).toBe(0);
    for (const id of ["typescript", "biome", "oxc", "mise", "vite", "vitest", "gitignore"]) {
      expect(stdout).toContain(id);
    }
  });

  it.each([
    ["typescript", ["tsconfig.json"]],
    ["typescript,biome", ["tsconfig.json", "biome.jsonc"]],
    ["typescript,vitest", ["tsconfig.json", "vitest.config.ts"]],
    ["typescript,typescript", ["tsconfig.json"]],
    ["typescript, biome", ["tsconfig.json", "biome.jsonc"]],
    ["typescript,,biome", ["tsconfig.json", "biome.jsonc"]],
    [
      "typescript,oxc,mise,vite,vitest,gitignore",
      [
        "tsconfig.json",
        ".oxlintrc.json",
        "mise.toml",
        "vite.config.ts",
        "vitest.config.ts",
        ".gitignore",
      ],
    ],
  ])("自動更新では指定した設定だけを適用する: %s", (ids, files) => {
    const { status, stdout } = run("-c", ids, "--skip-install");
    expect(status).toBe(0);
    expect(stdout).toContain("依存関係のインストールをスキップしました");
    expect(fs.readdirSync(dir).sort()).toEqual(["package.json", ...files].sort());
  });

  it("更新先が不正な場合は書き込み前に中止する", () => {
    fs.writeFileSync(file("package.json"), "{");
    const result = run("update", "-c", "typescript", "--skip-install");
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("package.json");
    expect(fs.readdirSync(dir)).toEqual(["package.json"]);
  });

  it.each([{ devDependencies: { typescript: null } }, { scripts: { test: false } }])(
    "内部値が不正なら生成前に失敗: %j",
    (pkg) => {
      fs.writeFileSync(file("package.json"), JSON.stringify(pkg));
      expect(run("update", "-c", "typescript,gitignore").status).toBe(1);
      expect(fs.readdirSync(dir)).toEqual(["package.json"]);
    },
  );

  it("scripts が重複するマニフェストでは変更前に停止する", () => {
    const source = '{"scripts":{},"scripts":{"build":"vite"}}';
    fs.writeFileSync(file("package.json"), source);
    const result = run("update", "-c", "typescript", "--skip-install");
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("scripts が重複");
    expect(read("package.json")).toBe(source);
    expect(fs.readdirSync(dir)).toEqual(["package.json"]);
  });

  it("バージョンが不明な Vitest にカバレッジを追加しない", () => {
    fs.writeFileSync(file("package.json"), JSON.stringify({ devDependencies: { vitest: "^3" } }));
    const result = run("update", "-c", "vitest,gitignore");
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("pnpm install");
    expect(fs.readdirSync(dir)).toEqual(["package.json"]);
  });

  it("古い node_modules に合わせたカバレッジを導入せず、書き込み前に止める", () => {
    fs.writeFileSync(file("package.json"), '{"devDependencies":{"vitest":"^4.0.0"}}');
    installMockDependency(dir, "vitest", "3.2.6");
    const result = run("update", "-c", "vitest,gitignore");
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("pnpm install");
    expect(fs.readdirSync(dir).sort()).toEqual(["node_modules", "package.json"]);
  });

  it.each([
    ["4.1.12", "3.2.6"],
    ["^3", "^4"],
    ["^3", "4.1.12"],
  ])("--skip-install でも判明している Vitest の不一致は検出する: %s / %s", (vitest, provider) => {
    fs.writeFileSync(
      file("package.json"),
      JSON.stringify({ devDependencies: { vitest, "@vitest/coverage-v8": provider } }),
    );
    const result = run("update", "-c", "vitest", "--skip-install");
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("揃えて");
    expect(fs.readdirSync(dir)).toEqual(["package.json"]);
  });

  it.each([[], ["--skip-install"], ["--dry-run"]])(
    "宣言の一致だけでは実体の不一致を見逃さない: %j",
    (...args) => {
      fs.writeFileSync(
        file("package.json"),
        JSON.stringify({ devDependencies: { vitest: "4.1.12", "@vitest/coverage-v8": "4.1.12" } }),
      );
      installMockDependency(dir, "vitest", "4.1.12");
      installMockDependency(dir, "@vitest/coverage-v8", "3.2.6");
      const result = run("update", "-c", "vitest,gitignore", ...args);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("揃えて");
      expect(fs.readdirSync(dir).sort()).toEqual(["node_modules", "package.json"]);
    },
  );

  it.each([[], ["--skip-install"], ["--dry-run"]])(
    "Vitest とカバレッジの実体が両方とも宣言より古ければ変更しない: %j",
    (...args) => {
      const names = ["vitest", "@vitest/coverage-v8"];
      const devDependencies = Object.fromEntries(names.map((name) => [name, "4.1.12"]));
      writePackageJson(dir, { devDependencies });
      for (const name of names) installMockDependency(dir, name, "3.2.6");
      const result = run("update", "-c", "vitest,gitignore", ...args);
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("pnpm install");
      expect(fs.readdirSync(dir).sort()).toEqual(["node_modules", "package.json"]);
    },
  );

  it("プロジェクト参照用のバージョン確認に失敗したら書き込み前に止める", () => {
    fs.writeFileSync(file("package.json"), '{"devDependencies":{"typescript":"^5.5.0"}}');
    fs.writeFileSync(file("tsconfig.json"), '{"references":[{"path":"./app"}]}');
    fs.mkdirSync(file("node_modules/typescript"), { recursive: true });
    fs.writeFileSync(file("node_modules/typescript/package.json"), "{");
    const result = run("update", "-c", "typescript,gitignore", "--skip-install");
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(path.join("typescript", "package.json"));
    expect(fs.existsSync(file(".gitignore"))).toBe(false);
  });

  it("--skip-install でも未導入の Vitest 3 の範囲と TypeScript 7 の組み合わせを案内する", () => {
    fs.writeFileSync(file("package.json"), '{"devDependencies":{"vitest":"^3","typescript":"^7"}}');
    const result = run("-c", "vitest", "--skip-install");
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("containSubset");
    expect(JSON.parse(read("package.json")).devDependencies).toEqual({
      vitest: "^3",
      typescript: "^7",
    });
  });

  it("未導入の古いTypeScript範囲にプロジェクト参照用スクリプトを追加しない", () => {
    fs.writeFileSync(file("package.json"), '{"devDependencies":{"typescript":"~5.5.0"}}');
    fs.writeFileSync(file("tsconfig.json"), '{"references":[{"path":"./app"}]}');
    const result = run("-c", "typescript", "--skip-install");
    expect(result.status).toBe(0);
    expect(result.stderr).toContain("追加しません");
    expect(JSON.parse(read("package.json")).scripts).toBeUndefined();
  });

  it("設定を書き込めないときは完了を表示せず失敗する", () => {
    fs.mkdirSync(file("tsconfig.json"));
    const result = run("update", "-c", "typescript", "--skip-install");
    expect(result.status).toBe(1);
    expect(result.stdout).not.toContain("設定が完了しました");
  });

  it("後続の対象が不正なら既存設定の上書きや .gitignore の作成をしない", () => {
    fs.writeFileSync(file("tsconfig.json"), "{}");
    fs.mkdirSync(file("vitest.config.ts"));
    const result = run(
      "update",
      "-c",
      "gitignore,typescript,vitest",
      "--overwrite",
      "--skip-install",
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("vitest.config.ts");
    expect(read("tsconfig.json")).toBe("{}");
    expect(fs.existsSync(file(".gitignore"))).toBe(false);
  });

  it("インストール失敗後の再実行でも不足分を導入する", () => {
    const args = [cli, "update", "-c", "typescript"];
    for (let attempt = 0; attempt < 2; attempt++) {
      const result = spawnSync(process.execPath, args, {
        cwd: dir,
        env: { ...process.env, PATH: "" },
        encoding: "utf8",
      });
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("pnpm");
      if (attempt === 0) expect(result.stdout).toContain("適用済みの設定ファイル: tsconfig.json");
      else expect(result.stdout).not.toContain("適用済みの設定ファイル:");
      expect(fs.existsSync(file("tsconfig.json"))).toBe(true);
    }
    expect(run("update", "-c", "typescript", "--skip-install").status).toBe(0);
    expect(JSON.parse(read("package.json")).scripts["type-check"]).toBe("tsc --noEmit");
  });

  it("導入失敗時も設定を保留した理由と適用済みファイルを表示する", () => {
    fs.writeFileSync(file("vite.config.ts"), "export default {plugins: []}");
    const result = spawnSync(process.execPath, [cli, "update", "-c", "vitest,mise"], {
      cwd: dir,
      env: { ...process.env, PATH: "" },
      encoding: "utf8",
    });
    expect(result.status).toBe(1);
    expect(result.stdout).toContain("vitest.config.ts は生成しません");
    expect(result.stdout).toContain("適用済みの設定ファイル: mise.toml");
    expect(result.stdout).not.toContain("設定が完了しました");
  });

  it.each(["typescript,vitest,vite", "vite,vitest,typescript"])(
    "上書き時の ID 順にかかわらずプレビューと実際の生成結果が一致する: %s",
    (ids) => {
      fs.writeFileSync(file("vite.config.ts"), "export default { plugins: [] }");
      const args = ["update", "-c", ids, "--overwrite", "--skip-install"];
      expect(run(...args, "--dry-run").stdout).toMatch(
        /作成されるファイル:[\s\S]*vitest\.config\.ts/,
      );
      expect(run(...args).status).toBe(0);
      expect(fs.existsSync(file("vitest.config.ts"))).toBe(true);
      expect(JSON.parse(read("tsconfig.json")).compilerOptions.types).toContain("vitest/globals");
    },
  );

  it("既存の独立した Vitest 設定は明示的に置換でき、Vite 設定は維持する", () => {
    const vite = "export default {plugins: []}";
    fs.writeFileSync(file("vite.config.ts"), vite);
    fs.writeFileSync(file("vitest.config.ts"), "export default {}");
    expect(run("-c", "typescript,vitest", "--overwrite", "--skip-install").status).toBe(0);
    expect(read("vite.config.ts")).toBe(vite);
    expect(read("vitest.config.ts")).toContain("globals: true");
    expect(JSON.parse(read("tsconfig.json")).compilerOptions.types).toContain("vitest/globals");
  });

  it.each(['{"references": [', "null", "[]", "true"])(
    "保持する tsconfig が不正なら書き込み前に中止する: %s",
    (raw) => {
      fs.writeFileSync(file("tsconfig.json"), raw);
      const result = run("-c", "typescript,gitignore", "--skip-install");
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("tsconfig.json");
      expect(fs.existsSync(file(".gitignore"))).toBe(false);
    },
  );

  it("既存設定と新規設定のスクリプトを補完する", () => {
    fs.writeFileSync(file("tsconfig.json"), "{}");
    const { status, stdout } = run(
      "update",
      "-c",
      "typescript,vitest",
      "--skip-install",
      "--overwrite",
    );
    expect(status).toBe(0);
    expect(stdout).toMatch(
      /更新されたファイル:[\s\S]*tsconfig\.json[\s\S]*作成されたファイル:[\s\S]*vitest\.config\.ts/,
    );
    expect(JSON.parse(read("tsconfig.json")).compilerOptions).toMatchObject({
      strict: true,
      types: ["node", "vitest/globals"],
    });
    expect(fs.existsSync(file("vitest.config.ts"))).toBe(true);
    const pkg = JSON.parse(read("package.json"));
    expect(pkg.scripts.test).toBe("vitest");
    expect(pkg.scripts["type-check"]).toBe("tsc --noEmit");
    expect(pkg).not.toHaveProperty("type");
  });

  it.each([
    [["-c", "invalid"], "無効な設定ファイルID: invalid"],
    [["-c", ""], "設定ファイルIDを指定してください"],
    [["-c", ",, "], "設定ファイルIDを指定してください"],
    [["-c"], "argument missing"],
    [["-c", "oxc,biome"], "OXCとBiomeは同時に選択できません"],
  ])("不正な指定を拒否する: %j", (args, message) => {
    const { status, stderr } = run(...args);
    expect(status).toBe(1);
    expect(stderr).toContain(message);
    if (args.length === 1) expect(stderr).not.toContain("予期しないエラー");
    expect(fs.readdirSync(dir)).toEqual(["package.json"]);
  });

  it("dry-run では設定や package.json を書き換えない", () => {
    const before = read("package.json");
    const { status, stdout } = run("-c", "typescript,biome,gitignore", "--dry-run");
    expect(status).toBe(0);
    expect(stdout).toContain("[DRY RUN]");
    expect(stdout).toMatch(/追加予定:[\s\S]*node_modules/);
    expect(fs.readdirSync(dir)).toEqual(["package.json"]);
    expect(read("package.json")).toBe(before);
  });

  it("テンプレート設定と依存のバージョンを維持し、不足分のみプレビューする", () => {
    const tsconfig = '{"references":[{"path":"./tsconfig.app.json"}]}';
    fs.writeFileSync(file("tsconfig.json"), tsconfig);
    fs.writeFileSync(file("vite.config.mts"), "export default { plugins: [] }");
    fs.writeFileSync(
      file("package.json"),
      JSON.stringify({
        devDependencies: { typescript: "^5.9.0" },
        dependencies: { vite: "workspace:*" },
      }),
    );
    const preview = run("update", "-c", "typescript,vite", "--dry-run");
    expect(preview.stdout).toContain("@types/node@");
    expect(preview.stdout).not.toMatch(/typescript@|vite@/);
    expect(run("update", "-c", "typescript,vite", "--skip-install").status).toBe(0);
    expect(read("tsconfig.json")).toBe(tsconfig);
    expect(fs.existsSync(file("vite.config.ts"))).toBe(false);
    expect(JSON.parse(read("package.json")).devDependencies.typescript).toBe("^5.9.0");
  });

  it.each([
    ['\ufeff{"files":[],"references": /* app */ [{"path":"./app"}],}', "tsc -b --noEmit"],
    ['{ // "references": [\n "compilerOptions": {} }', "tsc --noEmit"],
  ])("JSONC の有効なプロジェクト参照だけを判定する: %s", (config, script) => {
    fs.writeFileSync(file("tsconfig.json"), config);
    expect(run("update", "-c", "typescript", "--skip-install").status).toBe(0);
    expect(JSON.parse(read("package.json")).scripts["type-check"]).toBe(script);
  });

  it("既存の参照を上書きする場合はプレビューでも生成後の設定で判定する", () => {
    const original = '{"files":[],"references":[{"path":"./app"}]}';
    fs.writeFileSync(file("tsconfig.json"), original);
    fs.writeFileSync(file("package.json"), '{"devDependencies":{"typescript":"5.5.4"}}');
    const args = ["update", "-c", "typescript", "--overwrite", "--skip-install"];
    const preview = run(...args, "--dry-run");
    expect(preview.status).toBe(0);
    expect(preview.stdout).toContain("pnpm type-check");
    expect(preview.stderr).not.toContain("追加しません");
    expect(read("tsconfig.json")).toBe(original);
    expect(run(...args).status).toBe(0);
    expect(JSON.parse(read("package.json")).scripts["type-check"]).toBe("tsc --noEmit");
  });

  it("先に導入した Vitest も新規 tsconfig のグローバル型に反映する", () => {
    expect(run("-c", "vitest", "--skip-install").status).toBe(0);
    const result = run("-c", "typescript", "--skip-install");
    expect(result.status).toBe(0);
    expect(result.stdout).toContain("katsu-config update -c vitest");
    expect(JSON.parse(read("tsconfig.json")).compilerOptions.types).toContain("vitest/globals");
  });

  it("Vitest を後から導入する場合は既存 tsconfig を変更せず型の追加を案内する", () => {
    expect(run("-c", "typescript", "--skip-install").status).toBe(0);
    const original = read("tsconfig.json");
    for (const args of [["--dry-run"], []]) {
      const result = run("-c", "vitest", "--skip-install", ...args);
      expect(result.status).toBe(0);
      expect(result.stdout).toContain("vitest/globals");
      expect(read("tsconfig.json")).toBe(original);
    }
  });

  it("Vitest の開発用固定バージョンを peer の範囲より優先する", () => {
    fs.writeFileSync(
      file("package.json"),
      JSON.stringify({
        devDependencies: { vitest: "3.2.6" },
        peerDependencies: { vitest: "^3 || ^4" },
      }),
    );
    const preview = run("-c", "vitest", "--dry-run");
    expect(preview.status).toBe(0);
    expect(preview.stdout).toContain("@vitest/coverage-v8@3.2.6");
  });

  it.each(["optionalDependencies", "peerDependencies"])(
    "%s の旧TypeScriptにもビルドモードを追加しない",
    (key) => {
      fs.writeFileSync(file("tsconfig.json"), '{"references":[{"path":"./app"}]}');
      fs.writeFileSync(file("package.json"), JSON.stringify({ [key]: { typescript: "5.5.4" } }));
      expect(run("-c", "typescript", "--skip-install").status).toBe(0);
      expect(JSON.parse(read("package.json")).scripts).toBeUndefined();
    },
  );

  it("gitignore 未選択時は既存の内容を保持する", () => {
    fs.writeFileSync(file(".gitignore"), "node_modules/\n");
    expect(run("-c", "typescript", "--skip-install").status).toBe(0);
    expect(read(".gitignore")).toBe("node_modules/\n");
  });

  it.each([undefined, "node_modules/\n", "node_modules/\n# 設定ファイル\ntsconfig.json\n"])(
    "gitignore 選択時は設定を除外せず、ユーザーの追記を維持する: %j",
    (original) => {
      if (original) fs.writeFileSync(file(".gitignore"), original);
      expect(run("-c", "typescript,biome,vitest,gitignore", "--skip-install").status).toBe(0);
      const content = read(".gitignore");
      if (original) expect(content.startsWith(original)).toBe(true);
      const added = content.slice(original?.length ?? 0);
      expect(added).toContain("coverage");
      expect(added).not.toMatch(/tsconfig.json|biome.jsonc|vitest.config.ts/);
    },
  );
});
