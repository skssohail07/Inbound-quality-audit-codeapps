import { AuditItemResultChoice } from '../data/choices'
import { validateDefect } from '../data/defectValidation'
import type { DefectPhoto, DraftAnswers, DraftPhotos, ItemAnswer } from '../context/AuditDraftContext'

// A failed item's defect is complete when it was saved in the panel and still passes the
// same rules the panel uses (photos count only if they are still in memory).
export function defectStatus(answer: ItemAnswer, itemPhotos: readonly DefectPhoto[] | undefined, sampleSize?: number) {
  const d = answer.defect ?? {}
  const photoCount = itemPhotos?.length ?? 0
  const errors = validateDefect(
    {
      defectType: d.defectType,
      severity: d.severity,
      quantity: d.quantity?.toString() ?? '',
      description: d.description ?? '',
      photoCount,
    },
    sampleSize,
  )
  return {
    complete: !!d.saved && Object.keys(errors).length === 0,
    photosLost: (d.photoCount ?? 0) > photoCount, // e.g. after a page refresh
    photoCount,
  }
}

// Is the draft ready to submit? Only the current checklist items count.
export function draftReadiness(
  itemIds: readonly string[],
  answers: DraftAnswers,
  photos: DraftPhotos,
  sampleSize?: number,
) {
  const remaining = itemIds.filter((id) => !answers[id]).length
  const incompleteDefects = itemIds.filter((id) => {
    const a = answers[id]
    return a?.result === AuditItemResultChoice.Fail && !defectStatus(a, photos[id], sampleSize).complete
  }).length
  return { remaining, incompleteDefects, ready: itemIds.length > 0 && remaining === 0 && incompleteDefects === 0 }
}
