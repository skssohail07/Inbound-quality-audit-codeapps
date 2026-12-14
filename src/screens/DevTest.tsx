// TEMPORARY dev-only page for testing the data layer against sk-dev. Delete after testing
// (this file plus the /dev route in App.tsx).
import { useState } from 'react'
import { Button, Card, Subtitle2, Text, Title3, makeStyles, tokens } from '@fluentui/react-components'
import { getVendors, type Vendor } from '../data/vendors'
import { getActiveChecklistItems } from '../data/checklist'
import { createDraftAudit, getAudit } from '../data/audits'
import { getCurrentUser } from '../data/currentUser'

const useStyles = makeStyles({
  buttons: { display: 'flex', flexWrap: 'wrap', gap: tokens.spacingHorizontalM, margin: `${tokens.spacingVerticalL} 0` },
  button: { minHeight: '48px' },
  list: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalM },
  ok: { borderLeft: `6px solid ${tokens.colorPaletteGreenBorderActive}` },
  fail: { borderLeft: `6px solid ${tokens.colorPaletteRedBorderActive}` },
  pre: { margin: 0, whiteSpace: 'pre-wrap', wordBreak: 'break-word', fontSize: tokens.fontSizeBase200, maxHeight: '320px', overflow: 'auto' },
})

interface LogEntry {
  id: number
  step: string
  ok: boolean
  ms: number
  output: string
}

// Shows everything an error carries: message, cause, any extra fields, and the stack.
function describeError(err: unknown): string {
  if (!(err instanceof Error)) return JSON.stringify(err, null, 2) ?? String(err)
  const extra: Record<string, unknown> = {}
  for (const key of Object.getOwnPropertyNames(err)) {
    if (key !== 'message' && key !== 'stack') extra[key] = (err as unknown as Record<string, unknown>)[key]
  }
  return [
    `${err.name}: ${err.message}`,
    Object.keys(extra).length ? `Details: ${JSON.stringify(extra, null, 2)}` : '',
    err.cause ? `Cause: ${describeError(err.cause)}` : '',
    err.stack ?? '',
  ]
    .filter(Boolean)
    .join('\n\n')
}

export default function DevTest() {
  const styles = useStyles()
  const [log, setLog] = useState<LogEntry[]>([])
  const [busy, setBusy] = useState(false)
  const [vendors, setVendors] = useState<Vendor[]>()
  const [auditId, setAuditId] = useState<string>()

  // Runs one step, records the result (or the full error) at the top of the log.
  async function run<T>(step: string, fn: () => Promise<T>): Promise<T | undefined> {
    setBusy(true)
    const started = performance.now()
    const add = (ok: boolean, output: string) =>
      setLog((l) => [{ id: Date.now() + Math.random(), step, ok, ms: Math.round(performance.now() - started), output }, ...l])
    try {
      const result = await fn()
      add(true, JSON.stringify(result, null, 2) ?? 'undefined')
      return result
    } catch (err) {
      console.error(step, err)
      add(false, describeError(err))
      return undefined
    } finally {
      setBusy(false)
    }
  }

  const loadVendors = async () => {
    const v = await run('getVendors()', getVendors)
    if (v) setVendors(v)
    return v
  }

  const loadChecklist = () => run('getActiveChecklistItems()', getActiveChecklistItems)

  const createAudit = async () => {
    const list = vendors ?? (await loadVendors())
    const vendor = list?.[0]
    if (!vendor) {
      await run('createDraftAudit()', () => Promise.reject(new Error('No vendor available - run getVendors() first and make sure it returns at least one.')))
      return
    }
    const id = await run(`createDraftAudit() with vendor "${vendor.name}"`, async () => {
      const user = await getCurrentUser()
      return createDraftAudit({
        shipmentRef: `DEV-TEST-${new Date().toISOString().slice(0, 19)}`,
        poNumber: 'DEV-PO-1',
        vendorId: vendor.id,
        shipmentQuantity: 100,
        sampleSize: 10,
        auditorEmail: user.mail,
        auditDate: new Date(),
      })
    })
    if (id) setAuditId(id)
  }

  const readAudit = () => {
    if (!auditId) return run('getAudit()', () => Promise.reject(new Error('No audit yet - run createDraftAudit() first.')))
    return run(`getAudit("${auditId}")`, () => getAudit(auditId))
  }

  return (
    <div>
      <Title3>Data layer test (dev only)</Title3>
      <Text block>
        createDraftAudit() writes a REAL audit to sk-dev (shipment ref starts with DEV-TEST-). Delete those rows after testing.
      </Text>

      <div className={styles.buttons}>
        <Button className={styles.button} disabled={busy} onClick={loadVendors}>1. getVendors()</Button>
        <Button className={styles.button} disabled={busy} onClick={loadChecklist}>2. getActiveChecklistItems()</Button>
        <Button className={styles.button} disabled={busy} onClick={createAudit}>3. createDraftAudit()</Button>
        <Button className={styles.button} disabled={busy || !auditId} onClick={readAudit}>4. getAudit()</Button>
        <Button className={styles.button} appearance="subtle" disabled={busy} onClick={() => setLog([])}>Clear</Button>
      </div>

      <Text block>
        Vendors loaded: {vendors ? vendors.length : '-'} · Last audit id: {auditId ?? '-'}
      </Text>

      <div className={styles.list}>
        {log.map((e) => (
          <Card key={e.id} className={e.ok ? styles.ok : styles.fail}>
            <Subtitle2>
              {e.ok ? 'OK' : 'FAILED'} · {e.step} · {e.ms} ms
            </Subtitle2>
            <pre className={styles.pre}>{e.output}</pre>
          </Card>
        ))}
      </div>
    </div>
  )
}
