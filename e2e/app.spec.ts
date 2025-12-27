import { test, expect } from '@playwright/test'

test.describe('Projection Detector', () => {
  test.describe('Homepage', () => {
    test('loads the homepage', async ({ page }) => {
      await page.goto('/')
      await expect(page.locator('h1')).toContainText('Projection Detector')
    })

    test('shows file drop zone', async ({ page }) => {
      await page.goto('/')
      await expect(page.getByText(/Drop GIS file here/i)).toBeVisible()
    })

    test('displays supported formats', async ({ page }) => {
      await page.goto('/')
      await expect(page.getByText(/Shapefile/)).toBeVisible()
      await expect(page.getByText(/GeoTIFF/)).toBeVisible()
      await expect(page.getByText(/GeoJSON/)).toBeVisible()
      await expect(page.getByText(/GeoPackage/)).toBeVisible()
    })

    test('displays privacy message', async ({ page }) => {
      await page.goto('/')
      await expect(page.getByText(/Files never leave your browser/i)).toBeVisible()
    })

    test('has accessible file input', async ({ page }) => {
      await page.goto('/')
      const fileInput = page.getByTestId('file-input')
      await expect(fileInput).toBeAttached()
      await expect(fileInput).toHaveAttribute('accept', '.zip,.shp,.geojson,.json,.tif,.tiff,.gpkg')
    })
  })

  test.describe('File Upload', () => {
    test('dropzone is clickable and focusable', async ({ page }) => {
      await page.goto('/')
      const dropzone = page.getByTestId('dropzone')
      await expect(dropzone).toBeVisible()
      await expect(dropzone).toHaveAttribute('role', 'button')
      await expect(dropzone).toHaveAttribute('tabindex', '0')
    })

    test('can process GeoJSON file with CRS', async ({ page }) => {
      await page.goto('/')

      // Create a GeoJSON file with CRS info
      const geojson = {
        type: 'FeatureCollection',
        crs: { type: 'name', properties: { name: 'EPSG:4326' } },
        features: [
          {
            type: 'Feature',
            properties: { name: 'Test Point' },
            geometry: { type: 'Point', coordinates: [-0.1246, 51.5007] },
          },
        ],
      }

      const fileInput = page.getByTestId('file-input')
      await fileInput.setInputFiles({
        name: 'test.geojson',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(geojson)),
      })

      // Wait for processing
      await page.waitForSelector('[data-testid="dropzone"]', { state: 'hidden', timeout: 5000 })

      // Check that CRS result is displayed
      await expect(page.getByText('FOUND')).toBeVisible()
      await expect(page.getByText('EPSG:4326', { exact: true })).toBeVisible()
    })

    test('can process GeoJSON file without CRS (GUESSED or UNKNOWN)', async ({ page }) => {
      await page.goto('/')

      // Create a GeoJSON file without CRS info but with projected-looking coordinates
      const geojson = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: { name: 'Test Point' },
            geometry: { type: 'Point', coordinates: [530000, 180000] },
          },
        ],
      }

      const fileInput = page.getByTestId('file-input')
      await fileInput.setInputFiles({
        name: 'test_no_crs.geojson',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(geojson)),
      })

      // Wait for processing
      await page.waitForSelector('[data-testid="dropzone"]', { state: 'hidden', timeout: 5000 })

      // Check that status is displayed (either GUESSED or UNKNOWN for missing CRS)
      const guessedOrUnknown = page.locator('span:has-text("GUESSED"), span:has-text("UNKNOWN")')
      await expect(guessedOrUnknown).toBeVisible()
    })
  })

  test.describe('CRS Display', () => {
    test('shows export buttons after file load', async ({ page }) => {
      await page.goto('/')

      const geojson = {
        type: 'FeatureCollection',
        crs: { type: 'name', properties: { name: 'EPSG:4326' } },
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: { type: 'Point', coordinates: [0, 0] },
          },
        ],
      }

      const fileInput = page.getByTestId('file-input')
      await fileInput.setInputFiles({
        name: 'test.geojson',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(geojson)),
      })

      await page.waitForSelector('[data-testid="dropzone"]', { state: 'hidden', timeout: 5000 })

      // Check export buttons (use first() since CRSDisplay also has Copy WKT)
      await expect(page.getByRole('button', { name: /Copy WKT/i }).first()).toBeVisible()
      await expect(page.getByRole('button', { name: /Copy PROJ4/i }).first()).toBeVisible()
      await expect(page.getByRole('button', { name: /Download .prj/i }).first()).toBeVisible()
      await expect(page.getByRole('button', { name: /Download Report/i })).toBeVisible()
    })

    test('can reset and load new file', async ({ page }) => {
      await page.goto('/')

      const geojson = {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            properties: {},
            geometry: { type: 'Point', coordinates: [0, 0] },
          },
        ],
      }

      const fileInput = page.getByTestId('file-input')
      await fileInput.setInputFiles({
        name: 'test.geojson',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(geojson)),
      })

      await page.waitForSelector('[data-testid="dropzone"]', { state: 'hidden', timeout: 5000 })

      // Click New File button
      await page.getByRole('button', { name: /New File/i }).click()

      // Dropzone should be visible again
      await expect(page.getByTestId('dropzone')).toBeVisible()
      await expect(page.getByText(/Drop GIS file here/i)).toBeVisible()
    })
  })
})
