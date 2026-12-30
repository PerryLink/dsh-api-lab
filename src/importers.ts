/**
 * Postman Collection v2.0/v2.1 and Insomnia v4 export importers for `dsh-api-lab`.
 * Converts imported API collections into OpenAPI 3.1-compatible specs while stripping
 * raw Authorization / API-Key header values into `${credential:REF}` recommendations.
 */

const SECRET_HEADER_RE = /^(?:authorization|x-api-key|api-key|x-auth-token|cookie)$/i

export interface ImportedEndpoint {
  readonly method: string
  readonly path: string
  readonly summary: string
  readonly folder: string
  readonly redactedHeaders: readonly string[]
}

export interface CollectionImportResult {
  readonly format: 'postman-v2' | 'insomnia-v4'
  readonly name: string
  readonly baseUrl: string | null
  readonly endpoints: readonly ImportedEndpoint[]
  readonly openApiSpec: {
    readonly openapi: '3.1.0'
    readonly info: { readonly title: string; readonly version: string }
    readonly servers: readonly { readonly url: string }[]
    readonly paths: Record<string, Record<string, { readonly summary: string; readonly operationId: string }>>
  }
  readonly credentialRecommendations: readonly { readonly header: string; readonly recommendedRef: string }[]
}

function parseEndpointPath(rawUrl: string): { origin: string | null; path: string } {
  const cleaned = String(rawUrl || '').trim().replace(/\{\{[^}]+\}\}/g, 'placeholder')
  try {
    const parsed = new URL(cleaned)
    return { origin: parsed.origin, path: parsed.pathname || '/' }
  } catch {
    const stripped = cleaned.replace(/^https?:\/\/[^/]+/i, '')
    return { origin: null, path: stripped.startsWith('/') ? stripped : `/${stripped}` }
  }
}

function slug(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'op'
}

function buildResult(
  format: 'postman-v2' | 'insomnia-v4',
  name: string,
  rawEntries: Array<{ method: string; url: string; summary: string; folder: string; headers: Array<{ key: string; value?: string }> }>
): CollectionImportResult {
  let detectedBaseUrl: string | null = null
  const endpoints: ImportedEndpoint[] = []
  const paths: Record<string, Record<string, { readonly summary: string; readonly operationId: string }>> = {}
  const credRecs = new Map<string, string>()

  for (let i = 0; i < rawEntries.length; i += 1) {
    const entry = rawEntries[i]!
    const method = (entry.method || 'GET').toUpperCase()
    const { origin, path } = parseEndpointPath(entry.url)
    if (!detectedBaseUrl && origin && !origin.includes('placeholder')) {
      detectedBaseUrl = origin
    }

    const redactedHeaders: string[] = []
    for (const h of entry.headers || []) {
      if (h?.key && SECRET_HEADER_RE.test(h.key.trim())) {
        const key = h.key.trim()
        redactedHeaders.push(key)
        if (!credRecs.has(key.toLowerCase())) {
          credRecs.set(key.toLowerCase(), `\${credential:api-lab/${slug(name)}/${slug(key)}}`)
        }
      }
    }

    endpoints.push({
      method,
      path,
      summary: entry.summary || `${method} ${path}`,
      folder: entry.folder || '',
      redactedHeaders,
    })

    const lowerMethod = method.toLowerCase()
    if (!paths[path]) paths[path] = {}
    paths[path]![lowerMethod] = {
      summary: entry.summary || `${method} ${path}`,
      operationId: `${lowerMethod}_${slug(entry.summary || path)}_${i + 1}`,
    }
  }

  return {
    format,
    name,
    baseUrl: detectedBaseUrl,
    endpoints,
    openApiSpec: {
      openapi: '3.1.0',
      info: { title: name, version: '1.0.0' },
      servers: detectedBaseUrl ? [{ url: detectedBaseUrl }] : [],
      paths,
    },
    credentialRecommendations: [...credRecs.entries()].map(([header, recommendedRef]) => ({
      header,
      recommendedRef,
    })),
  }
}

/**
 * Imports a Postman Collection v2.0 / v2.1 JSON object into an OpenAPI 3.1 spec.
 */
export function importPostmanCollection(payload: unknown): CollectionImportResult {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Invalid Postman collection: expected JSON object')
  }
  const root = payload as Record<string, unknown>
  const info = (root.info && typeof root.info === 'object' ? root.info : {}) as Record<string, unknown>
  const name = typeof info.name === 'string' && info.name.trim() ? info.name.trim() : 'Postman Collection'

  const collected: Array<{ method: string; url: string; summary: string; folder: string; headers: Array<{ key: string; value?: string }> }> = []

  const walk = (items: unknown, folderPath: string) => {
    if (!Array.isArray(items)) return
    for (const item of items) {
      if (!item || typeof item !== 'object') continue
      const rec = item as Record<string, unknown>
      const itemName = typeof rec.name === 'string' ? rec.name : ''
      if (Array.isArray(rec.item)) {
        walk(rec.item, folderPath ? `${folderPath}/${itemName}` : itemName)
        continue
      }
      if (rec.request && typeof rec.request === 'object') {
        const req = rec.request as Record<string, unknown>
        const urlField = req.url
        const rawUrl =
          typeof urlField === 'string'
            ? urlField
            : urlField && typeof urlField === 'object' && typeof (urlField as Record<string, unknown>).raw === 'string'
              ? String((urlField as Record<string, unknown>).raw)
              : '/'
        const headers = Array.isArray(req.header)
          ? (req.header as Array<Record<string, unknown>>).map((h) => ({
              key: String(h?.key ?? ''),
              value: typeof h?.value === 'string' ? h.value : undefined,
            }))
          : []
        collected.push({
          method: typeof req.method === 'string' ? req.method : 'GET',
          url: rawUrl,
          summary: itemName,
          folder: folderPath,
          headers,
        })
      }
    }
  }

  walk(root.item, '')
  return buildResult('postman-v2', name, collected)
}

/**
 * Imports an Insomnia v4 JSON export into an OpenAPI 3.1 spec.
 */
export function importInsomniaExport(payload: unknown): CollectionImportResult {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Invalid Insomnia export: expected JSON object')
  }
  const root = payload as Record<string, unknown>
  const resources = Array.isArray(root.resources) ? (root.resources as Array<Record<string, unknown>>) : []

  const groupNames = new Map<string, string>()
  let workspaceName = 'Insomnia Export'
  for (const res of resources) {
    if (res?._type === 'workspace' && typeof res.name === 'string' && res.name.trim()) {
      workspaceName = res.name.trim()
    } else if (res?._type === 'request_group' && typeof res._id === 'string' && typeof res.name === 'string') {
      groupNames.set(res._id, res.name)
    }
  }

  const collected: Array<{ method: string; url: string; summary: string; folder: string; headers: Array<{ key: string; value?: string }> }> = []
  for (const res of resources) {
    if (res?._type !== 'request') continue
    const headers = Array.isArray(res.headers)
      ? (res.headers as Array<Record<string, unknown>>).map((h) => ({
          key: String(h?.name ?? ''),
          value: typeof h?.value === 'string' ? h.value : undefined,
        }))
      : []
    collected.push({
      method: typeof res.method === 'string' ? res.method : 'GET',
      url: typeof res.url === 'string' ? res.url : '/',
      summary: typeof res.name === 'string' ? res.name : '',
      folder: typeof res.parentId === 'string' ? (groupNames.get(res.parentId) ?? '') : '',
      headers,
    })
  }

  return buildResult('insomnia-v4', workspaceName, collected)
}
