import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ResultFeedback } from './ResultFeedback'

vi.mock('@/services/api', () => ({
  submitFeedback: vi.fn(),
}))

import { submitFeedback } from '@/services/api'

beforeEach(() => {
  vi.clearAllMocks()
})

describe('ResultFeedback', () => {
  it('renders the prompt with Yes/No buttons', () => {
    render(<ResultFeedback onToast={vi.fn()} />)
    expect(screen.getByText('Was this detection correct?')).toBeInTheDocument()
    expect(screen.getByText('Yes')).toBeInTheDocument()
    expect(screen.getByText('No')).toBeInTheDocument()
  })

  it('clicking Yes submits positive feedback immediately', async () => {
    const onToast = vi.fn()
    vi.mocked(submitFeedback).mockResolvedValueOnce({ ok: true, id: 'fb-1' })
    const user = userEvent.setup()
    render(<ResultFeedback status="FOUND" onToast={onToast} />)

    await user.click(screen.getByText('Yes'))

    await waitFor(() => {
      expect(submitFeedback).toHaveBeenCalledWith(
        expect.objectContaining({ rating: 5, category: 'great', source: 'inline', status: 'FOUND' })
      )
    })
    await waitFor(() => {
      expect(onToast).toHaveBeenCalledWith('Thanks — glad it worked', 'success')
    })
  })

  it('shows thanks message after positive feedback', async () => {
    vi.mocked(submitFeedback).mockResolvedValueOnce({ ok: true, id: 'fb-2' })
    const user = userEvent.setup()
    render(<ResultFeedback onToast={vi.fn()} />)

    await user.click(screen.getByText('Yes'))

    await waitFor(() => {
      expect(screen.getByText('Thanks for the feedback')).toBeInTheDocument()
    })
  })

  it('clicking No expands the form with category and message', async () => {
    const user = userEvent.setup()
    render(<ResultFeedback onToast={vi.fn()} />)

    await user.click(screen.getByText('No'))

    expect(screen.getByDisplayValue('Completely wrong')).toBeInTheDocument()
    expect(screen.getByPlaceholderText('What went wrong? (optional)')).toBeInTheDocument()
    expect(screen.getByText('Send')).toBeInTheDocument()
    expect(screen.getByText('Cancel')).toBeInTheDocument()
  })

  it('submits negative feedback with category and message', async () => {
    const onToast = vi.fn()
    vi.mocked(submitFeedback).mockResolvedValueOnce({ ok: true, id: 'fb-3' })
    const user = userEvent.setup()
    render(<ResultFeedback status="GUESSED" onToast={onToast} />)

    await user.click(screen.getByText('No'))
    fireEvent.change(screen.getByDisplayValue('Completely wrong'), {
      target: { value: 'wrong-crs' },
    })
    fireEvent.change(screen.getByPlaceholderText('What went wrong? (optional)'), {
      target: { value: 'It said UTM but it was actually State Plane' },
    })
    await user.click(screen.getByText('Send'))

    await waitFor(() => {
      expect(submitFeedback).toHaveBeenCalledWith(
        expect.objectContaining({
          rating: 2,
          category: 'wrong-crs',
          message: 'It said UTM but it was actually State Plane',
          source: 'inline',
          status: 'GUESSED',
        })
      )
    })
    await waitFor(() => {
      expect(onToast).toHaveBeenCalledWith('Thanks — we will look into it', 'success')
    })
  })

  it('Cancel button returns to Yes/No buttons', async () => {
    const user = userEvent.setup()
    render(<ResultFeedback onToast={vi.fn()} />)

    await user.click(screen.getByText('No'))
    await user.click(screen.getByText('Cancel'))

    expect(screen.getByText('Yes')).toBeInTheDocument()
    expect(screen.getByText('No')).toBeInTheDocument()
  })

  it('shows error toast on submission failure', async () => {
    const onToast = vi.fn()
    vi.mocked(submitFeedback).mockRejectedValueOnce(new Error('network_error'))
    const user = userEvent.setup()
    render(<ResultFeedback onToast={onToast} />)

    await user.click(screen.getByText('Yes'))

    await waitFor(() => {
      expect(onToast).toHaveBeenCalledWith('network_error', 'error')
    })
    // Should return to Yes/No state
    expect(screen.getByText('Yes')).toBeInTheDocument()
    expect(screen.getByText('No')).toBeInTheDocument()
  })
})
