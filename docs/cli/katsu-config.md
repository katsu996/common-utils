# katsu-config — 設定ファイル管理ツール

## 起動方法

```bash
# 未インストールのとき。末尾に katsu-config を付けない
pnpm dlx @katsu996/common-utils
npx @katsu996/common-utils

# ローカルに導入済みのとき
pnpm katsu-config

# グローバルに導入済みのとき
katsu-config
```

Vite の作成と依存関係の追加には pnpm を使用します。`package.json` がない場所から起動するときは `pnpm dlx`、`npx` またはグローバルの実行ファイルを使います。

## コマンド

引数なしでは、カレントディレクトリに `package.json` があれば `update`、なければ `init` を実行します。

```bash
pnpm dlx @katsu996/common-utils list
pnpm dlx @katsu996/common-utils init
pnpm dlx @katsu996/common-utils update -c typescript,biome,vitest --dry-run
pnpm dlx @katsu996/common-utils update -c typescript,biome,vitest
```

| オプション             | 説明                                                                           |
| ---------------------- | ------------------------------------------------------------------------------ |
| `-V`, `--version`      | バージョン表示                                                                 |
| `-h`, `--help`         | ヘルプ表示                                                                     |
| `-c`, `--config <ids>` | カンマ区切りで設定 ID を指定。`oxc` と `biome` は同時指定不可                  |
| `--skip-install`       | 依存関係の導入をスキップ。設定ファイルとスクリプトは適用                       |
| `--overwrite`          | `update` で選択した既存の同名設定ファイルを丸ごと置換。`.gitignore` は追記のみ |
| `-n`, `--dry-run`      | ファイル変更・外部コマンド実行なしでプレビュー                                 |

### `init` — 新規作成

- プロジェクト名は英数字、`_`、`-` の 255 文字以内で、先頭の `-` は不可。空入力は `my-project`。空でない作成先は拒否します。
- 初期選択は OXC と、それ以外の Linter を除く全設定です。Vite が生成する設定は常に保持します。React などの JSX、プラグイン、TypeScript プロジェクト参照を消さないためです。
- `pnpm create vite <名前> --no-immediate` の後、生成された `package.json` を確認します。作成されなければ後続の書き込みを行いません。
- 未設定なら `type` に `module` を設定します。作成先で `pnpm dev` を実行してください。`--skip-install` を使った場合は先に必要な依存を導入してください。

### `update` — 既存プロジェクト

- 読み取り可能な正しい `package.json` が必要です。対話画面の初期選択は既存の設定のみです。Linter がなければ「使用しない」が既定で、Linter だけの導入も可能です。
- 既存設定は既定で保持します。置換する場合はバックアップを取り、`katsu-config update -c mise --overwrite --dry-run` のように対象を絞ってから `--dry-run` を外してください。別拡張子の Vite/Vitest 設定や `biome.json` は置換しません。
- インストールに失敗したら原因を解消し、同じ ID で `update` を再実行します。既存設定でも不足する依存やスクリプトを補完します。ファイルの書き込みやパッケージの更新に失敗した場合、終了コードは `1` です。適用済みの変更は自動的には元に戻りません。

## 設定一覧（`list`）

| ID           | ファイル           | 追加する開発依存                | 追加するスクリプト                                                 |
| ------------ | ------------------ | ------------------------------- | ------------------------------------------------------------------ |
| `typescript` | `tsconfig.json`    | `typescript`, `@types/node`     | `type-check`                                                       |
| `biome`      | `biome.jsonc`      | `@biomejs/biome`                | `lint`, `lint:fix`, `check`, `check:fix`, `format`, `format:check` |
| `oxc`        | `.oxlintrc.json`   | `oxlint`, `oxfmt`               | `lint`, `lint:fix`, `format`, `format:check`                       |
| `mise`       | `mise.toml`        | なし                            | なし                                                               |
| `vite`       | `vite.config.ts`   | `vite`                          | なし                                                               |
| `vitest`     | `vitest.config.ts` | `vitest`, `@vitest/coverage-v8` | `test`, `test:watch`, `test:coverage`                              |
| `gitignore`  | `.gitignore`       | なし                            | なし                                                               |

新規の依存だけをこのパッケージのバージョン指定で固定します。既に宣言された依存のバージョンと同名スクリプトは保持します。CLI の生成ファイルは独立したコピーで、`@katsu996/common-utils` の継承や追加インストールは不要です。

`.gitignore` は `gitignore` 選択時のみ作成・追記します。生成物などを除外し、共有設定ファイルは除外しません。[旧バージョンからの移行](../guides/migration.md)も参照してください。
