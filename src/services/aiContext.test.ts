import { describe, it, expect } from 'vitest'
import { buildExplainContext } from './aiContext'
import type { ParseResult } from '@/types'

describe('buildExplainContext', () => {
  it('redacts a FOUND result without raw geometry', () => {
    const result: ParseResult = {
      format: 'geojson',
      crs: { status: 'FOUND', epsg: 4326, evidence: ['WGS84 bounds match'] },
      bbox: [-0.2, 51.4, 0.4, 51.6],
      features: { type: 'FeatureCollection', features: [] },
    }
    const ctx = buildExplainContext(result)
    expect(ctx.status).toBe('FOUND')
    expect(ctx.epsg).toBe(4326)
    expect(ctx.evidence).toEqual(['WGS84 bounds match'])
    expect(ctx.magnitudeHint).toBe('degree-like (geographic)')
    // No coordinates or feature data leaked into the context
    expect(ctx).not.toHaveProperty('coordinates')
    expect(JSON.stringify(ctx)).not.toContain('FeatureCollection')
  })

  it('includes candidate scores for GUESSED status', () => {
    const result: ParseResult = {
      format: 'shapefile',
      crs: {
        status: 'GUESSED',
        candidates: [
          { epsg: 32632, name: 'ETRS89 / UTM 32N', score: 78, evidence: ['within bounds'] },
          { epsg: 3857, name: 'Web Mercator', score: 41, evidence: ['meter-like'] },
        ],
        evidence: ['no .prj found'],
      },
      bbox: [780000, 5820000, 790000, 5830000],
    }
    const ctx = buildExplainContext(result)
    expect(ctx.status).toBe('GUESSED')
    expect(ctx.candidates).toHaveLength(2)
    expect(ctx.candidates?.[0]).toMatchObject({ epsg: 32632, score: 78 })
    // northing 5.83M → large meter-like tier
    expect(ctx.magnitudeHint).toBe('projected, large meter-like (Web Mercator scale)')
  })

  it('carries the selected candidate epsg', () => {
    const result: ParseResult = {
      format: 'geojson',
      crs: {
        status: 'GUESSED',
        candidates: [{ epsg: 27700, name: 'British National Grid', score: 90, evidence: [] }],
      },
      bbox: [500000, 200000, 510000, 210000],
    }
    const ctx = buildExplainContext(result, result.crs.candidates![0])
    expect(ctx.selectedEpsg).toBe(27700)
  })

  it('classifies web-mercator scale magnitudes', () => {
    const result: ParseResult = {
      format: 'geojson',
      crs: { status: 'UNKNOWN' },
      bbox: [-1490626, 6894000, -1489000, 6895000],
    }
    const ctx = buildExplainContext(result)
    expect(ctx.magnitudeHint).toBe('projected, large meter-like (Web Mercator scale)')
  })

  it('classifies sub-million projected magnitudes as UTM/national-grid scale', () => {
    const result: ParseResult = {
      format: 'geojson',
      crs: { status: 'UNKNOWN' },
      bbox: [500000, 200000, 510000, 210000],
    }
    const ctx = buildExplainContext(result)
    expect(ctx.magnitudeHint).toBe('projected, meter-like (UTM/national grid scale)')
  })
})
