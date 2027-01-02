# dsh-api-lab 视觉资产盘点与 3 张分镜截屏清单

## 一、现有 `docs/assets/` 资产盘点
- `docs/assets/dsh-api-lab-flow-light.svg`（6.2 KB）：浅色主题架构与数据流图，保留并用于 GitHub README `<picture>` 与市场详情页 `docs/MARKET-{zh,en}.md`。
- `docs/assets/dsh-api-lab-flow-dark.svg`（6.2 KB）：暗色主题架构与数据流图，保留并用于 GitHub README `<picture>`。
- 暂无 `1440×900` 真实 UI 实拍 PNG；待无头实拍验收落位后，再统一嵌入全部 11 份 `README*.md` 第 11 行 `</div>` 之后，并向 `package.json#files` 补充 `"docs/assets/*.png"` 白名单。

## 二、3 张高转化分镜（统一 1440×900 · 浅色主题 · DPR 1 · `C:\dshcap\` 脱敏隔离）

`dsh-api-lab` 属于**工具 / 协议桥接与调试类**插件（参照标杆仓 `dsh-lsp-actions`），通过真实 DSH Web UI 展开工具卡片 `IN` / `OUT` 与 Fail-Closed `approveEscalation` 审批卡片完成实拍：

1. **Shot 01（`docs/assets/dsh-api-lab-shot01-lazy-index-search.png`）** — 首屏全宽 Hero：只读懒索引检索与单端点 Schema 摘要
   - **场景**：在隔离工作区 `C:\dshcap\dsh-api-lab-demo` 放入一份多端点脱敏 OpenAPI 3.1 样例（如 `petstore-sample.json`），展开工具过程组，同屏展示 `api_register_spec`（返回 `Indexed N endpoint(s).`）、`api_search_endpoints`（按关键词检索 `/users` 或 `/orders` 端点）与 `api_get_endpoint_schema` 的真实 `IN` / `OUT` 卡片。
   - **必现元素**：清晰体现“仅注册 6 个轻量工具、不将全量端点展开进上下文”，以及 `maxSummaryBytes` 约束下的精简 Schema 输出。
2. **Shot 02（`docs/assets/dsh-api-lab-shot02-mutation-approval.png`）** — 左栏：变更型请求触发 Fail-Closed 审批门
   - **场景**：将隔离 profile 中 `readOnly` 设为 `false`，目标指向本地回环脱敏测试桩（或在 `allowedDomains` 允许的本地模拟端点），由 Agent 调用 `api_request` 发起 `POST`（或 GraphQL `mutation`）变更请求，捕获真实 DSH 宿主弹出的 `approveEscalation` 审批卡片。
   - **必现元素**：真实呈现宿主渲染的审批卡字段（工具名 `api_request`、权限模式、`justification` 与 `Reject / Allow once` 按钮），展示鉴权槽位以 `secretRef` / `${credential:API_TOKEN}` 传递、绝无明文密钥。
3. **Shot 03（`docs/assets/dsh-api-lab-shot03-redacted-curl-diff.png`）** — 右栏：版本差异对比与自动脱敏 cURL 导出闭环
   - **场景**：依次展示 `api_diff_specs` 对比两版样例规范（输出 `Added=..., Removed=...` 破坏性变更列表）以及 `api_export_curl` 导出包含 `Authorization` / `X-API-Key` 的请求命令。
   - **必现元素**：展开 `api_export_curl` 的 `OUT` 卡片，清晰露出敏感请求头已被自动脱敏（如 `[REDACTED]`），无真实 API Key 或 Cookie。

## 三、无头 Playwright 实拍方案（`C:\dshcap\` 隔离规范）

1. **隔离目录**：在 `C:\dshcap\dsh-api-lab-cap\` 下建立独立 `DSH_HOME` 与演示工作区（严禁使用 `%TEMP%` 以防露出真实用户名）。
2. **宿主配置（`cordis.patch.yml`）**：
   - 切至 `standard` Agent Preset 并设 `legacyEnabled: true`（绕开 DSH `0.4.1-alpha.1` 默认 PTC 模式，使 6 个直接工具卡片可见）。
   - 挂载 `dsh-api-lab`（Shot 01/03 用默认 `readOnly: true`，Shot 02 单独切 `readOnly: false`），并接入 `D:\DSHproject\scripts\capture-flagship-20261231\mock-llm.mjs` 驱动确定性工具调用与审批卡。
3. **截屏与核验**：
   - 复用 `D:\DSHproject\scripts\capture-flagship-20261231` 下的 Playwright 环境，统一 `viewport: { width: 1440, height: 900 }`、`deviceScaleFactor: 1`、`colorScheme: 'light'`。
   - 仅在内存中正则提取 `dsh web --no-open` 启动日志的带 token URL，不落盘日志。
   - 拍后用 Node `readUInt32BE(16)` / `readUInt32BE(20)` 核验三张 PNG 均为 `1440×900` 且单图 `< 200 KB`，人工复核无用户名与真实密钥后清理 `C:\dshcap\dsh-api-lab-cap\`。

## 四、脱敏与诚实核对点
- 画面中所有文件路径仅允许 `C:\dshcap\...` 脱敏短路径，严禁出现本机真实用户名或项目路径。
- `approveEscalation` 图注必须严格忠于宿主实际渲染字段，不得虚构未渲染的 Diff 视图。
- 脱敏占位符（如 `${credential:REF}`、`[REDACTED]`）在 11 语图注中保持原样并在正文如实说明。
