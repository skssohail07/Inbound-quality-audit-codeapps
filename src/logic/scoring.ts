import { PASS_SCORE_THRESHOLD } from '../config'
import {
  AuditItemResultChoice,
  AuditResultChoice,
  DefectSeverityChoice,
} from '../data/choices'

// Pure functions: no data calls, no React. Covered by scoring.test.ts.

// Score = passed / (total - N/A) * 100, rounded to 1 decimal.
// Returns null when there is nothing to score (no items, or every item is N/A).
export function calculateScore(results: readonly AuditItemResultChoice[]): number | null {
  const scored = results.filter((r) => r !== AuditItemResultChoice.NotApplicable)
  if (scored.length === 0) return null
  const passed = scored.filter((r) => r === AuditItemResultChoice.Pass).length
  return Math.round((passed / scored.length) * 1000) / 10
}

// Fail if any defect is Critical, or the score is below the threshold. Otherwise Pass.
// A null score (everything N/A) counts as Pass.
export function calculateResult(
  score: number | null,
  failedDefects: readonly { severity?: DefectSeverityChoice }[],
  threshold: number = PASS_SCORE_THRESHOLD,
): AuditResultChoice {
  if (failedDefects.some((d) => d.severity === DefectSeverityChoice.Critical)) return AuditResultChoice.Fail
  if (score !== null && score < threshold) return AuditResultChoice.Fail
  return AuditResultChoice.Pass
}
