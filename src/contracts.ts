export interface ApiEndpointRecord {
  specId: string
  method: string
  path: string
  operationId?: string
  summary?: string
  schema?: Record<string, unknown>
}

export type DshApprovalDecision = 'allowed-once' | 'allowed-always' | 'rejected' | 'cancelled' | 'unavailable' | string

export interface LegacyApprovalDecision {
  approved: boolean
  reason?: string
}

export interface ApprovalRequestParams {
  // Legacy ApprovalGate fields
  action?: string
  summary?: string
  details?: Record<string, unknown>
  // DSH 0.4.1 ApprovalService fields
  agent?: unknown
  toolName?: string
  callId?: string
  reason?: string
  signal?: AbortSignal
}

export interface ApprovalGate {
  request(params: ApprovalRequestParams): Promise<LegacyApprovalDecision | DshApprovalDecision>
}

export interface SecretLeaseLike {
  value?: string
  secret?: string
  token?: string
  headers?: Record<string, string>
  headerName?: string
  use?: <T>(fn: (secret: string | { value?: string; secret?: string; token?: string; headers?: Record<string, string>; headerName?: string }) => Promise<T> | T) => Promise<T>
  release?: () => Promise<void> | void
  dispose?: () => Promise<void> | void
}

export interface AcquireLeaseParams {
  refId: string
  callerPluginId: string
  targetHost?: string
  purpose: string
  [key: string]: unknown
}

export interface PerrylinkSecretServiceLike {
  acquireLease(
    ref: AcquireLeaseParams | string,
    options?: Record<string, unknown>,
  ): Promise<SecretLeaseLike | string | undefined>
}

export interface ApiLabConfig {
  enabled: boolean
  readOnly: boolean
  allowedDomains: string[]
  maxSummaryBytes: number
  timeoutMs?: number
}

export const DEFAULT_API_LAB_CONFIG: ApiLabConfig = {
  enabled: true,
  readOnly: true,
  allowedDomains: [],
  maxSummaryBytes: 8192,
  timeoutMs: 10000,
}

export class ApiLabError extends Error {
  readonly code: string
  constructor(code: string, message: string) {
    super(`${code}: ${message}`)
    this.name = 'ApiLabError'
    this.code = code
  }
}
