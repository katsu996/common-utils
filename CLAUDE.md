# @katsu996/common-utils 開発ガイド

- 開発環境と検証手順は [DEVELOPMENT.md](DEVELOPMENT.md)、リリースは [RELEASE.md](RELEASE.md) を参照。
- CLI の仕様と設定一覧は [docs/cli/katsu-config.md](docs/cli/katsu-config.md) を正とする。未インストールなら `pnpm dlx @katsu996/common-utils`、導入済みなら `pnpm katsu-config`。
- 設定 ID・依存・スクリプトは `bin/cli/config-files-data.js` に集約。`init` は Vite テンプレートを保持し、`update` の上書きには `--overwrite` が必要。既存の依存バージョンとスクリプトは変更しない。
- CLI は CommonJS。共有 Vite/Vitest 設定は `.mts` を CLI 用テンプレートとし、継承用には JavaScript と型定義を配布する。
- 変更後は `pnpm check`、`pnpm test`、`pnpm build` を実行。CLI・配布設定を変更したら `pnpm test:package` も実行する。
- コミットメッセージは日本語の Conventional Commits を使用する。
