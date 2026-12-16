import { Cr123_correctiveactionsService } from '../generated'
import type {
  Cr123_correctiveactions,
  Cr123_correctiveactionsBase,
} from '../generated/models/Cr123_correctiveactionsModel'
import { CorrectiveActionStatusChoice, type ActionTypeChoice } from './choices'
import type { Audit } from './audits'
import { assertGuid, createPayload, idFilters, parseDateOnly, parseDateTime, toDateOnly, unwrap } from './dataverse'

// Corrective actions are linked to their audit through new_Audit. The older
// cr123_AuditItem lookup is ignored: never read for logic and never written.

export interface CorrectiveAction {
  id: string
  name: string
  auditId?: string
  ownerEmail: string
  actionType?: ActionTypeChoice
  dueDate?: Date
  status?: CorrectiveActionStatusChoice
  notes: string
  closedOn?: Date
  createdOn?: Date
}

const ACTION_COLUMNS = [
  'createdon',
  'cr123_correctiveactionid',
  'cr123_name',
  '_new_audit_value',
  'new_owneremail',
  'new_actiontypev', // trailing "v" is a naming quirk in Dataverse
  'cr123_duedate',
  'cr123_status',
  'cr123_resolutionnotes',
  'cr123_closedon',
]

function toCorrectiveAction(r: Cr123_correctiveactions): CorrectiveAction {
  return {
    id: r.cr123_correctiveactionid,
    name: r.cr123_name,
    auditId: r._new_audit_value,
    ownerEmail: r.new_owneremail ?? '',
    actionType: r.new_actiontypev, // trailing "v" is a naming quirk in Dataverse
    dueDate: parseDateOnly(r.cr123_duedate),
    status: r.cr123_status,
    notes: r.cr123_resolutionnotes ?? '',
    closedOn: parseDateTime(r.cr123_closedon),
    createdOn: parseDateTime(r.createdon),
  }
}

function byDueDate(a: CorrectiveAction, b: CorrectiveAction): number {
  return (a.dueDate?.getTime() ?? Infinity) - (b.dueDate?.getTime() ?? Infinity)
}

// QA queue: everything Open or In progress, soonest due first (no due date last).
export async function getOpenCorrectiveActions(): Promise<CorrectiveAction[]> {
  const { Open, InProgress } = CorrectiveActionStatusChoice
  const rows = unwrap(
    await Cr123_correctiveactionsService.getAll({
      select: ACTION_COLUMNS,
      filter: `statecode eq 0 and (cr123_status eq ${Open} or cr123_status eq ${InProgress})`,
    }),
    'load corrective actions',
  )
  return rows.map(toCorrectiveAction).sort(byDueDate)
}

export async function getCorrectiveActionsForAudit(auditId: string): Promise<CorrectiveAction[]> {
  const rows = unwrap(
    await Cr123_correctiveactionsService.getAll({
      select: ACTION_COLUMNS,
      filter: `_new_audit_value eq ${assertGuid(auditId)}`,
    }),
    'load corrective actions',
  )
  return rows.map(toCorrectiveAction).sort(byDueDate)
}

// QA queue list: actions with the given statuses (all when none given), newest first.
export async function getCorrectiveActions(statuses?: readonly CorrectiveActionStatusChoice[]): Promise<CorrectiveAction[]> {
  const statusFilter = statuses?.length ? `(${statuses.map((s) => `cr123_status eq ${s}`).join(' or ')})` : undefined
  const rows = unwrap(
    await Cr123_correctiveactionsService.getAll({
      select: ACTION_COLUMNS,
      filter: ['statecode eq 0', statusFilter].filter(Boolean).join(' and '),
    }),
    'load corrective actions',
  )
  return rows.map(toCorrectiveAction).sort((a, b) => (b.createdOn?.getTime() ?? 0) - (a.createdOn?.getTime() ?? 0))
}

