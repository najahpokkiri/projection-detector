import { describe, expect, it, vi } from 'vitest'
import { fireEvent, render, screen } from '@testing-library/react'
import { CoordinateInput } from './CoordinateInput'

describe('CoordinateInput', () => {
  it('renders accepted formats, examples, textarea, and point count', () => {
    render(<CoordinateInput onAnalyze={vi.fn().mockResolvedValue(undefined)} />)

    expect(screen.getByRole('heading', { name: 'Paste coordinates' })).toBeInTheDocument()
    expect(screen.getByText(/one x,y or lon,lat pair per line/i)).toBeInTheDocument()
    expect(screen.getByText(/commas, tabs, or whitespace/i)).toBeInTheDocument()
    expect(screen.getByLabelText('Coordinate pairs')).toBeInTheDocument()
    expect(screen.getByText('0 points entered')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Analyze coordinates' })).toBeInTheDocument()
  })

  it('submits the entered coordinate text', () => {
    const onAnalyze = vi.fn().mockResolvedValue(undefined)
    render(<CoordinateInput onAnalyze={onAnalyze} />)

    const textarea = screen.getByLabelText('Coordinate pairs')
    fireEvent.change(textarea, { target: { value: '-0.1276, 51.5072\n-0.1180 51.5090' } })
    fireEvent.click(screen.getByRole('button', { name: 'Analyze coordinates' }))

    expect(onAnalyze).toHaveBeenCalledWith('-0.1276, 51.5072\n-0.1180 51.5090')
    expect(screen.getByText('2 points entered')).toBeInTheDocument()
  })

  it('loads WGS84 and projected/UTM examples', () => {
    render(<CoordinateInput onAnalyze={vi.fn().mockResolvedValue(undefined)} />)

    const textarea = screen.getByLabelText('Coordinate pairs')
    fireEvent.click(screen.getByRole('button', { name: 'WGS84 example' }))
    expect(textarea).toHaveValue('-0.1276, 51.5072\n-0.1180, 51.5090\n-0.1410, 51.5155')

    fireEvent.click(screen.getByRole('button', { name: 'Projected / UTM example' }))
    expect(textarea).toHaveValue('699316, 5710163\n699842, 5710344\n698991, 5710872')
  })

  it('reports an actionable error for empty input without analyzing', () => {
    const onAnalyze = vi.fn().mockResolvedValue(undefined)
    const onToast = vi.fn()
    render(<CoordinateInput onAnalyze={onAnalyze} onToast={onToast} />)

    fireEvent.click(screen.getByRole('button', { name: 'Analyze coordinates' }))

    expect(onAnalyze).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent(/enter at least one coordinate pair/i)
    expect(onToast).toHaveBeenCalledWith(expect.stringContaining('Enter at least one'), 'error')
  })

  it('shows the loading state and disables input controls', () => {
    render(<CoordinateInput onAnalyze={vi.fn().mockResolvedValue(undefined)} isLoading />)

    expect(screen.getByRole('button', { name: 'Analyzing coordinates…' })).toBeDisabled()
    expect(screen.getByLabelText('Coordinate pairs')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'WGS84 example' })).toBeDisabled()
  })

  it('renders service errors with format guidance', () => {
    render(
      <CoordinateInput
        onAnalyze={vi.fn().mockResolvedValue(undefined)}
        error="Line 2 needs two numeric values"
      />
    )

    expect(screen.getByRole('alert')).toHaveTextContent('Line 2 needs two numeric values')
    expect(screen.getByRole('alert')).toHaveTextContent(/one numeric pair separated by a comma/i)
    expect(screen.getByLabelText('Coordinate pairs')).toHaveAttribute('aria-invalid', 'true')
  })

  it('supports Ctrl+Enter submission from the textarea', () => {
    const onAnalyze = vi.fn().mockResolvedValue(undefined)
    render(<CoordinateInput onAnalyze={onAnalyze} />)

    const textarea = screen.getByLabelText('Coordinate pairs')
    fireEvent.change(textarea, { target: { value: '699316\t5710163' } })
    fireEvent.keyDown(textarea, { key: 'Enter', ctrlKey: true })

    expect(onAnalyze).toHaveBeenCalledWith('699316\t5710163')
  })
})
