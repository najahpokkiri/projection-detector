/**
 * How It Works Component
 *
 * Brief explanation of the projection detection process
 * Builds trust and helps with SEO
 */

export function HowItWorks() {
  const steps = [
    {
      icon: (
        <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.5}
            d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12"
          />
        </svg>
      ),
      title: 'Drop Your File',
      description: 'Upload a Shapefile (.zip), GeoTIFF, GeoJSON, CSV, or Excel file.',
    },
    {
      icon: (
        <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.5}
            d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"
          />
        </svg>
      ),
      title: 'Detect & Verify',
      description:
        'We extract CRS metadata and preview on a map—instantly see if your projection is correct or wrong.',
    },
    {
      icon: (
        <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={1.5}
            d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
          />
        </svg>
      ),
      title: 'Fix & Export',
      description: 'Download corrected .prj files, copy WKT, or reproject to WGS84 GeoJSON.',
    },
  ]

  return (
    <section className="mt-10" aria-labelledby="how-it-works-heading">
      <h2
        id="how-it-works-heading"
        className="font-display section-heading mx-auto mb-8 text-center text-xl tracking-tight text-slate-800"
      >
        How It Works
      </h2>
      <div className="mx-auto grid max-w-4xl gap-6 md:grid-cols-3">
        {steps.map((step, index) => (
          <div
            key={index}
            className="group relative flex flex-col items-center rounded-xl bg-white p-6 pt-8 text-center shadow-sm ring-1 ring-slate-200 transition-all duration-200 hover:shadow-md hover:ring-slate-300"
          >
            {/* Step number badge */}
            <div className="absolute -top-3 left-1/2 flex h-6 w-6 -translate-x-1/2 items-center justify-center rounded-full bg-gradient-to-br from-blue-500 to-blue-600 font-mono text-xs font-bold text-white shadow-sm">
              {index + 1}
            </div>
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-blue-600 transition-colors group-hover:bg-blue-100">
              {step.icon}
            </div>
            <h3 className="mb-2 font-medium text-slate-800">{step.title}</h3>
            <p className="text-sm leading-relaxed text-slate-500">{step.description}</p>
          </div>
        ))}
      </div>
      <p className="mt-6 text-center text-sm text-slate-500">
        <span className="font-medium text-blue-600">100% client-side</span> — Your files are
        processed locally by default. Projection Finder never silently switches an operation to
        cloud processing.
      </p>
    </section>
  )
}
