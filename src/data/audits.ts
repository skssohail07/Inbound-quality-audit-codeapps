import { New_auditsService } from '../generated'
import type { New_audits, New_auditsBase } from '../generated/models/New_auditsModel'
import { AuditResultChoice, AuditStatusChoice, DefectSeverityChoice } from './choices'
import { assertGuid, createPayload, idFilters, odataString, parseDateTime, unwrap } from './dataverse'
import { getVendorName, getVendors } from './vendors'
import { getFailedItemsForAudits } from './auditItems'
import { getCorrectiveActionsForAudits } from './correctiveActions'

// The badge Home shows: Draft while the audit is in progress, otherwise its result.
export type AuditStatus = 'Draft' | 'Pass' | 'Fail'

// The shape Home needs for one row. Keeping it separate from the Dataverse model
// means screens don't care how the data is stored.
export interface AuditRow {
  id: string
  shipmentRef: string
  vendorName: string
  date: Date
  status: AuditStatus
}

export interface Audit {
  id: string
  auditNo: string
  // Audit number, or the shipment ref while the audit number is blank. Used to name
  // audit items and corrective actions.
  reference: string
  shipmentRef: string
  poNumber: string
  vendorId?: string
  vendorName: string
  auditorEmail: string
  auditDate?: Date
  sampleSize?: number
  score?: number
  result?: AuditResultChoice
  status?: AuditStatusChoice
}

const AUDIT_COLUMNS = [
  'new_auditid',
  'new_auditno',
  'new_shipmentref',
  'new_ponumber',
  '_new_vendor_value',
  'new_auditoremail',
  'new_auditdate',
  'new_samplesize',
  'new_score',
  'new_result',
  'new_status',
  'createdon',
]

function toAudit(r: New_audits, vendorName: string): Audit {
  const auditNo = r.new_auditno?.trim() ?? ''
  const shipmentRef = r.new_shipmentref ?? ''
  return {
    id: r.new_auditid,
    auditNo,
    reference: auditNo || shipmentRef,
    shipmentRef,
    poNumber: r.new_ponumber ?? '',
    vendorId: r._new_vendor_value,
    vendorName,
    auditorEmail: r.new_auditoremail ?? '',
    auditDate: parseDateTime(r.new_auditdate),
    sampleSize: r.new_samplesize,
    score: r.new_score,
    result: r.new_result,
    status: r.new_status,
  }
}

function badgeStatus(r: New_audits): AuditStatus {
  if (r.new_status === AuditStatusChoice.Draft) return 'Draft'
  if (r.new_result === AuditResultChoice.Fail) return 'Fail'
  if (r.new_result === AuditResultChoice.Pass) return 'Pass'
  return 'Draft' // submitted without a result should not happen; treat as still open
}

// Returns the signed-in user's audits from the last `days` days, newest first.
// "Mine" means Auditor email = the user's email.
export async function getMyRecentAudits(auditorEmail: string, days = 7): Promise<AuditRow[]> {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000).toISOString()
  const [result, vendors] = await Promise.all([
    New_auditsService.getAll({
      select: AUDIT_COLUMNS,
      filter: `new_auditoremail eq ${odataString(auditorEmail)} and createdon ge ${since}`,
    }),
    getVendors(),
  ])
  const vendorNames = new Map(vendors.map((v) => [v.id, v.name]))
  return unwrap(result, 'load your audits')
    .map((r) => ({
      id: r.new_auditid,
      shipmentRef: r.new_shipmentref ?? '',
      vendorName: (r._new_vendor_value && vendorNames.get(r._new_vendor_value)) || '(inactive vendor)',
      date: parseDateTime(r.new_auditdate) ?? parseDateTime(r.createdon) ?? new Date(0),
      status: badgeStatus(r),
    }))
    .sort((a, b) => b.date.getTime() - a.date.getTime())
}

export async function getAudit(auditId: string): Promise<Audit> {
  const row = unwrap(await New_auditsService.get(assertGuid(auditId), { select: AUDIT_COLUMNS }), 'load the audit')
  const vendorName = row._new_vendor_value ? await getVendorName(row._new_vendor_value) : ''
  return toAudit(row, vendorName)
}

// Several audits by id, with vendor names (e.g. for rows in the QA queue).
export async function getAuditsByIds(auditIds: readonly string[]): Promise<Map<string, Audit>> {
  if (auditIds.length === 0) return new Map()
  const [pages, vendors] = await Promise.all([
    Promise.all(
      idFilters('new_auditid', auditIds).map(async (filter) =>
        unwrap(await New_auditsService.getAll({ select: AUDIT_COLUMNS, filter }), 'load audits'),
      ),
    ),
    getVendors(),
  ])
  const vendorNames = new Map(vendors.map((v) => [v.id, v.name]))
  return new Map(
    pages
      .flat()
      .map((r) => [r.new_auditid, toAudit(r, (r._new_vendor_value && vendorNames.get(r._new_vendor_value)) || '(inactive vendor)')]),
  )
}

