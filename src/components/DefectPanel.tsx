import { useCallback, useRef, useState } from 'react'
import {
  Body1,
  Button,
  Caption1,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  DrawerBody,
  DrawerFooter,
  DrawerHeader,
  DrawerHeaderTitle,
  Dropdown,
  Field,
  Input,
  MessageBar,
  MessageBarBody,
  Option,
  OverlayDrawer,
  Textarea,
  makeStyles,
  tokens,
} from '@fluentui/react-components'
import { choiceLabels, choiceOptions, DefectSeverityChoice, type DefectTypeChoice } from '../data/choices'
import {
  DEFECT_FIELD_ORDER,
  DESCRIPTION_MAX,
  validateDefect,
  type DefectField,
} from '../data/defectValidation'
import { compressPhoto, isImageFile, MAX_PHOTOS_PER_DEFECT } from '../data/photos'
import { useAuditDraft, type DefectPhoto } from '../context/AuditDraftContext'
import ChoiceButtons, { type ChoiceButtonOption } from './ChoiceButtons'
import PhotoThumb from './PhotoThumb'

const DEFECT_TYPE_OPTIONS = choiceOptions(choiceLabels.defectType)

const SEVERITY_OPTIONS: readonly ChoiceButtonOption<DefectSeverityChoice>[] = [
  { value: DefectSeverityChoice.Minor, label: 'Minor', tone: 'yellow' },
  { value: DefectSeverityChoice.Major, label: 'Major', tone: 'orange' },
  { value: DefectSeverityChoice.Critical, label: 'Critical', tone: 'red' },
]

const useStyles = makeStyles({
  itemBox: {
    marginTop: tokens.spacingVerticalS,
    padding: tokens.spacingHorizontalM,
    backgroundColor: tokens.colorNeutralBackground3,
    borderRadius: tokens.borderRadiusMedium,
    fontSize: tokens.fontSizeBase400,
  },
  form: { display: 'flex', flexDirection: 'column', gap: tokens.spacingVerticalXL, paddingBottom: tokens.spacingVerticalL },
  bigControl: { minHeight: '48px', fontSize: tokens.fontSizeBase400 },
  photoButtons: { display: 'flex', flexWrap: 'wrap', gap: tokens.spacingHorizontalM },
  photoButton: { minHeight: '56px', flex: '1 1 200px', fontSize: tokens.fontSizeBase400 },
  thumbs: { display: 'flex', flexWrap: 'wrap', gap: tokens.spacingHorizontalM, marginTop: tokens.spacingVerticalM },
  hiddenInput: { display: 'none' },
  footer: { display: 'flex', gap: tokens.spacingHorizontalM, width: '100%' },
  footerButton: { flex: 1, minHeight: '56px', fontSize: tokens.fontSizeBase400 },
  dialogButton: { minHeight: '48px' },
})

interface DefectPanelProps {
  auditId: string
  item: { id: string; text: string }
  sampleSize?: number
  onClose: () => void
}

interface PendingPhoto {
  id: string
  file: File // original, shown while it is being compressed
}

