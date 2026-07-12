import { describe, expect, it } from 'vitest'
import { parseCoordinateInput, processCoordinateInput } from './coordinateInput'

describe('parseCoordinateInput', () => {
  it('parses comma, whitespace, and tab separated coordinate lines', () => {
    expect(parseCoordinateInput('-71.0589, 42.3601\n-70.25 41.9\n-69\t41')).toEqual([
      [-71.0589, 42.3601],
      [-70.25, 41.9],
      [-69, 41],
    ])
  })

  it('accepts a header and JSON coordinate arrays', () => {
    expect(parseCoordinateInput('longitude,latitude\n2.3522,48.8566')).toEqual([[2.3522, 48.8566]])
    expect(parseCoordinateInput('[[500000, 4649776], [500100, 4649876]]')).toEqual([
      [500000, 4649776],
      [500100, 4649876],
    ])
  })

  it('returns actionable line errors', () => {
    expect(() => parseCoordinateInput('1,2\nnot-a-pair')).toThrow(
      'Line 2 must contain exactly two numbers'
    )
    expect(() => parseCoordinateInput('')).toThrow('Paste at least one coordinate pair')
  })
})

describe('processCoordinateInput', () => {
  it('builds a standard result with WGS84 among geographic candidates', () => {
    const result = processCoordinateInput('-71.0589,42.3601\n-71.05,42.35')

    expect(result.format).toBe('coordinates')
    expect(result.crs.status).toBe('GUESSED')
    expect(result.crs.candidates?.some((candidate) => candidate.epsg === 4326)).toBe(true)
    expect(result.features?.features).toHaveLength(2)
    expect(result.bbox).toEqual([-71.0589, 42.35, -71.05, 42.3601])
    expect(result.metadata?.source).toBe('pasted-coordinates')
  })

  it('keeps implausible values honest instead of claiming a CRS', () => {
    const result = processCoordinateInput('999999999,999999999')

    expect(result.crs.status).toBe('UNKNOWN')
    expect(result.crs.candidates).toEqual([])
  })
})
