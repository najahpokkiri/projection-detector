import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FeedbackPanel } from './FeedbackPanel'

vi.mock('@/services/api', () => ({
  submitFeedback: vi.fn(),
}))

import { submitFeedback } from '@/services/api'

beforeEach(() => {
  vi.clearAllMocks()
})

describe('FeedbackPanel', () => {
  it('renders the floating trigger button', () => {
    render(<FeedbackPanel onToast={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Send feedback' })).toBeInTheDocument()
  })

  it('opens the modal on click and shows the rating prompt', async () => {
    const user = userEvent.setup()
    render(<FeedbackPanel onToast={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'Send feedback' }))
    expect(screen.getByText('Feedback')).toBeInTheDocument()
    expect(screen.getByText('How did it go?')).toBeInTheDocument()
  })

  it('submit is disabled until a rating is picked', async () => {
    const user = userEvent.setup()
    render(<FeedbackPanel onToast={vi.fn()} />)
    await user.click(screen.getByRole('button', { name: 'Send feedback' }))
    // The send button shares the accessible name with the trigger; grab the
    // last one (inside modal).
    const sendButtons = screen.getAllByRole('button', { name: 'Send feedback' })
    const submitBtn = sendButtons[sendButtons.length - 1]
    expect(submitBtn).toBeDisabled()
    // Pick 5 stars
    fireEvent.click(screen.getByRole('button', { name: '5 stars' }))
    expect(submitBtn).not.toBeDisabled()
  })

  it('submits feedback and shows success toast', async () => {
    const onToast = vi.fn()
    vi.mocked(submitFeedback).mockResolvedValueOnce({ ok: true, id: 'fb-123' })
    const user = userEvent.setup()
    render(<FeedbackPanel status="FOUND" onToast={onToast} />)

    await user.click(screen.getByRole('button', { name: 'Send feedback' }))
    fireEvent.click(screen.getByRole('button', { name: '5 stars' }))
    const sendButtons = screen.getAllByRole('button', { name: 'Send feedback' })
    await user.click(sendButtons[sendButtons.length - 1])

    await waitFor(() => {
      expect(submitFeedback).toHaveBeenCalledWith(
        expect.objectContaining({ rating: 5, category: 'great', status: 'FOUND' })
      )
    })
    await waitFor(() => {
      expect(onToast).toHaveBeenCalledWith('Feedback sent — thank you', 'success')
    })
  })

  it('shows error toast when submission fails', async () => {
    const onToast = vi.fn()
    vi.mocked(submitFeedback).mockRejectedValueOnce(new Error('server_down'))
    const user = userEvent.setup()
    render(<FeedbackPanel onToast={onToast} />)

    await user.click(screen.getByRole('button', { name: 'Send feedback' }))
    fireEvent.click(screen.getByRole('button', { name: '4 stars' }))
    // Non-great category requires a message
    fireEvent.change(screen.getByPlaceholderText('Tell us what happened…'), {
      target: { value: 'test message' },
    })
    const sendButtons = screen.getAllByRole('button', { name: 'Send feedback' })
    await user.click(sendButtons[sendButtons.length - 1])

    await waitFor(() => {
      expect(onToast).toHaveBeenCalledWith('server_down', 'error')
    })
  })

  it('requires a message for non-great categories', async () => {
    const onToast = vi.fn()
    const user = userEvent.setup()
    render(<FeedbackPanel onToast={onToast} />)

    await user.click(screen.getByRole('button', { name: 'Send feedback' }))
    fireEvent.click(screen.getByRole('button', { name: '3 stars' }))
    // Switch to a non-great category so a message becomes required
    fireEvent.change(screen.getByDisplayValue('Great result'), { target: { value: 'bug' } })
    const sendButtons = screen.getAllByRole('button', { name: 'Send feedback' })
    await user.click(sendButtons[sendButtons.length - 1])

    expect(onToast).toHaveBeenCalledWith('Please add a short message', 'error')
    expect(submitFeedback).not.toHaveBeenCalled()
  })
})
