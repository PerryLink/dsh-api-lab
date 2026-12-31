import {
  ApiLabError,
  DEFAULT_API_LAB_CONFIG,
  type ApiEndpointRecord,
  type ApiLabConfig,
  type ApprovalGate,
  type PerrylinkSecretServiceLike,
  type SecretLeaseLike,
} from './contracts.js'
import {
  assertSafeApiUrl,
  assertSafeApiUrlWithDns,
  clampSummary,
  enforceApiMutationGate,
  redactAuthHeaders,
  redactBodySecrets,
  sanitizeUrlForOutput,
} from './guards.js'

const HTTP_METHODS = /^(get|post|put|patch|delete|head|options)$/i
const MAX_REDIRECT_HOPS = 5

const FORBIDDEN_PROTO_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

function resolveJsonPointer(root: Record<string, unknown>, ref: string): unknown {
  if (!ref.startsWith('#/')) return undefined
  const parts = ref
    .slice(2)
    .split('/')
    .map((p) => p.replace(/~1/g, '/').replace(/~0/g, '~'))
  let cur: unknown = root
  for (const part of parts) {
    if (FORBIDDEN_PROTO_KEYS.has(part)) return undefined
    if (!cur || typeof cur !== 'object' || !Object.prototype.hasOwnProperty.call(cur, part)) return undefined
    cur = (cur as Record<string, unknown>)[part]
  }
  return cur
}

function derefObject(
  root: Record<string, unknown>,
  node: unknown,
  seen = new Set<string>(),
  depth = 0,
): unknown {
  if (depth > 16 || !node || typeof node !== 'object') return node
  if (Array.isArray(node)) {
    return node.map((item) => derefObject(root, item, seen, depth + 1))
  }
  const obj = node as Record<string, unknown>
  if (typeof obj.$ref === 'string' && obj.$ref.startsWith('#/')) {
    const ref = obj.$ref
    if (seen.has(ref)) return { $circularRef: ref }
    const target = resolveJsonPointer(root, ref)
    if (target && typeof target === 'object') {
      const nextSeen = new Set(seen)
      nextSeen.add(ref)
      const resolved = derefObject(root, target, nextSeen, depth + 1)
      if (resolved && typeof resolved === 'object' && !Array.isArray(resolved)) {
        const merged: Record<string, unknown> = { ...(resolved as Record<string, unknown>) }
        for (const [k, v] of Object.entries(obj)) {
          if (k !== '$ref' && !FORBIDDEN_PROTO_KEYS.has(k)) merged[k] = derefObject(root, v, nextSeen, depth + 1)
        }
        return merged
      }
      return resolved
    }
    return obj
  }
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(obj)) {
    if (!FORBIDDEN_PROTO_KEYS.has(k)) out[k] = derefObject(root, v, seen, depth + 1)
  }
  return out
}

function parseGraphqlSdl(specId: string, sdl: string): ApiEndpointRecord[] {
  const endpoints: ApiEndpointRecord[] = []
  const blockRe = /\b(?:extend\s+)?type\s+(Query|Mutation)\s*\{([\s\S]*?)\}/g
  let match: RegExpExecArray | null
  while ((match = blockRe.exec(sdl)) !== null) {
    const kind = match[1]
    const method = kind === 'Mutation' ? 'POST' : 'GET'
    const rawBody = (match[2] ?? '').replace(/"""[\s\S]*?"""/g, '').replace(/#[^\r\n]*/g, '')
    // Collapse multi-line parenthesized argument lists onto a single line
    const normalizedBody = rawBody.replace(/\(([^()]*)\)/g, (_m, args: string) => `(${args.replace(/\s+/g, ' ').trim()})`)
    for (const rawLine of normalizedBody.split(/\r?\n/)) {
      const line = rawLine.trim()
      if (!line) continue
      const fieldMatch = /^([A-Za-z_][A-Za-z0-9_]*)\s*(?:\([^)]*\))?\s*:\s*([^@]+)/.exec(line)
      if (!fieldMatch) continue
      const fieldName = fieldMatch[1]
      const returnType = fieldMatch[2].trim()
      endpoints.push({
        specId,
        method,
        path: `/graphql#${kind}.${fieldName}`,
        operationId: fieldName,
        summary: `GraphQL ${kind}.${fieldName}: ${returnType}`,
        schema: { graphqlType: kind, field: fieldName, returnType },
      })
    }
  }
  return endpoints
}

