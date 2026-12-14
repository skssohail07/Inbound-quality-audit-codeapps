// Default sample size: 10% of the shipment quantity, at least 5, at most 50.
// If the shipment has fewer than 5 units, we can't sample more than we have.
export function calcSampleSize(quantity: number): number {
  if (!Number.isFinite(quantity) || quantity < 1) return 0
  const tenPercent = Math.ceil(quantity * 0.1)
  return Math.min(quantity, Math.min(50, Math.max(5, tenPercent)))
}
