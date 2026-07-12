/**
 * Build a redacted summary of a detection result for AI narration.
 *
 * Guardrail: NEVER include raw coordinates, feature geometry, or point samples.
 * The model receives only aggregate stats, status, candidates, and evidence —
 * never enough to reconstruct the data. The deterministic detector owns CRS truth.
 */

import type { ParseResult, CRSCandidate } from '@/types'

export interface ExplainContext {
  status: string
  format: string
  epsg?: number
  candidates?: Array<{ epsg: number; name: string; score: number; evidence: string[] }>
  evidence?: string[]
  axisOrder?: string
  axisOrderWarning?: boolean
  featureCount?: number
  bbox?: [number, number, number, number]
  magnitudeHint?: string
  selectedEpsg?: number
}

export function buildExplainContext(
  result: ParseResult,
  selectedCandidate?: CRSCandidate
): ExplainContext {
  const crs = result.crs
  const bbox = result.bbox
  const featureCount =
    typeof result.metadata?.featureCount === 'number'
      ? (result.metadata.featureCount as number)
      : result.features?.features.length

  return {
    status: crs.status,
    format: result.format,
    epsg: crs.epsg,
    selectedEpsg: selectedCandidate?.epsg ?? crs.epsg,
    candidates: crs.candidates?.map((c) => ({
      epsg: c.epsg,
      name: c.name,
      score: c.score,
      evidence: c.evidence,
    })),
    evidence: crs.evidence,
    axisOrder: crs.axisOrder,
    axisOrderWarning: crs.axisOrderWarning,
    featureCount,
    bbox,
    magnitudeHint: bbox ? magnitudeHintFromBBox(bbox) : undefined,
  }
}

function magnitudeHintFromBBox(bbox: [number, number, number, number]): string {
  const [minX, minY, maxX, maxY] = bbox
  const maxAbs = Math.max(Math.abs(minX), Math.abs(maxX), Math.abs(minY), Math.abs(maxY))
  if (maxAbs <= 180) return 'degree-like (geographic)'
  if (maxAbs < 1_000_000) return 'projected, meter-like (UTM/national grid scale)'
  if (maxAbs < 50_000_000) return 'projected, large meter-like (Web Mercator scale)'
  return 'very large values (possibly feet or unusual projected units)'
}
