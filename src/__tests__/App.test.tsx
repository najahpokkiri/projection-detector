import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import App from '../App'

describe('App', () => {
  it('renders the main heading', () => {
    render(<App />)
    expect(screen.getByText('Projection Finder')).toBeInTheDocument()
  })

  it('shows file drop instructions', () => {
    render(<App />)
    expect(screen.getByText(/Drop GIS file here/i)).toBeInTheDocument()
  })

  it('displays supported formats', () => {
    render(<App />)
    expect(screen.getByText('Shapefile (.zip)')).toBeInTheDocument()
    expect(screen.getByText('GeoTIFF')).toBeInTheDocument()
    expect(screen.getByText('GeoJSON')).toBeInTheDocument()
    expect(screen.getByText('CSV')).toBeInTheDocument()
    // GeoPackage shows with "(soon)" indicator
    expect(screen.getByText(/GeoPackage/)).toBeInTheDocument()
  })

  it('shows privacy message', () => {
    render(<App />)
    expect(screen.getByText(/Files never leave your browser/i)).toBeInTheDocument()
  })
})
