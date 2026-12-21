import { isIP } from 'node:net'
import { ApiLabError, type ApprovalGate } from './contracts.js'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

export function assertSafeApiUrl(rawUrl: string, allowedDomains: readonly string[] = []): URL {
  const parsed = new URL(rawUrl)
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new ApiLabError('E_API_BLOCKED_SCHEME', `Unsupported protocol: ${parsed.protocol}`)
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '')
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(host)?.[1]
  const ipv4 = mapped ?? (isIP(host) === 4 ? host : undefined)
  if (
    host === 'localhost' ||
    host === '::1' ||
    host === '169.254.169.254' ||
    host === 'metadata.google.internal' ||
    (ipv4 && /^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ipv4))
  ) {
    throw new ApiLabError('E_API_SSRF_BLOCKED', `SSRF guard blocked internal/metadata host: ${host}`)
  }
  if (allowedDomains.length > 0 && !allowedDomains.some((d) => host === d || host.endsWith(`.${d}`))) {
    throw new ApiLabError('E_API_DOMAIN_DENIED', `Host "${host}" is not in allowedDomains`)
  }
  return parsed
}

export function isMutatingApiCall(method: string, body?: string): boolean {
  const m = method.trim().toUpperCase()
  if (!SAFE_METHODS.has(m)) return true
  if (body && /\bmutation\b/i.test(body)) return true
  return false
}

export async function enforceApiMutationGate(params: {
  readOnly: boolean
  method: string
  url: string
  body?: string
  approval?: ApprovalGate
}): Promise<void> {
  if (!isMutatingApiCall(params.method, params.body)) return
  if (params.readOnly) {
    throw new ApiLabError('E_API_READONLY_BLOCKED', `Mutating ${params.method.toUpperCase()} request is blocked in readOnly mode`)
  }
  if (!params.approval) {
    throw new ApiLabError('E_API_APPROVAL_REQUIRED', 'Fail-closed: ctx.approval required for mutating API/GraphQL requests')
  }
  const decision = await params.approval.request({
    action: 'api_request:mutate',
    summary: `${params.method.toUpperCase()} ${params.url}`,
    details: { method: params.method.toUpperCase(), url: params.url, bodyPreview: (params.body ?? '').slice(0, 240) },
  })
  if (!decision.approved) {
    throw new ApiLabError('E_API_APPROVAL_REJECTED', decision.reason || 'Mutating API call rejected by approval gate')
  }
}

export function redactAuthHeaders(headers: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(headers)) {
    out[k] = /^(authorization|x-api-key|cookie|proxy-authorization)$/i.test(k) ? '[REDACTED:secretRef]' : v
  }
  return out
}

export function clampSummary(text: string, maxBytes = 8192): string {
  if (Buffer.byteLength(text, 'utf8') <= maxBytes) return text
  const suffix = '\n...[truncated to <=8 KB budget]'
  return Buffer.from(text, 'utf8').subarray(0, maxBytes - Buffer.byteLength(suffix, 'utf8')).toString('utf8') + suffix
}
