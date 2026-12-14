// Creates the Audit Item and Corrective Action Dataverse tables (plus the cr123 publisher).
//
// Usage (from my-app/):
//   node scripts/create-tables.ts --dry-run   # reads only, prints what WOULD be created
//   node scripts/create-tables.ts             # really creates things
//
// Auth: uses your `az login` session (az account get-access-token). No secrets are stored.
// Org URL: DATAVERSE_URL env var, or looked up from environmentId in power.config.json.
// Only erasable TypeScript syntax is used so Node can run this file directly.

import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'

const DRY_RUN = process.argv.includes('--dry-run')
const SOLUTION = 'InboundQualityAudit'
const PUBLISHER = { uniquename: 'cr123', friendlyname: 'CR123', customizationprefix: 'cr123', customizationoptionvalueprefix: 12300 }
const LCID = 1033

type Json = Record<string, unknown>

// ---------- helpers ----------

function az(args: string[]): string {
  // shell:true because on Windows `az` is az.cmd
  return execFileSync('az', args, { shell: true, encoding: 'utf8' }).trim()
}

function label(text: string): Json {
  return { '@odata.type': 'Microsoft.Dynamics.CRM.Label', LocalizedLabels: [{ '@odata.type': 'Microsoft.Dynamics.CRM.LocalizedLabel', Label: text, LanguageCode: LCID }] }
}

const optional = { Value: 'None', CanBeChanged: true, ManagedPropertyLogicalName: 'canmodifyrequirementlevelsettings' }

function attr(type: string, schemaName: string, display: string, extra: Json = {}): Json {
  return { '@odata.type': `Microsoft.Dynamics.CRM.${type}`, SchemaName: schemaName, DisplayName: label(display), RequiredLevel: optional, ...extra }
}

const text = (s: string, d: string, max: number) => attr('StringAttributeMetadata', s, d, { MaxLength: max, FormatName: { Value: 'Text' } })
const memo = (s: string, d: string, max = 4000) => attr('MemoAttributeMetadata', s, d, { MaxLength: max, Format: 'TextArea' })
const whole = (s: string, d: string) => attr('IntegerAttributeMetadata', s, d, { MinValue: 0, MaxValue: 100000, Format: 'None' })
const dateOnly = (s: string, d: string) => attr('DateTimeAttributeMetadata', s, d, { Format: 'DateOnly' })
const dateTime = (s: string, d: string) => attr('DateTimeAttributeMetadata', s, d, { Format: 'DateAndTime' })
const image = (s: string, d: string) => attr('ImageAttributeMetadata', s, d, { IsPrimaryImage: false, CanStoreFullImage: true })

function choice(s: string, d: string, options: string[]): Json {
  return attr('PicklistAttributeMetadata', s, d, {
    OptionSet: {
      '@odata.type': 'Microsoft.Dynamics.CRM.OptionSetMetadata',
      OptionSetType: 'Picklist',
      IsGlobal: false,
      Options: options.map((o, i) => ({ Value: PUBLISHER.customizationoptionvalueprefix * 10000 + i, Label: label(o) })),
    },
  })
}

function table(schemaName: string, display: string, plural: string, description: string, columns: Json[]): Json {
  return {
    '@odata.type': 'Microsoft.Dynamics.CRM.EntityMetadata',
    SchemaName: schemaName,
    DisplayName: label(display),
    DisplayCollectionName: label(plural),
    Description: label(description),
    OwnershipType: 'UserOwned',
    HasActivities: false,
    HasNotes: false,
    // Primary name column (the "Name" shown in lookups and lists)
    PrimaryNameAttribute: `${schemaName.split('_')[0]}_name`,
    Attributes: [
      attr('StringAttributeMetadata', `${schemaName.split('_')[0]}_name`, 'Name', {
        IsPrimaryName: true,
        MaxLength: 200,
        FormatName: { Value: 'Text' },
        RequiredLevel: { Value: 'ApplicationRequired', CanBeChanged: true, ManagedPropertyLogicalName: 'canmodifyrequirementlevelsettings' },
      }),
      ...columns,
    ],
  }
}

// ---------- table definitions ----------

const auditItem = table('cr123_AuditItem', 'Audit Item', 'Audit Items', 'One checklist line within an inbound audit, with its result and any defect found.', [
  whole('cr123_Sequence', 'Sequence'),
  choice('cr123_Result', 'Result', ['Pass', 'Fail', 'Not applicable']),
  choice('cr123_DefectSeverity', 'Defect Severity', ['Minor', 'Major', 'Critical']),
  memo('cr123_DefectDescription', 'Defect Description'),
  whole('cr123_QuantityAffected', 'Quantity Affected'),
  image('cr123_DefectPhoto', 'Defect Photo'),
])

const correctiveAction = table('cr123_CorrectiveAction', 'Corrective Action', 'Corrective Actions', 'Follow-up action raised for a failed audit item, reviewed and closed by a QA lead.', [
  choice('cr123_Status', 'Status', ['Open', 'In progress', 'Closed']),
  memo('cr123_ActionDescription', 'Action Description'),
  memo('cr123_RootCause', 'Root Cause'),
  memo('cr123_ResolutionNotes', 'Resolution Notes'),
  dateOnly('cr123_DueDate', 'Due Date'),
  dateTime('cr123_ClosedOn', 'Closed On'),
])

