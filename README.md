# dsh-api-lab（OpenAPI / GraphQL 懒索引与接口调试）

> **npm 包名**：`dsh-api-lab` · **Cordis Row ID**：`perrylink-api-lab` · **Wave 3 (P1)**

## 能力边界与安全模型
- 本地懒索引 OpenAPI 3.1 / GraphQL，避免把数百个端点直接注册成 DSH 工具导致上下文膨胀（G8）。
- 鉴权头统一走 `dsh-keyseam` 注入，`api_export_curl` 自动脱敏 `Authorization` / `X-API-Key` / `Cookie`（G6）。
- 内置 SSRF 拦截；`POST/PUT/PATCH/DELETE` 与 GraphQL `mutation` 在只读模式被拦截，开启写模式后强制 `ctx.approval`（G5）。

## 工具清单（6 个）
`api_register_spec` · `api_search_endpoints` · `api_get_endpoint_schema` · `api_request` · `api_diff_specs` · `api_export_curl`
