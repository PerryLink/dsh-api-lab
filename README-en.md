<div align="center">

# dsh-api-lab

**Lazy-Indexed OpenAPI 3.1 & GraphQL API Workbench for DeepSeek Harness**

Current version `v0.2.2` · `DSH >=0.3.0-rc.4 <0.4.0-0 || >=0.4.0-alpha.1 <0.5.0-0` · `Node ^24.22.3 || >=26.13.1` · `6 Fixed Tools` · `Apache-2.0`

[简体中文](README.md) · **English** · [繁體中文](README-zh-TW.md) · [日本語](README-ja.md) · [한국어](README-ko.md) · [हिन्दी](README-hi.md) · [Español](README-es.md) · [Português](README-pt.md) · [Français](README-fr.md) · [Deutsch](README-de.md) · [Русский](README-ru.md)

</div>

<!-- automd:compat -->
DeepSeek Harness `>=0.4.0-rc.1 <0.5.0-0` (compatible with `0.4.1-alpha.1` PTC default mode) · Node `^24.22.3 || >=26.13.1` · Lazy-indexed OpenAPI 3.1 / GraphQL API workbench
<!-- /automd:compat -->

## Why dsh-api-lab

Registering hundreds of OpenAPI or GraphQL endpoints directly as individual agent tools bloats model context and invites unintended calls. `dsh-api-lab` uses a **local lazy index** that exposes only **6 fixed tools**, allowing agents to search endpoints on demand, inspect single-endpoint schemas, diff spec versions, and execute safeguarded requests with `readOnly: true` by default.

- **Zero tool-bloat**: Indexes OpenAPI 3.1, GraphQL SDL (including multi-line arguments and triple-quoted docstrings), and directly imports Postman v2.0/v2.1 and Insomnia v4 collections.
- **Zero plaintext secrets**: Auth headers are injected host-side via `dsh-keyseam` (`perrylinkSecret`); collection importers convert `req.auth`, query secrets, and sensitive headers into `${credential:REF}` references, and `api_export_curl` auto-redacts sensitive headers.
- **Defense-in-depth execution gate**: `api_request` enforces DNS-resolved per-hop redirect SSRF protection (`assertSafeApiUrlWithDns`), strips credential headers on cross-origin redirects, and gates mutating HTTP/GraphQL calls behind Fail-Closed `ctx.approval`.

## Architecture & Flow

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/dsh-api-lab-flow-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="docs/assets/dsh-api-lab-flow-light.svg">
  <img alt="dsh-api-lab lazy-indexed API workbench architecture" src="docs/assets/dsh-api-lab-flow-light.svg">
</picture>

1. **Spec Ingestion & Parsing**: `api_register_spec` parses OpenAPI 3.1, GraphQL, or Postman/Insomnia collections with recursion depth (32) and endpoint count (2000) caps plus `__proto__`/`constructor`/`prototype` prototype-pollution guards.
2. **On-Demand Search & Schema Summaries**: `api_search_endpoints`, `api_get_endpoint_schema`, and `api_diff_specs` return compact summaries bounded by `maxSummaryBytes`.
3. **SSRF & Approval Gate**: `api_request` enforces `allowedDomains`, per-hop DNS SSRF checks, cross-origin credential header stripping, and `readOnly` / Fail-Closed `ctx.approval`.
4. **Safe Execution & Redacted Export**: Injects live credentials host-side via `dsh-keyseam`, or exports redacted commands with `api_export_curl`.

## Quickstart

### 1. Install the Plugin

```bash
dsh plugin --profile <profile> add dsh-api-lab
```

### 2. Mount `cordis.patch.yml` in Your Profile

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

### 3. Run a Read-Only Smoke Prompt

Try in your session:
> Use `api_register_spec` to import `./openapi.yaml`, search all `/users` endpoints, and export a redacted `curl` command with `api_export_curl`.

For authenticated APIs, configure credential slots in `dsh-keyseam` (public specs work locally without credentials).

## Capabilities & Security Boundaries

| Tool | Permission Level | Purpose & Security Hardening |
| :--- | :--- | :--- |
| `api_register_spec` | Local Index | Parse and cache OpenAPI 3.1 / GraphQL / Postman / Insomnia; guarded against prototype pollution with depth 32 and 2000-endpoint caps |
| `api_search_endpoints` | Read-Only | Search indexed endpoints by keyword, HTTP method, or path |
| `api_get_endpoint_schema` | Read-Only | Dereference `$ref` safely and return single-endpoint request/response schemas bounded by `maxSummaryBytes` |
| `api_request` | Read-Only / Approved Write | Per-hop `assertSafeApiUrlWithDns` SSRF guard + cross-origin auth stripping + `dsh-keyseam` injection + Fail-Closed `ctx.approval` |
| `api_diff_specs` | Read-Only | Compare two spec versions to surface additions, removals, and breaking changes |
| `api_export_curl` | Read-Only | Export `curl` commands with `Authorization`, `X-API-Key`, and `Cookie` automatically redacted |

## Configuration

| Key | Type | Default | Description |
| :--- | :--- | :--- | :--- |
| `enabled` | `boolean` | `true` | Enable or disable the `perrylink-api-lab` plugin instance |
| `readOnly` | `boolean` | `true` | Blocks `POST`/`PUT`/`PATCH`/`DELETE` and GraphQL `mutation` by default; setting `false` still enforces Fail-Closed `ctx.approval` |
| `allowedDomains` | `string[]` | `[]` | Domain allowlist for `api_request` (recommended to scope to staging or test hosts) |
| `maxSummaryBytes` | `number` | `8192` | Maximum byte budget for endpoint search and schema summary responses |

See [docs/configuration.md](docs/configuration.md) for full tool schemas and reference details.

## Development & License

```bash
# Run typecheck, build, tests, G1-G8 static gate, and 11-language README sync check
pnpm run check

# Run 11-language README sync check only
pnpm run check:readmes
```

- **Requirements**: Node `^24.22.3 || >=26.13.1`, DSH `>=0.3.0-rc.4 <0.4.0-0 || >=0.4.0-alpha.1 <0.5.0-0`, `pnpm@11.28.5`
- **Declared Permissions**: `network:http-ssrf-guarded`, `credentials:secret-seam`, `approval:api-mutate`
- **License**: [Apache-2.0](LICENSE)

<!-- automd:footer -->
<!-- /automd:footer -->
