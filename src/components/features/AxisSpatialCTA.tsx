import { useEffect, useState } from 'react'

/**
 * UTM parameters for tracking conversions from Projection Finder
 */
const UTM_PARAMS =
  '?utm_source=projectionfinder&utm_medium=result_page&utm_campaign=free_tool_funnel'

/**
 * Axis Spatial CTA component that appears after results
 *
 * Strategy:
 * - Primary: Assessment Tool (for first-time/occasional users)
 * - Secondary: Savings Estimator (for repeat visitors, 3+ visits)
 * - Failure state: "Talk to an Expert" link
 */

interface AxisSpatialCTAProps {
  status: 'FOUND' | 'GUESSED' | 'UNKNOWN'
}

const VISIT_COUNT_KEY = 'projectionfinder_visit_count'
const VISIT_THRESHOLD = 3

function getVisitCount(): number {
  try {
    const count = localStorage.getItem(VISIT_COUNT_KEY)
    return count ? parseInt(count, 10) : 0
  } catch {
    return 0
  }
}

function incrementVisitCount(): number {
  try {
    const newCount = getVisitCount() + 1
    localStorage.setItem(VISIT_COUNT_KEY, String(newCount))
    return newCount
  } catch {
    return 0
  }
}

export function AxisSpatialCTA({ status }: AxisSpatialCTAProps) {
  const [visitCount, setVisitCount] = useState(0)
  const [isRepeatVisitor, setIsRepeatVisitor] = useState(false)

  useEffect(() => {
    const count = incrementVisitCount()
    setVisitCount(count)
    setIsRepeatVisitor(count >= VISIT_THRESHOLD)
  }, [])

  // For UNKNOWN status - show "Talk to Expert" CTA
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
              Stuck with complex spatial data?
            </h4>
            <p className="mt-1 text-sm text-amber-800">
              Some files are too complex for automated detection. Axis Spatial&apos;s AI agents
              handle the hardest geospatial data challenges — from CRS discovery to full pipeline
              automation.
            </p>
            <a
              href={`https://axisspatial.com/contact${UTM_PARAMS}&utm_content=unknown_crs`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-amber-500 px-4 py-2 text-sm font-medium text-white shadow-md transition-all hover:bg-amber-600 hover:shadow-lg"
            >
              Talk to an Expert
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

  // For repeat visitors (3+ visits) - show Savings Estimator
  if (isRepeatVisitor) {
    return (
      <div className="mt-6 rounded-xl border border-blue-200 bg-gradient-to-r from-blue-50 to-cyan-50 p-5">
        <div className="flex items-start gap-4">
          <div className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-lg bg-blue-100 text-blue-600">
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
                d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
              />
            </svg>
          </div>
          <div className="flex-1">
            <h4 className="font-display text-lg font-semibold text-blue-900">
              You&apos;re doing this a lot.
            </h4>
            <p className="mt-1 text-sm text-blue-800">
              See how Axis Spatial&apos;s agentic platform can automate your geospatial data
              workflows end-to-end — from CRS detection to pipeline deployment.
            </p>
            <a
              href={`https://axisspatial.com/resources/savings-estimator${UTM_PARAMS}&utm_content=repeat_visitor`}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-4 inline-flex items-center gap-2 rounded-lg bg-blue-500 px-4 py-2 text-sm font-medium text-white shadow-md transition-all hover:bg-blue-600 hover:shadow-lg"
            >
              Calculate My ROI
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z"
                />
              </svg>
            </a>
            <p className="mt-2 text-xs text-blue-600">Visit #{visitCount} this week</p>
          </div>
        </div>
      </div>
    )
  }

  // Default: Assessment Tool CTA for first-time/occasional visitors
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
            Tired of fixing broken spatial data manually?
          </h4>
          <p className="mt-1 text-sm text-slate-600">
            Projection issues are just one symptom of an inefficient GIS workflow. Axis
            Spatial&apos;s agentic platform handles data preparation, analysis, and deployment — so
            your team can focus on outcomes, not file formats.
          </p>
          <a
            href={`https://axisspatial.com/assessment${UTM_PARAMS}&utm_content=workflow_assessment`}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-slate-800 px-4 py-2 text-sm font-medium text-white shadow-md transition-all hover:bg-slate-900 hover:shadow-lg"
          >
            Take the Free Workflow Assessment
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
