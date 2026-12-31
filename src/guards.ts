import { lookup as dnsLookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { ApiLabError, type ApprovalGate } from './contracts.js'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])
const SENSITIVE_KEY_RE = /(token|secret|password|passwd|apikey|api_key|credential|auth|bearer|private_key)/i

function normalizeHost(raw: string): string {
  let decoded = raw.trim()
  try {
    decoded = decodeURIComponent(decoded)
  } catch {
    // keep raw
  }
  return decoded.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '')
}

function extractMappedIpv4(h: string): string | undefined {
  const mappedV4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(h)?.[1]
  if (mappedV4) return mappedV4
  const mappedHex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(h)
  if (mappedHex) {
    const hi = parseInt(mappedHex[1], 16)
    const lo = parseInt(mappedHex[2], 16)
    return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`
  }
  const nat64Hex = /^64:ff9b::([0-9a-f]{1,4}):([0-9a-f]{1,4})$/i.exec(h)
  if (nat64Hex) {
    const hi = parseInt(nat64Hex[1], 16)
    const lo = parseInt(nat64Hex[2], 16)
    return `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`
  }
  return isIP(h) === 4 ? h : undefined
}

function isPrivateIpv4(ipv4: string): boolean {
  const p = ipv4.split('.').map(Number)
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return false
  if (p[0] === 127 || p[0] === 10 || p[0] === 0) return true
  if (p[0] === 169 && p[1] === 254) return true
  if (p[0] === 172 && p[1] >= 16 && p[1] <= 31) return true
  if (p[0] === 192 && p[1] === 168) return true
  if (p[0] === 100 && p[1] >= 64 && p[1] <= 127) return true
  return false
}

function isExplicitlyAllowedHost(host: string, allowedDomains: readonly string[]): boolean {
  return allowedDomains.some((d) => normalizeHost(d) === host)
}

export function assertSafeApiUrl(rawUrl: string, allowedDomains: readonly string[] = []): URL {
  let parsed: URL
  try {
    parsed = new URL(rawUrl)
  } catch {
    throw new ApiLabError('E_API_INVALID_URL', `Invalid URL: ${rawUrl}`)
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new ApiLabError('E_API_BLOCKED_SCHEME', `Unsupported protocol: ${parsed.protocol}`)
  }
  const host = normalizeHost(parsed.hostname)
  const ipv4 = extractMappedIpv4(host)
  const isLoopback =
    host === 'localhost' ||
    host === '::1' ||
    host === '0:0:0:0:0:0:0:1' ||
    (ipv4 !== undefined && ipv4.startsWith('127.'))
  const isBlockedIpv6 =
    isIP(host) === 6 &&
    (host === '::' ||
      host === '::1' ||
      host === '0:0:0:0:0:0:0:0' ||
      host === '0:0:0:0:0:0:0:1' ||
      host.startsWith('fc') ||
      host.startsWith('fd') ||
      /^fe[89ab]/i.test(host) ||
      host.startsWith('fec0') ||
      host.startsWith('64:ff9b:'))
  const isRebindDomain =
    /(?:^|\.)(nip\.io|sslip\.io|xip\.io|localtest\.me|lvh\.me|vcap\.me)$/i.test(host)
  const isSsrfBlocked =
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host === '169.254.169.254' ||
    host === 'metadata.google.internal' ||
    host === 'metadata.goog' ||
    isBlockedIpv6 ||
    isRebindDomain ||
    (ipv4 !== undefined && isPrivateIpv4(ipv4))

  if (isSsrfBlocked && !(isLoopback && isExplicitlyAllowedHost(host, allowedDomains))) {
    throw new ApiLabError('E_API_SSRF_BLOCKED', `SSRF guard blocked internal/metadata host: ${host}`)
  }
  if (
    allowedDomains.length > 0 &&
    !allowedDomains.some((d) => {
      const norm = normalizeHost(d)
      return host === norm || host.endsWith(`.${norm}`)
    })
  ) {
    throw new ApiLabError('E_API_DOMAIN_DENIED', `Host "${host}" is not in allowedDomains`)
  }
  return parsed
}

export async function assertSafeApiUrlWithDns(
  rawUrl: string,
  allowedDomains: readonly string[] = [],
): Promise<URL> {
  const parsed = assertSafeApiUrl(rawUrl, allowedDomains)
  const host = normalizeHost(parsed.hostname)
  if (isIP(host) !== 0 || isExplicitlyAllowedHost(host, allowedDomains)) {
    return parsed
  }
  let records
  try {
    records = await dnsLookup(host, { all: true })
  } catch (err) {
    const code = (err as NodeJS.ErrnoException)?.code
    if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return parsed
    throw err
  }
  for (const rec of records) {
    const ipv4 = extractMappedIpv4(rec.address)
    const blockedV6 =
      rec.family === 6 &&
      (rec.address === '::' ||
        rec.address === '::1' ||
        rec.address.startsWith('fc') ||
        rec.address.startsWith('fd') ||
        /^fe[89ab]/i.test(rec.address) ||
        rec.address.startsWith('fec0') ||
        rec.address.startsWith('64:ff9b:'))
    if (blockedV6 || (ipv4 !== undefined && isPrivateIpv4(ipv4))) {
      throw new ApiLabError(
        'E_API_SSRF_BLOCKED',
        `SSRF guard blocked DNS resolution of "${host}" to internal IP ${rec.address}`,
      )
    }
  }
  return parsed
}

export function sanitizeUrlForOutput(rawUrl: string | URL): string {
  try {
    const u = rawUrl instanceof URL ? new URL(rawUrl.toString()) : new URL(rawUrl)
    u.username = ''
    u.password = ''
    for (const key of [...u.searchParams.keys()]) {
      if (SENSITIVE_KEY_RE.test(key)) {
        u.searchParams.set(key, '[REDACTED:secretRef]')
      }
    }
    return u.toString()
  } catch {
    return String(rawUrl).replace(/\/\/[^/@\s]+@/g, '//[REDACTED]@')
  }
}

function redactJsonValue(val: unknown): unknown {
  if (Array.isArray(val)) return val.map(redactJsonValue)
  if (val && typeof val === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      out[k] = SENSITIVE_KEY_RE.test(k) ? '[REDACTED:secretRef]' : redactJsonValue(v)
    }
    return out
  }
  if (typeof val === 'string') {
    return redactStringSecrets(val)
  }
  return val
}

export function redactStringSecrets(text: string): string {
  return text
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{6,}/gi, '$1 [REDACTED:secretRef]')
    .replace(/(https?:\/\/)([^/@\s]+):([^/@\s]+)@/gi, '$1[REDACTED]@')
    .replace(/((?:api[_-]?key|password|passwd|secret|access[_-]?token|auth[_-]?token)\s*[:=]\s*["']?)([^"'\s,&;}]+)/gi, '$1[REDACTED:secretRef]')
}

export function redactBodySecrets(body?: string): string | undefined {
  if (!body) return body
  try {
    const parsed = JSON.parse(body)
    return JSON.stringify(redactJsonValue(parsed))
  } catch {
    return redactStringSecrets(body)
  }
}

function inspectGraphqlOperation(body?: string): 'query' | 'mutation' | 'unknown' {
  if (!body) return 'unknown'
  let queryText: string | undefined
  try {
    const parsed = JSON.parse(body)
    if (parsed && typeof parsed === 'object' && typeof (parsed as Record<string, unknown>).query === 'string') {
      queryText = (parsed as Record<string, unknown>).query as string
    } else if (parsed && typeof parsed === 'object') {
      const flat = JSON.stringify(parsed)
      if (/\bmutation\b/i.test(flat)) return 'mutation'
      return 'unknown'
    }
  } catch {
    if (/\\u00[46][dD]utation/i.test(body)) return 'mutation'
    queryText = body
  }
  if (!queryText) return 'unknown'
  const stripped = queryText.replace(/#[^\n]*/g, '').trim()
  if (/\bmutation\b/i.test(stripped)) return 'mutation'
  if (/^(?:query\b|\{)/i.test(stripped) && !/\bsubscription\b/i.test(stripped)) {
    return 'query'
  }
  return 'unknown'
}

export function isMutatingApiCall(method: string, body?: string, url?: string): boolean {
  const m = method.trim().toUpperCase()
  const gqlOp = inspectGraphqlOperation(body)
  if (gqlOp === 'mutation') return true
  if (m === 'POST' && gqlOp === 'query') {
    if (!url || /graphql/i.test(url)) return false
  }
  if (!SAFE_METHODS.has(m)) return true
  if (body && /\bmutation\b/i.test(body)) return true
  return false
}

export function isApprovalGranted(decision: unknown): { approved: boolean; reason?: string } {
  if (typeof decision === 'string') {
    const norm = decision.trim().toLowerCase()
    if (norm === 'allowed-once' || norm === 'allowed-always' || norm === 'allow' || norm === 'approved') {
      return { approved: true }
    }
    return { approved: false, reason: `Approval decision: ${decision}` }
  }
  if (decision && typeof decision === 'object') {
    const obj = decision as { approved?: boolean; reason?: string; decision?: string }
    if (typeof obj.approved === 'boolean') {
      return { approved: obj.approved, reason: obj.reason }
    }
    if (typeof obj.decision === 'string') {
      return isApprovalGranted(obj.decision)
    }
  }
  return { approved: false, reason: 'Unrecognized approval decision' }
}

export async function enforceApiMutationGate(params: {
  readOnly: boolean
  method: string
  url: string
  body?: string
  approval?: ApprovalGate
  agent?: unknown
  callId?: string
  signal?: AbortSignal
}): Promise<void> {
  if (!isMutatingApiCall(params.method, params.body, params.url)) return
  if (params.readOnly) {
    throw new ApiLabError('E_API_READONLY_BLOCKED', `Mutating ${params.method.toUpperCase()} request is blocked in readOnly mode`)
  }
  if (!params.approval) {
    throw new ApiLabError('E_API_APPROVAL_REQUIRED', 'Fail-closed: ctx.approval required for mutating API/GraphQL requests')
  }
  const safeUrl = sanitizeUrlForOutput(params.url)
  const summary = `${params.method.toUpperCase()} ${safeUrl}`
  const decision = await params.approval.request({
    agent: params.agent ?? { session: { id: 'dsh-api-lab' } },
    toolName: 'api_request',
    callId: params.callId ?? `api-${Date.now()}`,
    reason: summary,
    signal: params.signal,
    action: 'api_request:mutate',
    summary,
    details: {
      method: params.method.toUpperCase(),
      url: safeUrl,
      bodyPreview: (redactBodySecrets(params.body) ?? '').slice(0, 240),
    },
  })
  const verdict = isApprovalGranted(decision)
  if (!verdict.approved) {
    throw new ApiLabError('E_API_APPROVAL_REJECTED', verdict.reason || 'Mutating API call rejected by approval gate')
  }
}

export function redactAuthHeaders(headers: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(headers)) {
    out[k] =
      /^(authorization|x-api-key|x-auth-token|x-goog-api-key|apikey|api-key|cookie|set-cookie|proxy-authorization)$/i.test(k) ||
      SENSITIVE_KEY_RE.test(k)
        ? '[REDACTED:secretRef]'
        : redactStringSecrets(String(v))
  }
  return out
}

export function clampSummary(text: string, maxBytes = 8192): string {
  if (Buffer.byteLength(text, 'utf8') <= maxBytes) return text
  const suffix = '\n...[truncated to <=8 KB budget]'
  const limit = Math.max(0, maxBytes - Buffer.byteLength(suffix, 'utf8'))
  let out = ''
  let used = 0
  for (const ch of text) {
    const chBytes = Buffer.byteLength(ch, 'utf8')
    if (used + chBytes > limit) break
    out += ch
    used += chBytes
  }
  return out + suffix
}