// Corrective Action -> Audit Item. (Lookups to Audit/Vendor are deliberately NOT created: those tables don't exist yet.)
const correctiveActionToAuditItem: Json = {
  '@odata.type': 'Microsoft.Dynamics.CRM.OneToManyRelationshipMetadata',
  SchemaName: 'cr123_audititem_correctiveaction',
  ReferencedEntity: 'cr123_audititem',
  ReferencingEntity: 'cr123_correctiveaction',
  Lookup: attr('LookupAttributeMetadata', 'cr123_AuditItem', 'Audit Item'),
  CascadeConfiguration: { Assign: 'NoCascade', Delete: 'RemoveLink', Merge: 'NoCascade', Reparent: 'NoCascade', Share: 'NoCascade', Unshare: 'NoCascade' },
}

// ---------- Dataverse access ----------

function resolveOrgUrl(): string {
  if (process.env.DATAVERSE_URL) return process.env.DATAVERSE_URL.replace(/\/$/, '')
  const { environmentId } = JSON.parse(readFileSync('power.config.json', 'utf8')) as { environmentId: string }
  const out = az(['rest', '--method', 'get', '--resource', 'https://api.bap.microsoft.com/', '--url',
    `"https://api.bap.microsoft.com/providers/Microsoft.BusinessAppPlatform/scopes/admin/environments/${environmentId}?api-version=2021-04-01"`, '-o', 'json'])
  const url = (JSON.parse(out) as { properties: { linkedEnvironmentMetadata?: { instanceUrl?: string } } }).properties.linkedEnvironmentMetadata?.instanceUrl
  if (!url) throw new Error('Could not find a Dataverse instance URL for this environment. Set DATAVERSE_URL.')
  return url.replace(/\/$/, '')
}

const ORG = resolveOrgUrl()
const API = `${ORG}/api/data/v9.2`
const TOKEN = az(['account', 'get-access-token', '--resource', ORG, '--query', 'accessToken', '-o', 'tsv'])

async function dv(method: 'GET' | 'POST', path: string, body?: Json): Promise<{ status: number; json: Json | null; entityId: string | null }> {
  const res = await fetch(`${API}/${path}`, {
    method,
    headers: { Authorization: `Bearer ${TOKEN}`, 'OData-Version': '4.0', Accept: 'application/json', 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  const raw = await res.text()
  if (!res.ok && res.status !== 404) throw new Error(`${method} ${path} -> ${res.status}: ${raw}`)
  const header = res.headers.get('OData-EntityId')
  return { status: res.status, json: raw ? (JSON.parse(raw) as Json) : null, entityId: header?.match(/\(([^)]+)\)/)?.[1] ?? null }
}

async function tableMetadataId(logicalName: string): Promise<string | null> {
  const r = await dv('GET', `EntityDefinitions(LogicalName='${logicalName}')?$select=MetadataId`)
  return r.status === 404 ? null : (r.json?.MetadataId as string)
}

async function publisherExists(): Promise<boolean> {
  const r = await dv('GET', `publishers?$select=publisherid&$filter=customizationprefix eq '${PUBLISHER.customizationprefix}'`)
  return ((r.json?.value as unknown[]) ?? []).length > 0
}

// ---------- plan / run ----------

function step(msg: string) {
  console.log(`${DRY_RUN ? '[dry-run] would: ' : ''}${msg}`)
}

async function ensureTable(def: Json): Promise<string> {
  const logical = (def.SchemaName as string).toLowerCase()
  const existing = await tableMetadataId(logical)
  if (existing) {
    console.log(`skip: table ${logical} already exists`)
    return existing
  }
  const cols = (def.Attributes as Json[]).map((a) => `${(a.SchemaName as string).toLowerCase()} (${(a['@odata.type'] as string).replace('Microsoft.Dynamics.CRM.', '').replace('AttributeMetadata', '')})`)
  step(`create table ${logical} with columns:\n      ${cols.join('\n      ')}`)
  if (DRY_RUN) return '<new>'
  const r = await dv('POST', 'EntityDefinitions', def)
  return r.entityId as string
}

async function main() {
  console.log(`Org:      ${ORG}`)
  console.log(`Solution: ${SOLUTION}`)
  console.log(`Mode:     ${DRY_RUN ? 'DRY RUN (no changes will be made)' : 'LIVE'}\n`)

  if (await publisherExists()) {
    console.log(`skip: publisher with prefix ${PUBLISHER.customizationprefix} already exists`)
  } else {
    step(`create publisher ${JSON.stringify(PUBLISHER)}`)
    if (!DRY_RUN) await dv('POST', 'publishers', PUBLISHER)
  }

  const itemId = await ensureTable(auditItem)
  const actionId = await ensureTable(correctiveAction)

  const hasRel = (await dv('GET', `RelationshipDefinitions(SchemaName='cr123_audititem_correctiveaction')?$select=SchemaName`)).status !== 404
  if (hasRel) {
    console.log('skip: relationship cr123_audititem_correctiveaction already exists')
  } else {
    step('create lookup cr123_correctiveaction.cr123_audititem -> cr123_audititem  (bind with "cr123_AuditItem@odata.bind": "/cr123_audititems(<guid>)")')
    if (!DRY_RUN) await dv('POST', 'RelationshipDefinitions', correctiveActionToAuditItem)
  }

  // Tables are created outside the solution (its publisher is 'new', not cr123), then added to it.
  for (const [name, id] of [['cr123_audititem', itemId], ['cr123_correctiveaction', actionId]] as const) {
    step(`add table ${name} to solution ${SOLUTION}`)
    if (!DRY_RUN) {
      await dv('POST', 'AddSolutionComponent', { ComponentId: id, ComponentType: 1, SolutionUniqueName: SOLUTION, AddRequiredComponents: false })
    }
  }

  console.log(DRY_RUN ? '\nDry run finished. Nothing was changed.' : '\nDone.')
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err)
  process.exit(1)
})
