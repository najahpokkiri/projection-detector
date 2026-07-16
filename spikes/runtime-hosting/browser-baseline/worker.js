const RADIUS = 6378137
const MAX_LATITUDE = 85.0511287798066

function toMercator(longitude, latitude) {
  const x = RADIUS * longitude * Math.PI / 180
  const clamped = Math.max(-MAX_LATITUDE, Math.min(MAX_LATITUDE, latitude))
  const y = RADIUS * Math.log(Math.tan(Math.PI / 4 + clamped * Math.PI / 360))
  return [x, y]
}

function toWgs84(x, y) {
  return [x / RADIUS * 180 / Math.PI, (2 * Math.atan(Math.exp(y / RADIUS)) - Math.PI / 2) * 180 / Math.PI]
}

self.onmessage = ({ data: { count } }) => {
  const started = performance.now()
  let maxRoundTripErrorDegrees = 0
  const sample = new Float64Array(count * 2)
  for (let index = 0; index < count; index += 1) {
    const longitude = -179.9 + (index % 3600) / 10
    const latitude = -80 + (index % 1600) / 10
    const [x, y] = toMercator(longitude, latitude)
    const [roundTripLongitude, roundTripLatitude] = toWgs84(x, y)
    maxRoundTripErrorDegrees = Math.max(
      maxRoundTripErrorDegrees,
      Math.abs(longitude - roundTripLongitude),
      Math.abs(latitude - roundTripLatitude),
    )
    sample[index * 2] = x
    sample[index * 2 + 1] = y
  }
  self.postMessage({
    workerComputeMs: Number((performance.now() - started).toFixed(3)),
    maxRoundTripErrorDegrees,
    transferBytes: sample.byteLength,
  }, [sample.buffer])
}
