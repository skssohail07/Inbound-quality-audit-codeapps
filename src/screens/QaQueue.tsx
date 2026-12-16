import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Badge,
  Body1,
  Button,
  Caption1,
  Card,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  MessageBarTitle,
  Spinner,
  Subtitle1,
  Switch,
  Text,
  Title2,
  ToggleButton,
  makeStyles,
  mergeClasses,
  tokens,
} from '@fluentui/react-components'
import { getAuditsByIds, getFailedAuditsNeedingAction, type Audit, type FailedAuditNeedingAction } from '../data/audits'
import { createCorrectiveAction, getCorrectiveActions, type CorrectiveAction } from '../data/correctiveActions'
import { CorrectiveActionStatusChoice, DefectSeverityChoice, choiceLabels } from '../data/choices'
import { getCurrentUser } from '../data/currentUser'

const useStyles = makeStyles({
  page: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalL, maxWidth: '1000px', margin: '0 auto' },
  section: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM },
  backButton: { alignSelf: 'flex-start', minHeight: '48px' },
  list: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM, listStyle: 'none', margin: 0, padding: 0 },
  row: {
    display: 'flex',
    flexDirection: 'row', // Fluent Card defaults to a column
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: `${tokens.spacingVerticalS} ${tokens.spacingHorizontalL}`,
    padding: tokens.spacingHorizontalL,
    minHeight: '64px',
  },
  rowMain: { flex: '1 1 260px', display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXXS },
  rowTitle: { fontSize: tokens.fontSizeBase500, fontWeight: tokens.fontWeightSemibold },
  rowFacts: { fontSize: tokens.fontSizeBase300, color: tokens.colorNeutralForeground2 },
  overdue: {
    borderLeft: `8px solid ${tokens.colorPaletteRedBorder2}`,
    backgroundColor: tokens.colorPaletteRedBackground1,
  },
  actionButton: { minHeight: '48px', minWidth: '140px' },
  filters: { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: tokens.spacingHorizontalS },
  filterButton: { minHeight: '44px' },
  switch: { minHeight: '44px', marginLeft: 'auto' },
  center: { display: 'flex', justifyContent: 'center', padding: tokens.spacingVerticalXL },
})

type Load<T> = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: T }

const STATUS_FILTERS = [
  { key: 'active', label: 'Open & In progress', statuses: [CorrectiveActionStatusChoice.Open, CorrectiveActionStatusChoice.InProgress] },
  { key: 'open', label: 'Open', statuses: [CorrectiveActionStatusChoice.Open] },
  { key: 'inprogress', label: 'In progress', statuses: [CorrectiveActionStatusChoice.InProgress] },
  { key: 'closed', label: 'Closed', statuses: [CorrectiveActionStatusChoice.Closed] },
  { key: 'all', label: 'All', statuses: [] },
] as const
type StatusFilterKey = (typeof STATUS_FILTERS)[number]['key']

const severityColor = {
  [DefectSeverityChoice.Critical]: 'danger',
  [DefectSeverityChoice.Major]: 'warning',
  [DefectSeverityChoice.Minor]: 'informative',
} as const

const statusColor = {
  [CorrectiveActionStatusChoice.Open]: 'informative',
  [CorrectiveActionStatusChoice.InProgress]: 'warning',
  [CorrectiveActionStatusChoice.Closed]: 'success',
} as const

function errorText(err: unknown) {
  return err instanceof Error ? err.message : String(err)
}

function formatScore(score?: number) {
  return score === undefined ? 'No score' : `${score.toLocaleString(undefined, { maximumFractionDigits: 1 })}%`
}

function isOverdue(a: CorrectiveAction) {
  if (!a.dueDate || a.status === CorrectiveActionStatusChoice.Closed) return false
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  return a.dueDate < today
}

function ErrorWithRetry({ title, message, onRetry }: { title: string; message: string; onRetry: () => void }) {
  return (
    <MessageBar intent="error">
      <MessageBarBody>
        <MessageBarTitle>{title}</MessageBarTitle>
        {message}
      </MessageBarBody>
      <MessageBarActions>
        <Button style={{ minHeight: '44px' }} onClick={onRetry}>
          Retry
        </Button>
      </MessageBarActions>
    </MessageBar>
  )
}

