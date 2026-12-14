import { New_vendornamesService } from '../generated'
import { unwrap } from './dataverse'

export interface Vendor {
  id: string
  name: string
  code: string
}

// What the app shows for a vendor: the name, or the vendor code if the name is empty.
// (The table's primary name column is new_vendorcode, so Dataverse itself shows the code.)
export function vendorDisplayName(v: { new_vendorname?: string; new_vendorcode?: string }): string {
  return v.new_vendorname?.trim() || v.new_vendorcode?.trim() || '(unnamed vendor)'
}

// The ONE place that decides which vendors the auditor can pick for a shipment.
// Today: every active vendor, sorted by display name. Later: replace this with a lookup
// from receiving data (e.g. by ASN / PO number) and Scan.tsx will not need to change.
export async function getVendors(): Promise<Vendor[]> {
  const rows = unwrap(
    await New_vendornamesService.getAll({
      select: ['new_vendornameid', 'new_vendorname', 'new_vendorcode'],
      filter: 'statecode eq 0',
    }),
    'load vendors',
  )
  return rows
    .map((r) => ({ id: r.new_vendornameid, name: vendorDisplayName(r), code: r.new_vendorcode ?? '' }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

// One vendor by id, including inactive ones (an old audit may point to one).
export async function getVendorName(vendorId: string): Promise<string> {
  const row = unwrap(
    await New_vendornamesService.get(vendorId, { select: ['new_vendorname', 'new_vendorcode'] }),
    'load the vendor',
  )
  return vendorDisplayName(row)
}
