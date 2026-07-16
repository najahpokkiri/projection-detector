import { createHash } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import Ajv2020 from 'ajv/dist/2020.js'
import addFormats from 'ajv-formats'
import YAML from 'yaml'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const contractDir = path.join(root, 'contracts/projectionfinder')
const schemaFiles = [
  'error.v1.schema.json',
  'progress-event.v1.schema.json',
  'artifact-manifest.v1.schema.json',
  'inspection-result.v1.schema.json',
  'conversion-request.v1.schema.json',
  'job.v1.schema.json',
  'conversion-receipt.v1.schema.json',
  'analytics-event.v3.schema.json',
]
const authorityFiles = [
  'capability-matrix.v1.json',
  ...schemaFiles,
  'openapi.v1.yaml',
]

const read = (file) => readFile(path.join(contractDir, file), 'utf8')
const parseJson = async (file) => JSON.parse(await read(file))

const ajv = new Ajv2020({ allErrors: true, strict: true, allowUnionTypes: true })
addFormats(ajv)
for (const file of schemaFiles) ajv.addSchema(await parseJson(file))

const examples = {
  'inspection-result.v1.schema.json': ['examples/inspection-vector-known.json'],
  'conversion-request.v1.schema.json': [
    'examples/request-local-vector.json',
    'examples/request-server-raster.json',
  ],
  'job.v1.schema.json': [
    'examples/job-succeeded.json',
    'examples/job-failed.json',
    'examples/job-cancelled.json',
    'examples/job-expired.json',
  ],
  'artifact-manifest.v1.schema.json': ['examples/artifact-manifest.json'],
  'conversion-receipt.v1.schema.json': [
    'examples/receipt-succeeded-vector.json',
    'examples/receipt-failed-raster.json',
  ],
  'analytics-event.v3.schema.json': ['examples/analytics-synthetic.json'],
}

let checked = 0
for (const [schemaFile, files] of Object.entries(examples)) {
  const schema = await parseJson(schemaFile)
  const validate = ajv.getSchema(schema.$id)
  if (!validate) throw new Error(`Schema was not registered: ${schemaFile}`)
  for (const file of files) {
    const value = await parseJson(file)
    if (!validate(value)) {
      throw new Error(`${file} violates ${schemaFile}: ${ajv.errorsText(validate.errors, { separator: '\n' })}`)
    }
    checked += 1
  }
}

const requestSchema = await parseJson('conversion-request.v1.schema.json')
const validateRequest = ajv.getSchema(requestSchema.$id)
const invalidCloudRequest = await parseJson('examples/request-server-raster.json')
invalidCloudRequest.cloudConsent = false
if (validateRequest(invalidCloudRequest)) throw new Error('Server request without explicit cloud consent was accepted')

const analyticsSchema = await parseJson('analytics-event.v3.schema.json')
const validateAnalytics = ajv.getSchema(analyticsSchema.$id)
const invalidEvent = await parseJson('examples/analytics-synthetic.json')
invalidEvent.filename = 'private-input.zip'
if (validateAnalytics(invalidEvent)) throw new Error('Analytics event accepted a forbidden extra field')

const capability = await parseJson('capability-matrix.v1.json')
const ids = new Set()
for (const cell of capability.capabilities ?? []) {
  if (!cell.id || ids.has(cell.id)) throw new Error(`Missing or duplicate capability id: ${cell.id}`)
  ids.add(cell.id)
  if (!['accepted', 'planned', 'gated', 'unsupported'].includes(cell.status)) {
    throw new Error(`Invalid capability status for ${cell.id}`)
  }
  if (!Array.isArray(cell.evidence) || cell.evidence.length === 0) {
    throw new Error(`Capability ${cell.id} has no evidence or task gate`)
  }
}

const openapiText = await read('openapi.v1.yaml')
const openapi = YAML.parse(openapiText)
if (openapi.openapi !== '3.1.0') throw new Error('OpenAPI contract must remain 3.1.0')
const requiredPaths = [
  '/v1/conversions',
  '/v1/conversions/{id}/upload-complete',
  '/v1/conversions/{id}/inspection',
  '/v1/conversions/{id}/submit',
  '/v1/conversions/{id}',
  '/v1/conversions/{id}/cancel',
  '/v1/conversions/{id}/retry',
  '/v1/conversions/{id}/receipt',
  '/v1/conversions/{id}/downloads/{artifact}',
  '/v1/downloads/{token}',
]
for (const requiredPath of requiredPaths) {
  if (!openapi.paths?.[requiredPath]) throw new Error(`OpenAPI path missing: ${requiredPath}`)
}
for (const ref of [...openapiText.matchAll(/\$ref:\s*["']?(\.\/[^"'\s}]+)/g)].map((match) => match[1])) {
  await readFile(path.join(contractDir, ref), 'utf8')
}

const digest = createHash('sha256')
for (const file of authorityFiles) {
  digest.update(file)
  digest.update('\0')
  digest.update(await read(file))
  digest.update('\0')
}
const expectedDigest = digest.digest('hex')
const generatedTypes = await readFile(path.join(root, 'src/types/generated/projectionfinder.ts'), 'utf8')
const recordedDigest = generatedTypes.match(/^\/\/ contract-sha256: ([a-f0-9]{64})$/m)?.[1]
if (recordedDigest !== expectedDigest) {
  throw new Error(`Generated type checksum mismatch: expected ${expectedDigest}, found ${recordedDigest ?? 'none'}`)
}

const unexpectedExamples = (await readdir(path.join(contractDir, 'examples'))).filter(
  (name) => !Object.values(examples).flat().includes(`examples/${name}`),
)
if (unexpectedExamples.length) throw new Error(`Unvalidated golden examples: ${unexpectedExamples.join(', ')}`)

console.log(`ProjectionFinder contracts valid: ${schemaFiles.length} schemas, ${checked} golden examples, ${capability.capabilities.length} capability cells, OpenAPI ${openapi.info.version}, checksum ${expectedDigest}`)
