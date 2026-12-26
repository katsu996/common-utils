# Vitest 設定

`@katsu996/common-utils/vitest` として公開されている Vitest テスト設定です。

## 継承方法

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

## 設定概要

### テスト設定

| オプション    | 値     | 説明                                                      |
| ------------- | ------ | --------------------------------------------------------- |
| `globals`     | `true` | グローバル API（`describe`, `it`, `expect` など）を有効化 |
| `environment` | `node` | Node.js 環境でテストを実行                                |

### ファイルパターン

テストの検出には Vitest 標準のパターンを使用します。`.test.tsx`、`.spec.jsx`、`.test.mts` なども対象です。階層を問わず `node_modules`、`.git`、`dist`、`build` を除外します。

`@/` は実行ディレクトリの `src/` を参照します。既存の Vite 設定を使いたい場合、独立した Vitest 設定を作るとそちらが優先されるため、元の Vite 設定に `test` を追加してください。グローバル API の型には `vitest/globals` が必要です。

### カバレッジ設定

| オプション | 値                                         | 説明                            |
| ---------- | ------------------------------------------ | ------------------------------- |
| `provider` | `v8`                                       | V8 カバレッジプロバイダーを使用 |
| `reporter` | `["text", "html", "lcov", "json-summary"]` | 4 種類のレポート形式            |

`src/` と `bin/` 以下の JavaScript・TypeScript（JSX、TSX、モジュール拡張子を含む）が対象です。依存、生成物、型定義、テスト、設定ファイルは除外します。`@vitest/coverage-v8` は Vitest と同じバージョンを使用してください。

## プロジェクト設定例

```typescript
import { defineConfig, mergeConfig } from "vitest/config";
import baseConfig from "@katsu996/common-utils/vitest";

export default mergeConfig(
  baseConfig,
  defineConfig({
    test: {
      include: ["src/**/*.{test,spec}.?(c|m)[jt]s?(x)"],
      coverage: {
        reporter: ["text", "lcov"],
      },
    },
  }),
);
```
