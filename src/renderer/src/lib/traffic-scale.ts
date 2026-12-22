import type { TrafficPoint } from './traffic-history'

export const CHART_WINDOW_MS = 60_000

/** Rounds up to 1, 2 or 5 times a power of ten, so the scale does not change on every sample. */
function niceCeiling(value: number): number {
  const power = 10 ** Math.floor(Math.log10(value))
  const step = [1, 2, 5, 10].find((candidate) => value <= candidate * power) ?? 10
  // Rounding removes floating point noise from very large or small powers.
  return Number((step * power).toPrecision(1))
}

/** One Y maximum for every lane, so equal heights always mean equal Mbps. */
export function sharedTrafficMax(series: readonly (readonly TrafficPoint[])[]): number {
  const rates = series
    .flat()
    .flatMap((point) => [point.downloadMbps, point.uploadMbps])
    .filter((rate): rate is number => rate !== null && Number.isFinite(rate) && rate >= 0)
  const highest = Math.max(0, ...rates)
  return highest <= 1 ? 1 : niceCeiling(highest)
}

/** The last 60 seconds before a shared end time. */
export function chartWindow(points: readonly TrafficPoint[], endMs: number): TrafficPoint[] {
  return points.filter(
    (point) => point.elapsedMs >= endMs - CHART_WINDOW_MS && point.elapsedMs <= endMs
  )
}
