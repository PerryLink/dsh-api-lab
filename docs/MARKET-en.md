# API Lab (`dsh-api-lab`)

Lazy-indexed OpenAPI 3.1 and GraphQL workbench for DeepSeek Harness: fixed 6-tool footprint, zero context bloat, host-side `dsh-keyseam` header injection, DNS SSRF blocking, and Fail-Closed approval on mutations.

## Trust & Resource Footprint

| Dimension | Specification |
| :--- | :--- |
| Model tool overhead | Fixed **6 lightweight tools** regardless of spec size (supports up to 2,000 endpoints) |
| Read-only by default | `readOnly: true` blocks `POST` / `PUT` / `PATCH` / `DELETE` and GraphQL `mutation` calls |
| Credential isolation | Auth headers injected host-side via `dsh-keyseam`; imports replace secrets with `${credential:REF}` and cURL exports redact headers |
| Network guard | Hop-by-hop DNS SSRF validation (`assertSafeApiUrlWithDns`), cross-origin redirect credential stripping, and `allowedDomains` allowlist |
| Parser hardening | Caps recursion at depth 32 and 2,000 endpoints; blocks `__proto__` / `constructor` / `prototype` pollution |

![dsh-api-lab lazy-indexed API workbench architecture](docs/assets/dsh-api-lab-flow-light.svg)

## Why Lazy Indexing Instead of Registering Every Endpoint

- **No context window blowup**: Turning hundreds of OpenAPI endpoints into individual tools wastes tokens and confuses tool selection. API Lab indexes locally and fetches single-endpoint schemas on demand under `maxSummaryBytes`.
- **Direct collection imports**: Supports OpenAPI 3.1, GraphQL SDL (including multiline args and triple-quoted docstrings), Postman v2.0/v2.1, and Insomnia v4 collections.
- **Version diffs & guarded execution**: Compare API revisions for breaking changes with `api_diff_specs`, and keep every mutating call behind Fail-Closed `ctx.approval` even when `readOnly` is set to `false`.

## Quick Install

### Option 1: DSH Official Market (Recommended)

Open **Discover** in DeepSeek Harness, search for `dsh-api-lab` or `API Lab`, click **Install**, and restart the profile when prompted.

### Option 2: CLI

```bash
dsh plugin --profile <profile> add dsh-api-lab
```

## Minimal Configuration (`cordis.patch.yml`)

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

Try a read-only smoke test right away: ask your agent to load `./openapi.yaml` with `api_register_spec`, search `/users` endpoints, and export a redacted command with `api_export_curl`.

## 6 Core Tools

- `api_register_spec`: Parse and index OpenAPI 3.1, GraphQL, Postman, or Insomnia specs locally.
- `api_search_endpoints`: Search indexed endpoints by keyword, method, or path.
- `api_get_endpoint_schema`: Dereference `$ref` on demand for one endpoint within `maxSummaryBytes`.
- `api_request`: Execute guarded HTTP/GraphQL requests with DNS SSRF checks, domain allowlist, and mutation approval.
- `api_diff_specs`: Diff two spec versions to surface breaking changes.
- `api_export_curl`: Generate `curl` commands with `Authorization`, `X-API-Key`, and `Cookie` automatically redacted.

## Core Configuration

| Key | Default | Description |
| :--- | :--- | :--- |
| `enabled` | `true` | Enable the `perrylink-api-lab` plugin instance |
| `readOnly` | `true` | Block mutating HTTP methods and GraphQL mutations by default |
| `allowedDomains` | `[]` | Domain allowlist for `api_request` |
| `maxSummaryBytes` | `8192` | Byte cap for endpoint search and schema summary outputs |

## Security & Privacy Boundaries

- **Credentials stay off-prompt**: Auth headers are injected host-side via `dsh-keyseam` (`perrylinkSecret`); collection imports convert secrets to `${credential:REF}`, and `api_export_curl` automatically redacts `Authorization`, `X-API-Key`, and `Cookie`.
- **SSRF guard & Fail-Closed approval**: `api_request` validates DNS resolution per redirect hop and strips credentials on cross-origin redirects; `readOnly: true` blocks mutations by default, and setting `false` still enforces Fail-Closed `ctx.approval` on every mutating HTTP/GraphQL call.
