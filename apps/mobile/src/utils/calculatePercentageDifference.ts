export default function calculatePercentageDifference(
  percentageOf: number,
  total: number | undefined
): number | undefined {
  if (total === undefined || !Number.isFinite(total) || total <= 0)
    return undefined
  return Math.round((percentageOf / total) * 100) - 100
}
