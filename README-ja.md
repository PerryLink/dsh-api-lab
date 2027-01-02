<div align="center">

# dsh-api-lab

**DeepSeek Harness 向け遅延インデックス型 OpenAPI 3.1 / GraphQL API ワークベンチ**

現在バージョン `v0.2.2` · `DSH >=0.3.0-rc.4 <0.4.0-0 || >=0.4.0-alpha.1 <0.5.0-0` · `Node ^24.22.3 || >=26.13.1` · `固定 6 ツール` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · [繁體中文](README-zh-TW.md) · **日本語** · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
DeepSeek Harness `>=0.4.0-rc.1 <0.5.0-0`（`0.4.1-alpha.1` PTC デフォルトモード対応） · Node `^24.22.3 || >=26.13.1` · OpenAPI 3.1 / GraphQL 遅延インデックス＆API デバッグプラグイン
<!-- /automd:compat -->

## 課題と位置づけ

数百のエンドポイントを含む OpenAPI や GraphQL 仕様をすべて個別ツールとしてエージェントへ登録すると、コンテキストが肥大化し誤呼び出しを招きます。`dsh-api-lab` は**ローカル遅延インデックス**により固定 **6 ツール**のみを公開し、オンデマンド検索、単一エンドポイントの Schema 取得、バージョン差分比較、そしてデフォルト `readOnly: true` の安全なリクエスト実行を実現します。

- **ツール肥大化ゼロ**：OpenAPI 3.1、GraphQL SDL（複数行引数・三重引用符 docstring 対応）に加え、Postman v2.0/v2.1 と Insomnia v4 コレクションの直接インポートに対応。
- **平文シークレット露出ゼロ**：認証ヘッダーは `dsh-keyseam`（`perrylinkSecret`）でホスト側から注入。インポート時に `req.auth`・クエリ秘密値・機密ヘッダーを `${credential:REF}` へ自動変換し、`api_export_curl` も機密ヘッダーを自動マスク。
- **多層セキュリティゲート**：`api_request` は各リダイレクトホップで DNS 解決 SSRF 検証（`assertSafeApiUrlWithDns`）とクロスオリジン認証ヘッダー除去を実施し、変更系 HTTP / GraphQL `mutation` は Fail-Closed の `ctx.approval` を強制します。

## アーキテクチャとデータフロー

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-api-lab-flow-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-api-lab-flow-light.svg">
  <img alt="dsh-api-lab 遅延インデックス API ワークベンチ構成図" src="docs/assets/dsh-api-lab-flow-light.svg">
</picture>

1. **仕様の取り込みと解析**：`api_register_spec` で OpenAPI 3.1 / GraphQL / Postman / Insomnia を解析。再帰深度上限（32）、エンドポイント上限（2000）、`__proto__`/`constructor`/`prototype` プロトタイプ汚染対策を内蔵。
2. **オンデマンド検索と要約**：`api_search_endpoints`・`api_get_endpoint_schema`・`api_diff_specs` が `maxSummaryBytes` 以内で必要な情報のみを返却。
3. **SSRF と承認ゲート**：`api_request` は `allowedDomains`、ホップ毎の DNS SSRF 検証、クロスオリジン認証ヘッダー除去、`readOnly` / Fail-Closed `ctx.approval` を順に適用。
4. **安全な実行とマスク済み出力**：`dsh-keyseam` 経由で認証ヘッダーを注入して実行するか、`api_export_curl` で自動マスク済み `curl` を出力。

## クイックスタート

### 1. プラグインをインストール

```bash
dsh plugin --profile <profile> add dsh-api-lab
```

### 2. プロファイルに `cordis.patch.yml` を組み込む

```yaml
- insert:
    - id: perrylink-api-lab
      name: 'dsh-api-lab'
      config:
        enabled: true
        readOnly: true
        allowedDomains: []
        maxSummaryBytes: 8192
```

### 3. 読み取り専用の動作確認

セッションで次のように指示します：
> `api_register_spec` で `./openapi.yaml` を取り込み、`/users` 関連エンドポイントを検索して、`api_export_curl` でマスク済み `curl` コマンドを出力してください。

認証が必要な API では `dsh-keyseam` に認証スロットを設定してください（公開仕様は認証なしでそのまま利用可能です）。

## 主な機能とセキュリティ境界

| ツール名 | 権限レベル | 用途とセキュリティ強化 |
| :--- | :--- | :--- |
| `api_register_spec` | ローカル索引 | OpenAPI 3.1 / GraphQL / Postman / Insomnia を解析・キャッシュ；プロトタイプ汚染対策と深度 32・2000 件上限を強制 |
| `api_search_endpoints` | 読み取り専用 | キーワード・メソッド・パスで遅延インデックスを検索 |
| `api_get_endpoint_schema` | 読み取り専用 | `$ref` を安全に展開し `maxSummaryBytes` 内で単一エンドポイントの Schema を返却 |
| `api_request` | 読み取り / 承認書込 | ホップ毎の `assertSafeApiUrlWithDns` SSRF 検証 + クロスオリジン認証除去 + `dsh-keyseam` 注入 + Fail-Closed `ctx.approval` |
| `api_diff_specs` | 読み取り専用 | 2 バージョン間の追加・削除・破壊的変更を比較 |
| `api_export_curl` | 読み取り専用 | `Authorization`・`X-API-Key`・`Cookie` を自動マスクした `curl` を生成 |

## 設定

| キー | 型 | デフォルト | 説明 |
| :--- | :--- | :--- | :--- |
| `enabled` | `boolean` | `true` | `perrylink-api-lab` プラグインインスタンスの有効 / 無効 |
| `readOnly` | `boolean` | `true` | 既定で `POST`/`PUT`/`PATCH`/`DELETE` と GraphQL `mutation` を遮断；`false` でも Fail-Closed `ctx.approval` を強制 |
| `allowedDomains` | `string[]` | `[]` | `api_request` に許可するドメインのホワイトリスト（検証・ステージング環境に限定推奨） |
| `maxSummaryBytes` | `number` | `8192` | エンドポイント検索・Schema 要約レスポンスの最大バイト上限 |

詳細なツールスキーマと設定リファレンスは [docs/configuration.md](docs/configuration.md) を参照してください。

## 開発とライセンス

```bash
# 型チェック、ビルド、テスト、G1-G8 静的ゲート、11 言語 README 同期検証を実行
pnpm run check

# 11 言語 README 同期検証のみ実行
pnpm run check:readmes
```

- **動作要件**：Node `^24.22.3 || >=26.13.1`、DSH `>=0.3.0-rc.4 <0.4.0-0 || >=0.4.0-alpha.1 <0.5.0-0`、`pnpm@11.28.5`
- **宣言権限**：`network:http-ssrf-guarded`、`credentials:secret-seam`、`approval:api-mutate`
- **ライセンス**：[Apache-2.0](LICENSE)

<!-- automd:footer -->
<!-- /automd:footer -->
