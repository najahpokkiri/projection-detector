/**
 * Supported Formats Component
 *
 * SEO-optimized section with H2 headings for each file type
 * Targets specific search queries like "detect shapefile projection"
 */

export function SupportedFormats() {
  const formats = [
    {
      title: 'Shapefile Projection Detection',
      description:
        'Upload your .zip archive containing .shp, .shx, .dbf files. We detect the projection from the .prj file or analyze coordinate extents if missing.',
      keywords: ['Missing .prj file recovery', 'ESRI Shapefile', 'CRS identification'],
    },
    {
      title: 'GeoTIFF CRS Detection',
      description:
        'Analyze GeoTIFF metadata including GeoKeys to identify the coordinate reference system (CRS). Supports all standard GeoTIFF projections.',
      keywords: ['GeoTIFF metadata', 'Raster projection', 'EPSG from GeoTIFF'],
    },
    {
      title: 'GeoJSON Projection Finder',
      description:
        'Detect CRS from GeoJSON files. Per RFC 7946, GeoJSON uses WGS84, but we also identify legacy CRS properties and projected coordinates.',
      keywords: ['GeoJSON CRS', 'RFC 7946', 'WGS84 detection'],
    },
    {
      title: 'CSV Coordinate Detection',
      description:
        'Parse CSV files with latitude/longitude or projected coordinate columns. We analyze value ranges to suggest the most likely projection (CRS).',
      keywords: ['CSV to GeoJSON', 'Lat/lon detection', 'CRS from coordinates'],
    },
  ]

  return (
    <section className="mt-12" aria-labelledby="formats-heading">
      <h2
        id="formats-heading"
        className="font-display section-heading mx-auto mb-8 text-center text-xl tracking-tight text-slate-800"
      >
        Supported GIS File Formats
      </h2>
      <div className="mx-auto grid max-w-4xl gap-4 md:grid-cols-2">
        {formats.map((format, index) => (
          <article
            key={index}
            className="group rounded-xl bg-white p-5 shadow-sm ring-1 ring-slate-200 transition-all duration-200 hover:shadow-md hover:ring-slate-300"
          >
            <h3 className="mb-2 font-medium text-slate-800 transition-colors group-hover:text-teal-700">
              {format.title}
            </h3>
            <p className="mb-3 text-sm leading-relaxed text-slate-500">{format.description}</p>
            <div className="flex flex-wrap gap-1">
              {format.keywords.map((keyword, i) => (
                <span
                  key={i}
                  className="rounded bg-slate-100 px-2 py-0.5 text-xs text-slate-500 transition-colors group-hover:bg-teal-50 group-hover:text-teal-600"
                >
                  {keyword}
                </span>
              ))}
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}
