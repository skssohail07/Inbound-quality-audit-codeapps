import { useEffect, useState } from 'react'
import { Caption1, Spinner, makeStyles, tokens } from '@fluentui/react-components'
import { downloadDefectPhotoImage } from '../data/defectPhotos'
import PhotoThumb from './PhotoThumb'

const useStyles = makeStyles({
  button: {
    padding: 0,
    border: 'none',
    background: 'none',
    cursor: 'pointer',
    borderRadius: tokens.borderRadiusLarge,
    ':focus-visible': { outline: `3px solid ${tokens.colorStrokeFocus2}` },
  },
  placeholder: {
    width: '112px',
    height: '112px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    textAlign: 'center',
    padding: tokens.spacingHorizontalS,
    boxSizing: 'border-box',
    borderRadius: tokens.borderRadiusLarge,
    backgroundColor: tokens.colorNeutralBackground3,
  },
})

type State = { status: 'loading' } | { status: 'error' } | { status: 'ready'; blob: Blob }

interface DefectPhotoThumbProps {
  photoId: string
  label: string
  onOpen: () => void
}

// A saved Defect Photo's thumbnail, loaded from Dataverse. Tap to open the full-size image.
export default function DefectPhotoThumb({ photoId, label, onOpen }: DefectPhotoThumbProps) {
  const styles = useStyles()
  const [state, setState] = useState<State>({ status: 'loading' })

  useEffect(() => {
    let cancelled = false
    downloadDefectPhotoImage(photoId)
      .then((blob) => !cancelled && setState({ status: 'ready', blob }))
      .catch((err: unknown) => {
        console.error(err)
        if (!cancelled) setState({ status: 'error' })
      })
    return () => {
      cancelled = true
    }
  }, [photoId])

  if (state.status === 'loading')
    return (
      <div className={styles.placeholder} role="status" aria-label={`Loading ${label}`}>
        <Spinner size="small" />
      </div>
    )
  if (state.status === 'error')
    return (
      <div className={styles.placeholder}>
        <Caption1>Photo could not load</Caption1>
      </div>
    )
  return (
    <button type="button" className={styles.button} onClick={onOpen} aria-label={`Open ${label} full size`}>
      <PhotoThumb file={state.blob} label={label} />
    </button>
  )
}
