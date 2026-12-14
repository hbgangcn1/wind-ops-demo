export function mean(values: ReadonlyArray<number | null | undefined>): number | null {
  const valid = values.filter((value): value is number => (
    typeof value === "number" && Number.isFinite(value)
  ))
  if (valid.length === 0) return null
  return valid.reduce((total, value) => total + value, 0) / valid.length
}

export function circularDifference(left: number, right: number): number {
  return Math.abs((left - right + 540) % 360 - 180)
}

export function expectedPower(windSpeed: number): number {
  if (windSpeed < 3) return 0
  if (windSpeed >= 12) return 2000
  return 2000 * ((windSpeed - 3) / 9) ** 3
}

export function formatTimestamp(timestamp: string): string {
  return `${timestamp.slice(0, 10)} ${timestamp.slice(11, 16)} UTC`
}

export function formatCompactTimestamp(timestamp: string): string {
  return `${timestamp.slice(5, 10)} ${timestamp.slice(11, 16)}`
}

export function round(value: number, digits = 2): number {
  const factor = 10 ** digits
  return Math.round((value + Number.EPSILON) * factor) / factor
}
