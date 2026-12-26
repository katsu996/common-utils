# @katsu996/common-utils

[![codecov](https://codecov.io/gh/katsu996/common-utils/graph/badge.svg?token=4OAQQ31K86)](https://codecov.io/gh/katsu996/common-utils)

TypeScript 向けの数学関数、共有設定、プロジェクト作成・更新 CLI をまとめた個人開発用パッケージです。

## インストール

```bash
pnpm add @katsu996/common-utils
```

公開パッケージの `engines` は Node.js `24.24.0`、pnpm `12.30.0`、Bun `1.5.0` に固定しています。異なるバージョンでは環境によって警告やエラーになります。Bun はこのリポジトリの `fix` と `fix:check` にのみ使用します。

## プロジェクトの初期化・更新

```bash
# 未インストールの場合。package.json がなければ init、あれば update
pnpm dlx @katsu996/common-utils
# または
npx @katsu996/common-utils

# ローカルにインストール済みの場合
pnpm katsu-config list
pnpm katsu-config update -c typescript,vitest --dry-run
pnpm katsu-config update -c typescript,vitest
```

プロジェクトの作成・依存関係の導入には pnpm が必要です。新規作成時は空のディレクトリ名または未使用の名前を指定してください。

**既存の設定、依存バージョン、同名スクリプトは既定で保持します。** 設定ファイルを置き換える場合のみ `update` に `--overwrite` を付けます。React などのフレームワーク固有設定も丸ごと置換されるため、対象を `-c` で絞り、事前にバックアップしてください。

- [CLI の設定 ID とオプション](https://github.com/katsu996/common-utils/blob/main/docs/cli/katsu-config.md)
- [旧バージョンからの移行](https://github.com/katsu996/common-utils/blob/main/docs/guides/migration.md)

## 数学関数

```typescript
import { add, sub, sum, average, clamp, roundTo } from "@katsu996/common-utils";

add(5, 3); // 8
sub(10, 4); // 6
sum([1, 2, 3]); // 6
average([1, 2]); // 1.5
clamp(10, 0, 5); // 5
roundTo(1.005, 2); // 1.01
```

同じ関数を `@katsu996/common-utils/math` からもインポートできます。[数学関数の仕様](https://github.com/katsu996/common-utils/blob/main/docs/api/math.md)

## 共有設定

CLI が配置する独立した設定ファイルの代わりに、インストールしたパッケージの設定を継承できます。

| サブパス           | 用途                                           |
| ------------------ | ---------------------------------------------- |
| `/tsconfig`        | TypeScript の `extends`                        |
| `/biome`           | Biome の `extends`                             |
| `/oxlint`          | Oxlint 設定                                    |
| `/vite`、`/vitest` | `mergeConfig` で利用できる JavaScript と型定義 |
| `/mise`            | `mise.toml` のコピー元                         |

```typescript
import baseConfig from "@katsu996/common-utils/vite";
import { mergeConfig } from "vite";

export default mergeConfig(baseConfig, { build: { outDir: "build" } });
```

[セットアップと継承例](https://github.com/katsu996/common-utils/blob/main/docs/getting-started.md) · [ドキュメント一覧](https://github.com/katsu996/common-utils/blob/main/docs/index.md)

## 開発・リリース

[開発手順](./DEVELOPMENT.md) · [リリース手順](./RELEASE.md) · [MIT License](./LICENSE)
