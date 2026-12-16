import { useCallback, useEffect, useState } from 'react'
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
  Spinner,
  makeStyles,
} from '@fluentui/react-components'
import { downloadDefectPhotoImage } from '../data/defectPhotos'

const useStyles = makeStyles({
  surface: { maxWidth: '95vw', width: 'fit-content' },
  img: { display: 'block', maxWidth: '100%', maxHeight: '70vh', margin: '0 auto' },
  close: { minHeight: '48px', minWidth: '120px' },
})

type State = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; blob: Blob }

interface PhotoViewerProps {
  photoId: string
  title: string
  onClose: () => void
}

// Full-size Defect Photo in a dialog. Mount it only while open.
export default function PhotoViewer({ photoId, title, onClose }: PhotoViewerProps) {
  const styles = useStyles()
  const [state, setState] = useState<State>({ status: 'loading' })

  useEffect(() => {
    let cancelled = false
    downloadDefectPhotoImage(photoId, true)
      .then((blob) => !cancelled && setState({ status: 'ready', blob }))
      .catch((err: unknown) => {
        if (!cancelled) setState({ status: 'error', message: err instanceof Error ? err.message : String(err) })
      })
    return () => {
      cancelled = true
    }
  }, [photoId])

  const blob = state.status === 'ready' ? state.blob : undefined
  // Object URL lives exactly as long as the <img> (React 19 ref cleanup).
  const attach = useCallback(
    (img: HTMLImageElement | null) => {
      if (!img || !blob) return
      const url = URL.createObjectURL(blob)
      img.src = url
      return () => URL.revokeObjectURL(url)
    },
    [blob],
  )

  return (
    <Dialog open onOpenChange={(_, d) => !d.open && onClose()}>
      <DialogSurface className={styles.surface}>
        <DialogBody>
          <DialogTitle>{title}</DialogTitle>
          <DialogContent>
            {state.status === 'loading' && <Spinner size="large" label="Loading full-size photo..." />}
            {state.status === 'error' && (
              <MessageBar intent="error">
                <MessageBarBody>Could not load the photo: {state.message}</MessageBarBody>
              </MessageBar>
            )}
            {blob && <img ref={attach} alt={title} className={styles.img} />}
          </DialogContent>
          <DialogActions>
            <Button size="large" appearance="primary" className={styles.close} onClick={onClose}>
              Close
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  )
}
