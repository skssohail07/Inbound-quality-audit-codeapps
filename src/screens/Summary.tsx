import { useEffect, useRef, useState } from 'react'
import { Navigate, useNavigate, useParams } from 'react-router-dom'
import {
  Body1,
  Button,
  Caption1,
  Card,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  MessageBarTitle,
  ProgressBar,
  Spinner,
  Subtitle1,
  Text,
  Title2,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components'
import { getAudit, type Audit } from '../data/audits'
import { getAuditItems, type AuditItem } from '../data/auditItems'
import { getActiveChecklistItems, type ChecklistItem } from '../data/checklist'
import {
  AuditItemResultChoice,
  AuditResultChoice,
  AuditStatusChoice,
  DefectSeverityChoice,
  choiceLabels,
} from '../data/choices'
import {
  createSubmitLedger,
  saveAndSubmitAudit,
  type SubmitFailure,
  type SubmitItem,
  type SubmitProgress,
} from '../data/submitAudit'
import { calculateResult, calculateScore } from '../logic/scoring'
import { draftReadiness } from '../logic/defects'
import { useAuditDraft } from '../context/AuditDraftContext'
import PhotoThumb from '../components/PhotoThumb'
import LeaveGuard from '../components/LeaveGuard'

const useStyles = makeStyles({
  page: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalL, maxWidth: '960px', margin: '0 auto' },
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
  scoreValue: { fontSize: tokens.fontSizeHero800, fontWeight: tokens.fontWeightBold, lineHeight: tokens.lineHeightHero800 },
  pushRight: { marginLeft: 'auto' },
  resultBadge: {
    padding: `${tokens.spacingVerticalM} ${tokens.spacingHorizontalXXL}`,
    borderRadius: tokens.borderRadiusXLarge,
    fontSize: tokens.fontSizeHero800,
    fontWeight: tokens.fontWeightBold,
    color: tokens.colorNeutralForegroundOnBrand,
  },
  pass: { backgroundColor: tokens.colorPaletteGreenBackground3 },
  fail: { backgroundColor: tokens.colorPaletteRedBackground3 },
  counts: { display: 'flex', flexWrap: 'wrap', gap: tokens.spacingHorizontalM },
  countCard: { flex: '1 1 160px', padding: tokens.spacingHorizontalL, alignItems: 'center', textAlign: 'center' },
  countValue: { fontSize: tokens.fontSizeHero700, fontWeight: tokens.fontWeightBold },
  list: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM, listStyle: 'none', margin: 0, padding: 0 },
  failedCard: { padding: tokens.spacingHorizontalL, gap: tokens.spacingVerticalS },
  failedTitle: { fontSize: tokens.fontSizeBase500, fontWeight: tokens.fontWeightSemibold },
  facts: { fontSize: tokens.fontSizeBase400 },
  thumbs: { display: 'flex', flexWrap: 'wrap', gap: tokens.spacingHorizontalM },
  progress: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalS },
  progressText: { fontSize: tokens.fontSizeBase400, fontWeight: tokens.fontWeightSemibold },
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
  doneCard: { padding: tokens.spacingHorizontalXXL, alignItems: 'center', textAlign: 'center', gap: tokens.spacingVerticalL },
  center: { display: 'flex', justifyContent: 'center', padding: tokens.spacingVerticalXXL },
})

type LoadState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; audit: Audit; checklist: ChecklistItem[]; savedItems: AuditItem[] }

type SubmitState =
  | { status: 'idle' }
  | { status: 'saving'; progress: SubmitProgress }
  | { status: 'failed'; failures: SubmitFailure[] }
  | { status: 'done'; score: number | null; result: AuditResultChoice }

const SEVERITIES = [DefectSeverityChoice.Critical, DefectSeverityChoice.Major, DefectSeverityChoice.Minor] as const

function errorText(err: unknown) {
  return err instanceof Error ? err.message : String(err)
}

function formatScore(score: number | null | undefined) {
  if (score === null || score === undefined) return 'No score'
  return `${score.toLocaleString(undefined, { maximumFractionDigits: 1 })}%`
}

