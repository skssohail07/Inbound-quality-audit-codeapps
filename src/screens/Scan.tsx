import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Button,
  Combobox,
  Field,
  Input,
  MessageBar,
  MessageBarBody,
  MessageBarTitle,
  Option,
  Spinner,
  Title2,
  makeStyles,
  tokens,
} from '@fluentui/react-components'
import BarcodeScannerDialog from '../components/BarcodeScannerDialog'
import LeaveGuard from '../components/LeaveGuard'
import { createDraftAudit } from '../data/audits'
import { getCurrentUser } from '../data/currentUser'
import { calcSampleSize } from '../data/sampleSize'
import { getVendors, type Vendor } from '../data/vendors'

const useStyles = makeStyles({
  page: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalL, maxWidth: '640px', margin: '0 auto' },
  touch: { minHeight: '44px' },
  backButton: { alignSelf: 'flex-start', minHeight: '48px' },
  startButton: { minHeight: '64px', fontSize: tokens.fontSizeBase400 },
})

type VendorsState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; vendors: Vendor[] }

function toWholeNumber(text: string): number {
  return /^\d+$/.test(text.trim()) ? Number(text.trim()) : NaN
}

export default function Scan() {
  const styles = useStyles()
  const navigate = useNavigate()
  const poRef = useRef<HTMLInputElement>(null)

  const [shipmentRef, setShipmentRef] = useState('')
  const [poNumber, setPoNumber] = useState('')
  const [vendorId, setVendorId] = useState<string>()
  const [vendorQuery, setVendorQuery] = useState('')
  const [quantityText, setQuantityText] = useState('')
  // null = "not edited by the auditor", so the sample size follows the quantity.
  const [sampleOverride, setSampleOverride] = useState<string | null>(null)

  const [vendorsState, setVendorsState] = useState<VendorsState>({ status: 'loading' })
  const [vendorAttempt, setVendorAttempt] = useState(0)
  const [scanOpen, setScanOpen] = useState(false)
  const [submitted, setSubmitted] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string>()
  const starting = useRef(false)

  useEffect(() => {
    let cancelled = false
    getVendors()
      .then((vendors) => !cancelled && setVendorsState({ status: 'ready', vendors }))
      .catch((err: unknown) => {
        if (!cancelled) setVendorsState({ status: 'error', message: err instanceof Error ? err.message : String(err) })
      })
    return () => {
      cancelled = true
    }
  }, [vendorAttempt])

  const quantity = toWholeNumber(quantityText)
  const autoSample = calcSampleSize(quantity)
  const sampleText = sampleOverride ?? (autoSample > 0 ? String(autoSample) : '')
  const sampleSize = toWholeNumber(sampleText)

  const errors = {
    shipmentRef: shipmentRef.trim() ? undefined : 'Shipment ref / ASN is required.',
    poNumber: poNumber.trim() ? undefined : 'PO number is required.',
    vendor: vendorId ? undefined : 'Pick a vendor.',
    quantity: quantity >= 1 ? undefined : 'Enter a whole number of 1 or more.',
    sampleSize:
      sampleSize >= 1 && (!(quantity >= 1) || sampleSize <= quantity)
        ? undefined
        : 'Enter a whole number from 1 up to the shipment quantity.',
  }
  const hasErrors = Object.values(errors).some(Boolean)
  const show = (msg?: string) => (submitted ? msg : undefined)
  const state = (msg?: string) => (show(msg) ? 'error' : 'none')

  const handleScanned = useCallback((text: string) => {
    setShipmentRef(text.trim())
    setScanOpen(false)
  }, [])

  const handleStart = async () => {
    if (starting.current) return // a second tap before re-render must not create a second audit
    setSubmitted(true)
    setSaveError(undefined)
    if (hasErrors || !vendorId) return
    starting.current = true
    setSaving(true)
    try {
      const user = await getCurrentUser()
      const auditId = await createDraftAudit({
        shipmentRef: shipmentRef.trim(),
        poNumber: poNumber.trim(),
        vendorId,
        shipmentQuantity: quantity,
        sampleSize,
        auditorEmail: user.mail,
        auditDate: new Date(),
      })
      navigate(`/audit/${auditId}/checklist`)
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : String(err))
      setSaving(false)
      starting.current = false
    }
  }

  const hasTyped = Boolean(shipmentRef || poNumber || vendorId || quantityText || sampleOverride)

  const vendors = vendorsState.status === 'ready' ? vendorsState.vendors : []
  const visibleVendors = vendors.filter((v) => v.name.toLowerCase().includes(vendorQuery.trim().toLowerCase()))

  return (
    <div className={styles.page}>
      <Button appearance="subtle" size="large" className={styles.backButton} onClick={() => navigate('/')}>
        ← Home
      </Button>
      <Title2>Scan shipment</Title2>

      <Field
        label="Shipment ref / ASN"
        required
        validationState={state(errors.shipmentRef)}
        validationMessage={show(errors.shipmentRef)}
        hint="Type it, use the handheld scanner, or scan with the camera."
      >
        <Input
          size="large"
          autoFocus
          value={shipmentRef}
          onChange={(_, d) => setShipmentRef(d.value)}
          onKeyDown={(e) => {
            // A handheld scanner "types" the code and presses Enter: move on instead of submitting.
            if (e.key === 'Enter') {
              e.preventDefault()
              poRef.current?.focus()
            }
          }}
          contentAfter={
            <Button appearance="subtle" className={styles.touch} onClick={() => setScanOpen(true)}>
              Scan with camera
            </Button>
          }
        />
      </Field>

      <Field label="PO number" required validationState={state(errors.poNumber)} validationMessage={show(errors.poNumber)}>
        <Input size="large" ref={poRef} value={poNumber} onChange={(_, d) => setPoNumber(d.value)} />
      </Field>

      <Field label="Vendor" required validationState={state(errors.vendor)} validationMessage={show(errors.vendor)}>
        {vendorsState.status === 'loading' ? (
          <Spinner size="small" label="Loading vendors..." labelPosition="after" />
        ) : vendorsState.status === 'error' ? (
          <MessageBar intent="error">
            <MessageBarBody>
              <MessageBarTitle>Could not load vendors</MessageBarTitle>
              {vendorsState.message}
            </MessageBarBody>
            <Button
              className={styles.touch}
              onClick={() => {
                setVendorsState({ status: 'loading' })
                setVendorAttempt((n) => n + 1)
              }}
            >
              Try again
            </Button>
          </MessageBar>
        ) : vendors.length === 0 ? (
          <MessageBar intent="warning">
            <MessageBarBody>
              <MessageBarTitle>No active vendors</MessageBarTitle>
              There are no vendors to choose from. Ask an administrator to add or activate vendors.
            </MessageBarBody>
          </MessageBar>
        ) : (
          <Combobox
            size="large"
            placeholder="Select or type a vendor"
            value={vendorQuery}
            selectedOptions={vendorId ? [vendorId] : []}
            onChange={(e) => {
              setVendorQuery(e.target.value)
              setVendorId(undefined) // typing again clears a previous pick
            }}
            onOptionSelect={(_, d) => {
              setVendorId(d.optionValue)
              setVendorQuery(d.optionText ?? '')
            }}
          >
            {visibleVendors.length === 0 ? (
              <Option disabled value="" text="">
                No matching vendors
              </Option>
            ) : (
              visibleVendors.map((v) => (
                <Option key={v.id} value={v.id} text={v.name} style={{ minHeight: 44 }}>
                  {v.name}
                </Option>
              ))
            )}
          </Combobox>
        )}
      </Field>

      <Field
        label="Shipment quantity"
        required
        validationState={state(errors.quantity)}
        validationMessage={show(errors.quantity)}
      >
        <Input
          size="large"
          inputMode="numeric"
          value={quantityText}
          onChange={(_, d) => setQuantityText(d.value)}
        />
      </Field>

      <Field
        label="Sample size"
        required
        validationState={state(errors.sampleSize)}
        validationMessage={show(errors.sampleSize)}
        hint="Auto: 10% of quantity, minimum 5, maximum 50. You can change it."
      >
        <Input size="large" inputMode="numeric" value={sampleText} onChange={(_, d) => setSampleOverride(d.value)} />
      </Field>

      {saveError && (
        <MessageBar intent="error">
          <MessageBarBody>
            <MessageBarTitle>Could not start the audit</MessageBarTitle>
            {saveError}
          </MessageBarBody>
        </MessageBar>
      )}

      <Button
        appearance="primary"
        size="large"
        className={styles.startButton}
        disabled={saving}
        onClick={handleStart}
      >
        {saving ? <Spinner size="tiny" label="Saving..." labelPosition="after" /> : 'Start audit'}
      </Button>

      {scanOpen && <BarcodeScannerDialog open onClose={() => setScanOpen(false)} onScan={handleScanned} />}

      <LeaveGuard
        when={hasTyped}
        allow={(path) => path.startsWith('/audit/')} // going on to the new audit's checklist
        title="Leave without starting the audit?"
        message="The shipment details you entered will be lost."
      />
    </div>
  )
}
