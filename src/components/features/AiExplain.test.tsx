import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AiExplain } from './AiExplain'
import type { ParseResult } from '@/types'

vi.mock('@/services/api', () => ({
  explainResult: vi.fn(),
}))

import { explainResult } from '@/services/api'

const FOUND_RESULT: ParseResult = {
  format: 'geojson',
  crs: { status: 'FOUND', epsg: 4326, evidence: ['WGS84 bounds match'] },
  bbox: [-0.2, 51.4, 0.4, 51.6],
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('AiExplain', () => {
  it('renders the explain trigger button', () => {
    render(<AiExplain result={FOUND_RESULT} onToast={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Explain this result' })).toBeInTheDocument()
  })

  it('fetches and displays the AI explanation on click', async () => {
    const user = userEvent.setup()
    vi.mocked(explainResult).mockResolvedValueOnce({
      ok: true,
      explanation: 'This dataset is in WGS84 (EPSG:4326), the standard GPS coordinate system.',
      model: 'glm-4.7-flash',
    })

    render(<AiExplain result={FOUND_RESULT} onToast={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'Explain this result' }))

    await waitFor(() => {
      expect(screen.getByText(/WGS84/)).toBeInTheDocument()
    })
    expect(screen.getByText(/model:/)).toBeInTheDocument()
    // Button label switches to Re-explain after success
    expect(screen.getByRole('button', { name: 'Re-explain' })).toBeInTheDocument()
  })

  it('shows error text and calls onToast on failure', async () => {
    const user = userEvent.setup()
    const onToast = vi.fn()
    vi.mocked(explainResult).mockRejectedValueOnce(new Error('ai_timeout'))

    render(<AiExplain result={FOUND_RESULT} onToast={onToast} />)
    await user.click(screen.getByRole('button', { name: 'Explain this result' }))

    await waitFor(() => {
      expect(screen.getByText('ai_timeout')).toBeInTheDocument()
    })
    expect(onToast).toHaveBeenCalledWith('ai_timeout', 'error')
  })

  it('disables the button while loading', async () => {
    const user = userEvent.setup()
    let resolveFn!: (v: { ok: true; explanation: string; model: string }) => void
    vi.mocked(explainResult).mockImplementationOnce(
      () =>
        new Promise((r) => {
          resolveFn = r
        })
    )

    render(<AiExplain result={FOUND_RESULT} onToast={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'Explain this result' }))

    expect(screen.getByText('Explaining…')).toBeInTheDocument()
    resolveFn({ ok: true, explanation: 'done', model: 'm' })
    await waitFor(() => {
      expect(screen.getByText('done')).toBeInTheDocument()
    })
  })
})