function parseGraphqlIntrospection(specId: string, root: Record<string, unknown>): ApiEndpointRecord[] {
  const container =
    root.__schema && typeof root.__schema === 'object'
      ? (root.__schema as Record<string, unknown>)
      : root.data && typeof root.data === 'object' && (root.data as Record<string, unknown>).__schema
        ? ((root.data as Record<string, unknown>).__schema as Record<string, unknown>)
        : undefined
  if (!container) return []
  if (!Array.isArray(container.types)) {
    throw new ApiLabError('E_API_INVALID_SPEC', 'Malformed GraphQL introspection schema: __schema.types must be an array')
  }
  const queryTypeName = (container.queryType as { name?: string } | undefined)?.name ?? 'Query'
  const mutationTypeName = (container.mutationType as { name?: string } | undefined)?.name ?? 'Mutation'
  const endpoints: ApiEndpointRecord[] = []
  for (const t of container.types) {
    if (!t || typeof t !== 'object') continue
    const typeObj = t as { name?: string; fields?: Array<{ name?: string; description?: string; args?: unknown[] }> }
    if (typeObj.name !== queryTypeName && typeObj.name !== mutationTypeName) continue
    const kind = typeObj.name === mutationTypeName ? 'Mutation' : 'Query'
    const method = kind === 'Mutation' ? 'POST' : 'GET'
    for (const f of typeObj.fields ?? []) {
      if (!f?.name) continue
      endpoints.push({
        specId,
        method,
        path: `/graphql#${kind}.${f.name}`,
        operationId: f.name,
        summary: f.description ?? `GraphQL ${kind}.${f.name}`,
        schema: { graphqlType: kind, field: f.name, args: f.args ?? [] },
      })
    }
  }
  return endpoints
}

export class ApiLabEngine {
  readonly #config: ApiLabConfig
  readonly #specs = new Map<string, ApiEndpointRecord[]>()
  readonly #secretService?: PerrylinkSecretServiceLike

  constructor(config: Partial<ApiLabConfig> = {}, secretService?: PerrylinkSecretServiceLike) {
    this.#config = { ...DEFAULT_API_LAB_CONFIG, ...config }
    this.#secretService = secretService
  }

