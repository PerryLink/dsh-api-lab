# dsh-api-lab

[![License](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](LICENSE) [![DSH plugin](https://img.shields.io/badge/dsh--plugin-✅-green)](https://github.com/topics/dsh-plugin)

[English](README-en.md)

<!-- automd:compat -->
DeepSeek Harness `>=0.4.0-rc.1 <0.5.0-0`（兼容 `0.4.1-alpha.1` PTC 默认模式） · Node `^24.22.3 || >=26.13.1` · OpenAPI 3.1 / GraphQL 懒索引与接口调试插件
<!-- /automd:compat -->

## 简介

`dsh-api-lab`是面向 OpenAPI 3.1 与 GraphQL 接口调试的 DeepSeek Harness 插件。插件通过本地懒索引按需检索端点与 Schema，避免把数百个 API 端点直接注册为 Agent 工具导致上下文膨胀，并结合 `dsh-keyseam` 密钥隔离注入、SSRF 防护与 Fail-Closed `ctx.approval` 审批机制保障调用安全。

## 快速上手

1. 安装插件：

```bash
dsh plugin --profile <profile> add dsh-api-lab
```

2. 在 Profile 中挂载 `cordis.patch.yml`（默认 `readOnly: true`）：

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

3. 如需调用带鉴权请求头的接口，请先安装并配置 `dsh-keyseam`（无鉴权的公开 OpenAPI/GraphQL 规范可直接本地调试）。在会话中发一条只读验活指令（例如：“用 `api_register_spec` 导入 `./openapi.yaml`，再检索所有 `/users` 相关端点并导出脱敏 curl”）。


### 从 DSH Desktop 市场安装

所有 PerryLink 插件均可在 DSH Desktop 内置市场中浏览：**市场 → 来源 → 添加来源 → 粘贴** `https://perrylink-dsh-catalog.perrylink.workers.dev/catalog-source.json` **→ 选中**。安装仍需通过市场的 npm 身份校验与你的确认。

## 核心能力

- **零上下文膨胀的本地懒索引**：将大型 OpenAPI 3.1 / GraphQL 规范索引在本地，仅暴露 6 个固定工具并按需读取单端点 Schema。
- **凭据隔离注入与自动脱敏**：鉴权请求头统一经由 `dsh-keyseam`（`perrylinkSecret`）在宿主侧注入；`api_export_curl` 自动脱敏 `Authorization`、`X-API-Key` 与 `Cookie`。
- **SSRF 防护与三层写拦截**：内置 SSRF 拦截；默认 `readOnly: true` 阻断 `POST`/`PUT`/`PATCH`/`DELETE` 及 GraphQL `mutation`，开启写模式后变更调用仍强制经 Fail-Closed `ctx.approval`。
- **规范版本差异对比**：内置 `api_diff_specs`，便于在接口升级前快速识别破坏性变更。
- **Postman / Insomnia 集合直导（`0.2.0`）**：支持将 Postman v2.0/v2.1 与 Insomnia v4 导出集合直接转换为 OpenAPI 3.1 规范，并将敏感认证头自动脱敏为 `${credential:REF}` 引用。

## 工作原理

1. `api_register_spec` 解析并缓存 OpenAPI 3.1 或 GraphQL 文档，建立可检索的本地端点索引。
2. `api_search_endpoints` 与 `api_get_endpoint_schema` 按需返回匹配端点及精简 Schema（受 `maxSummaryBytes` 约束）。
3. `api_request` 先校验 SSRF 策略、`allowedDomains` 白名单及只读/审批门禁，再通过 `dsh-keyseam` 注入鉴权头并执行请求。

## 命令、工具与界面

插件注册 6 个工具，无独立 Web UI 或 CLI 子命令：

| 工具名 | 权限 | 用途 |
| :--- | :--- | :--- |
| `api_register_spec` | 本地索引 | 注册并懒索引 OpenAPI 3.1 / GraphQL 规范 |
| `api_search_endpoints` | 只读 | 按关键词或路径检索端点 |
| `api_get_endpoint_schema` | 只读 | 获取单个端点的请求/响应 Schema |
| `api_request` | 只读 / 审批写 | 发起受 SSRF 与 `dsh-keyseam` 保护的 HTTP/GraphQL 请求 |
| `api_diff_specs` | 只读 | 对比两个版本 API 规范的差异 |
| `api_export_curl` | 只读 | 导出自动脱敏凭据头的 `curl` 命令 |

## 配置

常用配置项：`enabled`、`readOnly`（默认 `true`）、`allowedDomains`、`maxSummaryBytes`（默认 `8192`）。

完整配置说明与工具参数见 [配置与工具参考](docs/configuration.md)。

## 安全边界、权限与已知限制

- **声明权限**：`network:http-ssrf-guarded`、`credentials:secret-seam`、`approval:api-mutate`。
- **写操作默认关闭**：默认 `readOnly: true` 拦截全部写方法与 GraphQL `mutation`；即使切换为 `readOnly: false`，所有变更请求仍须通过 Fail-Closed `ctx.approval`。
- **零明文回显**：鉴权头由 `dsh-keyseam` 注入，导出 `curl` 时自动屏蔽敏感请求头。

## 兼容性

- **DeepSeek Harness**：`>=0.4.0-rc.1 <0.5.0-0`（兼容 `0.4.1-alpha.1` PTC 默认模式）
- **Node.js**：`^24.22.3 || >=26.13.1`
- **包管理器**：`pnpm@11.28.5`

## 扩展与进阶

- **限定可访问环境**：在 `allowedDomains` 中仅填入测试或预发环境域名，防止误触生产接口。
- **联动密钥管理**：配合 `dsh-keyseam` 配置多环境凭据槽位，在无明文密钥暴露的前提下切换调试目标。

## FAQ

**为什么不把 OpenAPI 里的每个端点都注册成一个独立工具？**
中大型 OpenAPI 文档常包含数百个端点，全部注册为工具会迅速耗尽模型上下文窗口；懒索引模式仅固定暴露 6 个工具，按需拉取目标端点 Schema。

**开启 `readOnly: false` 后，Agent 会自动执行 `DELETE` 请求吗？**
不会。开启写模式后，所有 `POST`/`PUT`/`PATCH`/`DELETE` 与 GraphQL `mutation` 仍会强制进入 Fail-Closed `ctx.approval` 人工审批。

## 生态与互操作

`dsh-api-lab` 属于 [PerryLink](https://github.com/PerryLink) 维护的 DeepSeek Harness 插件家族，与 `dsh-keyseam`（密钥隔离注入）及 `dsh-browserbox`（受控浏览器调试）原生协同。

## 开发与许可证

本地全量验证（类型检查、单元测试与 G1–G8 静态门禁）：

```bash
pnpm run check
```

本项目基于 [Apache-2.0](LICENSE) 许可证开源。

<!-- automd:footer -->
<!-- /automd:footer -->
