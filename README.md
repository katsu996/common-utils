# @katsu996/common-utils

[![codecov](https://codecov.io/gh/katsu996/common-utils/graph/badge.svg?token=4OAQQ31K86)](https://codecov.io/gh/katsu996/common-utils)

TypeScriptプロジェクト向けの共通ユーティリティ関数と厳格な開発設定のコレクションです。

> **注意**: このパッケージは個人用として作成されており、個人の開発スタイルや設定に最適化されています。

## インストール

`engines` は Node.js `24.24.0`、pnpm `12.30.0`、Bun `1.5.0` に固定しています。異なるバージョンでは、パッケージマネージャーの設定により警告やインストールエラーになる場合があります。Bun は本リポジトリの `fix` と `fix:check` で使用し、ライブラリの実行には不要です。

```bash
pnpm add @katsu996/common-utils
```

## 使用方法

### プロジェクト設定の初期化・更新

package.json の有無によって実行方法が異なります。

**新規プロジェクト作成（package.jsonが無いフォルダ）の場合：**

> `pnpm katsu-config` は package.json が無いフォルダでは実行できません（pnpm がスクリプト解決に package.json を必要とするため `ERR_PNPM_NO_IMPORTER_MANIFEST_FOUND` になります）。

```bash
# パッケージ未インストール
pnpm dlx @katsu996/common-utils katsu-config

# クロスプラットフォーム
npx @katsu996/common-utils katsu-config

# グローバルインストール済みの場合（pnpm add -g @katsu996/common-utils）
katsu-config
```

**既存プロジェクト（package.jsonが有るフォルダ）の場合：**

```bash
# パッケージがインストール済み（ローカルまたはグローバル）
pnpm katsu-config

# パッケージが未インストール
pnpm dlx @katsu996/common-utils katsu-config
```

**サブコマンド（明示的指定）：**

```bash
katsu-config init     # 新規プロジェクト作成
katsu-config update   # 既存プロジェクト更新
katsu-config list     # 設定ファイル一覧表示
```

**新規プロジェクト（package.json未検出）の場合：**

1. **プロジェクト名の入力**
   - プロジェクト名は英数字、ハイフン、アンダースコアのみ使用可能
   - 必須入力項目として検証

2. **設定ファイル選択**
   - デフォルトで全ての設定ファイルが選択状態
   - 複数選択可能（Space キーで選択/解除）

3. **自動インストール（Ora スピナーで進捗表示）**
   - Vite プロジェクト作成
   - 選択したパッケージのインストール
   - npm スクリプトの自動追加

4. **設定完了後の推奨コマンド**

   ```bash
   cd <project-name>
   pnpm dev
   ```

**既存プロジェクト（package.json検出）の場合：**

- 現在の設定ファイル状況を表示
- 更新・追加する設定ファイルを選択
- 新規追加の設定ファイルがあれば自動インストール

作成される設定ファイル：

- `biome.jsonc` - 厳格なリント・フォーマット設定
- `tsconfig.json` - 厳格なTypeScript設定
- `mise.toml` - Node.js、pnpm、Bunのバージョン管理設定
- `vite.config.ts` - Viteビルド設定（ベース継承）
- `vitest.config.ts` - Vitestテスト設定（ベース継承）

### ユーティリティ関数

#### 基本的な使用例

```typescript
import { add, sub } from "@katsu996/common-utils";

// 数値の加算
const sum = add(5, 3); // 8
const negativeSum = add(-2, -3); // -5
const decimalSum = add(1.5, 2.3); // 3.8

// 数値の減算
const diff = sub(10, 4); // 6
const negativeDiff = sub(-5, -3); // -2
const decimalDiff = sub(3.8, 1.5); // 2.3
```

#### 型定義の使用例

```typescript
import { CommonData } from "@katsu996/common-utils";

const user: CommonData = {
  id: "123",
  name: "John Doe",
};
```

#### 数学関数のみをインポート

```typescript
import { add, sub } from "@katsu996/common-utils/math";

const result = add(10, 20); // 30
```

## 設定ファイル

### Biome設定(biome.jsonc)

```jsonc
{
  "extends": ["@katsu996/common-utils/biome"],
}
```

### TypeScript設定(tsconfig.json)

```json
{
  "extends": "@katsu996/common-utils/tsconfig"
}
```

### Mise設定(mise.toml)

```toml
[tools]
node = "24.24.0"
pnpm = "12.30.0"
bun = "1.5.0"
```

### Vite設定(vite.config.ts)

```typescript
import baseConfig from "@katsu996/common-utils/vite";
import { defineConfig, mergeConfig } from "vite";

export default mergeConfig(
  baseConfig,
  defineConfig({
    // プロジェクト固有の設定をここに追加
  }),
);
```

### Vitest設定(vitest.config.ts)

```typescript
import baseConfig from "@katsu996/common-utils/vitest";
import { defineConfig, mergeConfig } from "vitest/config";

export default mergeConfig(
  baseConfig,
  defineConfig({
    // プロジェクト固有の設定をここに追加
  }),
);
```

## エクスポート

このパッケージは以下のパスでアクセス可能です：

| パス                              | 説明                     |
| --------------------------------- | ------------------------ |
| `@katsu996/common-utils`          | メインユーティリティ関数 |
| `@katsu996/common-utils/math`     | 数学関数                 |
| `@katsu996/common-utils/biome`    | Biome設定ファイル        |
| `@katsu996/common-utils/tsconfig` | TypeScript設定ファイル   |
| `@katsu996/common-utils/vite`     | Viteベース設定           |
| `@katsu996/common-utils/vitest`   | Vitestベース設定         |

## よくある質問（FAQ）

### Q: katsu-configコマンドが実行できない

**A:** 以下の方法を試してください：

1. 新規プロジェクト作成（package.jsonが無いフォルダ）の場合、`pnpm katsu-config` は実行できません（pnpm がスクリプト解決に package.json を必要とするため `ERR_PNPM_NO_IMPORTER_MANIFEST_FOUND` になります）。代わりに以下を実行してください：

   ```bash
   pnpm dlx @katsu996/common-utils katsu-config
   ```

2. パッケージがインストール済み（ローカルまたはグローバル）で、package.jsonが有るフォルダの場合：

   ```bash
   pnpm katsu-config
   ```

3. パッケージがインストールされていない場合：

   ```bash
   pnpm dlx @katsu996/common-utils katsu-config
   ```

4. Windows環境の場合、PowerShellまたはコマンドプロンプトを使用してください。

### Q: 設定ファイルを個別に更新したい

**A:** `katsu-config`コマンドを実行すると、既存プロジェクトでは現在の設定ファイル状況が表示され、更新・追加するファイルを選択できます。

### Q: 既存の設定ファイルは上書きされますか？

**A:** はい、選択した設定ファイルは上書きされます。カスタマイズした設定がある場合は、事前にバックアップを取ることを推奨します。

### Q: どのバージョンのNode.jsが必要ですか？

**A:** Node.js `24.24.0` を使用してください。CI では互換性確認のため Node.js `22` と `24`、pnpm `12`、Bun `1` の各メジャー系列でテストします。公開パッケージの `engines` は上記の完全固定のままです。

## トラブルシューティング

### 依存関係のインストールエラー

```bash
# キャッシュをクリアして再インストール
pnpm store prune
rm -rf node_modules pnpm-lock.yaml
pnpm install
```

### TypeScript型エラー

```bash
# distディレクトリを削除して再ビルド
rm -rf dist
pnpm build
pnpm type-check
```

### Biomeリントエラー

```bash
# 自動修正を試行
pnpm lint:fix
pnpm format
```

### katsu-configが設定ファイルを作成しない

1. 実行時のディレクトリに書き込み権限があるか確認
2. package.jsonが正しく検出されているか確認
3. エラーメッセージを確認し、手動でインストールコマンドを実行

### Viteプロジェクトの作成に失敗する

1. pnpmが正しくインストールされているか確認：`pnpm --version`
2. ネットワーク接続を確認
3. 手動でプロジェクトを作成：`pnpm create vite`

## ベストプラクティス

### 設定ファイルの管理

- プロジェクト固有の設定が必要な場合、ベース設定を継承した後、必要な部分のみ上書きしてください
- チーム全体で同じ設定を使用する場合、このパッケージの設定を推奨します

### ユーティリティ関数の使用

- 基本的な数学演算は`add`と`sub`関数を使用してください
- より複雑な計算が必要な場合は、プロジェクト固有の関数として実装してください
- 型安全性を保つため、TypeScriptの型チェックを有効にしてください

### 開発ワークフロー

1. **新規プロジェクト開始時**：

   ```bash
   pnpm dlx @katsu996/common-utils katsu-config  # 設定ファイルの初期化（package.jsonが無いフォルダではpnpm katsu-configは使用不可）
   pnpm install       # 依存関係のインストール
   ```

2. **コード品質チェック**：

   ```bash
   pnpm check         # 型チェック + リント
   pnpm test          # テスト実行
   ```

3. **コミット前**：
   ```bash
   pnpm format        # コードフォーマット
   pnpm check         # 品質チェック
   ```

### セキュリティ

- 定期的に依存関係の脆弱性をチェック：`pnpm audit`
- 依存関係を最新の状態に保つ
- セキュリティアップデートがある場合は速やかに適用

## テストカバレッジ

ローカルでは、次のコマンドでHTML、LCOV、JSONサマリーを `coverage/` に生成し、パッケージ別・全体の加重集計を確認できます。

```bash
pnpm test:coverage
pnpm coverage:summary
```

`main` ブランチへのPushまたはPull Requestでは、CIワークフローが同じ計測を自動実行します。GitHubの **Actions** タブで対象のCIワークフローを開き、**Job Summary** で全体・パッケージ別カバレッジを確認してください。詳細を確認する場合は、**Artifacts** から `test-coverage-node-24` をダウンロードし、展開後の `index.html` をブラウザで開きます。LCOVデータは同じ成果物内の `lcov.info`、集計元のJSONは `coverage-summary.json` にあります。

## 開発者向け情報

開発に関する詳細は [DEVELOPMENT.md](./DEVELOPMENT.md) を参照してください。

## ライセンス

MIT License
