import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, type ReactNode } from 'react'
import { AuditItemResultChoice, type DefectSeverityChoice, type DefectTypeChoice } from '../data/choices'

// Checklist answers the auditor has tapped but not submitted yet, per audit.
// Nothing here is saved to Dataverse; submit (on the Summary screen) does that.
// A copy is kept in sessionStorage so a page refresh doesn't lose the answers.

// Placeholder for the defect details of a failed item. The DefectPanel fills it in later.
export interface DefectDraft {
  defectType?: DefectTypeChoice
  severity?: DefectSeverityChoice
  defectQty?: number
  comment?: string
}

export interface ItemAnswer {
  result: AuditItemResultChoice
  defect?: DefectDraft // only present while result is Fail
}

// Keyed by checklist item id (new_checklisttemplateid).
export type DraftAnswers = Readonly<Record<string, ItemAnswer>>

// Keyed by audit id.
type Drafts = Record<string, DraftAnswers>

type Action =
  | { type: 'setResult'; auditId: string; itemId: string; result: AuditItemResultChoice }
  | { type: 'setDefect'; auditId: string; itemId: string; defect: DefectDraft }
  | { type: 'clear'; auditId: string }

function reducer(drafts: Drafts, action: Action): Drafts {
  const answers = drafts[action.auditId] ?? {}
  switch (action.type) {
    case 'setResult': {
      const previous = answers[action.itemId]
      const next: ItemAnswer =
        action.result === AuditItemResultChoice.Fail
          ? { result: action.result, defect: previous?.defect ?? {} } // keep details if it was already Fail
          : { result: action.result } // Pass / N/A: defect data is dropped
      return { ...drafts, [action.auditId]: { ...answers, [action.itemId]: next } }
    }
    case 'setDefect': {
      const previous = answers[action.itemId]
      if (previous?.result !== AuditItemResultChoice.Fail) return drafts // defects only belong to failed items
      return { ...drafts, [action.auditId]: { ...answers, [action.itemId]: { ...previous, defect: action.defect } } }
    }
    case 'clear': {
      if (!(action.auditId in drafts)) return drafts
      const rest = { ...drafts }
      delete rest[action.auditId]
      return rest
    }
  }
}

const STORAGE_KEY = 'iqa.auditDrafts.v1'

// sessionStorage can be unavailable (privacy settings, embedded frames), so every
// access is wrapped and the app simply works without it.
function loadDrafts(): Drafts {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : {}
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Drafts) : {}
  } catch {
    return {}
  }
}

function saveDrafts(drafts: Drafts) {
  try {
    if (Object.keys(drafts).length === 0) sessionStorage.removeItem(STORAGE_KEY)
    else sessionStorage.setItem(STORAGE_KEY, JSON.stringify(drafts))
  } catch {
    // Storage full or blocked: answers still live in memory for this page load.
  }
}

interface ContextValue {
  drafts: Drafts
  dispatch: React.Dispatch<Action>
}

const AuditDraftContext = createContext<ContextValue | null>(null)

export function AuditDraftProvider({ children }: { children: ReactNode }) {
  const [drafts, dispatch] = useReducer(reducer, undefined, loadDrafts)

  useEffect(() => saveDrafts(drafts), [drafts])

  const value = useMemo(() => ({ drafts, dispatch }), [drafts])
  return <AuditDraftContext.Provider value={value}>{children}</AuditDraftContext.Provider>
}

const NO_ANSWERS: DraftAnswers = Object.freeze({})

// The draft for one audit, plus the actions screens are allowed to take on it.
// eslint-disable-next-line react-refresh/only-export-components
export function useAuditDraft(auditId: string) {
  const ctx = useContext(AuditDraftContext)
  if (!ctx) throw new Error('useAuditDraft must be used inside <AuditDraftProvider>.')
  const { drafts, dispatch } = ctx

  const setResult = useCallback(
    (itemId: string, result: AuditItemResultChoice) => dispatch({ type: 'setResult', auditId, itemId, result }),
    [dispatch, auditId],
  )
  const setDefect = useCallback(
    (itemId: string, defect: DefectDraft) => dispatch({ type: 'setDefect', auditId, itemId, defect }),
    [dispatch, auditId],
  )
  // Call after a successful submit.
  const clearDraft = useCallback(() => dispatch({ type: 'clear', auditId }), [dispatch, auditId])

  return { answers: drafts[auditId] ?? NO_ANSWERS, setResult, setDefect, clearDraft }
}
