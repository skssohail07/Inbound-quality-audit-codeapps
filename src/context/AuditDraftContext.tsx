import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useState, type ReactNode } from 'react'
import { AuditItemResultChoice, type DefectSeverityChoice, type DefectTypeChoice } from '../data/choices'

// Checklist answers the auditor has tapped but not submitted yet, per audit.
// Nothing here is saved to Dataverse; submit (on the Summary screen) does that.
//
// Two stores:
// - Text answers and defect fields: kept in sessionStorage too, so a refresh keeps them.
// - Photos (compressed image files): kept in memory only. Files can't go into
//   sessionStorage, so a refresh loses them; `photoCount` remembers how many there were
//   so the Checklist can say "Photos need to be added again".

export interface DefectDraft {
  defectType?: DefectTypeChoice
  severity?: DefectSeverityChoice
  quantity?: number
  description?: string
  saved?: boolean // true once the auditor tapped "Save defect" with valid fields
  photoCount?: number // photos attached when last saved
}

export interface ItemAnswer {
  result: AuditItemResultChoice
  defect?: DefectDraft // only present while result is Fail
}

export interface DefectPhoto {
  id: string
  file: File // already compressed
}

// Keyed by checklist item id (new_checklisttemplateid).
export type DraftAnswers = Readonly<Record<string, ItemAnswer>>
export type DraftPhotos = Readonly<Record<string, readonly DefectPhoto[]>>

// Keyed by audit id.
type Drafts = Record<string, DraftAnswers>
type PhotoStore = Record<string, DraftPhotos>

type Action =
  | { type: 'setResult'; auditId: string; itemId: string; result: AuditItemResultChoice }
  | { type: 'clearResult'; auditId: string; itemId: string }
  | { type: 'saveDefect'; auditId: string; itemId: string; defect: DefectDraft }
  | { type: 'clear'; auditId: string }

function without<T>(record: Readonly<Record<string, T>>, key: string): Record<string, T> {
  const rest = { ...record }
  delete rest[key]
  return rest
}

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
    case 'clearResult':
      return { ...drafts, [action.auditId]: without(answers, action.itemId) }
    case 'saveDefect': {
      const previous = answers[action.itemId]
      if (previous?.result !== AuditItemResultChoice.Fail) return drafts // defects only belong to failed items
      return { ...drafts, [action.auditId]: { ...answers, [action.itemId]: { ...previous, defect: action.defect } } }
    }
    case 'clear':
      return action.auditId in drafts ? without(drafts, action.auditId) : drafts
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
  photos: PhotoStore
  dispatch: React.Dispatch<Action>
  setItemPhotos: (auditId: string, itemId: string, photos: readonly DefectPhoto[] | null) => void
  clearAuditPhotos: (auditId: string) => void
}

const AuditDraftContext = createContext<ContextValue | null>(null)

export function AuditDraftProvider({ children }: { children: ReactNode }) {
  const [drafts, dispatch] = useReducer(reducer, undefined, loadDrafts)
  const [photos, setPhotos] = useState<PhotoStore>({})

  useEffect(() => saveDrafts(drafts), [drafts])

  // null removes the item's photos.
  const setItemPhotos = useCallback((auditId: string, itemId: string, list: readonly DefectPhoto[] | null) => {
    setPhotos((store) => {
      const forAudit = store[auditId] ?? {}
      if (list === null && !(itemId in forAudit)) return store
      return { ...store, [auditId]: list === null ? without(forAudit, itemId) : { ...forAudit, [itemId]: list } }
    })
  }, [])

  const clearAuditPhotos = useCallback((auditId: string) => {
    setPhotos((store) => (auditId in store ? without(store, auditId) : store))
  }, [])

  const value = useMemo(
    () => ({ drafts, photos, dispatch, setItemPhotos, clearAuditPhotos }),
    [drafts, photos, setItemPhotos, clearAuditPhotos],
  )
  return <AuditDraftContext.Provider value={value}>{children}</AuditDraftContext.Provider>
}

const NO_ANSWERS: DraftAnswers = Object.freeze({})
const NO_PHOTOS: DraftPhotos = Object.freeze({})

// The draft for one audit, plus the actions screens are allowed to take on it.
// eslint-disable-next-line react-refresh/only-export-components
export function useAuditDraft(auditId: string) {
  const ctx = useContext(AuditDraftContext)
  if (!ctx) throw new Error('useAuditDraft must be used inside <AuditDraftProvider>.')
  const { drafts, photos, dispatch, setItemPhotos, clearAuditPhotos } = ctx

  const setResult = useCallback(
    (itemId: string, result: AuditItemResultChoice) => {
      dispatch({ type: 'setResult', auditId, itemId, result })
      if (result !== AuditItemResultChoice.Fail) setItemPhotos(auditId, itemId, null) // defect data goes too
    },
    [dispatch, setItemPhotos, auditId],
  )

  // Back to unanswered, e.g. when a brand-new defect is cancelled.
  const clearResult = useCallback(
    (itemId: string) => {
      dispatch({ type: 'clearResult', auditId, itemId })
      setItemPhotos(auditId, itemId, null)
    },
    [dispatch, setItemPhotos, auditId],
  )

  const saveDefect = useCallback(
    (itemId: string, fields: Omit<DefectDraft, 'saved' | 'photoCount'>, itemPhotos: readonly DefectPhoto[]) => {
      dispatch({
        type: 'saveDefect',
        auditId,
        itemId,
        defect: { ...fields, saved: true, photoCount: itemPhotos.length },
      })
      setItemPhotos(auditId, itemId, itemPhotos)
    },
    [dispatch, setItemPhotos, auditId],
  )

  // Call after a successful submit.
  const clearDraft = useCallback(() => {
    dispatch({ type: 'clear', auditId })
    clearAuditPhotos(auditId)
  }, [dispatch, clearAuditPhotos, auditId])

  return {
    answers: drafts[auditId] ?? NO_ANSWERS,
    photos: photos[auditId] ?? NO_PHOTOS,
    setResult,
    clearResult,
    saveDefect,
    clearDraft,
  }
}
