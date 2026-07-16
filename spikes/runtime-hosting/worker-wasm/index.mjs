// A deliberately tiny control: validates that a small pure Wasm module can run
// in a Workers-compatible JS runtime. It is not an attempt to host GDAL.
const addModule = new Uint8Array([
  0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
  0x01, 0x07, 0x01, 0x60, 0x02, 0x7f, 0x7f, 0x01, 0x7f,
  0x03, 0x02, 0x01, 0x00,
  0x07, 0x07, 0x01, 0x03, 0x61, 0x64, 0x64, 0x00, 0x00,
  0x0a, 0x09, 0x01, 0x07, 0x00, 0x20, 0x00, 0x20, 0x01, 0x6a, 0x0b,
])
const started = performance.now()
const { instance } = await WebAssembly.instantiate(addModule)
const elapsedMs = performance.now() - started
console.log(JSON.stringify({
  moduleBytes: addModule.byteLength,
  initMs: Number(elapsedMs.toFixed(3)),
  result: instance.exports.add(20, 22),
  outcome: instance.exports.add(20, 22) === 42 ? 'tiny-codec-control-passed' : 'failed',
}))
