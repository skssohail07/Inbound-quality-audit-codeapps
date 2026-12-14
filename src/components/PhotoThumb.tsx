import { useCallback } from 'react'
import { Button, Spinner, makeStyles, tokens } from '@fluentui/react-components'

const useStyles = makeStyles({
  tile: {
    position: 'relative',
    width: '112px',
    height: '112px',
    borderRadius: tokens.borderRadiusLarge,
    overflow: 'hidden',
    backgroundColor: tokens.colorNeutralBackground3,
    border: `1px solid ${tokens.colorNeutralStroke1}`,
  },
  img: { width: '100%', height: '100%', objectFit: 'cover', display: 'block' },
  overlay: {
    position: 'absolute',
    inset: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.7)',
  },
  remove: {
    position: 'absolute',
    top: '4px',
    right: '4px',
    minWidth: '44px',
    minHeight: '44px',
    borderRadius: tokens.borderRadiusCircular,
    fontSize: tokens.fontSizeBase500,
  },
})

interface PhotoThumbProps {
  file: Blob
  label: string
  busy?: boolean // compressing: show a spinner instead of the remove button
  onRemove?: () => void
}

export default function PhotoThumb({ file, label, busy, onRemove }: PhotoThumbProps) {
  const styles = useStyles()

  // Object URL lives exactly as long as the <img> is on screen (React 19 ref cleanup),
  // so URLs are always revoked and never leak.
  const attachPreview = useCallback(
    (img: HTMLImageElement | null) => {
      if (!img) return
      const url = URL.createObjectURL(file)
      img.src = url
      return () => URL.revokeObjectURL(url)
    },
    [file],
  )

  return (
    <div className={styles.tile}>
      <img ref={attachPreview} alt={label} className={styles.img} />
      {busy ? (
        <div className={styles.overlay} role="status" aria-label="Processing photo">
          <Spinner size="small" />
        </div>
      ) : (
        onRemove && (
          <Button className={styles.remove} appearance="primary" aria-label={`Remove ${label}`} onClick={onRemove}>
            ×
          </Button>
        )
      )}
    </div>
  )
}
