/**
 * UTM parameters for tracking conversions from Projection Finder
 */
const UTM_PARAMS =
  '?utm_source=projectionfinder&utm_medium=result_page&utm_campaign=free_tool_funnel'

// Point at https://www.axisspatial.com/work/projection-finder once that page is live (AXI-249)
const WORK_URL = `https://www.axisspatial.com/work${UTM_PARAMS}`

/**
 * Axis Spatial note that appears after results
 *
 * - Default: points people with a larger spatial workflow to Axis Spatial's work page
 * - Failure state (UNKNOWN): offers to look at a file the tool could not place
 */

interface AxisSpatialCTAProps {
  status: 'FOUND' | 'GUESSED' | 'UNKNOWN'
}

export function AxisSpatialCTA({ status }: AxisSpatialCTAProps) {
  // For UNKNOWN status - offer to look at the file
  if (status === 'UNKNOWN') {
    return (
      <div className="mt-6 rounded-xl border border-amber-200 bg-gradient-to-r from-amber-50 to-orange-50 p-5">
        <div className="flex items-start gap-4">
          <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-amber-100 text-amber-600">
            <svg
              className="h-5 w-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
              strokeWidth={2}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
          </div>
          <div className="flex-1">
            <h4 className="font-display text-lg font-semibold text-amber-900">
              Still can&apos;t place this file?
            </h4>
            <p className="mt-1 text-sm text-amber-800">
              Some files don&apos;t carry enough information to work out their projection
              automatically. If this file is part of a larger spatial workflow, Axis Spatial can
              look at it with you.
            </p>
            <a
              href={`${WORK_URL}&utm_content=unknown_crs`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-medium text-white shadow-md transition-all hover:bg-amber-600 hover:shadow-lg"
            >
              Tell us about the work
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M14 5l7 7m0 0l-7 7m7-7H3"
                />
              </svg>
            </a>
          </div>
        </div>
      </div>
    )
  }

  // Default: Axis Spatial work page
  return (
    <div className="mt-6 rounded-xl border border-slate-200 bg-gradient-to-r from-slate-50 to-slate-100 p-5">
      <div className="flex items-start gap-4">
        <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-slate-200 text-slate-600">
          <svg
            className="h-5 w-5"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
            strokeWidth={2}
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z"
            />
          </svg>
        </div>
        <div className="flex-1">
          <h4 className="font-display text-lg font-semibold text-slate-800">
            Is this part of a larger spatial workflow?
          </h4>
          <p className="mt-1 text-sm text-slate-600">
            Axis Spatial builds AI systems around your team, data and tools.
          </p>
          <a
            href={`${WORK_URL}&utm_content=larger_workflow`}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-slate-800 px-4 py-2 text-sm font-medium text-white shadow-md transition-all hover:bg-slate-900 hover:shadow-lg"
          >
            Tell us about the work
            <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M14 5l7 7m0 0l-7 7m7-7H3"
              />
            </svg>
          </a>
        </div>
      </div>
    </div>
  )
}

/**
 * Loading state message component
 */
export function LoadingMessage() {
  return (
    <p className="mt-2 animate-pulse text-center text-xs text-slate-500">
      Did you know 40% of GIS analyst time is spent on data preparation?
    </p>
  )
}
