import { submitAudit, updateAudit, type Audit } from './audits'
import { createAuditItem, getAuditItems, updateAuditItem, type AuditItem, type AuditItemChanges } from './auditItems'
import { createDefectPhoto, uploadDefectPhotoImage } from './defectPhotos'
import {
  AuditItemResultChoice,
  AuditStatusChoice,
  type AuditResultChoice,
  type DefectSeverityChoice,
  type DefectTypeChoice,
} from './choices'

// Saves a finished checklist to Dataverse and submits the audit.
//
// ORDER MATTERS: a Power Automate flow starts when the audit's Status becomes Submitted,
// so Status is set LAST, and only if every audit item and every photo saved.
//   1. Audit items (one per answer), up to 5 at a time.
//   2. For each failed item: one Defect Photo row per photo, then its image upload.
//   3. Score, Result and Status = Submitted.
// If anything fails, the audit stays Draft and the caller gets the list of failures.
//
// NO DUPLICATES ON RETRY:
// - Audit items: every attempt first reads this audit's items from Dataverse and matches
//   them by checklist item. An item that already exists is never created again (if its
//   answer changed since, only the changed columns are updated). This also works after a
//   page refresh.
// - Photos: the ledger (kept in memory by the caller and passed to every attempt)
//   remembers which photo rows were created and which images were uploaded, and skips them.

const ITEM_CONCURRENCY = 5
const PHOTO_CONCURRENCY = 3 // uploads are the heavy part

export interface SubmitItem {
  checklistItemId: string
  sortOrder: number
  label: string // shown in failure messages, e.g. "3. Labels readable"
  result: AuditItemResultChoice
  defect?: {
    defectType?: DefectTypeChoice
    severity?: DefectSeverityChoice
    quantity?: number
    description?: string
  }
  photos: readonly { id: string; file: File }[]
}

export interface SubmitInput {
  audit: Pick<Audit, 'id' | 'reference'>
  items: readonly SubmitItem[]
  score: number | null
  result: AuditResultChoice
}

export type SubmitProgress =
  | { phase: 'checking' }
  | { phase: 'items'; done: number; total: number }
  | { phase: 'photos'; done: number; total: number }
  | { phase: 'finishing' }

export interface SubmitFailure {
  what: string
  message: string
}

export type SubmitOutcome = { ok: true } | { ok: false; failures: SubmitFailure[] }

// What already exists in Dataverse from earlier attempts. Create one per audit with
// createSubmitLedger() and pass the same object to every retry.
export interface SubmitLedger {
  itemIds: Map<string, string> // checklist item id -> audit item id
  photoRowIds: Map<string, string> // local photo id -> Defect Photo row id
  uploaded: Set<string> // local photo ids whose image is uploaded
}

export function createSubmitLedger(): SubmitLedger {
  return { itemIds: new Map(), photoRowIds: new Map(), uploaded: new Set() }
}

function message(err: unknown) {
  return err instanceof Error ? err.message : String(err)
}

// Runs `worker` over `tasks`, at most `limit` at a time. Workers handle their own errors.
async function runLimited<T>(tasks: readonly T[], limit: number, worker: (task: T) => Promise<void>) {
  let next = 0
  const lanes = Array.from({ length: Math.min(limit, tasks.length) }, async () => {
    while (next < tasks.length) await worker(tasks[next++])
  })
  await Promise.all(lanes)
}

// The column values an item should end up with. null = empty (Pass/N/A items have no defect).
function wantedValues(item: SubmitItem) {
  const d = item.result === AuditItemResultChoice.Fail ? item.defect : undefined
  return {
    result: item.result,
    defectType: d?.defectType ?? null,
    severity: d?.severity ?? null,
    defectQty: d?.quantity ?? null,
    comment: d?.description?.trim() || null,
  }
}

// Only the columns whose saved value differs from what we want.
function changesFor(saved: AuditItem, item: SubmitItem): AuditItemChanges {
  const want = wantedValues(item)
  const changes: AuditItemChanges = {}
  if (saved.result !== want.result) changes.result = want.result
  if ((saved.defectType ?? null) !== want.defectType) changes.defectType = want.defectType
  if ((saved.severity ?? null) !== want.severity) changes.severity = want.severity
  if ((saved.defectQty ?? null) !== want.defectQty) changes.defectQty = want.defectQty
  if ((saved.comment || null) !== want.comment) changes.comment = want.comment
  return changes
}

