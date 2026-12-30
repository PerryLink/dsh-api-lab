import { defineTool as baseDefineTool, type InferArgs, type ParameterSchemaSpec, type ToolDefinition, type ValueSchemaSpec } from '@deepseek-ai/dsh-tools'
import type { Context } from '@deepseek-ai/cordis'
import { ApiLabError, DEFAULT_API_LAB_CONFIG, type ApiLabConfig, type ApprovalGate } from './contracts.js'
import { ApiLabEngine } from './core.js'
import { clampSummary, isMutatingApiCall } from './guards.js'
import { formatSetupHintText, toStructuredSetupHint, type SetupHintPayload } from './internal/setup-hint.js'

export * from './contracts.js'
export * from './core.js'
export * from './guards.js'

type TextBlock = { type: 'text'; text: string }

function defineTool<S extends ParameterSchemaSpec, R>(options: {
  name: string
  description: string
  parameters: S
  output: { schema: ValueSchemaSpec; render: (args: InferArgs<S>, value: any) => TextBlock[] }
  isConcurrencySafe?: (args: InferArgs<S>) => boolean
  execute: (args: InferArgs<S>, exec?: any) => Promise<R>
}): ToolDefinition {
  return baseDefineTool(options as never)
}

export const name = 'dsh-api-lab'
export const inject = ['tools'] as const

export interface ApiLabContext extends Context {
  approval?: ApprovalGate
}

const text = (v: string) => [{ type: 'text' as const, text: clampSummary(v) }]

const SETUP_HINT_SCHEMA: ValueSchemaSpec = {
  type: 'object',
  additionalProperties: false,
  properties: {
    code: { type: 'string' },
    summary: { type: 'string' },
    nextAction: { type: 'string' },
    yamlSnippet: { type: 'string' },
    docUrl: { type: 'string' },
  },
}

const ENDPOINT_META_SCHEMA: ValueSchemaSpec = {
  type: 'object',
  properties: {
    specId: { type: 'string' },
    method: { type: 'string' },
    path: { type: 'string' },
    operationId: { type: 'string' },
    summary: { type: 'string' },
  },
  additionalProperties: false,
}

