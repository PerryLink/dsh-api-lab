<div align="center">

# dsh-api-lab

**面向 DeepSeek Harness 的 OpenAPI 3.1 / GraphQL 懒索引与安全调试工作台**

当前版本 `v0.2.1` · `DSH >=0.3.0-rc.4 <0.4.0-0 || >=0.4.0-alpha.1 <0.5.0-0` · `Node ^24.22.3 || >=26.13.1` · `固定 6 工具` · `Apache-2.0`

**简体中文** · [English](README-en.md) · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
DeepSeek Harness `>=0.4.0-rc.1 <0.5.0-0`（兼容 `0.4.1-alpha.1` PTC 默认模式） · Node `^24.22.3 || >=26.13.1` · OpenAPI 3.1 / GraphQL 懒索引与接口调试插件
<!-- /automd:compat -->

## 痛点与定位

直接把包含数百个端点的 OpenAPI 或 GraphQL 规范全部注册为 Agent 工具，会瞬间撑爆模型上下文并引发误调用。`dsh-api-lab` 采用**本地懒索引架构**，仅固定暴露 **6 个轻量工具**，让 Agent 按需检索端点、拉取单端点 Schema、对比版本差异并安全发包，同时默认开启 `readOnly: true` 与多重网络/凭据隔离防护。

- **零上下文膨胀**：支持 OpenAPI 3.1、GraphQL SDL（含多行参数与三引号 docstring），以及 Postman v2.0/v2.1 与 Insomnia v4 集合直导。
- **凭据零明文暴露**：鉴权请求头经 `dsh-keyseam`（`perrylinkSecret`）在宿主侧注入，导入集合时自动将 `req.auth`、查询参数与敏感请求头脱敏为 `${credential:REF}`，`api_export_curl` 自动屏蔽敏感头。
- **纵深安全门禁**：`api_request` 逐跳执行 DNS 解析 SSRF 校验（`assertSafeApiUrlWithDns`）并在跨源重定向时剥离凭据头；写操作与 GraphQL `mutation` 强制经过 Fail-Closed `ctx.approval`。

## 架构与数据流

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-api-lab-flow-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-api-lab-flow-light.svg">
  <img alt="dsh-api-lab 懒索引与安全调试工作台架构图" src="docs/assets/dsh-api-lab-flow-light.svg">
</picture>

1. **规范导入与解析**：通过 `api_register_spec` 解析 OpenAPI 3.1、GraphQL 或 Postman/Insomnia 导出集合，内置递归深度（32 层）、端点数（2000 条）上限与 `__proto__`/`constructor`/`prototype` 原型污染防护。
2. **按需检索与 Schema 摘要**：`api_search_endpoints`、`api_get_endpoint_schema` 与 `api_diff_specs` 仅返回命中的精简摘要（受 `maxSummaryBytes` 约束），不消耗多余 Token。
3. **SSRF 与写审批门禁**：`api_request` 按序校验 `allowedDomains` 白名单、逐跳 DNS SSRF 防护、跨源重定向凭据剥离，以及 `readOnly` / Fail-Closed `ctx.approval` 审批。
4. **安全执行与脱敏导出**：通过 `dsh-keyseam` 在宿主侧注入真实凭据发起请求，或使用 `api_export_curl` 导出自动脱敏的 `curl` 命令。

## 3 分钟上手

### 1. 安装插件

```bash
dsh plugin --profile <profile> add dsh-api-lab
```

### 2. 在 Profile 中挂载 `cordis.patch.yml`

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

### 3. 发送只读验活指令

在会话中直接输入：
> 使用 `api_register_spec` 导入 `./openapi.yaml`，搜索所有 `/users` 相关端点，并用 `api_export_curl` 导出脱敏 `curl` 命令。

如需调试带鉴权头的接口，配合 `dsh-keyseam` 配置凭据槽位即可（公开规范无需鉴权即可直接调试）。

## 核心能力与安全边界

| 工具名 | 权限级别 | 用途与安全机制 |
| :--- | :--- | :--- |
| `api_register_spec` | 本地索引 | 解析并缓存 OpenAPI 3.1 / GraphQL / Postman / Insomnia；内置原型污染、深度 32 与 2000 端点上限防护 |
| `api_search_endpoints` | 只读 | 按关键词、方法或路径检索本地懒索引 |
| `api_get_endpoint_schema` | 只读 | 按需解引用 `$ref` 并返回单端点请求/响应 Schema（受 `maxSummaryBytes` 约束） |
| `api_request` | 只读 / 审批写 | 逐跳 `assertSafeApiUrlWithDns` SSRF 校验 + 跨源重定向剥离凭据 + `dsh-keyseam` 注入 + Fail-Closed `ctx.approval` |
| `api_diff_specs` | 只读 | 对比两个版本 API 规范的增删改与破坏性变更 |
| `api_export_curl` | 只读 | 导出自动脱敏 `Authorization`、`X-API-Key`、`Cookie` 的 `curl` 命令 |

## 配置说明

| 键 | 类型 | 默认值 | 说明 |
| :--- | :--- | :--- | :--- |
| `enabled` | `boolean` | `true` | 是否启用 `perrylink-api-lab` 插件实例 |
| `readOnly` | `boolean` | `true` | 默认阻断 `POST`/`PUT`/`PATCH`/`DELETE` 与 GraphQL `mutation`；设为 `false` 后仍强制经 Fail-Closed `ctx.approval` |
| `allowedDomains` | `string[]` | `[]` | 允许 `api_request` 访问的目标域名白名单（建议仅配置测试或预发环境域名） |
| `maxSummaryBytes` | `number` | `8192` | 单次端点检索与 Schema 摘要输出的最大字节数上限 |

完整工具参数与配置参考见 [docs/configuration.md](docs/configuration.md)。

## 开发与许可

```bash
# 类型检查、构建、单测、G1–G8 静态门禁与 11 语 README 同步校验
pnpm run check

# 单独运行 11 语 README 同步校验
pnpm run check:readmes
```

- **运行环境**：Node `^24.22.3 || >=26.13.1`，DSH `>=0.3.0-rc.4 <0.4.0-0 || >=0.4.0-alpha.1 <0.5.0-0`，`pnpm@11.28.5`
- **声明权限**：`network:http-ssrf-guarded`、`credentials:secret-seam`、`approval:api-mutate`
- **开源协议**：[Apache-2.0](LICENSE)

<!-- automd:footer -->
<!-- /automd:footer -->
