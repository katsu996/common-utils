# 設定ファイルの継承方法

`pnpm add -D @katsu996/common-utils` と利用する各ツールの導入後、[セットアップ例](../getting-started.md)に従い、プロジェクト固有の設定だけを上書きします。以下はすべて `@katsu996/common-utils` からのサブパスです。

| パス        | 配布ファイル                  | 使い方                                                    |
| ----------- | ----------------------------- | --------------------------------------------------------- |
| `/tsconfig` | `tsconfig.base.json`          | [TypeScript](../configuration/typescript.md) の `extends` |
| `/biome`    | `biome.base.jsonc`            | [Biome](../configuration/biome.md) の `extends`（配列）   |
| `/oxlint`   | `oxlint.base.json`            | `.oxlintrc.json` のベースとしてコピー                     |
| `/vite`     | `dist/vite.config.base.mjs`   | [Vite](../configuration/vite.md) の `mergeConfig`         |
| `/vitest`   | `dist/vitest.config.base.mjs` | [Vitest](../configuration/vitest.md) の `mergeConfig`     |
| `/mise`     | `mise.toml`                   | [Mise](../configuration/mise.md) の設定をコピー           |

Vite/Vitest のサブパスは実行用 JavaScript と `.d.mts` 型定義を公開します。`mergeConfig` は配列を連結するため、`test.include` などを置き換える場合はマージ後に明示的に設定してください。

パッケージを継承せずに設定をコピーする場合は [katsu-config](../cli/katsu-config.md) を使います。作成済みのコピーにはパッケージのアップデートが自動反映されません。
