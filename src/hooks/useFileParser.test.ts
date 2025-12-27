import { describe, it, expect, vi, beforeEach } from 'vitest'
import { renderHook, act } from '@testing-library/react'
import { useFileParser } from './useFileParser'

// Mock the file processor
vi.mock('@/services/fileProcessor', () => ({
  processFile: vi.fn(),
  validateFileSize: vi.fn().mockReturnValue({ valid: true }),
}))

import { processFile, validateFileSize } from '@/services/fileProcessor'
import type { ParseResult } from '@/types'

const mockProcessFile = processFile as ReturnType<typeof vi.fn>
const mockValidateFileSize = validateFileSize as ReturnType<typeof vi.fn>

describe('useFileParser', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockValidateFileSize.mockReturnValue({ valid: true })
  })

  it('initializes with default state', () => {
    const { result } = renderHook(() => useFileParser())

    expect(result.current.result).toBeNull()
    expect(result.current.isLoading).toBe(false)
    expect(result.current.error).toBeNull()
    expect(result.current.fileName).toBeNull()
    expect(result.current.selectedCandidate).toBeNull()
  })

  it('sets loading state when parsing', async () => {
    mockProcessFile.mockImplementation(() => new Promise((resolve) => setTimeout(resolve, 100)))

    const { result } = renderHook(() => useFileParser())
    const file = new File(['test'], 'test.geojson')

    act(() => {
      result.current.parseFile(file)
    })

    expect(result.current.isLoading).toBe(true)
    expect(result.current.fileName).toBe('test.geojson')
  })

  it('sets result on successful parse', async () => {
    const mockResult: ParseResult = {
      format: 'geojson',
      crs: {
        status: 'FOUND',
        epsg: 4326,
        wkt: 'test wkt',
      },
      features: { type: 'FeatureCollection', features: [] },
    }
    mockProcessFile.mockResolvedValue(mockResult)

    const { result } = renderHook(() => useFileParser())
    const file = new File(['test'], 'test.geojson')

    await act(async () => {
      await result.current.parseFile(file)
    })

    expect(result.current.result).toEqual(mockResult)
    expect(result.current.isLoading).toBe(false)
    expect(result.current.error).toBeNull()
  })

  it('sets error on parse failure', async () => {
    mockProcessFile.mockRejectedValue(new Error('Parse failed'))

    const { result } = renderHook(() => useFileParser())
    const file = new File(['test'], 'test.geojson')

    await act(async () => {
      await result.current.parseFile(file)
    })

    expect(result.current.result).toBeNull()
    expect(result.current.isLoading).toBe(false)
    expect(result.current.error).toBe('Parse failed')
  })

  it('validates file size before parsing', async () => {
    mockValidateFileSize.mockReturnValue({
      valid: false,
      error: 'File too large',
    })

    const { result } = renderHook(() => useFileParser())
    const file = new File(['test'], 'test.geojson')

    await act(async () => {
      await result.current.parseFile(file)
    })

    expect(result.current.error).toBe('File too large')
    expect(mockProcessFile).not.toHaveBeenCalled()
  })

  it('auto-selects first candidate when status is GUESSED', async () => {
    const candidates = [
      { epsg: 27700, name: 'British National Grid', score: 80, evidence: [] },
      { epsg: 4326, name: 'WGS 84', score: 40, evidence: [] },
    ]
    const mockResult: ParseResult = {
      format: 'geojson',
      crs: {
        status: 'GUESSED',
        candidates,
      },
      features: { type: 'FeatureCollection', features: [] },
    }
    mockProcessFile.mockResolvedValue(mockResult)

    const { result } = renderHook(() => useFileParser())
    const file = new File(['test'], 'test.geojson')

    await act(async () => {
      await result.current.parseFile(file)
    })

    expect(result.current.selectedCandidate).toEqual(candidates[0])
  })

  it('allows selecting a different candidate', async () => {
    const candidates = [
      { epsg: 27700, name: 'British National Grid', score: 80, evidence: [] },
      { epsg: 4326, name: 'WGS 84', score: 40, evidence: [] },
    ]
    const mockResult: ParseResult = {
      format: 'geojson',
      crs: {
        status: 'GUESSED',
        candidates,
      },
      features: { type: 'FeatureCollection', features: [] },
    }
    mockProcessFile.mockResolvedValue(mockResult)

    const { result } = renderHook(() => useFileParser())
    const file = new File(['test'], 'test.geojson')

    await act(async () => {
      await result.current.parseFile(file)
    })

    act(() => {
      result.current.selectCandidate(candidates[1])
    })

    expect(result.current.selectedCandidate).toEqual(candidates[1])
  })

  it('resets state', async () => {
    const mockResult: ParseResult = {
      format: 'geojson',
      crs: { status: 'FOUND', epsg: 4326 },
      features: { type: 'FeatureCollection', features: [] },
    }
    mockProcessFile.mockResolvedValue(mockResult)

    const { result } = renderHook(() => useFileParser())
    const file = new File(['test'], 'test.geojson')

    await act(async () => {
      await result.current.parseFile(file)
    })

    expect(result.current.result).not.toBeNull()

    act(() => {
      result.current.reset()
    })

    expect(result.current.result).toBeNull()
    expect(result.current.fileName).toBeNull()
    expect(result.current.selectedCandidate).toBeNull()
  })
})
