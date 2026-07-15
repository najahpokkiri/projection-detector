/**
 * useFileParser Hook
 *
 * React hook for managing file parsing state.
 * Handles loading, errors, and result management.
 */

import { useState, useCallback } from 'react'
import type { ParseResult, CRSCandidate } from '@/types'
import { processFile, validateFileSize } from '@/services/fileProcessor'
import { processCoordinateInput } from '@/services/coordinateInput'
import { track } from '@/services/tracking'
import { applyRegionHint, type RegionHint } from '@/services/detection/regionHint'

interface UseFileParserState {
  result: ParseResult | null
  isLoading: boolean
  error: string | null
  fileName: string | null
  selectedCandidate: CRSCandidate | null
}

interface UseFileParserReturn extends UseFileParserState {
  parseFile: (file: File) => Promise<void>
  parseCoordinates: (input: string) => Promise<void>
  selectCandidate: (candidate: CRSCandidate) => void
  reset: () => void
  setRegionHint: (hint: RegionHint) => void
  regionHint: RegionHint
}

const initialState: UseFileParserState = {
  result: null,
  isLoading: false,
  error: null,
  fileName: null,
  selectedCandidate: null,
}

export function useFileParser(): UseFileParserReturn {
  const [state, setState] = useState<UseFileParserState>(initialState)
  const [regionHint, setRegionHintState] = useState<RegionHint>('')

  const applyHint = useCallback(
    (
      result: ParseResult,
      hint: RegionHint
    ): { result: ParseResult; selected: CRSCandidate | null } => {
      if (!hint || !result.crs.candidates) {
        let selected: CRSCandidate | null = null
        if (
          result.crs.status === 'GUESSED' &&
          result.crs.candidates &&
          result.crs.candidates.length > 0
        ) {
          selected = result.crs.candidates[0]
        }
        return { result, selected }
      }
      const reranked = applyRegionHint(result.crs.candidates, hint)
      const newCrs = { ...result.crs, candidates: reranked }
      return {
        result: { ...result, crs: newCrs },
        selected: reranked.length > 0 ? reranked[0] : null,
      }
    },
    []
  )

  const parseFile = useCallback(
    async (file: File) => {
      const sizeValidation = validateFileSize(file)
      if (!sizeValidation.valid) {
        setState({
          ...initialState,
          error: sizeValidation.error ?? 'File validation failed',
          fileName: file.name,
        })
        return
      }

      setState({
        ...initialState,
        isLoading: true,
        fileName: file.name,
      })

      try {
        const raw = await processFile(file)
        track.parseSuccess('file')
        track.crsResult(raw.crs.status, raw.crs.epsg, raw.crs.candidates?.length, 'file')

        const { result, selected } = applyHint(raw, regionHint)
        setState({
          result,
          isLoading: false,
          error: null,
          fileName: file.name,
          selectedCandidate: selected,
        })
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'Failed to parse file'
        track.parseError(errorMessage.slice(0, 40))
        setState({
          ...initialState,
          error: errorMessage,
          fileName: file.name,
        })
      }
    },
    [regionHint, applyHint]
  )

  const parseCoordinates = useCallback(
    async (input: string) => {
      setState({
        ...initialState,
        isLoading: true,
        fileName: 'Pasted coordinates',
      })

      try {
        const raw = processCoordinateInput(input)
        track.parseSuccess('coordinates')
        track.crsResult(raw.crs.status, raw.crs.epsg, raw.crs.candidates?.length, 'coordinates')

        const { result, selected } = applyHint(raw, regionHint)
        setState({
          result,
          isLoading: false,
          error: null,
          fileName: 'Pasted coordinates',
          selectedCandidate: selected,
        })
      } catch (err) {
        const errorMessage = err instanceof Error ? err.message : 'Failed to analyze coordinates'
        track.parseError(errorMessage.slice(0, 40))
        setState({
          ...initialState,
          error: errorMessage,
          fileName: 'Pasted coordinates',
        })
      }
    },
    [regionHint, applyHint]
  )

  const selectCandidate = useCallback((candidate: CRSCandidate) => {
    setState((prev) => ({
      ...prev,
      selectedCandidate: candidate,
    }))
  }, [])

  const setRegionHint = useCallback(
    (hint: RegionHint) => {
      setRegionHintState(hint)
      setState((prev) => {
        if (!prev.result?.crs.candidates) return prev
        const { result, selected } = applyHint(prev.result, hint)
        return { ...prev, result, selectedCandidate: selected }
      })
    },
    [applyHint]
  )

  const reset = useCallback(() => {
    setState(initialState)
  }, [])

  return {
    ...state,
    parseFile,
    parseCoordinates,
    selectCandidate,
    reset,
    setRegionHint,
    regionHint,
  }
}