export function createTools(engine: ApiLabEngine, approval?: ApprovalGate) {
  const registerSpec = defineTool({
    name: 'api_register_spec',
    description: 'Index an OpenAPI 3.1 JSON spec locally without inflating DSH tool count.',
    parameters: { specId: { type: 'string', required: true }, spec: { type: 'object', required: true, additionalProperties: true } },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          specId: { type: 'string' },
          indexedEndpoints: { type: 'number' },
        },
      },
      render: (_a, v: { indexedEndpoints: number }) => text(`Indexed ${v.indexedEndpoints} endpoint(s).`),
    },
    async execute(args) { return engine.registerSpec(args.specId, args.spec as never) },
  })
  const searchEndpoints = defineTool({
    name: 'api_search_endpoints',
    description: 'Search indexed OpenAPI/GraphQL endpoints by keyword.',
    parameters: { query: { type: 'string', required: true }, specId: { type: 'string' } },
    isConcurrencySafe: () => true,
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          endpoints: { type: 'array', items: ENDPOINT_META_SCHEMA },
          setupHint: SETUP_HINT_SCHEMA,
        },
      },
      render: (_a, v: { endpoints: unknown[]; setupHint?: SetupHintPayload }) =>
        text(v.endpoints.length > 0 ? `Matched ${v.endpoints.length} endpoint(s).` : (v.setupHint ? formatSetupHintText(v.setupHint) : 'Matched 0 endpoint(s).')),
    },
    async execute(args) {
      const endpoints = engine.searchEndpoints(args.query, args.specId)
      if (endpoints.length === 0) {
        return {
          endpoints,
          setupHint: toStructuredSetupHint({
            code: 'E_API_NO_ENDPOINTS',
            summary: '未匹配到任何已索引的 OpenAPI/GraphQL 接口。',
            nextAction: '先调用 api_register_spec 注册本地 OpenAPI 3.1 JSON 规范，或放宽查询关键词。',
          }),
        }
      }
      return { endpoints }
    },
  })
  const getEndpointSchema = defineTool({
    name: 'api_get_endpoint_schema',
    description: 'Fetch schema details for a single endpoint on demand.',
    parameters: { specId: { type: 'string', required: true }, method: { type: 'string', required: true }, path: { type: 'string', required: true } },
    isConcurrencySafe: () => true,
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          specId: { type: 'string' },
          method: { type: 'string' },
          path: { type: 'string' },
          operationId: { type: 'string' },
          summary: { type: 'string' },
          schema: { type: 'object', additionalProperties: true },
        },
      },
      render: (_a, v: { method: string; path: string }) => text(`Schema for ${v.method} ${v.path}`),
    },
    async execute(args) { return engine.getEndpointSchema(args.specId, args.method, args.path) },
  })
  const apiRequest = defineTool({
    name: 'api_request',
    description: 'Prepare/execute an SSRF-guarded API request. Mutating HTTP/GraphQL calls require readOnly=false and ctx.approval.',
    parameters: { method: { type: 'string', required: true }, url: { type: 'string', required: true }, body: { type: 'string' }, secretRef: { type: 'string' } },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          prepared: { type: 'boolean' },
          method: { type: 'string' },
          url: { type: 'string' },
          headers: { type: 'object', additionalProperties: true },
          secretRef: { type: 'string' },
        },
      },
      render: (_a, v: { method: string; url: string }) => text(`${v.method} ${v.url}`),
    },
    async execute(args) { return engine.prepareRequest(args, approval) },
  })
  const diffSpecs = defineTool({
    name: 'api_diff_specs',
    description: 'Diff two indexed OpenAPI specs to list added and removed endpoints.',
    parameters: { baseSpecId: { type: 'string', required: true }, nextSpecId: { type: 'string', required: true } },
    isConcurrencySafe: () => true,
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          baseSpecId: { type: 'string' },
          nextSpecId: { type: 'string' },
          added: { type: 'array', items: { type: 'string' } },
          removed: { type: 'array', items: { type: 'string' } },
        },
      },
      render: (_a, v: { added: string[]; removed: string[] }) => text(`Added=${v.added.length}, Removed=${v.removed.length}`),
    },
    async execute(args) { return engine.diffSpecs(args.baseSpecId, args.nextSpecId) },
  })
  const exportCurl = defineTool({
    name: 'api_export_curl',
    description: 'Export a sanitized cURL command with all Authorization/API-key headers redacted.',
    parameters: { method: { type: 'string', required: true }, url: { type: 'string', required: true }, body: { type: 'string' } },
    isConcurrencySafe: () => true,
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          curl: { type: 'string' },
        },
      },
      render: (_a, v: { curl: string }) => text(v.curl),
    },
    async execute(args) { return { curl: engine.exportCurl(args) } },
  })

  return [registerSpec, searchEndpoints, getEndpointSchema, apiRequest, diffSpecs, exportCurl]
}

export async function apply(ctx: ApiLabContext, rawConfig: Partial<ApiLabConfig> = {}): Promise<void> {
  const fiber = (ctx as { fiber?: { isDisposed?: boolean; signal?: AbortSignal } }).fiber
  if (fiber?.isDisposed || fiber?.signal?.aborted) return
  const config: ApiLabConfig = { ...DEFAULT_API_LAB_CONFIG, ...rawConfig }
  const engine = new ApiLabEngine(config)
  if (!config.enabled) return

  ctx.on?.('tools/pre-execute', async (exec, next) => {
    if (exec.name === 'api_request' && config.readOnly) {
      if (isMutatingApiCall(String((exec.arguments as Record<string, unknown> | undefined)?.method ?? 'GET'), String((exec.arguments as Record<string, unknown> | undefined)?.body ?? ''))) {
        throw new ApiLabError(
          'E_API_PREEXEC_BLOCKED',
          formatSetupHintText({
            code: 'E_API_PREEXEC_BLOCKED',
            summary: 'tools/pre-execute blocked mutating API call in readOnly mode.',
            nextAction: '在 dsh-api-lab 配置中设置 readOnly: false 并重启 profile，再经由审批网关发送写入请求。',
            yamlSnippet: 'config:\n  readOnly: false',
          }),
        )
      }
    }
    return next()
  })

  const registerAll = (): (() => void) => {
    const disposers: Array<() => void> = []
    for (const tool of createTools(engine, ctx.get('approval'))) {
      const dispose = ctx.tools.register(tool)
      if (typeof dispose === 'function') disposers.push(dispose)
    }
    return () => {
      for (const dispose of disposers.reverse()) dispose()
    }
  }
  if (typeof ctx.effect === 'function') ctx.effect(registerAll, 'dsh-api-lab: tools')
  else registerAll()
}
