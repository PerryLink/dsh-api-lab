import {
  ApiLabError,
  DEFAULT_API_LAB_CONFIG,
  type ApiEndpointRecord,
  type ApiLabConfig,
  type ApprovalGate,
} from './contracts.js'
import { assertSafeApiUrl, enforceApiMutationGate, redactAuthHeaders } from './guards.js'

export class ApiLabEngine {
  readonly #config: ApiLabConfig
  readonly #specs = new Map<string, ApiEndpointRecord[]>()

  constructor(config: Partial<ApiLabConfig> = {}) {
    this.#config = { ...DEFAULT_API_LAB_CONFIG, ...config }
  }

  registerSpec(specId: string, openApiDoc: { paths?: Record<string, Record<string, { operationId?: string; summary?: string; [k: string]: unknown }>> }) {
    const endpoints: ApiEndpointRecord[] = []
    for (const [routePath, methods] of Object.entries(openApiDoc.paths ?? {})) {
      for (const [method, op] of Object.entries(methods ?? {})) {
        if (!/^(get|post|put|patch|delete|head|options)$/i.test(method)) continue
        endpoints.push({
          specId,
          method: method.toUpperCase(),
          path: routePath,
          operationId: op.operationId,
          summary: op.summary,
          schema: op,
        })
      }
    }
    this.#specs.set(specId, endpoints)
    return { specId, indexedEndpoints: endpoints.length }
  }

  searchEndpoints(query: string, specId?: string) {
    const q = query.trim().toLowerCase()
    const pool = specId ? (this.#specs.get(specId) ?? []) : [...this.#specs.values()].flat()
    return pool
      .filter((ep) => !q || ep.path.toLowerCase().includes(q) || (ep.summary ?? '').toLowerCase().includes(q) || (ep.operationId ?? '').toLowerCase().includes(q))
      .slice(0, 30)
      .map(({ schema: _s, ...meta }) => meta)
  }

  getEndpointSchema(specId: string, method: string, routePath: string) {
    const found = (this.#specs.get(specId) ?? []).find(
      (ep) => ep.method === method.toUpperCase() && ep.path === routePath,
    )
    if (!found) throw new ApiLabError('E_API_ENDPOINT_NOT_FOUND', `Endpoint ${method} ${routePath} not found in spec ${specId}`)
    return found
  }

  diffSpecs(baseSpecId: string, nextSpecId: string) {
    const base = new Set((this.#specs.get(baseSpecId) ?? []).map((e) => `${e.method} ${e.path}`))
    const next = new Set((this.#specs.get(nextSpecId) ?? []).map((e) => `${e.method} ${e.path}`))
    const added = [...next].filter((k) => !base.has(k))
    const removed = [...base].filter((k) => !next.has(k))
    return { baseSpecId, nextSpecId, added, removed }
  }

  async prepareRequest(
    params: { method: string; url: string; headers?: Record<string, string>; body?: string; secretRef?: string },
    approval?: ApprovalGate,
  ) {
    const safeUrl = assertSafeApiUrl(params.url, this.#config.allowedDomains)
    await enforceApiMutationGate({
      readOnly: this.#config.readOnly,
      method: params.method,
      url: safeUrl.toString(),
      body: params.body,
      approval,
    })
    return {
      prepared: true,
      method: params.method.toUpperCase(),
      url: safeUrl.toString(),
      headers: redactAuthHeaders(params.headers ?? {}),
      secretRef: params.secretRef,
    }
  }

  exportCurl(params: { method: string; url: string; headers?: Record<string, string>; body?: string }): string {
    const safeUrl = assertSafeApiUrl(params.url, this.#config.allowedDomains)
    const cleanHeaders = redactAuthHeaders(params.headers ?? {})
    const parts = [`curl -X ${params.method.toUpperCase()} "${safeUrl.toString()}"`]
    for (const [k, v] of Object.entries(cleanHeaders)) parts.push(`-H "${k}: ${v}"`)
    if (params.body) parts.push(`-d '${params.body.replace(/'/g, "'\\''")}'`)
    return parts.join(' ')
  }
}
