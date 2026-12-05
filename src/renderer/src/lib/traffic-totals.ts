import type { TrafficSample } from '../../../shared/backend'

export function summarizeTraffic(samples: readonly (TrafficSample | undefined)[]): {
  downloadMbps: number | null
  uploadMbps: number | null
  liveCount: number
  totalCount: number
} {
  const live = samples.filter(
    (sample): sample is TrafficSample & { downloadMbps: number; uploadMbps: number } =>
      sample?.state === 'live' &&
      sample.downloadMbps != null &&
      sample.uploadMbps != null &&
      Number.isFinite(sample.downloadMbps) &&
      Number.isFinite(sample.uploadMbps) &&
      sample.downloadMbps >= 0 &&
      sample.uploadMbps >= 0
  )
  // Missing/offline data stays absent; a partial total identifies its live contributors.
  const hasRates = live.length > 0
  return {
    downloadMbps: hasRates ? live.reduce((sum, sample) => sum + sample.downloadMbps, 0) : null,
    uploadMbps: hasRates ? live.reduce((sum, sample) => sum + sample.uploadMbps, 0) : null,
    liveCount: live.length,
    totalCount: samples.length
  }
}
