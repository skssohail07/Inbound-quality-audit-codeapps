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

// Uploads the (already compressed) image into the photo row's new_photo column.
export async function uploadDefectPhotoImage(defectPhotoId: string, file: File): Promise<void> {
  unwrap(await New_defectphotosService.upload(assertGuid(defectPhotoId), 'new_photo', file), 'upload the photo')
}
