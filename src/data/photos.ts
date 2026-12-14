import imageCompression from 'browser-image-compression'

// IMAGE UPLOAD - what we found (Dec 2026). Read before building the submit step.
//
// Status: Microsoft Learn ("Connect your code app to Dataverse", supported scenarios) lists
//   "Image and file upload and download (preview)". So it works, but it is a PREVIEW feature.
//   The upload method itself is not documented on Learn; the generated service wraps the SDK's
//   uploadFileToRecord. The SDK's own comment on that function says it is "intended for use with
//   file columns", while another SDK comment gives image-column limits - so test it early.
//
// The row must exist first: Cr123_audititemsService.upload(id, 'cr123_defectphoto', file) takes
//   the audit item's id. Order at submit: create the audit item, then upload its photo.
//
// Where photos go: the Defect Photo table (new_defectphoto, see defectPhotos.ts), one row
//   per photo with a lookup to the audit item, so a defect can have up to 3 photos.
//   Its image column new_photo stores full-size images, max 10 MB.
// The old Audit Item column cr123_defectphoto holds only one image and keeps only a 144x144
//   thumbnail ("Can store full images" is off), so we don't use it for defect photos.
// Dataverse accepts .jpg/.jpeg, .png, .gif, .bmp and stores everything as .jpg. We compress to
//   JPEG, which also converts iPad HEIC photos the browser can decode.
// No code-app-specific payload limit is documented; Dataverse allows single-request uploads
//   up to 128 MB, so a ~500 KB photo is well within limits.

export const MAX_PHOTOS_PER_DEFECT = 3

export function isImageFile(file: File): boolean {
  return file.type.startsWith('image/')
}

// About 1600px on the longest side and about 500 KB, always JPEG.
// Runs on the main thread: the library's web worker would download its script from a CDN,
// which the Power Apps host may block and which we don't want as a hidden dependency.
export async function compressPhoto(file: File): Promise<File> {
  try {
    return await imageCompression(file, {
      maxWidthOrHeight: 1600,
      maxSizeMB: 0.5,
      fileType: 'image/jpeg',
      initialQuality: 0.8,
      useWebWorker: false,
    })
  } catch (err) {
    throw new Error(
      `Could not process "${file.name}". Try taking the photo again. (${err instanceof Error ? err.message : String(err)})`,
      { cause: err },
    )
  }
}
