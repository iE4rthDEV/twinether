export function formatRate(value: number | null | undefined): string {
  return value == null
    ? '—'
    : value.toLocaleString('en-US', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2
      })
}
