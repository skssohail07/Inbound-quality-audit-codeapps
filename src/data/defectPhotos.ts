import { New_defectphotosService } from '../generated'
import type { New_defectphotosBase } from '../generated/models/New_defectphotosModel'
import { assertGuid, createPayload, unwrap } from './dataverse'

// Defect Photo (new_defectphoto): one row per photo, linked to its audit item, so a
// defect can have several photos. The image goes into new_photo, which stores full-size
// images (CanStoreFullImage = true), max 10 MB.
//
// Two steps, because an image can only be uploaded to a row that already exists:
//   const photoId = await createDefectPhoto(auditItemId, 'AUD-00012 - Item 3 - Photo 1')
//   await uploadDefectPhotoImage(photoId, file)
// Image upload from code apps is a preview feature (see photos.ts).

// Creates the photo row under an audit item and returns its id.
export async function createDefectPhoto(auditItemId: string, name: string): Promise<string> {
  const record = createPayload<Omit<New_defectphotosBase, 'new_defectphotoid'>>({
    new_name: name,
    'new_AuditItem@odata.bind': `/cr123_audititems(${assertGuid(auditItemId)})`,
  })
  const created = unwrap(await New_defectphotosService.create(record), 'save the defect photo')
  if (!created?.new_defectphotoid) throw new Error('The defect photo was created but no id came back.')
  return created.new_defectphotoid
}

export interface DefectPhotoRow {
  id: string
  name: string
}

// The photos saved for one audit item, in name order ("... Photo 1", "... Photo 2").
// Images are not included; load them with downloadDefectPhotoImage.
export async function listDefectPhotos(auditItemId: string): Promise<DefectPhotoRow[]> {
  const rows = unwrap(
    await New_defectphotosService.getAll({
      select: ['new_defectphotoid', 'new_name'],
      filter: `_new_audititem_value eq ${assertGuid(auditItemId)} and statecode eq 0`,
    }),
    'load defect photos',
  )
  return rows
    .map((r) => ({ id: r.new_defectphotoid, name: r.new_name ?? '' }))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
}

// The image as a Blob: the 144x144 thumbnail by default, or the full-size photo.
// Show it with URL.createObjectURL and revoke the URL when done.
export async function downloadDefectPhotoImage(defectPhotoId: string, fullSize = false): Promise<Blob> {
  const bytes = unwrap(
    await New_defectphotosService.downloadImage(assertGuid(defectPhotoId), 'new_photo', fullSize),
    'load the photo',
  )
  return new Blob([new Uint8Array(bytes)], { type: 'image/jpeg' }) // Dataverse stores images as JPEG
}

// Uploads the (already compressed) image into the photo row's new_photo column.
export async function uploadDefectPhotoImage(defectPhotoId: string, file: File): Promise<void> {
  unwrap(await New_defectphotosService.upload(assertGuid(defectPhotoId), 'new_photo', file), 'upload the photo')
}
