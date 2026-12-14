import type { DefectSeverityChoice, DefectTypeChoice } from './choices'

export const DESCRIPTION_MAX = 500

// What the defect form holds while the auditor is editing it.
export interface DefectForm {
  defectType?: DefectTypeChoice
  severity?: DefectSeverityChoice
  quantity: string // as typed; validated below
  description: string
  photoCount: number
}

export type DefectField = 'defectType' | 'severity' | 'quantity' | 'description' | 'photos'
export type DefectErrors = Partial<Record<DefectField, string>>

// Order the fields appear in the panel, used to find "the first invalid field".
export const DEFECT_FIELD_ORDER: DefectField[] = ['defectType', 'severity', 'quantity', 'description', 'photos']

// The one set of rules for a complete defect, used by the panel and by the Checklist screen.
export function validateDefect(form: DefectForm, sampleSize?: number): DefectErrors {
  const errors: DefectErrors = {}
  if (form.defectType === undefined) errors.defectType = 'Choose a defect type.'
  if (form.severity === undefined) errors.severity = 'Choose a severity.'

  const qty = form.quantity.trim()
  if (!qty) errors.quantity = 'Enter how many units are affected.'
  else if (!/^\d+$/.test(qty)) errors.quantity = 'Use a whole number, like 3.'
  else if (Number(qty) < 1) errors.quantity = 'Must be at least 1.'
  else if (sampleSize && Number(qty) > sampleSize)
    errors.quantity = `Can't be more than the sample size (${sampleSize}). Check the count, or ask a QA lead if the sample size is wrong.`

  if (form.description.length > DESCRIPTION_MAX) errors.description = `Keep it under ${DESCRIPTION_MAX} characters.`
  if (form.photoCount < 1) errors.photos = 'Add at least one photo.'
  return errors
}
