# Mise 設定

`@katsu996/common-utils/mise` として公開されている Mise（旧 rtx）のバージョン管理設定です。

## 継承方法

```bash
# mise.toml
# tools セクションをプロジェクトに追加する場合は以下を参照
```

本パッケージの `exports` から直接設定ファイルを参照できますが、Mise の継承機構は TOML の `extends` 機能に依存しないため、内容を参考にプロジェクトの `mise.toml` に直接記述してください。

## 設定内容

```toml
[tools]
node = "24.24.0"
pnpm = "12.30.0"
bun = "1.4.5"
```

### node

- `.node-version` と同じ Node.js `24.24.0` に固定します。
- `devEngines.runtime.version` のみメジャー `24` を指定し、`pnpm-lock.yaml` で `24.24.0` に解決します。

### pnpm

- `packageManager` と同じ pnpm `12.30.0` に固定します。

### bun

- 本リポジトリの `fix` と `fix:check` に使用する Bun を `1.4.5` に固定します。

## プロジェクトでの使用例

```toml
[tools]
node = "24.24.0"
pnpm = "12.30.0"
bun = "1.4.5"

# プロジェクト固有のツールを追加
python = "3.12"
```

## 注意事項

- Mise がインストールされていない環境では動作しません
- プロジェクトルートに `mise.toml` を配置してください
- `katsu-config` で Mise 設定を選択すると、この 3 ツールを指定した `mise.toml` がプロジェクトにコピーされます
