import { useEffect, useState } from 'react'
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
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  MessageBarTitle,
  ProgressBar,
  Spinner,
  Text,
  makeStyles,
  tokens,
} from '@fluentui/react-components'
import { getAudit, type Audit } from '../data/audits'
import { getAuditItems, type AuditItem } from '../data/auditItems'
import { getActiveChecklistItems, type ChecklistItem } from '../data/checklist'
import { AuditItemResultChoice, AuditStatusChoice, choiceLabels } from '../data/choices'
import { useAuditDraft } from '../context/AuditDraftContext'
import ResultToggle from '../components/ResultToggle'
import DefectPanel from '../components/DefectPanel'

const useStyles = makeStyles({
  page: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM, maxWidth: '960px', margin: '0 auto' },
  backButton: { alignSelf: 'flex-start', minHeight: '48px' },
  headerStrip: {
    display: 'flex',
    flexWrap: 'wrap',
    gap: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalXXL}`,
    padding: tokens.spacingHorizontalL,
    backgroundColor: tokens.colorNeutralBackground3,
    borderRadius: tokens.borderRadiusLarge,
  },
  headerField: { display: 'flex', flexDirection: 'column' },
  headerValue: { fontSize: tokens.fontSizeBase500, fontWeight: tokens.fontWeightSemibold },
  // Sticks to the top of the scrolling content area (Layout's <main>).
  progress: {
    position: 'sticky',
    top: 0,
    zIndex: 1,
    display: 'flex',
    flexDirection: 'column',
    gap: tokens.spacingVerticalXS,
    padding: `${tokens.spacingVerticalM} 0`,
    backgroundColor: tokens.colorNeutralBackground1,
    borderBottom: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  progressText: { fontSize: tokens.fontSizeBase400, fontWeight: tokens.fontWeightSemibold },
  list: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM, listStyle: 'none', margin: 0, padding: 0 },
  item: {
    display: 'flex',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: tokens.spacingHorizontalL,
    padding: tokens.spacingHorizontalL,
  },
  itemText: { flex: '1 1 280px', fontSize: tokens.fontSizeBase500, lineHeight: tokens.lineHeightBase500 },
  // Sticks to the bottom so the submit button is always under the thumb.
  footer: {
    position: 'sticky',
    bottom: 0,
    padding: `${tokens.spacingVerticalM} 0`,
    backgroundColor: tokens.colorNeutralBackground1,
    borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  submit: { width: '100%', minHeight: '56px', fontSize: tokens.fontSizeBase500 },
  center: { display: 'flex', justifyContent: 'center', padding: tokens.spacingVerticalXXL },
})

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; audit: Audit; items: ChecklistItem[]; savedItems: AuditItem[] }

function errorText(err: unknown) {
  return err instanceof Error ? err.message : String(err)
}

const savedBadge = {
  [AuditItemResultChoice.Pass]: 'success',
  [AuditItemResultChoice.Fail]: 'danger',
  [AuditItemResultChoice.NotApplicable]: 'informative',
} as const

export default function Checklist() {
  const styles = useStyles()
  const navigate = useNavigate()
  const { auditId = '' } = useParams()
  const { answers, setResult } = useAuditDraft(auditId)

  const [state, setState] = useState<LoadState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [defectItemId, setDefectItemId] = useState<string>()
  const [leaveTo, setLeaveTo] = useState<string>() // set = "unsaved answers" dialog is open

  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const [audit, items] = await Promise.all([getAudit(auditId), getActiveChecklistItems()])
        // A submitted/closed audit is shown read-only with what was saved.
        const savedItems = audit.status === AuditStatusChoice.Draft ? [] : await getAuditItems(auditId)
        if (!cancelled) setState({ status: 'ready', audit, items, savedItems })
      } catch (err) {
        if (!cancelled) setState({ status: 'error', message: errorText(err) })
      }
    }
    load()
    return () => {
      cancelled = true
    }
  }, [auditId, attempt])

  const editable = state.status === 'ready' && state.audit.status === AuditStatusChoice.Draft
  const items = state.status === 'ready' ? state.items : []
  const answered = items.filter((i) => answers[i.id]).length
  const remaining = items.length - answered
  const hasUnsaved = editable && answered > 0

  // Warn on refresh / closing the tab / leaving the site while answers aren't submitted.
  useEffect(() => {
    if (!hasUnsaved) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = '' // older browsers need this to show the prompt
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [hasUnsaved])

  const goHome = () => (hasUnsaved ? setLeaveTo('/') : navigate('/'))

  const answer = (item: ChecklistItem, result: AuditItemResultChoice) => {
    setResult(item.id, result)
    if (result === AuditItemResultChoice.Fail) setDefectItemId(item.id)
  }

  const backButton = (
    <Button appearance="subtle" size="large" className={styles.backButton} onClick={goHome}>
      ← Back to Home
    </Button>
  )

  if (state.status === 'loading')
    return (
      <div className={styles.center}>
        <Spinner size="large" label="Loading checklist..." />
      </div>
    )

  if (state.status === 'error')
    return (
      <div className={styles.page}>
        {backButton}
        <MessageBar intent="error">
          <MessageBarBody>
            <MessageBarTitle>Could not load the checklist</MessageBarTitle>
            {state.message}
          </MessageBarBody>
          <MessageBarActions>
            <Button
              onClick={() => {
                setState({ status: 'loading' })
                setAttempt((n) => n + 1)
              }}
            >
              Retry
            </Button>
          </MessageBarActions>
        </MessageBar>
      </div>
    )

  const { audit, savedItems } = state
  const savedByChecklistItem = new Map(savedItems.map((s) => [s.checklistItemId, s]))
  const defectItem = items.find((i) => i.id === defectItemId)

  return (
    <div className={styles.page}>
      {backButton}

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
          <Caption1>Sample size</Caption1>
          <Text className={styles.headerValue}>{audit.sampleSize ?? '-'}</Text>
        </div>
      </div>

      {!editable && (
        <MessageBar intent="info">
          <MessageBarBody>
            <MessageBarTitle>
              This audit is {audit.status !== undefined ? choiceLabels.auditStatus[audit.status] : 'not a draft'}
            </MessageBarTitle>
            It can no longer be edited. Showing the saved results.
          </MessageBarBody>
        </MessageBar>
      )}

      {items.length === 0 ? (
        <MessageBar intent="warning">
          <MessageBarBody>
            <MessageBarTitle>No checklist items</MessageBarTitle>
            There are no active checklist items. Ask a QA lead to set up the checklist template.
          </MessageBarBody>
        </MessageBar>
      ) : (
        <>
          {editable && (
            <div className={styles.progress} aria-live="polite">
              <Text className={styles.progressText}>
                {answered} of {items.length} answered
              </Text>
              <ProgressBar thickness="large" value={answered / items.length} />
            </div>
          )}

          {/* No section column exists on the checklist template, so this is one list in sort order. */}
          <ol className={styles.list}>
            {items.map((item, index) => {
              const saved = savedByChecklistItem.get(item.id)
              return (
                <li key={item.id}>
                  <Card className={styles.item}>
                    <Body1 className={styles.itemText}>
                      {index + 1}. {item.text}
                    </Body1>
                    {editable ? (
                      <ResultToggle
                        itemLabel={item.text}
                        value={answers[item.id]?.result}
                        onChange={(result) => answer(item, result)}
                      />
                    ) : saved?.result !== undefined ? (
                      <Badge size="extra-large" appearance="filled" color={savedBadge[saved.result]}>
                        {choiceLabels.auditItemResult[saved.result]}
                      </Badge>
                    ) : (
                      <Badge size="extra-large" appearance="outline" color="subtle">
                        Not recorded
                      </Badge>
                    )}
                  </Card>
                </li>
              )
            })}
          </ol>

          {editable && (
            <div className={styles.footer}>
              <Button
                appearance="primary"
                size="large"
                className={styles.submit}
                disabled={remaining > 0}
                onClick={() => navigate(`/audit/${auditId}/summary`)}
              >
                {remaining > 0 ? `Answer ${remaining} more to review` : 'Review and submit'}
              </Button>
            </div>
          )}
        </>
      )}

      <DefectPanel open={!!defectItem} itemText={defectItem?.text ?? ''} onClose={() => setDefectItemId(undefined)} />

      <Dialog open={leaveTo !== undefined} onOpenChange={(_, d) => !d.open && setLeaveTo(undefined)}>
        <DialogSurface>
          <DialogBody>
            <DialogTitle>Leave this checklist?</DialogTitle>
            <DialogContent>
              You have {answered} answer{answered === 1 ? '' : 's'} that {answered === 1 ? 'is' : 'are'} not submitted.
              They stay on this device until you close the app, but they are not saved to Dataverse until you submit.
            </DialogContent>
            <DialogActions>
              <Button size="large" onClick={() => setLeaveTo(undefined)}>
                Stay
              </Button>
              <Button size="large" appearance="primary" onClick={() => leaveTo && navigate(leaveTo)}>
                Leave
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </div>
  )
}
