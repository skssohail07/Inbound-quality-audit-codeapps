import { useEffect, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  Badge,
  Body1,
  Button,
  Caption1,
  Card,
  CardHeader,
  MessageBar,
  MessageBarActions,
  MessageBarBody,
  MessageBarTitle,
  Spinner,
  Subtitle1,
  Title2,
  makeStyles,
  tokens,
} from '@fluentui/react-components'
import { isQaLead } from '../config'
import { getCurrentUser } from '../data/currentUser'
import { getMyRecentAudits, type AuditRow, type AuditStatus } from '../data/audits'

const useStyles = makeStyles({
  page: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalL, maxWidth: '900px', margin: '0 auto' },
  startButton: { minHeight: '72px', fontSize: tokens.fontSizeBase500 },
  qaButton: { minHeight: '56px' },
  list: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM },
  card: { minHeight: '64px', width: '100%' },
  center: { display: 'flex', justifyContent: 'center', padding: tokens.spacingVerticalXXL },
})

const badgeColor: Record<AuditStatus, 'success' | 'danger' | 'informative'> = {
  Pass: 'success',
  Fail: 'danger',
  Draft: 'informative', // grey
}

type State =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; audits: AuditRow[] }

export default function Home() {
  const styles = useStyles()
  const navigate = useNavigate()
  const location = useLocation()
  // A short message from another screen, e.g. the QA access check.
  const [notice, setNotice] = useState<string | undefined>(() => (location.state as { notice?: string } | null)?.notice)
  const [state, setState] = useState<State>({ status: 'loading' })
  const [qa, setQa] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const user = await getCurrentUser()
        // The role check must not depend on the audit query, so a data error
        // doesn't hide the QA button.
        if (!cancelled) setQa(isQaLead(user.mail))
        try {
          const audits = await getMyRecentAudits(user.mail)
          if (!cancelled) setState({ status: 'ready', audits })
        } catch (err) {
          if (!cancelled) setState({ status: 'error', message: errorText(err) })
        }
      } catch (err) {
        if (!cancelled) setState({ status: 'error', message: errorText(err) })
      }
    })()
    return () => {
      cancelled = true
    }
  }, [attempt])

  const retry = () => {
    setState({ status: 'loading' })
    setAttempt((n) => n + 1)
  }

  // Draft -> checklist (editable). Submitted (Pass/Fail) -> read-only summary.
  const openAudit = (a: AuditRow) =>
    navigate(a.status === 'Draft' ? `/audit/${a.id}/checklist` : `/audit/${a.id}/summary`)

  return (
    <div className={styles.page}>
      {notice && (
        <MessageBar intent="warning">
          <MessageBarBody>{notice}</MessageBarBody>
          <MessageBarActions>
            <Button
              style={{ minHeight: '44px' }}
              onClick={() => {
                setNotice(undefined)
                navigate('.', { replace: true, state: null }) // so a refresh doesn't show it again
              }}
            >
              Dismiss
            </Button>
          </MessageBarActions>
        </MessageBar>
      )}

      <Button appearance="primary" size="large" className={styles.startButton} onClick={() => navigate('/scan')}>
        Start new audit
      </Button>

      {qa && (
        <Button size="large" className={styles.qaButton} onClick={() => navigate('/qa')}>
          QA review queue
        </Button>
      )}

      <Title2>My audits – last 7 days</Title2>

      {state.status === 'loading' && (
        <div className={styles.center}>
          <Spinner size="large" label="Loading your audits..." />
        </div>
      )}

      {state.status === 'error' && (
        <MessageBar intent="error">
          <MessageBarBody>
            <MessageBarTitle>Could not load your audits</MessageBarTitle>
            {state.message}
          </MessageBarBody>
          <Button onClick={retry} style={{ minHeight: '44px' }}>
            Try again
          </Button>
        </MessageBar>
      )}

      {state.status === 'ready' && state.audits.length === 0 && (
        <Card>
          <Body1>No audits in the last 7 days. Tap "Start new audit" to begin.</Body1>
        </Card>
      )}

      {state.status === 'ready' && state.audits.length > 0 && (
        <div className={styles.list}>
          {state.audits.map((a) => (
            <Card key={a.id} className={styles.card} onClick={() => openAudit(a)}>
              <CardHeader
                header={<Subtitle1>{a.shipmentRef}</Subtitle1>}
                description={
                  <Caption1>
                    {a.vendorName} · {a.date.toLocaleDateString()}
                  </Caption1>
                }
                action={
                  <Badge size="extra-large" appearance="filled" color={badgeColor[a.status]}>
                    {a.status}
                  </Badge>
                }
              />
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err)
}
