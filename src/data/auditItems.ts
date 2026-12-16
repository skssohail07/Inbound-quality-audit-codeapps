import { Cr123_audititemsService } from '../generated'
import type { Cr123_audititems, Cr123_audititemsBase } from '../generated/models/Cr123_audititemsModel'
import { AuditItemResultChoice, type DefectSeverityChoice, type DefectTypeChoice } from './choices'
import type { Audit } from './audits'
import { assertGuid, createPayload, idFilters, unwrap } from './dataverse'

export interface AuditItem {
  id: string
  auditId?: string
  checklistItemId?: string
  sortOrder?: number
  result?: AuditItemResultChoice
  defectType?: DefectTypeChoice
  severity?: DefectSeverityChoice
  defectQty?: number
  comment: string
}

const ITEM_COLUMNS = [
  'cr123_audititemid',
  '_new_audit_value',
  '_new_checklistitem_value',
  'cr123_sequence',
  'cr123_result',
  'new_defecttype',
  'cr123_defectseverity',
  'cr123_quantityaffected',
  'cr123_defectdescription',
]

function toAuditItem(r: Cr123_audititems): AuditItem {
  return {
    id: r.cr123_audititemid,
    auditId: r._new_audit_value,
    checklistItemId: r._new_checklistitem_value,
    sortOrder: r.cr123_sequence,
    result: r.cr123_result,
    defectType: r.new_defecttype,
    severity: r.cr123_defectseverity,
    defectQty: r.cr123_quantityaffected,
    comment: r.cr123_defectdescription ?? '',
  }
}

// All items of one audit, in checklist order.
export async function getAuditItems(auditId: string): Promise<AuditItem[]> {
  const rows = unwrap(
    await Cr123_audititemsService.getAll({
      select: ITEM_COLUMNS,
      filter: `_new_audit_value eq ${assertGuid(auditId)}`,
    }),
    'load the audit items',
  )
  return rows.map(toAuditItem).sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0))
}

// Failed items of several audits at once (e.g. worst severity in the QA queue).
export async function getFailedItemsForAudits(auditIds: readonly string[]): Promise<AuditItem[]> {
  const pages = await Promise.all(
    idFilters('_new_audit_value', auditIds).map(async (ids) =>
      unwrap(
        await Cr123_audititemsService.getAll({
          select: ITEM_COLUMNS,
          filter: `${ids} and cr123_result eq ${AuditItemResultChoice.Fail}`,
        }),
        'load failed audit items',
      ),
    ),
  )
  return pages.flat().map(toAuditItem)
}

export interface NewAuditItem {
  checklistItemId: string
  sortOrder: number
  result?: AuditItemResultChoice
  defectType?: DefectTypeChoice
  severity?: DefectSeverityChoice
  defectQty?: number
  comment?: string
}

// Creates one checklist answer for an audit and returns its id.
// Name (required in Dataverse) is generated: "<audit number> - Item <sort order>".
export async function createAuditItem(audit: Pick<Audit, 'id' | 'reference'>, item: NewAuditItem): Promise<string> {
  const record = createPayload<Omit<Cr123_audititemsBase, 'cr123_audititemid'>>({
    cr123_name: `${audit.reference} - Item ${item.sortOrder}`,
    cr123_sequence: item.sortOrder,
    'new_Audit@odata.bind': `/new_audits(${assertGuid(audit.id)})`,
    'new_Checklistitem@odata.bind': `/new_checklisttemplates(${assertGuid(item.checklistItemId)})`,
    cr123_result: item.result,
    new_defecttype: item.defectType,
    cr123_defectseverity: item.severity,
    cr123_quantityaffected: item.defectQty,
    cr123_defectdescription: item.comment,
  })
  const created = unwrap(await Cr123_audititemsService.create(record), 'save the audit item')
  if (!created?.cr123_audititemid) throw new Error('The audit item was created but no id came back.')
  return created.cr123_audititemid
}

// undefined = leave as is, null = clear it (e.g. defect fields when a Fail becomes a Pass).
export interface AuditItemChanges {
  result?: AuditItemResultChoice
  defectType?: DefectTypeChoice | null
  severity?: DefectSeverityChoice | null
  defectQty?: number | null
  comment?: string | null
}

// Sends only the fields passed in.
export async function updateAuditItem(itemId: string, changes: AuditItemChanges): Promise<void> {
  const fields: Record<string, unknown> = {}
  if (changes.result !== undefined) fields.cr123_result = changes.result
  if (changes.defectType !== undefined) fields.new_defecttype = changes.defectType
  if (changes.severity !== undefined) fields.cr123_defectseverity = changes.severity
  if (changes.defectQty !== undefined) fields.cr123_quantityaffected = changes.defectQty
  if (changes.comment !== undefined) fields.cr123_defectdescription = changes.comment
  if (Object.keys(fields).length === 0) return
  // The generated type has no null, but Dataverse clears a column when it receives null.
  const typed = fields as Partial<Omit<Cr123_audititemsBase, 'cr123_audititemid'>>
  unwrap(await Cr123_audititemsService.update(assertGuid(itemId), typed), 'save the audit item')
}

// Defect photos are NOT stored on the audit item (its cr123_defectphoto column keeps only
// one thumbnail). They are Defect Photo rows - see defectPhotos.ts.
