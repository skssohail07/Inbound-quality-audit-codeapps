import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import {
  Badge,
  Body1,
  Button,
  Caption1,
  Card,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Dropdown,
  Field,
  Input,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  MessageBarTitle,
  Option,
  Spinner,
  Subtitle1,
  Text,
  Textarea,
  Title2,
  makeStyles,
  tokens,
} from '@fluentui/react-components'
import { getAudit, updateAudit, type Audit } from '../data/audits'
import { getAuditItems, type AuditItem } from '../data/auditItems'
import { getActiveChecklistItems } from '../data/checklist'
import {
  closeCorrectiveAction,
  getCorrectiveAction,
  getCorrectiveActionsForAudit,
  updateCorrectiveAction,
  type CorrectiveAction,
  type CorrectiveActionChanges,
} from '../data/correctiveActions'
import { listDefectPhotos, type DefectPhotoRow } from '../data/defectPhotos'
import {
  ActionTypeChoice,
  AuditItemResultChoice,
  AuditResultChoice,
  AuditStatusChoice,
  CorrectiveActionStatusChoice,
  choiceLabels,
  choiceOptions,
} from '../data/choices'
import ChoiceButtons, { type ChoiceButtonOption } from '../components/ChoiceButtons'
import DefectPhotoThumb from '../components/DefectPhotoThumb'
import OwnerPicker from '../components/OwnerPicker'
import PhotoViewer from '../components/PhotoViewer'

