# リリースプロセス

## 初回設定

GitHub Actions の [Publish to npm](../../.github/workflows/publish.yml) は npm Trusted Publisher (OIDC) を使います。`NPM_TOKEN` は不要です。

1. npm の `@katsu996` スコープに `common-utils` パッケージがあることを確認します。未作成の場合は、権限を持つユーザーがログインし、検証済みの初版を手動で public として公開します。`--dry-run` ではパッケージは作成されません。
2. npm のパッケージ設定で GitHub Actions を Trusted Publisher に登録します。Owner は `katsu996`、Repository は `common-utils`、Workflow は `publish.yml`、Environment は未指定、Allowed actions には `npm publish` を含めます。
3. バージョン更新と GitHub Release 作成には `contents: write`、公開には `id-token: write` が必要です。ブランチ保護の設定も確認します。

## 通常のリリース

1. [ローカル確認](../../RELEASE.md)を実施し、対象変更を `main` にマージします。
2. GitHub Actions → **Publish to npm** → **Run workflow** で `main` を選択します。互換性に応じて `patch`、`minor`、`major` を選びます。ほかのブランチからの公開はスキップされます。
3. CI が起動時の SHA に対して型、Lint、フォーマット、テスト、監査、公開ドライラン、配布パッケージの動作を確認します。
4. `create-tag` が同じ SHA を基に `pnpm version` を実行し、バージョン更新コミットとそのタグを一括で push します。検証中に `main` が進んで push が拒否された場合は、最新の `main` からやり直します。強制 push はしません。
5. `publish` がバージョン更新コミットの SHA をチェックアウトして `pnpm publish` を実行し、成功後に GitHub Release を作成します。

```bash
npm view @katsu996/common-utils versions
pnpm dlx @katsu996/common-utils --version
```

## 障害時

- タグ作成後に失敗した場合、まず npm と GitHub Release を確認します。同じバージョンを二重に公開したり、不要なバージョン更新をしないよう、失敗したジョブだけを再実行します。
- OIDC が使えず手動公開が必要な場合は、未公開であることを確認して対象タグをチェックアウトし、[ローカル確認](../../RELEASE.md)を行います。権限を持つユーザーが `npm login` 後に `pnpm publish --access public --no-git-checks` を実行します。GitHub Release がなければ `gh release create <タグ> --verify-tag --generate-notes` を実行します。
- 問題のある公開版は `npm deprecate @katsu996/common-utils@<バージョン> "理由と推奨バージョン"` で非推奨にし、修正版を新しいバージョンで公開します。削除が必要な場合は [npm の unpublish ポリシー](https://docs.npmjs.com/policies/unpublish) を先に確認してください。
