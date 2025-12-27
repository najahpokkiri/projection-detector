import { render, screen } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import App from '../App'

describe('App', () => {
  it('renders the main heading', () => {
    render(<App />)
    expect(screen.getByText('Projection Detector')).toBeInTheDocument()
  })

  it('shows file drop instructions', () => {
    render(<App />)
    expect(screen.getByText(/Drop GIS file here/i)).toBeInTheDocument()
  })

  it('displays supported formats', () => {
    render(<App />)
    expect(screen.getByText('Shapefile')).toBeInTheDocument()
    expect(screen.getByText('GeoTIFF')).toBeInTheDocument()
    expect(screen.getByText('GeoJSON')).toBeInTheDocument()
    expect(screen.getByText('GeoPackage')).toBeInTheDocument()
  })

  it('shows privacy message', () => {
    render(<App />)
    expect(screen.getByText(/Files never leave your browser/i)).toBeInTheDocument()
  })
})
