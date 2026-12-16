// TEMPORARY dev-only page for testing the data layer against sk-dev. Delete after testing
// (this file plus the /dev route in App.tsx).
import { useRef, useState } from 'react'
import { Button, Card, Subtitle2, Text, Title3, makeStyles, tokens } from '@fluentui/react-components'
import { getVendors, type Vendor } from '../data/vendors'
import { getActiveChecklistItems } from '../data/checklist'
import { createDraftAudit, getAudit } from '../data/audits'
import { createAuditItem } from '../data/auditItems'
import { createDefectPhoto, uploadDefectPhotoImage } from '../data/defectPhotos'
import { isImageFile } from '../data/photos'
import { unwrap } from '../data/dataverse'
import { getCurrentUser } from '../data/currentUser'
// Dev page only: reads generated services directly to inspect raw rows.
import { Cr123_audititemsService, New_defectphotosService } from '../generated'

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
  const photoInputRef = useRef<HTMLInputElement>(null)

  // Runs one step and records its result (or the full error) at the top of the log.
  // Rethrows on failure so a sequence of steps stops at the first problem.
  async function step<T>(name: string, fn: () => Promise<T>): Promise<T> {
    const started = performance.now()
    const add = (ok: boolean, output: string) =>
      setLog((l) => [{ id: Date.now() + Math.random(), step: name, ok, ms: Math.round(performance.now() - started), output }, ...l])
    try {
      const result = await fn()
      add(true, JSON.stringify(result, null, 2) ?? 'undefined')
      return result
    } catch (err) {
      console.error(name, err)
      add(false, describeError(err))
      throw err
    }
  }

  // One step on its own, for the single-call buttons.
  async function run<T>(name: string, fn: () => Promise<T>): Promise<T | undefined> {
    setBusy(true)
    try {
      return await step(name, fn)
    } catch {
      return undefined // already logged
    } finally {
      setBusy(false)
    }
  }

  // ---- Photo upload test ----
  // The file is chosen FIRST: browsers only open a file picker straight after a tap,
  // not after several awaited server calls.

  async function findOrCreateAuditItem() {
    const existing = unwrap(
      await Cr123_audititemsService.getAll({ select: ['cr123_audititemid', 'cr123_name'], top: 1 }),
      'look for an audit item',
    )
    if (existing[0]) return { auditItemId: existing[0].cr123_audititemid, source: 'existing row', name: existing[0].cr123_name }

    const vendor = (await getVendors())[0]
    if (!vendor) throw new Error('No audit item exists and there is no active vendor to create a test audit with.')
    const checklistItem = (await getActiveChecklistItems())[0]
    if (!checklistItem) throw new Error('No audit item exists and there is no active checklist item to create one from.')
    const user = await getCurrentUser()
    const newAuditId = await createDraftAudit({
      shipmentRef: `DEV-TEST-${new Date().toISOString().slice(0, 19)}`,
      poNumber: 'DEV-PO-1',
      vendorId: vendor.id,
      shipmentQuantity: 100,
      sampleSize: 10,
      auditorEmail: user.mail,
      auditDate: new Date(),
    })
    const audit = await getAudit(newAuditId)
    const auditItemId = await createAuditItem(audit, { checklistItemId: checklistItem.id, sortOrder: checklistItem.sortOrder })
    return { auditItemId, source: 'created (new DEV-TEST audit + 1 audit item)', auditId: newAuditId }
  }

  async function onPhotoChosen(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setBusy(true)
    try {
      await step('1. Chosen file', async () => {
        if (!isImageFile(file)) throw new Error(`"${file.name}" is not an image (type: ${file.type || 'unknown'}).`)
        return { name: file.name, type: file.type, sizeKB: Math.round(file.size / 1024) }
      })
      const { auditItemId } = await step('2. Find or create an audit item', findOrCreateAuditItem)
      const photoId = await step(`3. createDefectPhoto("${auditItemId}", "dev test")`, () =>
        createDefectPhoto(auditItemId, 'dev test'),
      )
      await step(`4. uploadDefectPhotoImage("${photoId}")`, () => uploadDefectPhotoImage(photoId, file))
      const row = await step('5. Read the photo row back', async () => {
        const r = unwrap(await New_defectphotosService.get(photoId), 'read the photo row')
        return {
          new_defectphotoid: r.new_defectphotoid,
          new_name: r.new_name,
          _new_audititem_value: r._new_audititem_value,
          new_photoid: r.new_photoid,
          new_photo_timestamp: r.new_photo_timestamp,
          new_photo_url: r.new_photo_url,
          thumbnailCharsInRow: r.new_photo?.length ?? 0,
        }
      })
      await step('6. Download the full-size image', async () => {
        const bytes = unwrap(await New_defectphotosService.downloadImage(photoId, 'new_photo', true), 'download the photo')
        return { fullSizeKB: Math.round(bytes.length / 1024) }
      })
      await step('RESULT', async () => {
        if (!row.new_photo_url) throw new Error('Upload call succeeded, but new_photo_url is EMPTY on the row read back.')
        return `PASS: new_photo_url is filled (${row.new_photo_url})`
      })
    } catch {
      // Each failed step is already in the log with its full error.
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
        <Button className={styles.button} appearance="primary" disabled={busy} onClick={() => photoInputRef.current?.click()}>
          Test photo upload
        </Button>
        <input ref={photoInputRef} type="file" accept="image/*" hidden onChange={onPhotoChosen} />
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
