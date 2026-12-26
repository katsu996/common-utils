# リリースガイド

通常は `main` にマージした後、[Publish to npm](https://github.com/katsu996/common-utils/actions/workflows/publish.yml) を `main` から手動実行します。事前のバージョン更新は不要です。

## 公開前のローカル確認（公開なし）

```bash
pnpm install --frozen-lockfile
pnpm test
pnpm publish --dry-run --access public --no-git-checks
pnpm test:package
```

`prepublishOnly` が `pnpm check` と `pnpm build` を実行します。`--dry-run` ではレジストリにアップロードされません。

[初回の Trusted Publisher 設定、リリースと復旧の手順](docs/development/release.md)
