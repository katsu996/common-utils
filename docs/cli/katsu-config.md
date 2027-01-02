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
| `-c`, `--config <ids>` | カンマ区切りで設定 ID を1件以上指定。`oxc` と `biome` は同時指定不可           |
| `--skip-install`       | 依存関係の導入をスキップ。設定ファイルとスクリプトは適用                       |
| `--overwrite`          | `update` で選択した既存の同名設定ファイルを丸ごと置換。`.gitignore` は追記のみ |
| `-n`, `--dry-run`      | ファイル変更・外部コマンド実行なしでプレビュー                                 |

### `init` — 新規作成

- プロジェクト名は英数字、`_`、`-` の 255 文字以内で、先頭の `-` は不可。空入力は `my-project`。空でない作成先は拒否します。
- 初期選択は OXC と、それ以外の Linter を除く全設定です。Vite が生成する設定は常に保持します。React などの JSX、プラグイン、TypeScript プロジェクト参照を消さないためです。
- `pnpm create vite <名前> --no-immediate` の後、生成された `package.json` を確認します。作成されなければ後続の書き込みを行いません。
- 未設定なら `type` に `module` を設定します。作成先で `pnpm dev` を実行してください。`--skip-install` を使った場合は先に必要な依存を導入してください。

### `update` — 既存プロジェクト

- 読み取り可能な正しい `package.json` が必要です。依存バージョンやスクリプトの値が文字列でない場合や、ルートの `scripts`、`type`、`devDependencies`、`dependencies`、`optionalDependencies`、`peerDependencies` のいずれかが重複する場合は書き込み前に中止します。対話画面の初期選択は既存の設定のみです。Linter がなければ「使用しない」が既定で、Linter だけの導入も可能です。
- 既存設定は既定で保持します。置換する場合はバックアップを取り、`katsu-config update -c mise --overwrite --dry-run` のように対象を絞ってから `--dry-run` を外してください。別拡張子の Vite/Vitest 設定、`biome.json`、`oxlint.config.ts` は置換しません。
- 対話で選択を確定した後に `package.json` を再読み込みし、最新の依存とスクリプトを保持します。書き込み前に全選択設定のファイル種別、変更の有無、依存とスクリプトの追加条件を確認し、必要なテンプレートを読み込みます。選択後の設定ファイルの編集や差し替えを検出した場合は中止します。`package.json` に変更が必要な場合は、`--dry-run` でも設定の適用前に書き込み権限を確認します。書き込み直前にも設定を再確認し、依存導入後は最新の `package.json` と `tsconfig.json` のプロジェクト参照からスクリプトの追加条件を再判定します。
- CLI が既存設定を上書きする場合と `package.json` にスクリプトや `type` を追加する場合は、同じディレクトリの一時ファイルに書き込み、元ファイルの変更を再確認してから置換します。ファイルと親ディレクトリの両方に書き込み権限が必要です。新規作成、`.gitignore` の追記、pnpm 自身による書き込みはこの置換の対象外です。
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

CLI の生成ファイルは独立したコピーです。既存プロジェクト全体のフォーマットは実行しません。`package.json` のスクリプトは不足分だけ追記し、既存の数値表記や複数行のインデント・改行コードを維持します。pnpm が依存導入後に1行で出力した場合は空白と改行を整えます。既に宣言された依存のバージョンと同名スクリプトは保持し、新規の依存だけを原則このパッケージの指定で固定します。同じ依存を複数の欄で宣言している場合、バージョン判定では `devDependencies`、`dependencies`、`optionalDependencies`、`peerDependencies` の順に優先します。

### 設定の組み合わせと例外

