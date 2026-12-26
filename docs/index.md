# @katsu996/common-utils

TypeScript プロジェクト向けの共通ユーティリティ関数と厳格な開発設定のコレクションです。

## 概要

本パッケージは以下の 3 つの責務を持ちます:

1. **ユーティリティ関数ライブラリ** - `add`, `sub`, `sum` などの数学関数
2. **共有設定ファイルテンプレート** - Biome, Oxlint, TypeScript, Vite, Vitest, Mise の厳格なベース設定
3. **CLI 設定ツール (`katsu-config`)** - 対話形式で設定ファイルを管理するツール

## ドキュメント一覧

### スタートガイド

- [インストールとセットアップ](getting-started.md)

### CLI ツール

- [katsu-config - 設定ファイル管理ツール](cli/katsu-config.md)

### API リファレンス

- [数学ユーティリティ](api/math.md)

### 設定ファイルガイド

- [Biome 設定](configuration/biome.md)
- [TypeScript 設定](configuration/typescript.md)
- [Vite 設定](configuration/vite.md)
- [Vitest 設定](configuration/vitest.md)
- [Mise 設定](configuration/mise.md)

### 開発者向け

- [コントリビューションガイド](development/contributing.md)
- [リリースプロセス](development/release.md)
- [各設定ファイルの継承方法](development/config-inheritance.md)

### ガイド

- [既存プロジェクトへの移行ガイド](guides/migration.md)

## 関連リンク

- [GitHub リポジトリ](https://github.com/katsu996/common-utils)
- [npm パッケージ](https://www.npmjs.com/package/@katsu996/common-utils)
- [Issue 報告](https://github.com/katsu996/common-utils/issues)
