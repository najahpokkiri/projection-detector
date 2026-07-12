import { describe, it, expect } from 'vitest'
import { getSampleDatasets } from './sampleDatasets'

describe('sampleDatasets', () => {
  it('returns 3 sample datasets', () => {
    const datasets = getSampleDatasets()
    expect(datasets).toHaveLength(3)
  })

  it('each dataset has label, description, and file', () => {
    for (const ds of getSampleDatasets()) {
      expect(ds.label).toBeTruthy()
      expect(ds.description).toBeTruthy()
      expect(ds.file).toBeInstanceOf(File)
      expect(ds.file.size).toBeGreaterThan(0)
    }
  })

  it('CSV sample has .csv extension and correct type', () => {
    const csv = getSampleDatasets().find((d) => d.label.includes('CSV'))
    expect(csv).toBeTruthy()
    expect(csv!.file.name).toMatch(/\.csv$/)
    expect(csv!.file.type).toBe('text/csv')
  })

  it('GeoJSON projected sample has .geojson extension', () => {
    const projected = getSampleDatasets().find((d) => d.label.includes('projected'))
    expect(projected).toBeTruthy()
    expect(projected!.file.name).toMatch(/\.geojson$/)
    expect(projected!.file.type).toBe('application/json')
  })

  it('GeoJSON WGS84 sample has .geojson extension', () => {
    const wgs84 = getSampleDatasets().find((d) => d.label.includes('WGS84'))
    expect(wgs84).toBeTruthy()
    expect(wgs84!.file.name).toMatch(/\.geojson$/)
    expect(wgs84!.file.type).toBe('application/json')
  })
})
