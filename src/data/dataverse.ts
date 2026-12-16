import type { IOperationResult } from '@microsoft/power-apps/data'

// Small helpers shared by the data files. Screens should not import this file.

// Turns a generated-service result into its data, or throws a readable error.
export function unwrap<T>(result: IOperationResult<T>, what: string): T {
  if (!result.success) {
    throw new Error(`Could not ${what}: ${result.error?.message ?? 'unknown error'}`)
  }
  return result.data
}

// The generated create() types mark statecode as required, but Dataverse rejects it on
// create (statecode is not valid for create; new rows are Active automatically).
// Wrapping the record in this keeps the type check on every other column and drops
// only that one requirement.
export function createPayload<T extends { statecode: unknown }>(record: Omit<T, 'statecode'>): T {
  return record as T
}

const GUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Guards ids before they go into a filter or an @odata.bind path.
export function assertGuid(id: string): string {
  if (!GUID.test(id)) throw new Error(`Not a valid record id: "${id}"`)
  return id
}

// "column eq id1 or column eq id2 ..." filters for many ids, split into chunks so the
// request URL stays short. Run one query per returned filter.
export function idFilters(column: string, ids: readonly string[], chunkSize = 20): string[] {
  const unique = [...new Set(ids)].map(assertGuid)
  const filters: string[] = []
  for (let i = 0; i < unique.length; i += chunkSize) {
    filters.push('(' + unique.slice(i, i + chunkSize).map((id) => `${column} eq ${id}`).join(' or ') + ')')
  }
  return filters
}

// Quotes a text value for an OData filter (a ' inside the value is doubled).
export function odataString(value: string): string {
  return `'${value.replace(/'/g, "''")}'`
}

// Date-only columns (e.g. Due date) are sent as YYYY-MM-DD in the user's local calendar.
export function toDateOnly(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

// Reads a date-only value back as a local date. new Date('2026-12-14') would be UTC
// midnight, which shows as the previous day in time zones behind UTC.
export function parseDateOnly(value: string | undefined): Date | undefined {
  const match = value?.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (!match) return undefined
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
}

export function parseDateTime(value: string | undefined): Date | undefined {
  return value ? new Date(value) : undefined
}
