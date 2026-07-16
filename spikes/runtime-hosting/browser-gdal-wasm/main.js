import initGdalJs from 'gdal3.js'

const started = performance.now()
const result = document.querySelector('#result')
try {
  const Gdal = await initGdalJs({
    path: '/gdal',
    useWorker: true,
  })
  result.textContent = JSON.stringify({
    initMs: Number((performance.now() - started).toFixed(3)),
    initialized: Boolean(Gdal),
    crossOriginIsolated,
    memoryApiAvailable: typeof performance.measureUserAgentSpecificMemory === 'function',
    rssBytes: null,
  })
  document.title = 'PF-104 GDAL Wasm availability probe complete'
} catch (error) {
  result.textContent = JSON.stringify({
    initMs: Number((performance.now() - started).toFixed(3)),
    initialized: false,
    error: String(error?.message ?? error),
    crossOriginIsolated,
  })
  document.title = 'PF-104 GDAL Wasm availability probe complete'
}