// Actions for several audits at once (any status).
export async function getCorrectiveActionsForAudits(auditIds: readonly string[]): Promise<CorrectiveAction[]> {
  const pages = await Promise.all(
    idFilters('_new_audit_value', auditIds).map(async (filter) =>
      unwrap(await Cr123_correctiveactionsService.getAll({ select: ACTION_COLUMNS, filter }), 'load corrective actions'),
    ),
  )
  return pages.flat().map(toCorrectiveAction)
}

export async function getCorrectiveAction(actionId: string): Promise<CorrectiveAction> {
  const row = unwrap(
    await Cr123_correctiveactionsService.get(assertGuid(actionId), { select: ACTION_COLUMNS }),
    'load the corrective action',
  )
  return toCorrectiveAction(row)
}

// All optional: the QA queue creates an empty action first and fills it in on the detail screen.
export interface NewCorrectiveAction {
  ownerEmail?: string
  actionType?: ActionTypeChoice
  dueDate?: Date
  notes?: string
}

// Creates an Open corrective action for an audit and returns its id.
// Name (required in Dataverse) is generated: "Action for <audit number, or shipment ref>"
// (audit.reference falls back to the shipment ref while the audit number is blank).
export async function createCorrectiveAction(
  audit: Pick<Audit, 'id' | 'reference'>,
  input: NewCorrectiveAction = {},
): Promise<string> {
  const record = createPayload<Omit<Cr123_correctiveactionsBase, 'cr123_correctiveactionid'>>({
    cr123_name: `Action for ${audit.reference}`,
    'new_Audit@odata.bind': `/new_audits(${assertGuid(audit.id)})`,
    new_owneremail: input.ownerEmail,
    new_actiontypev: input.actionType, // trailing "v" is a naming quirk in Dataverse
    cr123_duedate: input.dueDate ? toDateOnly(input.dueDate) : undefined,
    cr123_status: CorrectiveActionStatusChoice.Open,
    cr123_resolutionnotes: input.notes,
  })
  const created = unwrap(await Cr123_correctiveactionsService.create(record), 'create the corrective action')
  if (!created?.cr123_correctiveactionid) throw new Error('The corrective action was created but no id came back.')
  return created.cr123_correctiveactionid
}

export interface CorrectiveActionChanges {
  ownerEmail?: string
  actionType?: ActionTypeChoice
  dueDate?: Date
  status?: CorrectiveActionStatusChoice
  notes?: string
}

// Sends only the fields passed in.
export async function updateCorrectiveAction(actionId: string, changes: CorrectiveActionChanges): Promise<void> {
  const fields: Partial<Omit<Cr123_correctiveactionsBase, 'cr123_correctiveactionid'>> = {}
  if (changes.ownerEmail !== undefined) fields.new_owneremail = changes.ownerEmail
  if (changes.actionType !== undefined) fields.new_actiontypev = changes.actionType // "v" is a naming quirk
  if (changes.dueDate !== undefined) fields.cr123_duedate = toDateOnly(changes.dueDate)
  if (changes.status !== undefined) fields.cr123_status = changes.status
  if (changes.notes !== undefined) fields.cr123_resolutionnotes = changes.notes
  if (Object.keys(fields).length === 0) return
  unwrap(await Cr123_correctiveactionsService.update(assertGuid(actionId), fields), 'save the corrective action')
}

// QA lead closes an action: status Closed, Closed on = now, and optional final notes.
export async function closeCorrectiveAction(actionId: string, notes?: string): Promise<void> {
  const fields: Partial<Omit<Cr123_correctiveactionsBase, 'cr123_correctiveactionid'>> = {
    cr123_status: CorrectiveActionStatusChoice.Closed,
    cr123_closedon: new Date().toISOString(),
  }
  if (notes !== undefined) fields.cr123_resolutionnotes = notes
  unwrap(await Cr123_correctiveactionsService.update(assertGuid(actionId), fields), 'close the corrective action')
}
