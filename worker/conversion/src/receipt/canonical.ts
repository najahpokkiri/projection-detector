/** Canonical JSON is deliberately small: evidence documents only contain JSON data. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value)
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError('PF205_NON_FINITE_JSON')
    return JSON.stringify(value)
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype) throw new TypeError('PF205_NON_JSON_VALUE')
  const object = value as Record<string, unknown>
  return `{${Object.keys(object).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(object[key])}`).join(',')}}`
}

export async function sha256Hex(value: string | ArrayBuffer | Uint8Array): Promise<string> {
  const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), (part) => part.toString(16).padStart(2, '0')).join('')
}

export async function canonicalJsonWithSha256(value: unknown): Promise<{ bytes: ArrayBuffer; canonical: string; sha256: string }> {
  const canonical = canonicalJson(value)
  const encoded = new TextEncoder().encode(canonical)
  return { bytes: encoded.buffer, canonical, sha256: await sha256Hex(encoded) }
}
