# OpenAPI / GraphQL 懒索引实验室（dsh-api-lab）

把数百个 OpenAPI 3.1 / GraphQL 端点收进本地懒索引：仅固定注册 6 个轻量工具、杜绝上下文膨胀，凭据经 `dsh-keyseam` 宿主侧注入，写操作强制审批并支持脱敏 cURL 导出。

## 信任与资源边界

| 维度 | 当前规格 |
| :--- | :--- |
| 模型工具占用 | 仅固定注册 **6 个轻量工具**（不受规范端点数影响，上限支持 2000 端点） |
| 默认只读保护 | 默认 `readOnly: true`，阻断 `POST` / `PUT` / `PATCH` / `DELETE` 与 GraphQL `mutation` |
| 凭据隔离 | 鉴权头由 `dsh-keyseam` 在宿主侧注入；导入集合自动替换为 `${credential:REF}`，cURL 导出自动脱敏 |
| 网络安全 | `api_request` 逐跳执行 DNS 解析 SSRF 校验，跨源重定向自动剥离凭据头，支持 `allowedDomains` 白名单 |
| 解析防护 | 内置递归深度 32 层、2000 端点上限与 `__proto__` / `constructor` / `prototype` 原型污染防护 |

![dsh-api-lab 懒索引与安全调试工作台架构](docs/assets/dsh-api-lab-flow-light.svg)

## 为什么不用全量工具导入 OpenAPI

- **杜绝工具膨胀**：把大中型 OpenAPI 或 GraphQL 规范全部注册为工具会瞬间吃满模型上下文；懒索引让 Agent 先搜端点、再按需拉取单端点 Schema（受 `maxSummaryBytes` 约束）。
- **多源集合直导**：除 OpenAPI 3.1 与 GraphQL SDL（支持多行参数与三引号 docstring）外，还支持 Postman v2.0/v2.1 与 Insomnia v4 集合直接导入。
- **变更对比与安全发包**：`api_diff_specs` 一键识别两个版本规范的破坏性变更；关闭 `readOnly` 后所有写操作与 `mutation` 仍强制经过 Fail-Closed `ctx.approval`。

## 快速安装

### 方式一：DSH 官方市场（推荐）

在 DeepSeek Harness 打开 **Discover（插件市场）**，搜索 `dsh-api-lab` 或 `OpenAPI / GraphQL 懒索引实验室`，点击 **Install** 并按提示重启 profile 生效。

### 方式二：CLI 命令安装

```bash
dsh plugin --profile <profile> add dsh-api-lab
```

## 最小配置示例（`cordis.patch.yml`）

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

装完后可在会话中直接试跑只读流程：让 Agent 使用 `api_register_spec` 导入 `./openapi.yaml`，搜索 `/users` 相关端点，并用 `api_export_curl` 导出脱敏 `curl` 命令。

## 6 个核心工具一览

- `api_register_spec`：本地解析并缓存 OpenAPI 3.1 / GraphQL / Postman / Insomnia 规范。
- `api_search_endpoints`：按关键词、HTTP 方法或路径检索本地懒索引。
- `api_get_endpoint_schema`：按需解引用 `$ref` 返回单端点请求/响应 Schema。
- `api_request`：带域名白名单、逐跳 DNS SSRF 防护与写审批门禁的安全发包。
- `api_diff_specs`：对比两版规范的增删改与破坏性变更。
- `api_export_curl`：导出自动脱敏 `Authorization`、`X-API-Key`、`Cookie` 的 `curl` 命令。

## 常用配置项

| 配置键 | 默认值 | 说明 |
| :--- | :--- | :--- |
| `enabled` | `true` | 是否启用 `perrylink-api-lab` 实例 |
| `readOnly` | `true` | 默认阻断写操作与 GraphQL `mutation`；设为 `false` 后仍须经 Fail-Closed 审批 |
| `allowedDomains` | `[]` | 允许 `api_request` 访问的目标域名白名单 |
| `maxSummaryBytes` | `8192` | 单次检索与 Schema 摘要输出的最大字节上限 |

## 安全与隐私边界

- **凭据不入上下文**：鉴权请求头统一经 `dsh-keyseam`（`perrylinkSecret`）在宿主侧注入；导入集合自动将敏感凭据转为 `${credential:REF}`，`api_export_curl` 自动脱敏 `Authorization`、`X-API-Key` 与 `Cookie`。
- **SSRF 与写审批兜底**：`api_request` 逐跳执行 DNS 解析校验并在跨源重定向时剥离凭据头；默认 `readOnly: true` 阻断变更，设为 `false` 后所有写操作与 GraphQL `mutation` 仍强制经 Fail-Closed `ctx.approval`。
