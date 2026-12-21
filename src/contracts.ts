export interface ApiEndpointRecord {
  specId: string
  method: string
  path: string
  operationId?: string
  summary?: string
  schema?: Record<string, unknown>
}

export interface ApprovalGate {
  request(params: {
    action: string
    summary: string
    details: Record<string, unknown>
  }): Promise<{ approved: boolean; reason?: string }>
}

export interface ApiLabConfig {
  enabled: boolean
  readOnly: boolean
  allowedDomains: string[]
  maxSummaryBytes: number
}

export const DEFAULT_API_LAB_CONFIG: ApiLabConfig = {
  enabled: true,
  readOnly: true,
  allowedDomains: [],
  maxSummaryBytes: 8192,
}

export class ApiLabError extends Error {
  readonly code: string
  constructor(code: string, message: string) {
    super(`${code}: ${message}`)
    this.name = 'ApiLabError'
    this.code = code
  }
}