export async function saveAndSubmitAudit(
  input: SubmitInput,
  ledger: SubmitLedger,
  onProgress: (p: SubmitProgress) => void,
): Promise<SubmitOutcome> {
  const { audit, items } = input
  const failures: SubmitFailure[] = []

  // ---- 0. What is already saved? ----
  onProgress({ phase: 'checking' })
  let savedByChecklistItem: Map<string | undefined, AuditItem>
  try {
    const saved = await getAuditItems(audit.id)
    savedByChecklistItem = new Map()
    for (const s of saved) if (!savedByChecklistItem.has(s.checklistItemId)) savedByChecklistItem.set(s.checklistItemId, s)
  } catch (err) {
    return { ok: false, failures: [{ what: 'Checking what is already saved', message: message(err) }] }
  }

  // ---- 1. Audit items ----
  type ItemTask = { item: SubmitItem; existing?: AuditItem; changes?: AuditItemChanges }
  const itemTasks: ItemTask[] = []
  let itemsDone = 0
  for (const item of items) {
    const existing = savedByChecklistItem.get(item.checklistItemId)
    if (existing) {
      ledger.itemIds.set(item.checklistItemId, existing.id)
      const changes = changesFor(existing, item)
      if (Object.keys(changes).length > 0) itemTasks.push({ item, existing, changes })
      else itemsDone++
    } else {
      itemTasks.push({ item })
    }
  }
  onProgress({ phase: 'items', done: itemsDone, total: items.length })

  await runLimited(itemTasks, ITEM_CONCURRENCY, async ({ item, existing, changes }) => {
    try {
      if (existing && changes) {
        await updateAuditItem(existing.id, changes)
      } else {
        const want = wantedValues(item)
        const id = await createAuditItem(audit, {
          checklistItemId: item.checklistItemId,
          sortOrder: item.sortOrder,
          result: want.result,
          defectType: want.defectType ?? undefined,
          severity: want.severity ?? undefined,
          defectQty: want.defectQty ?? undefined,
          comment: want.comment ?? undefined,
        })
        ledger.itemIds.set(item.checklistItemId, id)
      }
      itemsDone++
      onProgress({ phase: 'items', done: itemsDone, total: items.length })
    } catch (err) {
      failures.push({ what: `Item ${item.label}`, message: message(err) })
    }
  })

  // ---- 2. Photos for failed items (only items that exist in Dataverse) ----
  type PhotoTask = { item: SubmitItem; auditItemId: string; photo: SubmitItem['photos'][number]; index: number }
  const photoTasks: PhotoTask[] = []
  for (const item of items) {
    if (item.result !== AuditItemResultChoice.Fail) continue
    const auditItemId = ledger.itemIds.get(item.checklistItemId)
    if (!auditItemId) continue // the item itself failed; its photos wait for the retry
    item.photos.forEach((photo, index) => photoTasks.push({ item, auditItemId, photo, index }))
  }
  const totalPhotos = items.reduce(
    (n, i) => n + (i.result === AuditItemResultChoice.Fail ? i.photos.length : 0),
    0,
  )
  let photosDone = photoTasks.filter((t) => ledger.uploaded.has(t.photo.id)).length
  if (totalPhotos > 0) onProgress({ phase: 'photos', done: photosDone, total: totalPhotos })

  const pendingPhotos = photoTasks.filter((t) => !ledger.uploaded.has(t.photo.id))
  await runLimited(pendingPhotos, PHOTO_CONCURRENCY, async ({ item, auditItemId, photo, index }) => {
    const what = `Photo ${index + 1} of item ${item.label}`
    try {
      let rowId = ledger.photoRowIds.get(photo.id)
      if (!rowId) {
        rowId = await createDefectPhoto(auditItemId, `${audit.reference} - Item ${item.sortOrder} - Photo ${index + 1}`)
        ledger.photoRowIds.set(photo.id, rowId)
      }
      await uploadDefectPhotoImage(rowId, photo.file)
      ledger.uploaded.add(photo.id)
      photosDone++
      onProgress({ phase: 'photos', done: photosDone, total: totalPhotos })
    } catch (err) {
      failures.push({ what, message: message(err) })
    }
  })

  // Anything missing (failed now, or skipped because its item failed) blocks the submit.
  if (failures.length > 0) return { ok: false, failures }

  // ---- 3. Submit: this is what starts the Power Automate flow ----
  onProgress({ phase: 'finishing' })
  try {
    if (input.score === null) {
      // Everything N/A: no score to save.
      await updateAudit(audit.id, { result: input.result, status: AuditStatusChoice.Submitted })
    } else {
      await submitAudit(audit.id, input.score, input.result)
    }
  } catch (err) {
    return { ok: false, failures: [{ what: 'Setting the audit to Submitted', message: message(err) }] }
  }
  return { ok: true }
}
