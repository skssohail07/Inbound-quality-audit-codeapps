import { New_checklisttemplatesService } from '../generated'
import { unwrap } from './dataverse'

export interface ChecklistItem {
  id: string
  text: string
  sortOrder: number
}

// The checklist every audit uses: active template rows, in sort order.
// A row with Active left blank counts as NOT active.
export async function getActiveChecklistItems(): Promise<ChecklistItem[]> {
  const rows = unwrap(
    await New_checklisttemplatesService.getAll({
      select: ['new_checklisttemplateid', 'new_item', 'new_sortorder'],
      filter: 'new_active eq true and statecode eq 0',
    }),
    'load the checklist',
  )
  return rows
    .map((r) => ({ id: r.new_checklisttemplateid, text: r.new_item ?? '', sortOrder: r.new_sortorder ?? 0 }))
    .sort((a, b) => a.sortOrder - b.sortOrder)
}
