import { describe, it, expect, vi } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { FileDropzone } from './FileDropzone'

describe('FileDropzone', () => {
  it('renders drop zone with instructions', () => {
    render(<FileDropzone onFileSelect={vi.fn()} />)

    expect(screen.getByText(/drop gis file here/i)).toBeInTheDocument()
    expect(screen.getByText(/shapefile/i)).toBeInTheDocument()
    expect(screen.getByText(/geotiff/i)).toBeInTheDocument()
    expect(screen.getByText(/geojson/i)).toBeInTheDocument()
  })

  it('shows loading state when isLoading is true', () => {
    render(<FileDropzone onFileSelect={vi.fn()} isLoading />)

    expect(screen.getByText(/analyzing file/i)).toBeInTheDocument()
  })

  it('calls onFileSelect when file is dropped', async () => {
    const onFileSelect = vi.fn()
    render(<FileDropzone onFileSelect={onFileSelect} />)

    const dropzone = screen.getByTestId('dropzone')
    const file = new File(['test content'], 'test.geojson', {
      type: 'application/json',
    })

    // Simulate drop event
    fireEvent.drop(dropzone, {
      dataTransfer: {
        files: [file],
      },
    })

    expect(onFileSelect).toHaveBeenCalledWith(file)
  })

  it('calls onFileSelect when file is selected via click', async () => {
    const user = userEvent.setup()
    const onFileSelect = vi.fn()
    render(<FileDropzone onFileSelect={onFileSelect} />)

    const file = new File(['test content'], 'test.geojson', {
      type: 'application/json',
    })

    const input = screen.getByTestId('file-input')

    // Set up the file input
    Object.defineProperty(input, 'files', {
      value: [file],
    })

    await user.click(input)
    fireEvent.change(input)

    expect(onFileSelect).toHaveBeenCalledWith(file)
  })

  it('highlights on drag over', () => {
    render(<FileDropzone onFileSelect={vi.fn()} />)

    const dropzone = screen.getByTestId('dropzone')

    fireEvent.dragOver(dropzone)

    // Check for visual indicator (border color change)
    expect(dropzone).toHaveClass('border-blue-400')
  })

  it('shows error message when provided', () => {
    render(<FileDropzone onFileSelect={vi.fn()} error="Invalid file format" />)

    expect(screen.getByText(/invalid file format/i)).toBeInTheDocument()
  })

  it('accepts only supported file types', () => {
    render(<FileDropzone onFileSelect={vi.fn()} />)

    const input = screen.getByTestId('file-input')

    // Check that accept attribute contains key extensions
    const accept = input.getAttribute('accept') || ''
    expect(accept).toContain('.zip')
    expect(accept).toContain('.csv')
    expect(accept).toContain('.xlsx')
    expect(accept).toContain('.geojson')
    expect(accept).toContain('.json')
    expect(accept).toContain('.tif')
    expect(accept).toContain('.shp')
  })

  it('displays privacy message', () => {
    render(<FileDropzone onFileSelect={vi.fn()} />)

    expect(screen.getByText(/detection runs locally by default/i)).toBeInTheDocument()
  })
})
