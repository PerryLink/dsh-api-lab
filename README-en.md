# dsh-api-lab

[![License](https://img.shields.io/badge/license-Apache%202.0-blue.svg)](LICENSE) [![DSH plugin](https://img.shields.io/badge/dsh--plugin-✅-green)](https://github.com/topics/dsh-plugin)

[中文](README.md)

<!-- automd:compat -->
DeepSeek Harness `>=0.4.0-rc.1 <0.5.0-0` · Node `^24.22.3 || >=26.13.1` · OpenAPI 3.1 / GraphQL lazy-index workbench
<!-- automd:compat -->

## Overview

`dsh-api-lab` is an OpenAPI 3.1 and GraphQL API debugging workbench for DeepSeek Harness. It indexes large API specifications locally on demand—avoiding tool-list context bloat—while combining host-side `dsh-keyseam` header injection, SSRF blocking, and Fail-Closed `ctx.approval` for mutating calls.

## Quick Start

1. Install the plugin:

```bash
dsh plugin --profile <profile> add dsh-api-lab
```

2. Mount `cordis.patch.yml` in your profile (defaults to `readOnly: true`):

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

3. If your target endpoints require auth headers, install and configure `dsh-keyseam` first (public specs work locally with zero credentials). Try a read-only first prompt in chat (for example: *"Import `./openapi.yaml` with `api_register_spec`, search `/users` endpoints, and export a redacted `curl` command"*).

## Core Capabilities

- **Zero tool-bloat lazy indexing**: Indexes OpenAPI 3.1 and GraphQL specs locally and exposes only 6 fixed tools instead of registering hundreds of endpoint tools.
- **Credential isolation & automatic redaction**: Injects authentication headers through `dsh-keyseam` (`perrylinkSecret`) and automatically masks `Authorization`, `X-API-Key`, and `Cookie` in `api_export_curl`.
- **SSRF blocking & 3-layer write protection**: Blocks SSRF targets; defaults to `readOnly: true` to reject `POST`/`PUT`/`PATCH`/`DELETE` and GraphQL `mutation`, and requires Fail-Closed `ctx.approval` even when write mode is enabled.
- **Spec diffing**: Compares two API specification versions via `api_diff_specs` to spot breaking changes before rollout.
- **Postman & Insomnia collection import (`0.2.0`)**: Converts Postman v2.0/v2.1 and Insomnia v4 collections directly into OpenAPI 3.1 specs while redacting auth headers into `${credential:REF}` placeholders.

## How It Works

1. `api_register_spec` parses and stores an OpenAPI 3.1 or GraphQL spec in a local searchable index.
2. `api_search_endpoints` and `api_get_endpoint_schema` return compact matches and per-endpoint schemas bounded by `maxSummaryBytes`.
3. `api_request` enforces SSRF checks, `allowedDomains`, and read-only / `ctx.approval` gates before injecting headers from `dsh-keyseam` and dispatching the call.

## Commands, Tools & UI

This plugin registers 6 tools and provides no standalone web UI or CLI subcommands:

| Tool | Access | Purpose |
| :--- | :--- | :--- |
| `api_register_spec` | Local index | Register and lazily index an OpenAPI 3.1 or GraphQL spec |
| `api_search_endpoints` | Read-only | Search indexed endpoints by keyword or path |
| `api_get_endpoint_schema` | Read-only | Fetch request/response schema for a single endpoint |
| `api_request` | Read-only / Approval write | Execute SSRF-guarded HTTP/GraphQL calls with `dsh-keyseam` auth |
| `api_diff_specs` | Read-only | Diff two versions of an OpenAPI/GraphQL specification |
| `api_export_curl` | Read-only | Export reproducible `curl` commands with sensitive headers masked |

## Configuration

Key options: `enabled`, `readOnly` (default `true`), `allowedDomains`, and `maxSummaryBytes` (default `8192`).

See [Configuration & Tool Reference](docs/configuration.md) for the full schema and tool details.

## Security Boundaries, Permissions & Known Limitations

- **Declared permissions**: `network:http-ssrf-guarded`, `credentials:secret-seam`, `approval:api-mutate`.
- **Read-only by default**: Mutating HTTP methods and GraphQL mutations are blocked while `readOnly: true` and still require Fail-Closed `ctx.approval` when `readOnly: false`.
- **Zero plaintext secret echo**: Auth headers are injected by `dsh-keyseam`, and exported `curl` snippets redact sensitive headers.

## Compatibility

- **DeepSeek Harness**: `>=0.4.0-rc.1 <0.5.0-0`
- **Node.js**: `>=24.9.0 <25 || >=26.13.1`
- **Package manager**: `pnpm@11.28.5`

## Extensions & Advanced Usage

- **Restrict target environments**: Populate `allowedDomains` with staging/sandbox domains only to prevent accidental production calls.
- **Multi-environment auth**: Pair with `dsh-keyseam` secret slots to switch staging and QA credentials without exposing plaintext tokens.

## FAQ

**Why not register every OpenAPI endpoint as its own tool?**
Large OpenAPI specs often define hundreds of routes that quickly exhaust LLM context budgets. Lazy indexing keeps the tool footprint fixed at 6 tools and loads schemas only for endpoints you actually inspect.

**If I set `readOnly: false`, can the agent send a `DELETE` request automatically?**
No. Even in write mode, `POST`, `PUT`, `PATCH`, `DELETE`, and GraphQL `mutation` calls require Fail-Closed `ctx.approval`.

## Ecosystem & Interoperability

`dsh-api-lab` is part of the [PerryLink](https://github.com/PerryLink) DeepSeek Harness plugin family and integrates natively with `dsh-keyseam` (secret isolation) and `dsh-browserbox` (controlled browser debugging).

## Development & License

Run the full local verification suite (typecheck, tests, and G1–G8 static gate):

```bash
pnpm run check
```

Licensed under [Apache-2.0](LICENSE).

<!-- automd:footer -->
