/**
 * Location Hint
 *
 * Optional dropdown that lets the user tell Projection Finder approximately
 * where their data is. This narrows CRS detection — especially for UTM
 * zones where multiple zones can fit the same coordinate range.
 */

import type { RegionHint } from '@/services/detection/regionHint'
import { REGION_OPTIONS } from '@/services/detection/regionHint'

interface LocationHintProps {
  value: RegionHint
  onChange: (hint: RegionHint) => void
  disabled?: boolean
}

export function LocationHint({ value, onChange, disabled }: LocationHintProps) {
  return (
    <div className="flex items-center gap-2">
      <svg
        className="h-4 w-4 text-slate-400"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth={1.5}
      >
        <path strokeLinecap="round" strokeLinejoin="round" d="M15 10.5a3 3 0 11-6 0 3 3 0 016 0z" />
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1115 0z"
        />
      </svg>
      <label htmlFor="location-hint" className="text-xs font-medium text-slate-500">
        Location:
      </label>
      <select
        id="location-hint"
        value={value}
        onChange={(e) => onChange(e.target.value as RegionHint)}
        disabled={disabled}
        className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm text-slate-700 transition-colors hover:border-slate-300 focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-100 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {REGION_OPTIONS.map((opt) => (
          <option key={opt.value} value={opt.value}>
            {opt.label}
          </option>
        ))}
      </select>
    </div>
  )
}
