# dsh-api-lab 配置与工具参考

本文件收录 `dsh-api-lab`（Cordis Row ID：`perrylink-api-lab`）的完整配置项、安全边界与 6 个工具说明。

## 插件配置（`cordis.patch.yml`）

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

| 键名 | 类型 | 默认值 | 说明 |
| :--- | :--- | :--- | :--- |
| `enabled` | `boolean` | `true` | 是否启用本插件。 |
| `readOnly` | `boolean` | `true` | 只读安全模式。为 `true` 时拦截 `POST`/`PUT`/`PATCH`/`DELETE` 与 GraphQL `mutation`；设为 `false` 后，变更类请求仍强制触发 Fail-Closed `ctx.approval` 审批。 |
| `allowedDomains` | `string[]` | `[]` | 可选外联域名白名单；配合内置 SSRF 守卫共同限制目标端点。 |
| `maxSummaryBytes` | `number` | `8192` | 单次工具返回摘要的最大字节数上限，用于控制对话上下文体积（G8）。 |

## 工具清单（6 个）

| 工具名 | 访问权限 | 说明 |
| :--- | :--- | :--- |
| `api_register_spec` | 本地索引 | 注册并本地懒索引 OpenAPI 3.1 或 GraphQL Schema，不将端点直接展开为工具列表。 |
| `api_search_endpoints` | 只读 | 按关键词或路径检索已索引的 API 端点。 |
| `api_get_endpoint_schema` | 只读 | 按需读取单个端点的请求/响应 Schema 定义。 |
| `api_request` | 只读 / 审批写 | 发起受 SSRF 守卫与 `dsh-keyseam` 凭据注入保护的 HTTP/GraphQL 请求；变更请求在写模式下须经 `ctx.approval`。 |
| `api_diff_specs` | 只读 | 对比两个版本 OpenAPI/GraphQL 规范的端点与字段变更。 |
| `api_export_curl` | 只读 | 导出可复现的 `curl` 命令，自动脱敏 `Authorization`、`X-API-Key` 与 `Cookie` 请求头。 |
