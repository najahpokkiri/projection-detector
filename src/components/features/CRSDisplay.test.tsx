import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { CRSDisplay } from './CRSDisplay'
import type { CRSResult, CRSCandidate } from '@/types'

vi.mock('@/services/transformationReport', () => ({
  downloadTransformationReport: vi.fn(),
}))

describe('CRSDisplay', () => {
  describe('FOUND status', () => {
    const foundResult: CRSResult = {
      status: 'FOUND',
      epsg: 4326,
      wkt: 'GEOGCS["WGS 84",...]',
      proj4: '+proj=longlat +datum=WGS84',
      evidence: ['CRS extracted from file metadata'],
    }

    it('displays FOUND status badge', () => {
      render(<CRSDisplay result={foundResult} />)

      const badge = screen.getByText('FOUND')
      expect(badge).toBeInTheDocument()
      expect(badge).toHaveClass('status-found')
    })

    it('displays EPSG code and name', () => {
      render(<CRSDisplay result={foundResult} />)

      expect(screen.getByText(/EPSG:4326/)).toBeInTheDocument()
    })

    it('shows Copy WKT button', () => {
      render(<CRSDisplay result={foundResult} />)

      expect(screen.getByRole('button', { name: /copy wkt/i })).toBeInTheDocument()
    })

    it('shows Download .prj button', () => {
      render(<CRSDisplay result={foundResult} />)

      expect(screen.getByRole('button', { name: /download.*prj/i })).toBeInTheDocument()
    })

    it('displays evidence', () => {
      render(<CRSDisplay result={foundResult} />)

      // Evidence appears in both terminal header and evidence list
      const evidenceElements = screen.getAllByText(/crs extracted from file metadata/i)
      expect(evidenceElements.length).toBeGreaterThan(0)
    })
  })

  describe('GUESSED status', () => {
    const candidates: CRSCandidate[] = [
      {
        epsg: 27700,
        name: 'British National Grid',
        score: 85,
        evidence: ['Coordinates within BNG bounds', 'Unit: metres'],
      },
      {
        epsg: 32632,
        name: 'WGS 84 / UTM zone 32N',
        score: 65,
        evidence: ['Coordinates within UTM32N bounds'],
      },
    ]

    const guessedResult: CRSResult = {
      status: 'GUESSED',
      candidates,
      evidence: ['No CRS metadata found', 'Coordinates appear projected'],
    }

    it('displays GUESSED status badge', () => {
      render(<CRSDisplay result={guessedResult} />)

      const badge = screen.getByText('GUESSED')
      expect(badge).toBeInTheDocument()
      expect(badge).toHaveClass('status-guessed')
    })

    it('displays candidate list with scores', () => {
      render(<CRSDisplay result={guessedResult} />)

      expect(screen.getByText(/EPSG:27700/)).toBeInTheDocument()
      expect(screen.getByText(/British National Grid/)).toBeInTheDocument()
      expect(screen.getByText(/85%/)).toBeInTheDocument()

      expect(screen.getByText(/EPSG:32632/)).toBeInTheDocument()
      expect(screen.getByText(/UTM zone 32N/)).toBeInTheDocument()
      expect(screen.getByText(/65%/)).toBeInTheDocument()
    })

    it('allows selecting a candidate', () => {
      const onSelectCandidate = vi.fn()
      render(<CRSDisplay result={guessedResult} onSelectCandidate={onSelectCandidate} />)

      const firstCandidate = screen.getByText(/British National Grid/)
      fireEvent.click(firstCandidate.closest('button')!)

      expect(onSelectCandidate).toHaveBeenCalledWith(candidates[0])
    })

    it('highlights selected candidate', () => {
      render(
        <CRSDisplay
          result={guessedResult}
          selectedCandidate={candidates[0]}
          onSelectCandidate={vi.fn()}
        />
      )

      const selectedCard = screen
        .getByText(/British National Grid/)
        .closest('button')?.parentElement
      expect(selectedCard).toHaveClass('ring-2')
    })
  })

  describe('UNKNOWN status', () => {
    const unknownResult: CRSResult = {
      status: 'UNKNOWN',
      evidence: ['Could not determine CRS from coordinates'],
    }

    it('displays UNKNOWN status badge', () => {
      render(<CRSDisplay result={unknownResult} />)

      const badge = screen.getByText('UNKNOWN')
      expect(badge).toBeInTheDocument()
      expect(badge).toHaveClass('status-unknown')
    })

    it('displays help message', () => {
      render(<CRSDisplay result={unknownResult} />)

      expect(screen.getByText(/could not determine crs from the file/i)).toBeInTheDocument()
    })
  })

  describe('Export functionality', () => {
    it('copies WKT to clipboard', async () => {
      const mockClipboard = {
        writeText: vi.fn().mockResolvedValue(undefined),
      }
      Object.assign(navigator, { clipboard: mockClipboard })

      const result: CRSResult = {
        status: 'FOUND',
        epsg: 4326,
        wkt: 'GEOGCS["WGS 84",...]',
        evidence: [],
      }

      render(<CRSDisplay result={result} />)

      const copyButton = screen.getByRole('button', { name: /copy wkt/i })
      fireEvent.click(copyButton)

      expect(mockClipboard.writeText).toHaveBeenCalledWith('GEOGCS["WGS 84",...]')
    })

    it('shows a Download Report button for FOUND status', () => {
      const result: CRSResult = {
        status: 'FOUND',
        epsg: 4326,
        wkt: 'GEOGCS["WGS 84",...]',
        evidence: [],
      }

      render(<CRSDisplay result={result} />)

      expect(screen.getByRole('button', { name: /download report/i })).toBeInTheDocument()
    })

    it('does not show a Download Report button for UNKNOWN status', () => {
      const result: CRSResult = {
        status: 'UNKNOWN',
        evidence: ['Could not determine CRS'],
      }

      render(<CRSDisplay result={result} />)

      expect(screen.queryByRole('button', { name: /download report/i })).not.toBeInTheDocument()
    })

    it('calls downloadTransformationReport when the Download Report button is clicked', async () => {
      const { downloadTransformationReport } = await import('@/services/transformationReport')

      const result: CRSResult = {
        status: 'FOUND',
        epsg: 27700,
        wkt: 'PROJCS["Test"]',
        evidence: [],
      }

      render(<CRSDisplay result={result} />)
      fireEvent.click(screen.getByRole('button', { name: /download report/i }))

      expect(downloadTransformationReport).toHaveBeenCalledWith(result, {
        selectedCandidate: undefined,
      })
    })
  })
})
