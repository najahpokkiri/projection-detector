/**
 * useFileParser Hook
 *
 * React hook for managing file parsing state.
 * Handles loading, errors, and result management.
 */

import { useState, useCallback } from 'react'
import type { ParseResult, CRSCandidate } from '@/types'
import { processFile, validateFileSize } from '@/services/fileProcessor'

interface UseFileParserState {
  result: ParseResult | null
  isLoading: boolean
  error: string | null
  fileName: string | null
  selectedCandidate: CRSCandidate | null
}

interface UseFileParserReturn extends UseFileParserState {
  parseFile: (file: File) => Promise<void>
  selectCandidate: (candidate: CRSCandidate) => void
  reset: () => void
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

  const parseFile = useCallback(async (file: File) => {
    // Validate file size first
    const sizeValidation = validateFileSize(file)
    if (!sizeValidation.valid) {
      setState({
        ...initialState,
        error: sizeValidation.error ?? 'File validation failed',
        fileName: file.name,
      })
      return
    }

    // Start loading
    setState({
      ...initialState,
      isLoading: true,
      fileName: file.name,
    })

    try {
      const result = await processFile(file)

      // Auto-select first candidate if status is GUESSED
      let selectedCandidate: CRSCandidate | null = null
      if (
        result.crs.status === 'GUESSED' &&
        result.crs.candidates &&
        result.crs.candidates.length > 0
      ) {
        selectedCandidate = result.crs.candidates[0]
      }

      setState({
        result,
        isLoading: false,
        error: null,
        fileName: file.name,
        selectedCandidate,
      })
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : 'Failed to parse file'
      setState({
        ...initialState,
        error: errorMessage,
        fileName: file.name,
      })
    }
  }, [])

  const selectCandidate = useCallback((candidate: CRSCandidate) => {
    setState((prev) => ({
      ...prev,
      selectedCandidate: candidate,
    }))
  }, [])

  const reset = useCallback(() => {
    setState(initialState)
  }, [])

  return {
    ...state,
    parseFile,
    selectCandidate,
    reset,
  }
}
