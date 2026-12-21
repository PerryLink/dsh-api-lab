import { defineTool as baseDefineTool, type InferArgs, type ParameterSchemaSpec, type ToolDefinition, type ValueSchemaSpec } from '@deepseek-ai/dsh-tools'
import type { Context } from '@deepseek-ai/cordis'
import { ApiLabError, DEFAULT_API_LAB_CONFIG, type ApiLabConfig, type ApprovalGate } from './contracts.js'
import { ApiLabEngine } from './core.js'
import { clampSummary, isMutatingApiCall } from './guards.js'

export * from './contracts.js'
export * from './core.js'
export * from './guards.js'

type TextBlock = { type: 'text'; text: string }

function defineTool<S extends ParameterSchemaSpec, R>(options: {
  name: string
  description: string
  parameters: S
  output: { schema: ValueSchemaSpec; render: (args: InferArgs<S>, value: any) => TextBlock[] }
  execute: (args: InferArgs<S>, exec?: any) => Promise<R>
}): ToolDefinition {
  return baseDefineTool(options as never)
}

export const name = 'dsh-api-lab'
export const inject = {
  required: ['tools'] as const,
  optional: ['perrylinkSecret', 'approval'] as const,
}

export interface ApiLabContext extends Context {
  approval?: ApprovalGate
}

const text = (v: string) => [{ type: 'text' as const, text: clampSummary(v) }]

export function createTools(engine: ApiLabEngine, approval?: ApprovalGate) {
  const registerSpec = defineTool({
    name: 'api_register_spec',
    description: 'Index an OpenAPI 3.1 JSON spec locally without inflating DSH tool count.',
    parameters: { specId: { type: 'string', required: true }, spec: { type: 'object', required: true, additionalProperties: true } },
    output: { schema: { type: 'object', additionalProperties: true }, render: (_a, v: { indexedEndpoints: number }) => text(`Indexed ${v.indexedEndpoints} endpoint(s).`) },
    async execute(args) { return engine.registerSpec(args.specId, args.spec as never) },
  })
  const searchEndpoints = defineTool({
    name: 'api_search_endpoints',
    description: 'Search indexed OpenAPI/GraphQL endpoints by keyword.',
    parameters: { query: { type: 'string', required: true }, specId: { type: 'string' } },
    output: { schema: { type: 'object', additionalProperties: true }, render: (_a, v: { endpoints: unknown[] }) => text(`Matched ${v.endpoints.length} endpoint(s).`) },
    async execute(args) { return { endpoints: engine.searchEndpoints(args.query, args.specId) } },
  })
  const getEndpointSchema = defineTool({
    name: 'api_get_endpoint_schema',
    description: 'Fetch schema details for a single endpoint on demand.',
    parameters: { specId: { type: 'string', required: true }, method: { type: 'string', required: true }, path: { type: 'string', required: true } },
    output: { schema: { type: 'object', additionalProperties: true }, render: (_a, v: { method: string; path: string }) => text(`Schema for ${v.method} ${v.path}`) },
    async execute(args) { return engine.getEndpointSchema(args.specId, args.method, args.path) },
  })
  const apiRequest = defineTool({
    name: 'api_request',
    description: 'Prepare/execute an SSRF-guarded API request. Mutating HTTP/GraphQL calls require readOnly=false and ctx.approval.',
    parameters: { method: { type: 'string', required: true }, url: { type: 'string', required: true }, body: { type: 'string' }, secretRef: { type: 'string' } },
    output: { schema: { type: 'object', additionalProperties: true }, render: (_a, v: { method: string; url: string }) => text(`${v.method} ${v.url}`) },
    async execute(args) { return engine.prepareRequest(args, approval) },
  })
  const diffSpecs = defineTool({
    name: 'api_diff_specs',
    description: 'Diff two indexed OpenAPI specs to list added and removed endpoints.',
    parameters: { baseSpecId: { type: 'string', required: true }, nextSpecId: { type: 'string', required: true } },
    output: { schema: { type: 'object', additionalProperties: true }, render: (_a, v: { added: string[]; removed: string[] }) => text(`Added=${v.added.length}, Removed=${v.removed.length}`) },
    async execute(args) { return engine.diffSpecs(args.baseSpecId, args.nextSpecId) },
  })
  const exportCurl = defineTool({
    name: 'api_export_curl',
    description: 'Export a sanitized cURL command with all Authorization/API-key headers redacted.',
    parameters: { method: { type: 'string', required: true }, url: { type: 'string', required: true }, body: { type: 'string' } },
    output: { schema: { type: 'object', additionalProperties: true }, render: (_a, v: { curl: string }) => text(v.curl) },
    async execute(args) { return { curl: engine.exportCurl(args) } },
  })

  return [registerSpec, searchEndpoints, getEndpointSchema, apiRequest, diffSpecs, exportCurl]
}

export async function apply(ctx: ApiLabContext, rawConfig: Partial<ApiLabConfig> = {}): Promise<ApiLabEngine> {
  const config: ApiLabConfig = { ...DEFAULT_API_LAB_CONFIG, ...rawConfig }
  const engine = new ApiLabEngine(config)
  if (!config.enabled) return engine

  ctx.on?.('tools/pre-execute', async (exec, next) => {
    if (exec.name === 'api_request' && config.readOnly) {
      if (isMutatingApiCall(String((exec.arguments as Record<string, unknown> | undefined)?.method ?? 'GET'), String((exec.arguments as Record<string, unknown> | undefined)?.body ?? ''))) {
        throw new ApiLabError('E_API_PREEXEC_BLOCKED', 'tools/pre-execute blocked mutating API call in readOnly mode')
      }
    }
    return next()
  })

  const registerAll = () => { for (const tool of createTools(engine, ctx.approval)) ctx.tools.register(tool) }
  if (typeof ctx.effect === 'function') ctx.effect(() => { registerAll(); return () => {} })
  else registerAll()
  return engine
}
