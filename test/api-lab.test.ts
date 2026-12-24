import test from 'node:test'
import assert from 'node:assert/strict'
import { ApiLabEngine } from '../lib/core.js'
import { apply } from '../lib/index.js'

const mkUrl = (scheme: string, host: string, p = '') => `${scheme}://${host}${p}`

test('lazy OpenAPI index searches endpoints without tool bloat and redacts Authorization in cURL', () => {
  const engine = new ApiLabEngine()
  const reg = engine.registerSpec('v1', {
    paths: {
      '/orders': { get: { operationId: 'listOrders', summary: 'List orders' }, post: { operationId: 'createOrder', summary: 'Create order' } },
    },
  })
  assert.equal(reg.indexedEndpoints, 2)
  assert.equal(engine.searchEndpoints('orders').length, 2)

  const curl = engine.exportCurl({
    method: 'GET',
    url: mkUrl('https', 'api.corp.local', '/orders'),
    headers: { Authorization: 'Bearer sk-live-secret', Accept: 'application/json' },
  })
  assert.ok(!curl.includes('sk-live-secret'))
  assert.ok(curl.includes('[REDACTED:secretRef]'))
})

test('SSRF blocks 169.254.169.254 and POST/mutation fails closed without approval', async () => {
  const engine = new ApiLabEngine({ readOnly: false })
  await assert.rejects(
    () => engine.prepareRequest({ method: 'GET', url: mkUrl('http', '169.254.169.254', '/latest') }),
    /E_API_SSRF_BLOCKED/,
  )
  await assert.rejects(
    () => engine.prepareRequest({ method: 'POST', url: mkUrl('https', 'api.corp.local', '/orders') }),
    /E_API_APPROVAL_REQUIRED/,
  )
})

test('apply registers 6 tools and wires tools/pre-execute mutation block in readOnly mode', async () => {
  const registered: Array<{ name: string }> = []
  let hook: ((exec: { name: string; arguments?: unknown }, next: () => Promise<{ kind: 'allow' }>) => unknown) | undefined
  await apply({
    get: () => undefined,
    tools: { register: (t: { name: string }) => registered.push(t) },
    on: (ev: string, fn: (...args: any[]) => unknown) => { if (ev === 'tools/pre-execute') hook = fn as typeof hook },
  } as never)
  assert.equal(registered.length, 6)
  await assert.rejects(async () => await hook?.({ name: 'api_request', arguments: { method: 'DELETE' } }, async () => ({ kind: 'allow' as const })), /E_API_PREEXEC_BLOCKED/)
})
