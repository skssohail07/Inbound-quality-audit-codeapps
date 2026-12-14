import { useEffect, useId, useRef, useState } from 'react'
import { Html5Qrcode } from 'html5-qrcode'
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  MessageBar,
  MessageBarBody,
} from '@fluentui/react-components'

interface Props {
  open: boolean
  onClose: () => void
  onScan: (text: string) => void
}

// Opens the rear camera and reports the first barcode / QR code it reads.
// Mount it only while it should be open (its error message resets on each mount).
export default function BarcodeScannerDialog({ open, onClose, onScan }: Props) {
  const regionId = 'scanner-' + useId().replace(/:/g, '')
  const [error, setError] = useState<string>()
  // Keep the latest callback without restarting the camera when the parent re-renders.
  const onScanRef = useRef(onScan)
  useEffect(() => {
    onScanRef.current = onScan
  }, [onScan])

  useEffect(() => {
    if (!open) return
    let cancelled = false
    let scanner: Html5Qrcode | undefined
    let started = false

    // Wait a tick so the dialog has put the target <div> in the page.
    const timer = setTimeout(() => {
      if (cancelled) return
      scanner = new Html5Qrcode(regionId)
      scanner
        .start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 280, height: 160 } },
          (text) => {
            if (cancelled) return
            cancelled = true
            onScanRef.current(text)
          },
          undefined,
        )
        .then(() => {
          started = true
          // The dialog may have closed while the camera was starting.
          if (cancelled && scanner) void scanner.stop().then(() => scanner?.clear())
        })
        .catch((err: unknown) => {
          if (!cancelled) setError(`Could not start the camera: ${err instanceof Error ? err.message : String(err)}`)
        })
    }, 100)

    return () => {
      cancelled = true
      clearTimeout(timer)
      if (scanner && started) void scanner.stop().then(() => scanner?.clear()).catch(() => undefined)
    }
  }, [open, regionId])

  return (
    <Dialog open={open} onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>Scan barcode</DialogTitle>
          <DialogContent>
            {error && (
              <MessageBar intent="error">
                <MessageBarBody>{error}</MessageBarBody>
              </MessageBar>
            )}
            <div id={regionId} style={{ width: '100%', minHeight: 240 }} />
          </DialogContent>
          <DialogActions>
            <Button appearance="secondary" style={{ minHeight: 44 }} onClick={onClose}>
              Cancel
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  )
}
