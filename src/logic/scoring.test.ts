import { describe, expect, it } from 'vitest'
import { calculateResult, calculateScore } from './scoring'
import { AuditItemResultChoice, AuditResultChoice, DefectSeverityChoice } from '../data/choices'

const { Pass, Fail, NotApplicable } = AuditItemResultChoice

describe('calculateScore', () => {
  it('is 100 when every item passes', () => {
    expect(calculateScore([Pass, Pass, Pass])).toBe(100)
  })

  it('leaves N/A items out of the total', () => {
    // 2 passed out of 3 scored items (the N/A is ignored)
    expect(calculateScore([Pass, Pass, Fail, NotApplicable])).toBe(66.7)
  })

  it('rounds to one decimal', () => {
    expect(calculateScore([Pass, Fail, Fail])).toBe(33.3)
  })

  it('is null when every item is N/A, or there are no items', () => {
    expect(calculateScore([NotApplicable, NotApplicable])).toBeNull()
    expect(calculateScore([])).toBeNull()
  })
})

describe('calculateResult', () => {
  it('passes at 100 with no defects', () => {
    expect(calculateResult(100, [])).toBe(AuditResultChoice.Pass)
  })

  it('fails on one Critical defect even with a high score', () => {
    expect(calculateResult(98, [{ severity: DefectSeverityChoice.Critical }])).toBe(AuditResultChoice.Fail)
  })

  it('passes exactly at the threshold and fails just below it', () => {
    expect(calculateResult(95, [{ severity: DefectSeverityChoice.Minor }], 95)).toBe(AuditResultChoice.Pass)
    expect(calculateResult(94.9, [{ severity: DefectSeverityChoice.Minor }], 95)).toBe(AuditResultChoice.Fail)
  })

  it('uses PASS_SCORE_THRESHOLD (95) by default', () => {
    expect(calculateResult(95, [])).toBe(AuditResultChoice.Pass)
    expect(calculateResult(94.9, [])).toBe(AuditResultChoice.Fail)
  })

  it('passes when the score is null (everything N/A)', () => {
    expect(calculateResult(null, [])).toBe(AuditResultChoice.Pass)
  })
})