function progressText(p: SubmitProgress) {
  switch (p.phase) {
    case 'checking':
      return 'Checking what is already saved...'
    case 'items':
      return `Saving items ${p.done} of ${p.total}`
    case 'photos':
      return `Uploading photo ${Math.min(p.done + 1, p.total)} of ${p.total}`
    case 'finishing':
      return 'Submitting audit...'
  }
}

function progressValue(p: SubmitProgress) {
  return p.phase === 'items' || p.phase === 'photos' ? (p.total ? p.done / p.total : 1) : undefined
}

// One failed item as shown in both the draft and the read-only view.
interface FailedRow {
  key: string
  title: string
  defectType?: string
  severity?: string
  quantity?: number
  description?: string
  photos?: readonly { id: string; file: File }[]
}

export default function Summary() {
  const styles = useStyles()
  const navigate = useNavigate()
  const { auditId = '' } = useParams()
  const { answers, photos, clearDraft } = useAuditDraft(auditId)

  const [load, setLoad] = useState<LoadState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)
  const [submit, setSubmit] = useState<SubmitState>({ status: 'idle' })
  const submitting = useRef(false) // blocks double taps even before React re-renders
  const ledger = useRef(createSubmitLedger()) // what earlier attempts already saved

  useEffect(() => {
    let cancelled = false
    async function run() {
      try {
        const [audit, checklist] = await Promise.all([getAudit(auditId), getActiveChecklistItems()])
        const savedItems = audit.status === AuditStatusChoice.Draft ? [] : await getAuditItems(auditId)
        if (!cancelled) setLoad({ status: 'ready', audit, checklist, savedItems })
      } catch (err) {
        if (!cancelled) setLoad({ status: 'error', message: errorText(err) })
      }
    }
    run()
    return () => {
      cancelled = true
    }
  }, [auditId, attempt])

  // ---- Done (checked first: clearDraft() has emptied the answers by now) ----
  if (submit.status === 'done')
    return (
      <div className={styles.page}>
        <Card className={styles.doneCard}>
          <Title2>Audit submitted</Title2>
          <Text className={styles.scoreValue}>{formatScore(submit.score)}</Text>
          <div className={mergeClasses(styles.resultBadge, submit.result === AuditResultChoice.Pass ? styles.pass : styles.fail)}>
            {choiceLabels.auditResult[submit.result]}
          </div>
          <Body1>
            {submit.result === AuditResultChoice.Fail
              ? // Restore "QA has been notified and will follow up on this shipment." once the Power Automate flow exists.
                'Audit submitted. A QA follow-up will be created for failed audits.'
              : 'Thanks - the shipment passed inspection.'}
          </Body1>
          <Button appearance="primary" size="large" className={styles.footerButton} onClick={() => navigate('/')}>
            Back to Home
          </Button>
        </Card>
      </div>
    )

  if (load.status === 'loading')
    return (
      <div className={styles.center}>
        <Spinner size="large" label="Loading summary..." />
      </div>
    )

  if (load.status === 'error')
    return (
      <div className={styles.page}>
        <MessageBar intent="error">
          <MessageBarBody>
            <MessageBarTitle>Could not load the summary</MessageBarTitle>
            {load.message}
          </MessageBarBody>
          <MessageBarActions>
            <Button
              onClick={() => {
                setLoad({ status: 'loading' })
                setAttempt((n) => n + 1)
              }}
            >
              Retry
            </Button>
          </MessageBarActions>
        </MessageBar>
        <Button size="large" className={styles.footerButton} onClick={() => navigate('/')}>
          Back to Home
        </Button>
      </div>
    )

  const { audit, checklist, savedItems } = load
  const isDraft = audit.status === AuditStatusChoice.Draft
  const textByChecklistItem = new Map(checklist.map((c, i) => [c.id, `${i + 1}. ${c.text}`]))

  // ---- Work out what to show: the draft (to submit) or the saved result (read-only) ----
  let score: number | null | undefined
  let result: AuditResultChoice | undefined
  let failedRows: FailedRow[]
  let severityCounts: Record<DefectSeverityChoice, number>
  const countBySeverity = (list: readonly (DefectSeverityChoice | undefined)[]) =>
    Object.fromEntries(SEVERITIES.map((s) => [s, list.filter((x) => x === s).length])) as Record<DefectSeverityChoice, number>

  let readiness = { remaining: 0, incompleteDefects: 0, ready: false }
  let submitItems: SubmitItem[] = []

  if (isDraft) {
    const answered = checklist.filter((c) => answers[c.id])
    // Nothing to summarise: send the auditor back to the checklist.
    if (answered.length === 0) return <Navigate to={`/audit/${auditId}/checklist`} replace />

    readiness = draftReadiness(
      checklist.map((c) => c.id),
      answers,
      photos,
      audit.sampleSize,
    )
    const failed = answered.filter((c) => answers[c.id].result === AuditItemResultChoice.Fail)
    score = calculateScore(answered.map((c) => answers[c.id].result))
    result = calculateResult(
      score,
      failed.map((c) => ({ severity: answers[c.id].defect?.severity })),
    )
    severityCounts = countBySeverity(failed.map((c) => answers[c.id].defect?.severity))
    failedRows = failed.map((c) => {
      const d = answers[c.id].defect ?? {}
      return {
        key: c.id,
        title: textByChecklistItem.get(c.id) ?? c.text,
        defectType: d.defectType !== undefined ? choiceLabels.defectType[d.defectType] : undefined,
        severity: d.severity !== undefined ? choiceLabels.defectSeverity[d.severity] : undefined,
        quantity: d.quantity,
        description: d.description,
        photos: photos[c.id] ?? [],
      }
    })
    submitItems = answered.map((c) => ({
      checklistItemId: c.id,
      sortOrder: c.sortOrder,
      label: textByChecklistItem.get(c.id) ?? c.text,
      result: answers[c.id].result,
      defect: answers[c.id].defect,
      photos: photos[c.id] ?? [],
    }))
  } else {
    score = audit.score
    result = audit.result
    const failed = savedItems.filter((s) => s.result === AuditItemResultChoice.Fail)
    severityCounts = countBySeverity(failed.map((s) => s.severity))
    failedRows = failed.map((s) => ({
      key: s.id,
      title: (s.checklistItemId && textByChecklistItem.get(s.checklistItemId)) || '(checklist item no longer active)',
      defectType: s.defectType !== undefined ? choiceLabels.defectType[s.defectType] : undefined,
      severity: s.severity !== undefined ? choiceLabels.defectSeverity[s.severity] : undefined,
      quantity: s.defectQty,
      description: s.comment,
    }))
  }

  async function doSubmit() {
    if (submitting.current || result === undefined) return
    submitting.current = true
    setSubmit({ status: 'saving', progress: { phase: 'checking' } })
    try {
      const outcome = await saveAndSubmitAudit(
        { audit, items: submitItems, score: score ?? null, result },
        ledger.current,
        (progress) => setSubmit({ status: 'saving', progress }),
      )
      if (outcome.ok) {
        setSubmit({ status: 'done', score: score ?? null, result })
        clearDraft() // answers + photos for this audit are now in Dataverse
      } else {
        setSubmit({ status: 'failed', failures: outcome.failures })
      }
    } catch (err) {
      setSubmit({ status: 'failed', failures: [{ what: 'Submit', message: errorText(err) }] })
    } finally {
      submitting.current = false
    }
  }

  const saving = submit.status === 'saving'

  return (
    <div className={styles.page}>
      <Title2>{isDraft ? 'Review and submit' : 'Audit result'}</Title2>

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
          <Text className={styles.scoreValue}>{formatScore(score)}</Text>
        </div>
        {result !== undefined && (
          <div
            className={mergeClasses(
              styles.resultBadge,
              styles.pushRight,
              result === AuditResultChoice.Pass ? styles.pass : styles.fail,
            )}
            role="status"
            aria-label={`Result: ${choiceLabels.auditResult[result]}`}
          >
            {choiceLabels.auditResult[result]}
          </div>
        )}
      </div>

      {!isDraft && (
        <MessageBar intent="info">
          <MessageBarBody>
            <MessageBarTitle>
              This audit is {audit.status !== undefined ? choiceLabels.auditStatus[audit.status] : 'not a draft'}
            </MessageBarTitle>
            Showing the saved result. It can no longer be changed here.
          </MessageBarBody>
        </MessageBar>
      )}

      {isDraft && !readiness.ready && (
        <MessageBar intent="warning">
          <MessageBarBody>
            <MessageBarTitle>Not ready to submit</MessageBarTitle>
            {readiness.remaining > 0 && `${readiness.remaining} item(s) still need an answer. `}
            {readiness.incompleteDefects > 0 && `${readiness.incompleteDefects} defect(s) are incomplete. `}
            Go back to the checklist to finish.
          </MessageBarBody>
        </MessageBar>
      )}

      <div className={styles.counts}>
        {SEVERITIES.map((s) => (
          <Card key={s} className={styles.countCard}>
            <Text className={styles.countValue}>{severityCounts[s]}</Text>
            <Caption1>{choiceLabels.defectSeverity[s]}</Caption1>
          </Card>
        ))}
      </div>

      <Subtitle1>Failed items ({failedRows.length})</Subtitle1>
      {failedRows.length === 0 ? (
        <Body1>No failed items.</Body1>
      ) : (
        <ul className={styles.list}>
          {failedRows.map((row) => (
            <li key={row.key}>
              <Card className={styles.failedCard}>
                <Text className={styles.failedTitle}>{row.title}</Text>
                <Text className={styles.facts}>
                  {[row.defectType ?? 'No type', row.severity ?? 'No severity', `Qty ${row.quantity ?? '-'}`].join(' · ')}
                </Text>
                {row.description && <Body1>{row.description}</Body1>}
                {row.photos && row.photos.length > 0 && (
                  <div className={styles.thumbs}>
                    {row.photos.map((p, i) => (
                      <PhotoThumb key={p.id} file={p.file} label={`Photo ${i + 1} for ${row.title}`} />
                    ))}
                  </div>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}

      {saving && (
        <div className={styles.progress} aria-live="polite">
          <Text className={styles.progressText}>{progressText(submit.progress)}</Text>
          <ProgressBar thickness="large" value={progressValue(submit.progress)} />
        </div>
      )}

      {submit.status === 'failed' && (
        <MessageBar intent="error">
          <MessageBarBody>
            <MessageBarTitle>Not submitted - the audit is still a Draft</MessageBarTitle>
            Nothing was lost. These could not be saved:
            <ul>
              {submit.failures.map((f, i) => (
                <li key={i}>
                  <strong>{f.what}:</strong> {f.message}
                </li>
              ))}
            </ul>
            Retry saves only what is missing.
          </MessageBarBody>
          <MessageBarActions>
            <Button size="large" appearance="primary" onClick={doSubmit}>
              Retry
            </Button>
          </MessageBarActions>
        </MessageBar>
      )}

      <div className={styles.footer}>
        {isDraft ? (
          <>
            <Button
              size="large"
              className={styles.footerButton}
              disabled={saving}
              onClick={() => navigate(`/audit/${auditId}/checklist`)}
            >
              Back to checklist
            </Button>
            <Button
              size="large"
              appearance="primary"
              className={styles.footerButton}
              disabled={saving || !readiness.ready}
              onClick={doSubmit}
            >
              {saving ? 'Submitting...' : 'Submit audit'}
            </Button>
          </>
        ) : (
          <Button size="large" appearance="primary" className={styles.footerButton} onClick={() => navigate('/')}>
            Back to Home
          </Button>
        )}
      </div>

      {/* Leaving mid-save would leave a half-saved Draft. */}
      <LeaveGuard
        when={saving}
        title="Submit still in progress"
        message="The audit is still being saved. If you leave now it stays a Draft and you will need to submit again."
      />
    </div>
  )
}