const useStyles = makeStyles({
  page: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalL, maxWidth: '960px', margin: '0 auto' },
  backButton: { alignSelf: 'flex-start', minHeight: '48px' },
  headerStrip: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalXXL}`,
    padding: tokens.spacingHorizontalL,
    backgroundColor: tokens.colorNeutralBackground3,
    borderRadius: tokens.borderRadiusLarge,
  },
  headerField: { display: 'flex', flexDirection: 'column' },
  headerValue: { fontSize: tokens.fontSizeBase500, fontWeight: tokens.fontWeightSemibold },
  pushRight: { marginLeft: 'auto' },
  list: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM, listStyle: 'none', margin: 0, padding: 0 },
  itemCard: { padding: tokens.spacingHorizontalL, gap: tokens.spacingVerticalS },
  itemTitle: { fontSize: tokens.fontSizeBase500, fontWeight: tokens.fontWeightSemibold },
  facts: { fontSize: tokens.fontSizeBase400 },
  thumbs: { display: 'flex', flexWrap: 'wrap', gap: tokens.spacingHorizontalM },
  form: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXL, padding: tokens.spacingHorizontalL },
  bigControl: { minHeight: '48px', fontSize: tokens.fontSizeBase400 },
  footer: {
    position: 'sticky',
    bottom: 0,
    display: 'flex',
    gap: tokens.spacingHorizontalM,
    padding: `${tokens.spacingVerticalM} 0`,
    backgroundColor: tokens.colorNeutralBackground1,
    borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  footerButton: { flex: 1, minHeight: '56px', fontSize: tokens.fontSizeBase500 },
  center: { display: 'flex', justifyContent: 'center', padding: tokens.spacingVerticalXXL },
})

const STATUS_OPTIONS: readonly ChoiceButtonOption<CorrectiveActionStatusChoice>[] = [
  { value: CorrectiveActionStatusChoice.Open, label: 'Open', tone: 'grey' },
  { value: CorrectiveActionStatusChoice.InProgress, label: 'In progress', tone: 'orange' },
  { value: CorrectiveActionStatusChoice.Closed, label: 'Closed', tone: 'green' },
]
const ACTION_TYPE_OPTIONS = choiceOptions(choiceLabels.actionType)
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

interface FailedItemView {
  item: AuditItem
  title: string
  photos: DefectPhotoRow[]
}

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; action: CorrectiveAction; audit: Audit; failedItems: FailedItemView[] }

interface Form {
  ownerEmail: string
  actionType?: ActionTypeChoice
  dueDate: string // YYYY-MM-DD, '' = none (what <input type="date"> uses)
  status?: CorrectiveActionStatusChoice
  notes: string
}

type FormField = 'ownerEmail' | 'dueDate' | 'notes'

function errorText(err: unknown) {
  return err instanceof Error ? err.message : String(err)
}

function toInputDate(d?: Date) {
  if (!d) return ''
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function fromInputDate(s: string) {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

function formFrom(a: CorrectiveAction): Form {
  return {
    ownerEmail: a.ownerEmail,
    actionType: a.actionType,
    dueDate: toInputDate(a.dueDate),
    status: a.status,
    notes: a.notes,
  }
}

function validate(form: Form, saved: Form): Partial<Record<FormField, string>> {
  const errors: Partial<Record<FormField, string>> = {}
  const closing = form.status === CorrectiveActionStatusChoice.Closed
  if (form.ownerEmail && !EMAIL.test(form.ownerEmail)) errors.ownerEmail = 'Pick a person or type a full email address.'
  else if (closing && !form.ownerEmail) errors.ownerEmail = 'An owner is required to close the action.'
  if (!form.dueDate && saved.dueDate) errors.dueDate = "A due date can't be removed once set. Pick a new date instead."
  else if (closing && !form.dueDate) errors.dueDate = 'A due date is required to close the action.'
  if (closing && !form.notes.trim()) errors.notes = 'Describe how this was resolved before closing.'
  return errors
}

export default function ActionDetail() {
  const styles = useStyles()
  const navigate = useNavigate()
  const { actionId = '' } = useParams()

  const [load, setLoad] = useState<LoadState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [form, setForm] = useState<Form>()
  const [triedSave, setTriedSave] = useState(false)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<{ intent: 'success' | 'error' | 'warning'; text: string }>()
  const [viewer, setViewer] = useState<{ photoId: string; title: string }>()
  const [leaveOpen, setLeaveOpen] = useState(false)

  const ownerRef = useRef<HTMLInputElement>(null)
  const dueRef = useRef<HTMLInputElement>(null)
  const notesRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const action = await getCorrectiveAction(actionId)
        if (!action.auditId) throw new Error('This corrective action is not linked to an audit.')
        const [audit, items, checklist] = await Promise.all([
          getAudit(action.auditId),
          getAuditItems(action.auditId),
          getActiveChecklistItems(),
        ])
        const titles = new Map(checklist.map((c) => [c.id, c.text]))
        const failed = items.filter((i) => i.result === AuditItemResultChoice.Fail)
        const failedItems = await Promise.all(
          failed.map(async (item) => ({
            item,
            title: (item.checklistItemId && titles.get(item.checklistItemId)) || '(checklist item no longer active)',
            photos: await listDefectPhotos(item.id),
          })),
        )
        if (!cancelled) {
          setLoad({ status: 'ready', action, audit, failedItems })
          setForm(formFrom(action))
        }
      } catch (err) {
        if (!cancelled) setLoad({ status: 'error', message: errorText(err) })
      }
    })()
    return () => {
      cancelled = true
    }
  }, [actionId, attempt])

  const ready = load.status === 'ready' ? load : undefined
  const saved = ready ? formFrom(ready.action) : undefined
  const readOnly = ready?.action.status === CorrectiveActionStatusChoice.Closed
  const dirty =
    !!form &&
    !!saved &&
    !readOnly &&
    (form.ownerEmail !== saved.ownerEmail ||
      form.actionType !== saved.actionType ||
      form.dueDate !== saved.dueDate ||
      form.status !== saved.status ||
      form.notes !== saved.notes)

  // Warn on refresh / closing the tab while there are unsaved edits.
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  const backToQueue = () => (dirty ? setLeaveOpen(true) : navigate('/qa'))

  if (load.status === 'loading' || !form || !saved)
    return load.status === 'error' ? (
      <div className={styles.page}>
        <Button appearance="subtle" size="large" className={styles.backButton} onClick={() => navigate('/qa')}>
          ← Back to queue
        </Button>
        <MessageBar intent="error">
          <MessageBarBody>
            <MessageBarTitle>Could not load the corrective action</MessageBarTitle>
            {load.message}
          </MessageBarBody>
          <MessageBarActions>
            <Button
              style={{ minHeight: '44px' }}
              onClick={() => {
                setLoad({ status: 'loading' })
                setAttempt((n) => n + 1)
              }}
            >
              Retry
            </Button>
          </MessageBarActions>
        </MessageBar>
      </div>
    ) : (
      <div className={styles.center}>
        <Spinner size="large" label="Loading corrective action..." />
      </div>
    )

  const { action, audit, failedItems } = load as Extract<LoadState, { status: 'ready' }>
  const errors = validate(form, saved)
  const showError = (f: FormField) => (triedSave ? errors[f] : undefined)
  const set = <K extends keyof Form>(key: K, value: Form[K]) => {
    setForm((f) => (f ? { ...f, [key]: value } : f))
    setMessage(undefined)
  }

  // Reload the action after a write, so the form's "saved" baseline is what Dataverse has.
  async function refreshAction() {
    const fresh = await getCorrectiveAction(action.id)
    setLoad({ status: 'ready', action: fresh, audit, failedItems })
    setForm(formFrom(fresh))
    setTriedSave(false)
  }

  async function save() {
    if (saving || !form || !saved) return
    setTriedSave(true)
    const order: FormField[] = ['ownerEmail', 'dueDate', 'notes']
    const firstInvalid = order.find((f) => errors[f])
    if (firstInvalid) {
      const target = { ownerEmail: ownerRef, dueDate: dueRef, notes: notesRef }[firstInvalid].current
      target?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      target?.focus({ preventScroll: true })
      return
    }

    setSaving(true)
    setMessage(undefined)
    try {
      const closing = form.status === CorrectiveActionStatusChoice.Closed && saved.status !== CorrectiveActionStatusChoice.Closed

      // Only the columns that changed.
      const changes: CorrectiveActionChanges = {}
      if (form.ownerEmail !== saved.ownerEmail) changes.ownerEmail = form.ownerEmail
      if (form.actionType !== saved.actionType && form.actionType !== undefined) changes.actionType = form.actionType
      if (form.dueDate !== saved.dueDate && form.dueDate) changes.dueDate = fromInputDate(form.dueDate)
      if (!closing && form.status !== saved.status && form.status !== undefined) changes.status = form.status
      const notesChanged = form.notes !== saved.notes
      if (!closing && notesChanged) changes.notes = form.notes

      if (Object.keys(changes).length > 0) await updateCorrectiveAction(action.id, changes)

      let text = 'Saved.'
      if (closing) {
        // Sets Status = Closed and Closed on = now (and the notes, if they changed).
        await closeCorrectiveAction(action.id, notesChanged ? form.notes : undefined)
        text = 'Action closed.'
        try {
          const siblings = await getCorrectiveActionsForAudit(audit.id)
          const allClosed = siblings.every((s) => s.status === CorrectiveActionStatusChoice.Closed)
          if (allClosed && audit.status !== AuditStatusChoice.Closed) {
            await updateAudit(audit.id, { status: AuditStatusChoice.Closed })
            text = 'Action closed. Every action for this audit is closed, so the audit is now Closed too.'
          }
        } catch (err) {
          setMessage({ intent: 'warning', text: `Action closed, but the audit status could not be updated: ${errorText(err)}` })
          await refreshAction()
          return
        }
      }
      await refreshAction()
      setMessage({ intent: 'success', text })
    } catch (err) {
      setMessage({ intent: 'error', text: `Could not save: ${errorText(err)}` })
    } finally {
      setSaving(false)
    }
  }

  async function reopen() {
    if (saving) return
    setSaving(true)
    setMessage(undefined)
    try {
      await updateCorrectiveAction(action.id, { status: CorrectiveActionStatusChoice.Open })
      await refreshAction()
      setMessage({ intent: 'success', text: 'Action reopened.' })
    } catch (err) {
      setMessage({ intent: 'error', text: `Could not reopen: ${errorText(err)}` })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className={styles.page}>
      <Button appearance="subtle" size="large" className={styles.backButton} onClick={backToQueue}>
        ← Back to queue
      </Button>
      <Title2>{action.name}</Title2>

      <div className={styles.headerStrip}>
        <div className={styles.headerField}>
          <Caption1>Audit</Caption1>
          <Text className={styles.headerValue}>{audit.reference || '(no reference)'}</Text>
        </div>
        <div className={styles.headerField}>
          <Caption1>Vendor</Caption1>
          <Text className={styles.headerValue}>{audit.vendorName || '-'}</Text>
        </div>
        <div className={styles.headerField}>
          <Caption1>Score</Caption1>
          <Text className={styles.headerValue}>
            {audit.score === undefined ? 'No score' : `${audit.score.toLocaleString(undefined, { maximumFractionDigits: 1 })}%`}
          </Text>
        </div>
        {audit.result !== undefined && (
          <Badge
            className={styles.pushRight}
            size="extra-large"
            appearance="filled"
            color={audit.result === AuditResultChoice.Pass ? 'success' : 'danger'}
          >
            {choiceLabels.auditResult[audit.result]}
          </Badge>
        )}
      </div>

      <Subtitle1>Failed items ({failedItems.length})</Subtitle1>
      {failedItems.length === 0 ? (
        <Body1>No failed items are recorded for this audit.</Body1>
      ) : (
        <ul className={styles.list}>
          {failedItems.map(({ item, title, photos }) => (
            <li key={item.id}>
              <Card className={styles.itemCard}>
                <Text className={styles.itemTitle}>{title}</Text>
                <Text className={styles.facts}>
                  {[
                    item.defectType !== undefined ? choiceLabels.defectType[item.defectType] : 'No type',
                    item.severity !== undefined ? choiceLabels.defectSeverity[item.severity] : 'No severity',
                    `Qty ${item.defectQty ?? '-'}`,
                  ].join(' · ')}
                </Text>
                {item.comment && <Body1>{item.comment}</Body1>}
                {photos.length > 0 ? (
                  <div className={styles.thumbs}>
                    {photos.map((p, i) => (
                      <DefectPhotoThumb
                        key={p.id}
                        photoId={p.id}
                        label={`Photo ${i + 1} for ${title}`}
                        onOpen={() => setViewer({ photoId: p.id, title: `${title} - photo ${i + 1}` })}
                      />
                    ))}
                  </div>
                ) : (
                  <Caption1>No photos</Caption1>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}

      <Subtitle1>Corrective action</Subtitle1>
      {readOnly && (
        <MessageBar intent="info">
          <MessageBarBody>
            <MessageBarTitle>Closed</MessageBarTitle>
            Closed on {action.closedOn?.toLocaleDateString() ?? '-'}. Reopen it to make changes.
          </MessageBarBody>
        </MessageBar>
      )}

      <Card className={styles.form}>
        <Field
          label="Owner"
          size="large"
          validationState={showError('ownerEmail') ? 'error' : 'none'}
          validationMessage={showError('ownerEmail')}
        >
          <OwnerPicker
            key={saved.ownerEmail /* reset the search box after a save */}
            inputRef={ownerRef}
            value={form.ownerEmail}
            onChange={(email) => set('ownerEmail', email)}
            disabled={readOnly || saving}
            invalid={!!showError('ownerEmail')}
          />
        </Field>

        <Field label="Action type" size="large">
          <Dropdown
            size="large"
            className={styles.bigControl}
            disabled={readOnly || saving}
            placeholder="Choose an action type"
            value={form.actionType !== undefined ? choiceLabels.actionType[form.actionType] : ''}
            selectedOptions={form.actionType !== undefined ? [String(form.actionType)] : []}
            onOptionSelect={(_, d) => set('actionType', Number(d.optionValue) as ActionTypeChoice)}
          >
            {ACTION_TYPE_OPTIONS.map((o) => (
              <Option key={o.value} value={String(o.value)}>
                {o.label}
              </Option>
            ))}
          </Dropdown>
        </Field>

        <Field
          label="Due date"
          size="large"
          validationState={showError('dueDate') ? 'error' : 'none'}
          validationMessage={showError('dueDate')}
        >
          <Input
            ref={dueRef}
            type="date"
            size="large"
            className={styles.bigControl}
            disabled={readOnly || saving}
            value={form.dueDate}
            onChange={(_, d) => set('dueDate', d.value)}
          />
        </Field>

        <Field label="Status" size="large">
          {readOnly ? (
            <Badge size="extra-large" appearance="filled" color="success">
              Closed
            </Badge>
          ) : (
            <ChoiceButtons
              label="Status"
              options={STATUS_OPTIONS}
              value={form.status}
              onChange={(s) => set('status', s)}
            />
          )}
        </Field>

        <Field
          label="Notes (resolution)"
          size="large"
          hint={form.status === CorrectiveActionStatusChoice.Closed && !readOnly ? 'Required to close.' : undefined}
          validationState={showError('notes') ? 'error' : 'none'}
          validationMessage={showError('notes')}
        >
          <Textarea
            ref={notesRef}
            size="large"
            rows={4}
            resize="vertical"
            disabled={readOnly || saving}
            value={form.notes}
            onChange={(_, d) => set('notes', d.value)}
          />
        </Field>
      </Card>

      {message && (
        <MessageBar intent={message.intent}>
          <MessageBarBody>{message.text}</MessageBarBody>
        </MessageBar>
      )}

      <div className={styles.footer}>
        {readOnly ? (
          <Button size="large" className={styles.footerButton} disabled={saving} onClick={reopen}>
            {saving ? 'Reopening...' : 'Reopen'}
          </Button>
        ) : (
          <Button
            size="large"
            appearance="primary"
            className={styles.footerButton}
            disabled={saving || !dirty}
            onClick={save}
          >
            {saving ? 'Saving...' : dirty ? 'Save' : 'No changes'}
          </Button>
        )}
      </div>

      {viewer && <PhotoViewer photoId={viewer.photoId} title={viewer.title} onClose={() => setViewer(undefined)} />}

      <Dialog open={leaveOpen} onOpenChange={(_, d) => !d.open && setLeaveOpen(false)}>
        <DialogSurface>
          <DialogBody>
            <DialogTitle>Leave without saving?</DialogTitle>
            <DialogContent>Your changes to this corrective action will be lost.</DialogContent>
            <DialogActions>
              <Button size="large" onClick={() => setLeaveOpen(false)}>
                Stay
              </Button>
              <Button size="large" appearance="primary" onClick={() => navigate('/qa')}>
                Leave
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </div>
  )
}
