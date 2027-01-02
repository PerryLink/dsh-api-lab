<div align="center">

# dsh-api-lab

**面向 DeepSeek Harness 的 OpenAPI 3.1 / GraphQL 懶索引與安全除錯工作台**

目前版本 `v0.2.2` · `DSH >=0.3.0-rc.4 <0.4.0-0 || >=0.4.0-alpha.1 <0.5.0-0` · `Node ^24.22.3 || >=26.13.1` · `固定 6 工具` · `Apache-2.0`

[简体中文](README.md) · [English](README-en.md) · **繁體中文** · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
DeepSeek Harness `>=0.4.0-rc.1 <0.5.0-0`（相容 `0.4.1-alpha.1` PTC 預設模式） · Node `^24.22.3 || >=26.13.1` · OpenAPI 3.1 / GraphQL 懶索引與介面除錯外掛
<!-- /automd:compat -->

## 痛點與定位

直接把包含數百個端點的 OpenAPI 或 GraphQL 規範全部註冊為 Agent 工具，會迅速撐爆模型上下文並引發誤呼叫。`dsh-api-lab` 採用**本地懶索引架構**，僅固定暴露 **6 個輕量工具**，讓 Agent 按需檢索端點、拉取單端點 Schema、比對版本差異並安全發送請求，同時預設開啟 `readOnly: true` 與多重網路/憑證隔離防護。

- **零上下文膨脹**：支援 OpenAPI 3.1、GraphQL SDL（含多行參數與三引號 docstring），以及 Postman v2.0/v2.1 與 Insomnia v4 集合直導。
- **憑證零明文暴露**：鑑權請求標頭經 `dsh-keyseam`（`perrylinkSecret`）於宿主端注入，匯入集合時自動將 `req.auth`、查詢參數與敏感標頭脫敏為 `${credential:REF}`，`api_export_curl` 自動遮罩敏感標頭。
- **縱深安全門禁**：`api_request` 逐跳執行 DNS 解析 SSRF 校驗（`assertSafeApiUrlWithDns`）並在跨來源重新導向時剝離憑證標頭；寫入操作與 GraphQL `mutation` 強制經過 Fail-Closed `ctx.approval`。

## 架構與資料流

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-api-lab-flow-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-api-lab-flow-light.svg">
  <img alt="dsh-api-lab 懶索引與安全除錯工作台架構圖" src="docs/assets/dsh-api-lab-flow-light.svg">
</picture>

1. **規範匯入與解析**：透過 `api_register_spec` 解析 OpenAPI 3.1、GraphQL 或 Postman/Insomnia 匯出集合，內建遞迴深度（32 層）、端點數（2000 筆）上限與 `__proto__`/`constructor`/`prototype` 原型污染防護。
2. **按需檢索與 Schema 摘要**：`api_search_endpoints`、`api_get_endpoint_schema` 與 `api_diff_specs` 僅回傳命中的精簡摘要（受 `maxSummaryBytes` 約束），避免浪費 Token。
3. **SSRF 與寫入審批門禁**：`api_request` 依序校驗 `allowedDomains` 白名單、逐跳 DNS SSRF 防護、跨來源重新導向憑證剝離，以及 `readOnly` / Fail-Closed `ctx.approval` 審批。
4. **安全執行與脫敏匯出**：透過 `dsh-keyseam` 於宿主端注入真實憑證發起請求，或使用 `api_export_curl` 匯出自動脫敏的 `curl` 指令。

## 3 分鐘上手

### 1. 安裝外掛

```bash
dsh plugin --profile <profile> add dsh-api-lab
```

### 2. 在 Profile 中掛載 `cordis.patch.yml`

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

### 3. 發送唯讀驗活指令

在工作階段中直接輸入：
> 使用 `api_register_spec` 匯入 `./openapi.yaml`，搜尋所有 `/users` 相關端點，並用 `api_export_curl` 匯出脫敏 `curl` 指令。

如需除錯帶鑑權標頭的介面，配合 `dsh-keyseam` 配置憑證槽位即可（公開規範無需鑑權即可直接除錯）。

## 核心能力與安全邊界

| 工具名 | 權限等級 | 用途與安全機制 |
| :--- | :--- | :--- |
| `api_register_spec` | 本地索引 | 解析並快取 OpenAPI 3.1 / GraphQL / Postman / Insomnia；內建原型污染、深度 32 與 2000 端點上限防護 |
| `api_search_endpoints` | 唯讀 | 依關鍵字、方法或路徑檢索本地懶索引 |
| `api_get_endpoint_schema` | 唯讀 | 按需解參考 `$ref` 並回傳單端點請求/回應 Schema（受 `maxSummaryBytes` 約束） |
| `api_request` | 唯讀 / 審批寫 | 逐跳 `assertSafeApiUrlWithDns` SSRF 校驗 + 跨來源重新導向剝離憑證 + `dsh-keyseam` 注入 + Fail-Closed `ctx.approval` |
| `api_diff_specs` | 唯讀 | 比對兩個版本 API 規範的增刪改與破壞性變更 |
| `api_export_curl` | 唯讀 | 匯出自動脫敏 `Authorization`、`X-API-Key`、`Cookie` 的 `curl` 指令 |

## 設定

| 鍵 | 類型 | 預設值 | 說明 |
| :--- | :--- | :--- | :--- |
| `enabled` | `boolean` | `true` | 是否啟用 `perrylink-api-lab` 外掛執行個體 |
| `readOnly` | `boolean` | `true` | 預設阻斷 `POST`/`PUT`/`PATCH`/`DELETE` 與 GraphQL `mutation`；設為 `false` 後仍強制經 Fail-Closed `ctx.approval` |
| `allowedDomains` | `string[]` | `[]` | 允許 `api_request` 存取的目標網域白名單（建議僅填入測試或預發環境網域） |
| `maxSummaryBytes` | `number` | `8192` | 單次端點檢索與 Schema 摘要輸出的最大位元組數上限 |

完整工具參數與配置參考見 [docs/configuration.md](docs/configuration.md)。

## 開發與授權

```bash
# 類型檢查、建置、單測、G1–G8 靜態門禁與 11 語 README 同步校驗
pnpm run check

# 單獨執行 11 語 README 同步校驗
pnpm run check:readmes
```

- **執行環境**：Node `^24.22.3 || >=26.13.1`，DSH `>=0.3.0-rc.4 <0.4.0-0 || >=0.4.0-alpha.1 <0.5.0-0`，`pnpm@11.28.5`
- **聲明權限**：`network:http-ssrf-guarded`、`credentials:secret-seam`、`approval:api-mutate`
- **開源授權**：[Apache-2.0](LICENSE)

<!-- automd:footer -->
<!-- /automd:footer -->
