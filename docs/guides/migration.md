# 移行ガイド

既存プロジェクトに `@katsu996/common-utils` の設定を適用する方法を説明します。

## CLI ツールを使う（推奨）

### 1. パッケージをインストール

```bash
pnpm add -D @katsu996/common-utils
```

### 2. katsu-config を実行

```bash
pnpm katsu-config
```

対話メニューが表示されるので、適用したい設定ファイルを選択します。

### 3. --config オプションを使う（非対話）

```bash
# OXC とその他の設定をプレビュー（Biome との同時指定は不可）
pnpm katsu-config update -c typescript,oxc,mise,vite,vitest,gitignore --dry-run

# 特定の設定のみ適用
pnpm katsu-config -c typescript,biome,vitest
```

## 旧バージョンからの変更点

- 既存の設定は既定で保持されます。置換が必要なファイルだけを `-c` で指定して `--overwrite` を付けます。特に React などの `tsconfig.json` や `vite.config.ts` はそのまま保持してください。既存の依存バージョンとスクリプトも保持されます。
- React などの[参照専用のルートと単層の参照先](../cli/katsu-config.md#設定の組み合わせと例外)では、TypeScript 5.6 以上で `type-check` を `tsc -b --noEmit` にします。多段の参照などでは手動で設定してください。CLI は既存スクリプトを上書きしません。
- Vitest 3 で `containSubset` の型定義が衝突する場合は、Vitest とカバレッジを同時に 4 系へ更新するか TypeScript `6.0.3` を使用してください。既存のバージョンは CLI で変更しません。
- `oxlint.config.ts` が既にあれば `.oxlintrc.json` は作成しません。既存設定にも `ignorePatterns` で `node_modules/`、`dist/`、`build/`、`coverage/` を追加してください。
- 以前の `oxlint.json` にカスタムルールがある場合、`.oxlintrc.json` がなければリネームし、既にある場合は必要なルールを手動で統合してください。明示的な `-c oxlint.json` の指定も更新します。
- 既存の `.gitignore` は自動的に除外を解除しません。旧 CLI が追加した `# 設定ファイル` 節を確認し、共有する設定名だけを削除して Git に追加してください。
- `roundTo` は十進表記の中間値を正の無限大側へ丸め、安全な整数でない桁数は `RangeError` とします。[例と仕様](../api/math.md)を参照してください。

## 手動移行

CLI ツールを使わず、手動で設定を追加することもできます。

### TypeScript 設定

1. `tsconfig.json` を作成または編集:

```json
{
  "extends": "@katsu996/common-utils/tsconfig",
  "compilerOptions": {
    "outDir": "./dist",
    "rootDir": "./src"
  },
  "include": ["src/**/*"]
}
```

2. 依存関係をインストール:

```bash
pnpm add -D typescript @types/node
```

3. スクリプトを `package.json` に追加:

```json
{
  "scripts": {
    "type-check": "tsc --noEmit"
  }
}
```

### Biome 設定

1. `biome.jsonc` を作成。`.gitignore` がない、または空の場合は以下の `vcs` 設定を使い、既存の除外パターンを使う場合はその行を省きます。

```jsonc
{
  "extends": ["@katsu996/common-utils/biome"],
  "vcs": { "useIgnoreFile": false },
  "files": {
    "includes": ["src/**/*"],
  },
}
```

2. 依存関係をインストール:

```bash
pnpm add -D @biomejs/biome
```

3. スクリプトを `package.json` に追加:

```json
{
  "scripts": {
    "lint": "biome lint .",
    "lint:fix": "biome lint --write .",
    "check": "biome check .",
    "check:fix": "biome check --write .",
    "format": "biome format --write .",
    "format:check": "biome format ."
  }
}
```

### Vite 設定

`pnpm add -D vite` を実行し、`vite.config.ts` を作成:

```typescript
import { defineConfig, mergeConfig } from "vite";
import baseConfig from "@katsu996/common-utils/vite";

export default mergeConfig(
  baseConfig,
  defineConfig({
    build: {
      outDir: "dist",
    },
  }),
);
```

### Vitest 設定

1. Vite 設定がなければ `vitest.config.ts` を作成します。既に Vite 設定がある場合は、別ファイルで隠さないよう、元の設定に `test` を追加してください。Vitest のグローバル API を TypeScript で使う場合は `compilerOptions.types` に `vitest/globals` を追加します。

```typescript
import { defineConfig, mergeConfig } from "vitest/config";
import baseConfig from "@katsu996/common-utils/vitest";

export default mergeConfig(
  baseConfig,
  defineConfig({
    test: { globals: true },
  }),
);
```

2. 未導入なら以下を実行します。既に片方を導入済みなら、もう片方を同じバージョンで追加してください。

```bash
pnpm add -D vitest @vitest/coverage-v8
```

3. スクリプトを `package.json` に追加:

```json
{
  "scripts": {
    "test": "vitest",
    "test:watch": "vitest --watch",
    "test:coverage": "vitest --coverage"
  }
}
```

## CI/CD 移行

GitHub Actions を使用している場合、`.github/workflows/ci.yml` を参考に CI パイプラインを構築できます。

最低限必要なチェック:

```yaml
- run: pnpm install
- run: pnpm type-check # TypeScript 型チェック
- run: pnpm check # Biome チェック
- run: pnpm test # テスト
- run: pnpm build # ビルド
```
