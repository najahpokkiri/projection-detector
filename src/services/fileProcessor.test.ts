import { describe, it, expect } from 'vitest'
import {
  detectFileType,
  validateFileSize,
  formatFileSize,
  shouldUseLightweightMode,
} from './fileProcessor'

describe('fileProcessor', () => {
  describe('detectFileType', () => {
    it('detects shapefile from .zip extension', () => {
      const file = new File([], 'test.zip', { type: 'application/zip' })
      expect(detectFileType(file)).toBe('shapefile')
    })

    it('detects shapefile from zip mime type', () => {
      const file = new File([], 'test', { type: 'application/zip' })
      expect(detectFileType(file)).toBe('shapefile')
    })

    it('detects geojson from .geojson extension', () => {
      const file = new File([], 'test.geojson', { type: '' })
      expect(detectFileType(file)).toBe('geojson')
    })

    it('detects geojson from .json extension', () => {
      const file = new File([], 'test.json', { type: 'application/json' })
      expect(detectFileType(file)).toBe('geojson')
    })

    it('detects geotiff from .tif extension', () => {
      const file = new File([], 'test.tif', { type: '' })
      expect(detectFileType(file)).toBe('geotiff')
    })

    it('detects geotiff from .tiff extension', () => {
      const file = new File([], 'test.tiff', { type: 'image/tiff' })
      expect(detectFileType(file)).toBe('geotiff')
    })

    it('detects geopackage from .gpkg extension', () => {
      const file = new File([], 'test.gpkg', { type: '' })
      expect(detectFileType(file)).toBe('geopackage')
    })

    it('detects csv from .csv extension', () => {
      const file = new File([], 'test.csv', { type: 'text/csv' })
      expect(detectFileType(file)).toBe('csv')
    })

    it('returns unknown for unsupported extensions', () => {
      const file = new File([], 'test.xyz', { type: '' })
      expect(detectFileType(file)).toBe('unknown')
    })

    it('handles uppercase extensions', () => {
      const file = new File([], 'TEST.ZIP', { type: '' })
      expect(detectFileType(file)).toBe('shapefile')
    })
  })

  describe('validateFileSize', () => {
    it('accepts files under 100MB in normal mode', () => {
      const file = new File(['x'.repeat(1024)], 'test.zip')
      const result = validateFileSize(file)
      expect(result.valid).toBe(true)
      expect(result.lightweight).toBeUndefined()
      expect(result.error).toBeUndefined()
    })

    it('accepts files 100MB-2GB in lightweight mode', () => {
      // Create a mock file with size > 100MB but < 2GB
      const file = {
        name: 'test.zip',
        size: 150 * 1024 * 1024, // 150MB
        type: 'application/zip',
      } as File

      const result = validateFileSize(file)
      expect(result.valid).toBe(true)
      expect(result.lightweight).toBe(true)
      expect(result.warning).toContain('Large file')
      expect(result.warning).toContain('lightweight mode')
    })

    it('rejects files over 2GB', () => {
      // Create a mock file with size > 2GB
      const file = {
        name: 'test.zip',
        size: 2.5 * 1024 * 1024 * 1024, // 2.5GB
        type: 'application/zip',
      } as File

      const result = validateFileSize(file)
      expect(result.valid).toBe(false)
      expect(result.error).toContain('File too large')
      expect(result.error).toContain('2GB')
    })
  })

  describe('shouldUseLightweightMode', () => {
    it('returns false for files under 100MB', () => {
      const file = new File(['x'.repeat(1024)], 'test.zip')
      expect(shouldUseLightweightMode(file)).toBe(false)
    })

    it('returns true for files over 100MB', () => {
      const file = {
        name: 'test.zip',
        size: 150 * 1024 * 1024, // 150MB
        type: 'application/zip',
      } as File
      expect(shouldUseLightweightMode(file)).toBe(true)
    })
  })

  describe('formatFileSize', () => {
    it('formats bytes', () => {
      expect(formatFileSize(500)).toBe('500 B')
    })

    it('formats kilobytes', () => {
      expect(formatFileSize(1024)).toBe('1.0 KB')
      expect(formatFileSize(2048)).toBe('2.0 KB')
    })

    it('formats megabytes', () => {
      expect(formatFileSize(1024 * 1024)).toBe('1.0 MB')
      expect(formatFileSize(5 * 1024 * 1024)).toBe('5.0 MB')
    })
  })
})
