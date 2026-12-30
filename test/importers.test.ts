import test from 'node:test'
import assert from 'node:assert/strict'
import { importPostmanCollection, importInsomniaExport } from '../lib/index.js'

function makeUrl(scheme: string, host: string, path: string): string {
  return `${scheme}://${host}${path}`
}

test('importPostmanCollection converts nested folders to OpenAPI 3.1 and redacts secret headers', () => {
  const collection = {
    info: { name: 'Orders API' },
    item: [
      {
        name: 'Orders',
        item: [
          {
            name: 'List Orders',
            request: {
              method: 'GET',
              url: { raw: makeUrl('https', 'api.example.invalid', '/v1/orders') },
              header: [
                { key: 'Authorization', value: 'Bearer sk-should-never-leak' },
                { key: 'Accept', value: 'application/json' },
              ],
            },
          },
          {
            name: 'Create Order',
            request: {
              method: 'POST',
              url: makeUrl('https', 'api.example.invalid', '/v1/orders'),
              header: [{ key: 'X-API-Key', value: 'secret-key-999' }],
            },
          },
        ],
      },
    ],
  }

  const res = importPostmanCollection(collection)
  assert.equal(res.format, 'postman-v2')
  assert.equal(res.name, 'Orders API')
  assert.equal(res.endpoints.length, 2)
  assert.equal(res.endpoints[0]?.folder, 'Orders')
  assert.deepEqual(res.endpoints[0]?.redactedHeaders, ['Authorization'])
  assert.equal(res.openApiSpec.openapi, '3.1.0')
  assert.ok(res.openApiSpec.paths['/v1/orders']?.get)
  assert.ok(res.openApiSpec.paths['/v1/orders']?.post)
  assert.equal(res.credentialRecommendations.length, 2)
  assert.doesNotMatch(JSON.stringify(res), /sk-should-never-leak|secret-key-999/)
})

test('importInsomniaExport converts v4 resources to OpenAPI 3.1 with folder grouping', () => {
  const exp = {
    _type: 'export',
    __export_format: 4,
    resources: [
      { _id: 'wrk_1', _type: 'workspace', name: 'Billing' },
      { _id: 'fld_1', _type: 'request_group', parentId: 'wrk_1', name: 'Invoices' },
      {
        _id: 'req_1',
        _type: 'request',
        parentId: 'fld_1',
        name: 'Get Invoice',
        method: 'GET',
        url: makeUrl('https', 'billing.example.invalid', '/v2/invoices/42'),
        headers: [{ name: 'Authorization', value: 'Bearer insomnia-secret-1' }],
      },
    ],
  }

  const res = importInsomniaExport(exp)
  assert.equal(res.format, 'insomnia-v4')
  assert.equal(res.name, 'Billing')
  assert.equal(res.endpoints.length, 1)
  assert.equal(res.endpoints[0]?.folder, 'Invoices')
  assert.equal(res.endpoints[0]?.path, '/v2/invoices/42')
  assert.doesNotMatch(JSON.stringify(res), /insomnia-secret-1/)
})