  registerSpec(
    specId: string,
    openApiDoc:
      | string
      | {
          paths?: Record<string, Record<string, unknown>>
          __schema?: unknown
          data?: { __schema?: unknown }
          [k: string]: unknown
        },
  ) {
    if (!openApiDoc || (typeof openApiDoc !== 'object' && typeof openApiDoc !== 'string')) {
      throw new ApiLabError('E_API_INVALID_SPEC', 'Spec must be an OpenAPI 3.1 object, GraphQL introspection object, or GraphQL SDL string')
    }

    if (typeof openApiDoc === 'string') {
      const gqlEndpoints = parseGraphqlSdl(specId, openApiDoc)
      if (gqlEndpoints.length === 0) {
        throw new ApiLabError('E_API_INVALID_SPEC', 'No GraphQL Query/Mutation fields found in SDL string')
      }
      this.#specs.set(specId, gqlEndpoints)
      return { specId, indexedEndpoints: gqlEndpoints.length }
    }

    const root = openApiDoc as Record<string, unknown>
    if ('__schema' in root || (root.data && typeof root.data === 'object' && '__schema' in (root.data as Record<string, unknown>))) {
      const gqlEndpoints = parseGraphqlIntrospection(specId, root)
      this.#specs.set(specId, gqlEndpoints)
      return { specId, indexedEndpoints: gqlEndpoints.length }
    }

    const endpoints: ApiEndpointRecord[] = []
    const rawPaths = root.paths
    if (rawPaths !== undefined && (typeof rawPaths !== 'object' || rawPaths === null || Array.isArray(rawPaths))) {
      throw new ApiLabError('E_API_INVALID_SPEC', 'OpenAPI spec.paths must be an object')
    }

    for (const [routePath, rawPathItem] of Object.entries((rawPaths as Record<string, unknown>) ?? {})) {
      const resolvedPathItem = derefObject(root, rawPathItem) as Record<string, unknown> | undefined
      if (!resolvedPathItem || typeof resolvedPathItem !== 'object') continue
      for (const [method, rawOp] of Object.entries(resolvedPathItem)) {
        if (!HTTP_METHODS.test(method)) continue
        const op = derefObject(root, rawOp) as { operationId?: string; summary?: string; [k: string]: unknown } | undefined
        if (!op || typeof op !== 'object') continue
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
    params: {
      method: string
      url: string
      headers?: Record<string, string>
      body?: string
      secretRef?: string
      execute?: boolean
      agent?: unknown
      callId?: string
      signal?: AbortSignal
    },
    approval?: ApprovalGate,
    secretService?: PerrylinkSecretServiceLike,
  ) {
    const safeUrl = assertSafeApiUrl(params.url, this.#config.allowedDomains)
    const sanitizedUrl = sanitizeUrlForOutput(safeUrl)
    await enforceApiMutationGate({
      readOnly: this.#config.readOnly,
      method: params.method,
      url: sanitizedUrl,
      body: params.body,
      approval,
      agent: params.agent,
      callId: params.callId,
      signal: params.signal,
    })

    const method = params.method.toUpperCase()
    const outboundHeaders: Record<string, string> = { ...(params.headers ?? {}) }
    const activeSecretService = secretService ?? this.#secretService
    let lease: SecretLeaseLike | undefined

    const applySecretToHeaders = (
      target: Record<string, string>,
      secretVal: string | SecretLeaseLike | undefined,
    ) => {
      if (!secretVal) return
      if (typeof secretVal === 'string') {
        target.Authorization = target.Authorization ?? (/^(Bearer|Basic)\s/i.test(secretVal) ? secretVal : `Bearer ${secretVal}`)
      } else if (typeof secretVal === 'object') {
        if (secretVal.headers) {
          Object.assign(target, secretVal.headers)
        } else {
          const val = secretVal.value ?? secretVal.secret ?? secretVal.token
          if (val) {
            const hName = secretVal.headerName || 'Authorization'
            target[hName] = hName.toLowerCase() === 'authorization' && !/^(Bearer|Basic)\s/i.test(val)
              ? `Bearer ${val}`
              : val
          }
        }
      }
    }

    if (params.secretRef && activeSecretService && typeof activeSecretService.acquireLease === 'function') {
      const leaseParams = {
        refId: params.secretRef,
        callerPluginId: 'dsh-api-lab',
        targetHost: safeUrl.host,
        purpose: `api-lab:${method}`,
      }
      let acquired: SecretLeaseLike | string | undefined
      try {
        acquired = await activeSecretService.acquireLease(leaseParams)
      } catch {
        acquired = await activeSecretService.acquireLease(params.secretRef)
      }
      if (acquired === undefined) {
        try {
          acquired = await activeSecretService.acquireLease(params.secretRef)
        } catch {
          acquired = undefined
        }
      }
      if (typeof acquired === 'string') {
        applySecretToHeaders(outboundHeaders, acquired)
      } else if (acquired && typeof acquired === 'object') {
        lease = acquired
        applySecretToHeaders(outboundHeaders, acquired)
      }
    }

    const result: {
      prepared: boolean
      executed?: boolean
      status?: number
      method: string
      url: string
      headers: Record<string, string>
      responseBody?: string
      secretRef?: string
    } = {
      prepared: true,
      method,
      url: sanitizedUrl,
      headers: redactAuthHeaders(params.headers ?? {}),
    }
    if (params.secretRef !== undefined) result.secretRef = params.secretRef

    try {
      if (params.execute !== false && typeof fetch === 'function') {
        const dispatchUrl = new URL(safeUrl.toString())
        dispatchUrl.username = ''
        dispatchUrl.password = ''
        const runFetch = async (headersForCall: Record<string, string>) =>
          this.#fetchWithSafeRedirects(dispatchUrl.toString(), method, headersForCall, params.body, params.signal)
        const { status, body } = lease && typeof lease.use === 'function'
          ? await lease.use(async (leasedSecret) => {
            const scopedHeaders: Record<string, string> = { ...outboundHeaders }
            applySecretToHeaders(scopedHeaders, leasedSecret)
            return runFetch(scopedHeaders)
          })
          : await runFetch(outboundHeaders)
        result.executed = true
        result.status = status
        result.responseBody = clampSummary(redactBodySecrets(body) ?? '', this.#config.maxSummaryBytes)
      }
    } catch (err) {
      if (err instanceof ApiLabError) throw err
      // Network failure on non-routable test host: surface structured ApiLabError if explicitly executing or preserve error code
      const msg = err instanceof Error ? err.message : String(err)
      throw new ApiLabError('E_API_NETWORK_ERROR', `Request to ${sanitizedUrl} failed: ${msg}`)
    } finally {
      try {
        await lease?.release?.()
        await lease?.dispose?.()
      } catch {
        // ignore lease cleanup error
      }
    }

    return result
  }

  async #fetchWithSafeRedirects(
    initialUrl: string,
    method: string,
    headers: Record<string, string>,
    body?: string,
    signal?: AbortSignal,
  ): Promise<{ status: number; body: string }> {
    let currentUrl = initialUrl
    let activeHeaders: Record<string, string> = { ...headers }
    for (let hop = 0; hop <= MAX_REDIRECT_HOPS; hop++) {
      const safeCurrent = await assertSafeApiUrlWithDns(currentUrl, this.#config.allowedDomains)
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), this.#config.timeoutMs ?? 10000)
      timer.unref?.()
      const combinedSignal = signal
        ? AbortSignal.any([signal, controller.signal])
        : controller.signal
      let res: Response
      try {
        res = await fetch(currentUrl, {
          method,
          headers: activeHeaders,
          body: method === 'GET' || method === 'HEAD' ? undefined : body,
          redirect: 'manual',
          signal: combinedSignal,
        })
      } finally {
        clearTimeout(timer)
      }
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location')
        if (!loc) return { status: res.status, body: '' }
        if (hop === MAX_REDIRECT_HOPS) {
          throw new ApiLabError('E_API_TOO_MANY_REDIRECTS', `Exceeded max redirect hops (${MAX_REDIRECT_HOPS})`)
        }
        const nextUrl = new URL(loc, currentUrl)
        const safeNext = await assertSafeApiUrlWithDns(nextUrl.toString(), this.#config.allowedDomains)
        if (safeNext.origin !== safeCurrent.origin) {
          const stripped: Record<string, string> = {}
          for (const [k, v] of Object.entries(activeHeaders)) {
            if (!/^(?:authorization|proxy-authorization|cookie|x-api-key|api-key|x-auth-token)$/i.test(k)) {
              stripped[k] = v
            }
          }
          activeHeaders = stripped
        }
        currentUrl = safeNext.toString()
        continue
      }
      const text = await res.text()
      return { status: res.status, body: text }
    }
    throw new ApiLabError('E_API_TOO_MANY_REDIRECTS', `Exceeded max redirect hops (${MAX_REDIRECT_HOPS})`)
  }

  exportCurl(params: { method: string; url: string; headers?: Record<string, string>; body?: string }): string {
    const safeUrl = assertSafeApiUrl(params.url, this.#config.allowedDomains)
    const sanitizedUrl = sanitizeUrlForOutput(safeUrl)
    const cleanHeaders = redactAuthHeaders(params.headers ?? {})
    const cleanBody = redactBodySecrets(params.body)
    const parts = [`curl -X ${params.method.toUpperCase()} "${sanitizedUrl}"`]
    for (const [k, v] of Object.entries(cleanHeaders)) parts.push(`-H "${k}: ${v}"`)
    if (cleanBody) parts.push(`-d '${cleanBody.replace(/'/g, "'\\''")}'`)
    return parts.join(' ')
  }
}
