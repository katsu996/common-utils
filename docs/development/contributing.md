# コントリビューションガイド

## 開発環境のセットアップ

```bash
git clone https://github.com/katsu996/common-utils.git
cd common-utils
pnpm install --frozen-lockfile
```

## 開発ワークフロー

### 1. 機能追加/修正

```bash
# コードを書く
# 変更は src/ または bin/ 配下
```

### 2. 品質チェック

```bash
pnpm type-check    # TypeScript 型チェック
pnpm check         # 型チェック + Oxlint + Oxfmt
pnpm test          # テスト実行
pnpm test:coverage # カバレッジ確認
pnpm build         # ビルド確認
pnpm test:package  # 配布パッケージと利用側の確認（要ネットワーク）
```

### 3. コミット

コミットメッセージは日本語の Conventional Commits 形式で、以下のプレフィックスを使用してください:

| プレフィックス | 用途             |
| -------------- | ---------------- |
| `feat:`        | 新機能           |
| `fix:`         | バグ修正         |
| `chore:`       | メンテナンス作業 |
| `docs:`        | ドキュメント更新 |
| `refactor:`    | リファクタリング |
| `test:`        | テスト関連       |
| `ci:`          | CI 設定変更      |

## プロジェクト構造

```
common-utils/
├── src/                  # ソースコード（TypeScript）
│   ├── index.ts          # バレルエクスポート
│   └── math.ts           # 数学ユーティリティ
├── bin/                  # CLI ツール（CommonJS）
│   ├── config.js         # エントリポイント
│   ├── config.cmd        # Windows 用バッチファイル
│   └── cli/              # CLI モジュール
│       ├── commands/     # コマンドハンドラ (init / update)
│       ├── services/     # ビジネスロジック (project.js)
│       ├── ui/           # UI 表示 (theme / prompts / display)
│       ├── utils/        # エラー・プロセス終了処理、ファイルの安全な置換
│       ├── config-files-data.js  # 設定ファイル定義
│       ├── config-files.js       # ファイル状態の取得・検証・書き込み
│       ├── config-plan.js        # 設定の組み合わせ判定と適用計画
│       ├── json.js               # JSON の差分編集
│       ├── dependencies.js       # 依存関係の収集とバージョン解決
│       ├── gitignore.js          # .gitignore の作成・追記
│       └── package.js    # package.json 操作
├── tests/                # テストファイル
│   ├── math.test.ts      # 数学関数のテスト
│   └── config.test.js    # CLI ツールのテスト
├── *.base.*              # 共有設定ファイルテンプレート
└── 設定ファイル          # プロジェクト自身の設定
```

## コーディング規約

### TypeScript

- 厳格な TypeScript 設定に従う（`tsconfig.base.json`）
- 型定義は常に明示的に記述
- `any` 型の使用は最小限に

### Oxlint と Oxfmt

- `.oxlintrc.json` と `.oxfmtrc.json` に従う。`biome.base.jsonc` は配布用
- コミット前に `pnpm check` を必ず実行

### テスト

- 新機能には対応するテストを追加
- CLI ツールの変更には `tests/config.test.js` にテスト追加
- ユーティリティ関数の変更には `tests/math.test.ts` にテスト追加

## プルリクエスト

PR を作成する際は、`.github/PULL_REQUEST_TEMPLATE.md` に従ってください。

### セマンティックバージョニング

- **パッチ** (`1.0.0 → 1.0.1`): バグ修正、後方互換性のある変更
- **マイナー** (`1.0.0 → 1.1.0`): 新機能、後方互換性のある変更
- **メジャー** (`1.0.0 → 2.0.0`): 後方互換性のない変更