export default function QaQueue() {
  const styles = useStyles()
  const navigate = useNavigate()

  const [myEmail, setMyEmail] = useState('')
  const [failed, setFailed] = useState<Load<FailedAuditNeedingAction[]>>({ status: 'loading' })
  const [failedAttempt, setFailedAttempt] = useState(0)
  const [actions, setActions] = useState<Load<{ actions: CorrectiveAction[]; audits: Map<string, Audit> }>>({ status: 'loading' })
  const [actionsAttempt, setActionsAttempt] = useState(0)
  const [statusFilter, setStatusFilter] = useState<StatusFilterKey>('active')
  const [mineOnly, setMineOnly] = useState(false)
  const [creatingFor, setCreatingFor] = useState<string>()
  const creating = useRef(false)
  const [createError, setCreateError] = useState<string>()

  useEffect(() => {
    getCurrentUser()
      .then((u) => setMyEmail(u.mail))
      .catch((err: unknown) => console.error(err))
  }, [])

  // Section 1: failed audits without an action.
  useEffect(() => {
    let cancelled = false
    getFailedAuditsNeedingAction()
      .then((data) => !cancelled && setFailed({ status: 'ready', data }))
      .catch((err: unknown) => !cancelled && setFailed({ status: 'error', message: errorText(err) }))
    return () => {
      cancelled = true
    }
  }, [failedAttempt])

  // Section 2: corrective actions for the chosen status filter, plus their audits.
  useEffect(() => {
    let cancelled = false
    const statuses = STATUS_FILTERS.find((f) => f.key === statusFilter)?.statuses ?? []
    ;(async () => {
      try {
        const list = await getCorrectiveActions(statuses)
        const audits = await getAuditsByIds(list.flatMap((a) => (a.auditId ? [a.auditId] : [])))
        if (!cancelled) setActions({ status: 'ready', data: { actions: list, audits } })
      } catch (err) {
        if (!cancelled) setActions({ status: 'error', message: errorText(err) })
      }
    })()
    return () => {
      cancelled = true
    }
  }, [statusFilter, actionsAttempt])

  const retryFailed = () => {
    setFailed({ status: 'loading' })
    setFailedAttempt((n) => n + 1)
  }
  const retryActions = () => {
    setActions({ status: 'loading' })
    setActionsAttempt((n) => n + 1)
  }
  const chooseFilter = (key: StatusFilterKey) => {
    if (key === statusFilter) return
    setActions({ status: 'loading' })
    setStatusFilter(key)
  }

  async function createAction(audit: Audit) {
    if (creating.current) return // a second tap before re-render must not create a second action
    creating.current = true
    setCreatingFor(audit.id)
    setCreateError(undefined)
    try {
      const id = await createCorrectiveAction(audit)
      navigate(`/qa/action/${id}`)
    } catch (err) {
      setCreateError(`Could not create an action for ${audit.reference}: ${errorText(err)}`)
      setCreatingFor(undefined)
      creating.current = false
    }
  }

  const visibleActions =
    actions.status === 'ready'
      ? actions.data.actions.filter((a) => !mineOnly || a.ownerEmail.toLowerCase() === myEmail.toLowerCase())
      : []

  return (
    <div className={styles.page}>
      <Button appearance="subtle" size="large" className={styles.backButton} onClick={() => navigate('/')}>
        ← Home
      </Button>
      <Title2>QA review queue</Title2>

      {/* ---- Section 1 ---- */}
      <section className={styles.section}>
        <Subtitle1>Failed audits waiting for an action</Subtitle1>
        {createError && (
          <MessageBar intent="error">
            <MessageBarBody>{createError}</MessageBarBody>
          </MessageBar>
        )}
        {failed.status === 'loading' && (
          <div className={styles.center}>
            <Spinner label="Loading failed audits..." />
          </div>
        )}
        {failed.status === 'error' && (
          <ErrorWithRetry title="Could not load failed audits" message={failed.message} onRetry={retryFailed} />
        )}
        {failed.status === 'ready' && failed.data.length === 0 && (
          <Card>
            <Body1>No failed audits are waiting for an action.</Body1>
          </Card>
        )}
        {failed.status === 'ready' && failed.data.length > 0 && (
          <ul className={styles.list}>
            {failed.data.map(({ audit, worstSeverity }) => (
              <li key={audit.id}>
                <Card className={styles.row}>
                  <div className={styles.rowMain}>
                    <Text className={styles.rowTitle}>{audit.shipmentRef || audit.reference}</Text>
                    <Text className={styles.rowFacts}>
                      {audit.vendorName} · Score {formatScore(audit.score)} · Audit date{' '}
                      {audit.auditDate?.toLocaleDateString() ?? '-'}
                    </Text>
                  </div>
                  {worstSeverity !== undefined && (
                    <Badge size="extra-large" appearance="filled" color={severityColor[worstSeverity]}>
                      {choiceLabels.defectSeverity[worstSeverity]}
                    </Badge>
                  )}
                  <Button
                    appearance="primary"
                    size="large"
                    className={styles.actionButton}
                    disabled={!!creatingFor}
                    onClick={() => createAction(audit)}
                  >
                    {creatingFor === audit.id ? 'Creating...' : 'Create action'}
                  </Button>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* ---- Section 2 ---- */}
      <section className={styles.section}>
        <Subtitle1>Corrective actions</Subtitle1>
        <div className={styles.filters} role="group" aria-label="Filter by status">
          {STATUS_FILTERS.map((f) => (
            <ToggleButton
              key={f.key}
              size="large"
              className={styles.filterButton}
              checked={statusFilter === f.key}
              appearance={statusFilter === f.key ? 'primary' : 'secondary'}
              onClick={() => chooseFilter(f.key)}
            >
              {f.label}
            </ToggleButton>
          ))}
          <Switch
            className={styles.switch}
            label="Assigned to me"
            checked={mineOnly}
            disabled={!myEmail}
            onChange={(_, d) => setMineOnly(d.checked)}
          />
        </div>

        {actions.status === 'loading' && (
          <div className={styles.center}>
            <Spinner label="Loading corrective actions..." />
          </div>
        )}
        {actions.status === 'error' && (
          <ErrorWithRetry title="Could not load corrective actions" message={actions.message} onRetry={retryActions} />
        )}
        {actions.status === 'ready' && visibleActions.length === 0 && (
          <Card>
            <Body1>{mineOnly ? 'No corrective actions assigned to you for this filter.' : 'No corrective actions for this filter.'}</Body1>
          </Card>
        )}
        {actions.status === 'ready' && visibleActions.length > 0 && (
          <ul className={styles.list}>
            {visibleActions.map((a) => {
              const audit = a.auditId ? actions.data.audits.get(a.auditId) : undefined
              const overdue = isOverdue(a)
              return (
                <li key={a.id}>
                  <Card
                    className={mergeClasses(styles.row, overdue && styles.overdue)}
                    onClick={() => navigate(`/qa/action/${a.id}`)}
                  >
                    <div className={styles.rowMain}>
                      <Text className={styles.rowTitle}>{audit?.reference ?? a.name}</Text>
                      <Text className={styles.rowFacts}>
                        {audit?.vendorName ?? '-'} ·{' '}
                        {a.actionType !== undefined ? choiceLabels.actionType[a.actionType] : 'No action type'} ·{' '}
                        {a.ownerEmail || 'No owner'}
                      </Text>
                      <Caption1>
                        Due {a.dueDate?.toLocaleDateString() ?? '-'}
                        {overdue ? ' · OVERDUE' : ''}
                      </Caption1>
                    </div>
                    {overdue && (
                      <Badge size="large" appearance="filled" color="danger">
                        Overdue
                      </Badge>
                    )}
                    {a.status !== undefined && (
                      <Badge size="extra-large" appearance="filled" color={statusColor[a.status]}>
                        {choiceLabels.correctiveActionStatus[a.status]}
                      </Badge>
                    )}
                  </Card>
                </li>
              )
            })}
          </ul>
        )}
      </section>
    </div>
  )
}
