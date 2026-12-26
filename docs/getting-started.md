# インストールとセットアップ

## 必要条件

- **Node.js**: `24.24.0`
- **pnpm**: `12.30.0`
- **Bun**: `1.5.0`（本リポジトリの `fix`、`fix:check` 用）

公開パッケージの `engines` も上記に固定しています。バージョンが異なる場合、厳格なエンジンチェックを有効にした環境ではインストールが失敗することがあります。

## インストール

```bash
pnpm add @katsu996/common-utils
```

## クイックスタート

### ユーティリティ関数の使用

```typescript
import { add, sum, clamp } from "@katsu996/common-utils";

console.log(add(1, 2)); // 3
console.log(sum([1, 2, 3])); // 6
console.log(clamp(10, 0, 5)); // 5
```

サブパスインポートも可能です:

```typescript
import { add } from "@katsu996/common-utils/math";
```

### 設定ファイルの継承

#### TypeScript 設定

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

#### Biome 設定

`.gitignore` がない、または空の場合は次のように `useIgnoreFile` を無効にします。既存の除外パターンを使う場合は `vcs` の行を省いてください。

```jsonc
{
  "extends": ["@katsu996/common-utils/biome"],
  "vcs": { "useIgnoreFile": false },
  "files": {
    "includes": ["src/**/*"],
  },
}
```

#### Vite 設定

```typescript
import { defineConfig, mergeConfig } from "vite";
import baseConfig from "@katsu996/common-utils/vite";

export default mergeConfig(
  baseConfig,
  defineConfig({
    build: {
      lib: {
        entry: { index: "src/index.ts" },
        formats: ["cjs"],
      },
    },
  }),
);
```

#### Vitest 設定

既存の Vite 設定がある場合、別の `vitest.config.ts` はそれを自動継承しません。必要な `test` 設定を Vite 側に追加するか、既存設定も明示的にマージしてください。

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

### CLI ツールの使用

```bash
# 既存プロジェクト（package.jsonが有るフォルダ）、インストール済み
pnpm katsu-config

# 未インストール
pnpm dlx @katsu996/common-utils

# 新規プロジェクト作成（package.jsonが無いフォルダ）
# ※ pnpm katsu-config はpackage.jsonが無いフォルダではERR_PNPM_NO_IMPORTER_MANIFEST_FOUNDになり使用不可
cd <新規プロジェクトを作成する親フォルダ>
pnpm dlx @katsu996/common-utils
```

詳細は [katsu-config ドキュメント](cli/katsu-config.md) を参照してください。

## エクスポートパス

| パス                                  | 内容                                 |
| ------------------------------------- | ------------------------------------ |
| `@katsu996/common-utils`              | メインエントリ（ユーティリティ関数） |
| `@katsu996/common-utils/math`         | 数学ユーティリティ                   |
| `@katsu996/common-utils/package.json` | package.json                         |
| `@katsu996/common-utils/biome`        | Biome ベース設定                     |
| `@katsu996/common-utils/oxlint`       | Oxlint ベース設定                    |
| `@katsu996/common-utils/mise`         | Mise 設定                            |
| `@katsu996/common-utils/tsconfig`     | TypeScript ベース設定                |
| `@katsu996/common-utils/vite`         | Vite ベース設定                      |
| `@katsu996/common-utils/vitest`       | Vitest ベース設定                    |
