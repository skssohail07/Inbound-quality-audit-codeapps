import { New_auditsnew_result, New_auditsnew_status } from '../generated/models/New_auditsModel'
import {
  Cr123_audititemscr123_defectseverity,
  Cr123_audititemscr123_result,
  Cr123_audititemsnew_defecttype,
} from '../generated/models/Cr123_audititemsModel'
import {
  Cr123_correctiveactionscr123_status,
  Cr123_correctiveactionsnew_actiontypev,
} from '../generated/models/Cr123_correctiveactionsModel'

// Every Dataverse choice value the app uses lives here, so screens never use raw numbers.
// The `satisfies` on each one makes `npm run build` fail if a value stops matching the
// generated model (for example after an option is removed in Dataverse).
//
// Watch the number ranges - they are NOT one per table:
// - Audit (new_audit): 100000000...
// - Audit Item / Corrective Action cr123_ columns: 123000000...
// - Audit Item Defect type and Corrective Action Action type are new_ columns, so they
//   start at 100000000 even though they sit on cr123_ tables.

type ValueOf<T> = T[keyof T]

// ---- Audit (new_audit) ----

export const AuditResultChoice = {
  Pass: 100000000,
  Fail: 100000001,
} as const satisfies Record<string, New_auditsnew_result>
export type AuditResultChoice = ValueOf<typeof AuditResultChoice>

export const AuditStatusChoice = {
  Draft: 100000000, // Dataverse default
  Submitted: 100000001,
  Closed: 100000002,
} as const satisfies Record<string, New_auditsnew_status>
export type AuditStatusChoice = ValueOf<typeof AuditStatusChoice>

// ---- Audit Item (cr123_audititem) ----

export const AuditItemResultChoice = {
  Pass: 123000000,
  Fail: 123000001,
  NotApplicable: 123000002,
} as const satisfies Record<string, Cr123_audititemscr123_result>
export type AuditItemResultChoice = ValueOf<typeof AuditItemResultChoice>

export const DefectSeverityChoice = {
  Minor: 123000000,
  Major: 123000001,
  Critical: 123000002,
} as const satisfies Record<string, Cr123_audititemscr123_defectseverity>
export type DefectSeverityChoice = ValueOf<typeof DefectSeverityChoice>

// new_ column on a cr123_ table: starts at 100000000.
export const DefectTypeChoice = {
  Packaging: 100000000,
  Labeling: 100000001,
  Quantity: 100000002,
  Damage: 100000003,
  Compliance: 100000004,
  Other: 100000005,
} as const satisfies Record<string, Cr123_audititemsnew_defecttype>
export type DefectTypeChoice = ValueOf<typeof DefectTypeChoice>

// ---- Corrective Action (cr123_correctiveaction) ----

export const CorrectiveActionStatusChoice = {
  Open: 123000000,
  InProgress: 123000001,
  Closed: 123000002,
} as const satisfies Record<string, Cr123_correctiveactionscr123_status>
export type CorrectiveActionStatusChoice = ValueOf<typeof CorrectiveActionStatusChoice>

// Column is new_actiontypev - the trailing "v" is a naming quirk in Dataverse, not a typo here.
// new_ column on a cr123_ table: starts at 100000000.
export const ActionTypeChoice = {
  Rework: 100000000,
  Hold: 100000001,
  VendorChargeback: 100000002,
  Other: 100000003,
} as const satisfies Record<string, Cr123_correctiveactionsnew_actiontypev>
export type ActionTypeChoice = ValueOf<typeof ActionTypeChoice>

// ---- Labels for dropdowns and badges ----
// Taken from the generated models, so they always match the labels in Dataverse.

export const choiceLabels = {
  auditResult: New_auditsnew_result,
  auditStatus: New_auditsnew_status,
  auditItemResult: Cr123_audititemscr123_result,
  defectSeverity: Cr123_audititemscr123_defectseverity,
  defectType: Cr123_audititemsnew_defecttype,
  correctiveActionStatus: Cr123_correctiveactionscr123_status,
  actionType: Cr123_correctiveactionsnew_actiontypev,
} as const

// Turns a label map into [{ value, label }] in Dataverse order, e.g. for a Dropdown:
//   choiceOptions(choiceLabels.defectType)
export function choiceOptions<V extends number>(labels: Record<V, string>): { value: V; label: string }[] {
  return Object.entries(labels).map(([value, label]) => ({ value: Number(value) as V, label: label as string }))
}