- **TypeScript**: 独立したコピーの `@/*` は TypeScript 5.4 でも使える `./src/*` に設定します。既存の TypeScript が 5.6 未満の場合、未導入の `@types/node` は互換性のため 24.19.5 を選び、既存の型依存は保持します。新規・互換性のある TypeScript では Node 26 の型を使用します。生成時に `node`、Vitest のグローバル API を使う構成では `vitest/globals` の型を有効にします。参照がなければ `tsc --noEmit` を使います。保持する設定はコメントや末尾カンマを含む JSONC として読み取り、`typescript` 選択時に解析できない場合やルートがオブジェクトでない場合は書き込み前に中止します。
- **TypeScript のプロジェクト参照**: `tsc -b --noEmit` を追加するのは、ルートが参照専用（`files: []`、`include` なしまたは空。`extends` がある場合は `include: []` が必要）で、各参照先の JSONC を読み取れて、そこから先の参照がない場合だけです。複数段の参照などでは `TS6310` を避けるため、手動設定を案内します。TypeScript 5.6 以上と宣言または宣言を満たす実体から確認できることも必要です。新規導入のプレビューでは導入予定版を使い、導入後に再判定します。未宣言で `--skip-install` なら追加しません。既存の `type-check` は変更しません。
- **Vitest**: 先に CLI で作成した Vitest 設定がテンプレートと同じ場合も、新規生成する `tsconfig.json` に `vitest/globals` を追加します。`--skip-install` などで Vitest が未登録のままなら、案内に従い `katsu-config update -c vitest` で導入してください。逆に既存の `tsconfig.json` を保持する場合は自動編集しません。グローバル API を使うときは、案内に従い対象の `compilerOptions.types` に `vitest/globals` を追加してください。
- **Vite との併用**: 複数の設定がある場合、Vite は `js → mjs → ts → cjs → mts → cts`、Vitest は `ts → mts → cts → js → mjs → cjs` の順で判定します。Vitest は `vitest.config.*` がない場合も同じ順序で `vite.config.*` を探します。Vitest が読み込む Vite 設定が CLI テンプレートと異なる場合、プラグインや `test` 設定を隠さないように `vitest.config.ts` の新規作成を保留します。依存とスクリプトは補完します。必要な `test` 設定は既存の Vite 設定に追加してください。
- **pnpm Catalogs**: `catalog:` と `catalog:名前` はインストール済みの実体を互換性の判定に使います。カタログの内容は直接解析しないため、カタログ変更後や未導入の場合は先に `pnpm install` を実行してください。宣言自体は変更しません。
- **Vitest 3 と TypeScript**: `typescript` 単独でも既存の Vitest との互換性を判定します。判定に使う Vitest や TypeScript の実体が宣言の固定値または範囲と異なる場合は、先に `pnpm install` を実行してください。Vitest 3 を検出した場合、新規の TypeScript は `6.0.3` を使用します。TypeScript 7 では `@types/chai` と `containSubset` の型定義が衝突するためです。既存の TypeScript 7 は変更せず警告します。必要に応じて Vitest とカバレッジを一緒に 4 系へ更新するか、TypeScript 6.0.3 を使用してください。
- **カバレッジ**: Vitest と `@vitest/coverage-v8` の一方があれば、その固定バージョンまたは宣言範囲を満たすインストール済みバージョンに合わせて他方を追加します。古い `node_modules` などで特定できないときは先に `pnpm install` を実行してください。各パッケージのインストール済みバージョンが宣言の固定値または範囲を満たすかを確認し、両方がインストール済みなら実体同士も比較します。不一致が判明した場合は `--skip-install` でも自動変更せずに中止します。導入を省く場合の互換性判定でも、宣言範囲より両者のいずれかで確定したバージョンを優先します。依存導入後にも両者のバージョンを確認します。
- **Biome**: `biome.json` と `biome.jsonc` が両方ある場合は Biome と同じく `biome.json` を優先し、`--overwrite` でもどちらも変更しません。Vitest 設定をテンプレートから生成する場合、または既存の Vitest 設定がテンプレートと一致する場合、生成する `biome.jsonc` では `*.test.*` と `*.spec.*` に限り Vitest のグローバル API を許可します。既存の Biome 設定を保持する場合は[手動設定例](../configuration/biome.md#vitest-のグローバル-api)を参照してください。
- **OXC**: `.oxlintrc.json` と `oxlint.config.ts` が両方ある場合、`oxc` を選択すると書き込み前に中止します。どちらか一方だけを残してください。生成する Oxlint 設定で `node_modules`、`dist`、`build`、`coverage` を除外します。`.gitignore` は不要です。
- **Git**: `gitignore` 選択時のみ `.gitignore` を作成・追記し、`--dry-run` では追加予定を表示します。先頭の UTF-8 BOM は判定時に無視します。既存の `!` で始まる例外を無効にしないよう、否定パターンがある場合は追記を保留します。表示された候補を確認して必要な行だけ手動で追加してください。

[旧バージョンからの移行](../guides/migration.md)も参照してください。