export interface FailedAuditNeedingAction {
  audit: Audit
  worstSeverity?: DefectSeverityChoice
}

const SEVERITY_RANK: Record<DefectSeverityChoice, number> = {
  [DefectSeverityChoice.Minor]: 1,
  [DefectSeverityChoice.Major]: 2,
  [DefectSeverityChoice.Critical]: 3,
}

// Submitted audits with Result = Fail that have no corrective action yet, newest first.
export async function getFailedAuditsNeedingAction(): Promise<FailedAuditNeedingAction[]> {
  const rows = unwrap(
    await New_auditsService.getAll({
      select: AUDIT_COLUMNS,
      filter: `new_status eq ${AuditStatusChoice.Submitted} and new_result eq ${AuditResultChoice.Fail} and statecode eq 0`,
    }),
    'load failed audits',
  )
  if (rows.length === 0) return []

  const ids = rows.map((r) => r.new_auditid)
  const [actions, failedItems, vendors] = await Promise.all([
    getCorrectiveActionsForAudits(ids),
    getFailedItemsForAudits(ids),
    getVendors(),
  ])
  const hasAction = new Set(actions.map((a) => a.auditId))
  const vendorNames = new Map(vendors.map((v) => [v.id, v.name]))

  const worst = new Map<string, DefectSeverityChoice>()
  for (const item of failedItems) {
    if (!item.auditId || item.severity === undefined) continue
    const current = worst.get(item.auditId)
    if (current === undefined || SEVERITY_RANK[item.severity] > SEVERITY_RANK[current]) worst.set(item.auditId, item.severity)
  }

  return rows
    .filter((r) => !hasAction.has(r.new_auditid))
    .map((r) => ({
      audit: toAudit(r, (r._new_vendor_value && vendorNames.get(r._new_vendor_value)) || '(inactive vendor)'),
      worstSeverity: worst.get(r.new_auditid),
    }))
    .sort((a, b) => (b.audit.auditDate?.getTime() ?? 0) - (a.audit.auditDate?.getTime() ?? 0))
}

export interface NewDraftAudit {
  shipmentRef: string
  poNumber: string
  vendorId: string
  // Used only to work out the sample size on Scan. There is no Dataverse column for it,
  // so it is NOT saved.
  shipmentQuantity: number
  sampleSize: number
  auditorEmail: string
  auditDate: Date
}

// Creates an audit with Status = Draft and returns the new audit's id.
export async function createDraftAudit(input: NewDraftAudit): Promise<string> {
  const record = createPayload<Omit<New_auditsBase, 'new_auditid'>>({
    new_shipmentref: input.shipmentRef,
    new_ponumber: input.poNumber,
    new_auditoremail: input.auditorEmail,
    new_auditdate: input.auditDate.toISOString(),
    new_samplesize: input.sampleSize,
    new_status: AuditStatusChoice.Draft,
    'new_Vendor@odata.bind': `/new_vendornames(${assertGuid(input.vendorId)})`,
  })
  const created = unwrap(await New_auditsService.create(record), 'create the audit')
  if (!created?.new_auditid) throw new Error('The audit was created but no id came back.')
  return created.new_auditid
}

export interface AuditChanges {
  shipmentRef?: string
  poNumber?: string
  sampleSize?: number
  score?: number
  result?: AuditResultChoice
  status?: AuditStatusChoice
}

// Sends only the fields passed in; anything left out is not touched.
export async function updateAudit(auditId: string, changes: AuditChanges): Promise<void> {
  const fields: Partial<Omit<New_auditsBase, 'new_auditid'>> = {}
  if (changes.shipmentRef !== undefined) fields.new_shipmentref = changes.shipmentRef
  if (changes.poNumber !== undefined) fields.new_ponumber = changes.poNumber
  if (changes.sampleSize !== undefined) fields.new_samplesize = changes.sampleSize
  if (changes.score !== undefined) fields.new_score = changes.score
  if (changes.result !== undefined) fields.new_result = changes.result
  if (changes.status !== undefined) fields.new_status = changes.status
  if (Object.keys(fields).length === 0) return
  unwrap(await New_auditsService.update(assertGuid(auditId), fields), 'save the audit')
}

// Finishes an audit: saves score and result and moves it to Submitted.
export function submitAudit(auditId: string, score: number, result: AuditResultChoice): Promise<void> {
  return updateAudit(auditId, { score, result, status: AuditStatusChoice.Submitted })
}