// Records the defect for one failed checklist item. Edits stay in this panel until
// "Save defect"; nothing is uploaded to Dataverse here (that happens at submit).
// Render it only while open (the parent mounts it with key = item id), so every
// opening starts from what is saved in the draft.
export default function DefectPanel({ auditId, item, sampleSize, onClose }: DefectPanelProps) {
  const styles = useStyles()
  const { answers, photos, saveDefect, clearResult } = useAuditDraft(auditId)
  const existing = answers[item.id]?.defect
  const savedPhotos = photos[item.id] ?? []
  const isNew = !existing?.saved

  const [defectType, setDefectType] = useState<DefectTypeChoice | undefined>(existing?.defectType)
  const [severity, setSeverity] = useState<DefectSeverityChoice | undefined>(existing?.severity)
  const [quantity, setQuantity] = useState(existing?.quantity?.toString() ?? '')
  const [description, setDescription] = useState(existing?.description ?? '')
  const [photoList, setPhotoList] = useState<readonly DefectPhoto[]>(savedPhotos)
  const [pending, setPending] = useState<readonly PendingPhoto[]>([])
  const [photoMessage, setPhotoMessage] = useState<{ intent: 'error' | 'warning'; text: string }>()
  const [touched, setTouched] = useState<Partial<Record<DefectField, boolean>>>({})
  const [triedSave, setTriedSave] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)

  const typeRef = useRef<HTMLButtonElement>(null)
  const severityRef = useRef<HTMLDivElement>(null)
  const quantityRef = useRef<HTMLInputElement>(null)
  const descriptionRef = useRef<HTMLTextAreaElement>(null)
  const takePhotoRef = useRef<HTMLButtonElement>(null)
  const cameraInputRef = useRef<HTMLInputElement>(null)
  const galleryInputRef = useRef<HTMLInputElement>(null)

  const errors = validateDefect({ defectType, severity, quantity, description, photoCount: photoList.length }, sampleSize)
  const isValid = Object.keys(errors).length === 0 && pending.length === 0
  const showError = (field: DefectField) => (triedSave || touched[field] ? errors[field] : undefined)
  const touch = (field: DefectField) => setTouched((t) => (t[field] ? t : { ...t, [field]: true }))

  const dirty =
    defectType !== existing?.defectType ||
    severity !== existing?.severity ||
    quantity !== (existing?.quantity?.toString() ?? '') ||
    description !== (existing?.description ?? '') ||
    pending.length > 0 ||
    photoList.length !== savedPhotos.length ||
    photoList.some((p, i) => p.id !== savedPhotos[i]?.id)

  // ---- Photos ----

  const freeSlots = MAX_PHOTOS_PER_DEFECT - photoList.length - pending.length

  async function addFiles(list: FileList | null) {
    const files = Array.from(list ?? [])
    if (files.length === 0) return
    setPhotoMessage(undefined)
    touch('photos')

    const images = files.filter(isImageFile)
    const accepted = images.slice(0, Math.max(0, freeSlots))
    if (images.length < files.length)
      setPhotoMessage({ intent: 'error', text: 'Only photos can be added. That file is not an image - please choose a photo.' })
    else if (accepted.length < images.length)
      setPhotoMessage({ intent: 'warning', text: `You can add up to ${MAX_PHOTOS_PER_DEFECT} photos. Extra photos were not added.` })

    await Promise.all(
      accepted.map(async (original) => {
        const id = crypto.randomUUID()
        setPending((p) => [...p, { id, file: original }])
        try {
          const file = await compressPhoto(original)
          setPhotoList((l) => [...l, { id, file }])
        } catch (err) {
          setPhotoMessage({ intent: 'error', text: err instanceof Error ? err.message : String(err) })
        } finally {
          setPending((p) => p.filter((x) => x.id !== id))
        }
      }),
    )
  }

  const onFilesPicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    void addFiles(e.target.files)
    e.target.value = '' // so picking the same photo again still fires a change
  }

  // With capture="environment" the tablet opens its camera app; if camera permission is
  // denied, browsers just return no file (no error event). The "cancel" event is the only
  // signal we get, so we explain both possibilities.
  const attachCameraInput = useCallback((input: HTMLInputElement | null) => {
    cameraInputRef.current = input
    if (!input) return
    const onCancel = () =>
      setPhotoMessage({
        intent: 'warning',
        text: "No photo was taken. If the camera didn't open, allow camera access for this browser in the tablet's Settings, or use Choose from gallery.",
      })
    input.addEventListener('cancel', onCancel)
    return () => input.removeEventListener('cancel', onCancel)
  }, [])

  // ---- Save / cancel ----

  function focusField(field: DefectField) {
    const target =
      field === 'defectType'
        ? typeRef.current
        : field === 'severity'
          ? severityRef.current?.querySelector('button')
          : field === 'quantity'
            ? quantityRef.current
            : field === 'description'
              ? descriptionRef.current
              : takePhotoRef.current
    target?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    target?.focus({ preventScroll: true })
  }

  function save() {
    setTriedSave(true)
    if (pending.length > 0) {
      setPhotoMessage({ intent: 'warning', text: 'Please wait until the photos have finished processing.' })
      return
    }
    const firstInvalid = DEFECT_FIELD_ORDER.find((f) => errors[f])
    if (firstInvalid) {
      focusField(firstInvalid)
      return
    }
    saveDefect(
      item.id,
      { defectType, severity, quantity: Number(quantity), description: description.trim() || undefined },
      photoList,
    )
    onClose()
  }

  // A defect that was never saved is not kept: the item goes back to unanswered.
  function discard() {
    if (isNew) clearResult(item.id)
    onClose()
  }

  const cancel = () => (dirty ? setConfirmDiscard(true) : discard())

  return (
    <OverlayDrawer open position="end" size="medium" onOpenChange={(_, d) => !d.open && cancel()}>
      <DrawerHeader>
        <DrawerHeaderTitle>{isNew ? 'Record defect' : 'Edit defect'}</DrawerHeaderTitle>
        <div className={styles.itemBox}>
          <Caption1 block>Checklist item</Caption1>
          <Body1>{item.text}</Body1>
        </div>
      </DrawerHeader>

      <DrawerBody>
        <div className={styles.form}>
          <Field
            label="Defect type"
            required
            size="large"
            validationState={showError('defectType') ? 'error' : 'none'}
            validationMessage={showError('defectType')}
          >
            <Dropdown
              ref={typeRef}
              size="large"
              className={styles.bigControl}
              placeholder="Choose a defect type"
              value={defectType !== undefined ? choiceLabels.defectType[defectType] : ''}
              selectedOptions={defectType !== undefined ? [String(defectType)] : []}
              onOptionSelect={(_, d) => {
                setDefectType(Number(d.optionValue) as DefectTypeChoice)
                touch('defectType')
              }}
              onBlur={() => touch('defectType')}
            >
              {DEFECT_TYPE_OPTIONS.map((o) => (
                <Option key={o.value} value={String(o.value)}>
                  {o.label}
                </Option>
              ))}
            </Dropdown>
          </Field>

          <Field
            label="Severity"
            required
            size="large"
            validationState={showError('severity') ? 'error' : 'none'}
            validationMessage={showError('severity')}
          >
            <ChoiceButtons
              ref={severityRef}
              label="Severity"
              options={SEVERITY_OPTIONS}
              value={severity}
              invalid={!!showError('severity')}
              onChange={(v) => {
                setSeverity(v)
                touch('severity')
              }}
            />
          </Field>

          <Field
            label="Quantity affected"
            required
            size="large"
            hint={sampleSize ? `Whole number, 1 to ${sampleSize} (the sample size).` : 'Whole number, at least 1.'}
            validationState={showError('quantity') ? 'error' : 'none'}
            validationMessage={showError('quantity')}
          >
            <Input
              ref={quantityRef}
              size="large"
              className={styles.bigControl}
              type="number"
              inputMode="numeric"
              min={1}
              max={sampleSize}
              step={1}
              value={quantity}
              onChange={(_, d) => setQuantity(d.value)}
              onBlur={() => touch('quantity')}
            />
          </Field>

          <Field
            label="Description"
            size="large"
            hint={`${description.length} / ${DESCRIPTION_MAX} characters`}
            validationState={showError('description') ? 'error' : 'none'}
            validationMessage={showError('description')}
          >
            <Textarea
              ref={descriptionRef}
              size="large"
              resize="vertical"
              rows={4}
              maxLength={DESCRIPTION_MAX}
              placeholder="Optional: what you saw, where on the shipment"
              value={description}
              onChange={(_, d) => setDescription(d.value)}
            />
          </Field>

          <Field
            label={`Photos (1 to ${MAX_PHOTOS_PER_DEFECT})`}
            required
            size="large"
            validationState={showError('photos') ? 'error' : 'none'}
            validationMessage={showError('photos')}
          >
            <div>
              <div className={styles.photoButtons}>
                <Button
                  ref={takePhotoRef}
                  appearance="primary"
                  size="large"
                  className={styles.photoButton}
                  disabled={freeSlots <= 0}
                  onClick={() => cameraInputRef.current?.click()}
                >
                  Take photo
                </Button>
                <Button
                  size="large"
                  className={styles.photoButton}
                  disabled={freeSlots <= 0}
                  onClick={() => galleryInputRef.current?.click()}
                >
                  Choose from gallery
                </Button>
              </div>
              <input
                ref={attachCameraInput}
                className={styles.hiddenInput}
                type="file"
                accept="image/*"
                capture="environment"
                onChange={onFilesPicked}
              />
              <input
                ref={galleryInputRef}
                className={styles.hiddenInput}
                type="file"
                accept="image/*"
                multiple
                onChange={onFilesPicked}
              />

              {photoMessage && (
                <MessageBar intent={photoMessage.intent} style={{ marginTop: tokens.spacingVerticalM }}>
                  <MessageBarBody>{photoMessage.text}</MessageBarBody>
                </MessageBar>
              )}

              {(photoList.length > 0 || pending.length > 0) && (
                <div className={styles.thumbs}>
                  {photoList.map((p, i) => (
                    <PhotoThumb
                      key={p.id}
                      file={p.file}
                      label={`Photo ${i + 1}`}
                      onRemove={() => setPhotoList((l) => l.filter((x) => x.id !== p.id))}
                    />
                  ))}
                  {pending.map((p) => (
                    <PhotoThumb key={p.id} file={p.file} label="Photo being processed" busy />
                  ))}
                </div>
              )}
            </div>
          </Field>
        </div>
      </DrawerBody>

      <DrawerFooter>
        <div className={styles.footer}>
          <Button size="large" className={styles.footerButton} onClick={cancel}>
            Cancel
          </Button>
          {/* Looks disabled until valid, but stays tappable so it can point at what's missing. */}
          <Button
            size="large"
            appearance={isValid ? 'primary' : 'secondary'}
            aria-disabled={!isValid}
            className={styles.footerButton}
            onClick={save}
          >
            Save defect
          </Button>
        </div>
      </DrawerFooter>

      <Dialog open={confirmDiscard} onOpenChange={(_, d) => !d.open && setConfirmDiscard(false)}>
        <DialogSurface>
          <DialogBody>
            <DialogTitle>Discard this defect?</DialogTitle>
            <DialogContent>
              {isNew
                ? 'What you entered will be lost and this item will go back to unanswered.'
                : 'Your changes will be lost. The previously saved defect stays as it was.'}
            </DialogContent>
            <DialogActions>
              <Button size="large" className={styles.dialogButton} onClick={() => setConfirmDiscard(false)}>
                Keep editing
              </Button>
              <Button size="large" appearance="primary" className={styles.dialogButton} onClick={discard}>
                Discard
              </Button>
            </DialogActions>
          </DialogBody>
        </DialogSurface>
      </Dialog>
    </OverlayDrawer>
  )
}
