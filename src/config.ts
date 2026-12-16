// TEMPORARY: QA leads are decided by this hardcoded list of email addresses.
// Replace later with a real role source (e.g. a Dataverse security role or a table).
export const QA_LEAD_EMAILS: readonly string[] = [
  'Pranshu.kapoor@xebia.com',
  'Sohail.SK@xebia.com',
]

// An audit passes only with a score of at least this percentage (and no Critical defect).
export const PASS_SCORE_THRESHOLD = 95

export function isQaLead(email: string | undefined): boolean {
  if (!email) return false
  const wanted = email.trim().toLowerCase()
  return QA_LEAD_EMAILS.some((e) => e.toLowerCase() === wanted)
}
