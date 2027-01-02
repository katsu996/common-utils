# 開発環境と検証

`mise.toml` に従い Node.js `26.15.1`、pnpm `12.30.0`、Bun `1.5.0` を使用します。Bun は `pnpm fix` と `pnpm fix:check` 用です。

```bash
pnpm install --frozen-lockfile
pnpm check          # 型チェック + Oxlint + Oxfmt
pnpm test           # 単体テスト・CLI 統合テスト
pnpm build          # 数学関数、共有設定、型定義
pnpm test:package   # ビルド後に配布パッケージを検証（ネットワーク、Git が必要）
```

- 自動修正は `pnpm fix`、確認のみは `pnpm fix:check`。リポジトリの設定は `.oxlintrc.json` と `.oxfmtrc.json` です。Biome は利用者向けの選択肢です。
- `pnpm type-check` は `tsconfig.json`（ライブラリ）、`tsconfig.check.json`（共有・開発用設定、TypeScript テスト）、`tsconfig.cli.json`（CLI・検証スクリプトの `checkJs`）を検査します。`tsconfig.configs.json` は共有設定の出力用です。数学関数は CommonJS、Vite/Vitest の共有設定は `.mjs` と `.d.mts` で出力します。
- `pnpm test:package` は一時ディレクトリに `pnpm pack` の成果物を導入し、CLI の `init` と `update`、生成直後の Biome と OXC のフォーマット検査、Git 管理ファイルだけの再構築、共有設定の継承、React + TypeScript のビルド、既存の Vitest 3 と Vite 設定の維持、TypeScript 6.0.3 での型検査、TypeScript 5.4.5 での `@/` の解決を検証します。型エラー、失敗する TSX テスト、`debugger` を意図的に混ぜ、各コマンドが正しい理由で失敗することも確認します。
- `pnpm cli` は毎回リポジトリ内の `sandbox/` を削除して CLI を起動します。保存したいファイルは置かないでください。

## カバレッジ

`pnpm test:coverage` と `pnpm coverage:summary` で HTML、LCOV、JSON サマリーと加重集計を確認できます。CI の Node.js 26 ジョブは Job Summary と `test-coverage-node-26` アーティファクトを出力します。Node.js 26 は公開ドライランの `prepublishOnly` で `check` と `build` を実行し、Node.js 22 / 24 では `type-check`、Bun を使う `fix:check`、テストとビルドで互換性を確認します。

[コントリビューションガイド](docs/development/contributing.md) · [CLI 仕様](docs/cli/katsu-config.md) · [リリース手順](RELEASE.md)
