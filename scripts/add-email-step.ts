// Adds an Office 365 Outlook "Send an email (V2)" step to the existing cloud flow
// "IQA - Failed audit creates corrective action", via the Dataverse Web API.
//
// Usage (from my-app/):
//   node scripts/add-email-step.ts --dry-run   # read-only checks; prints the new email action and the
//                                               # connectionReferences change; updates nothing
//   node scripts/add-email-step.ts             # backs up, turns the flow off (if on), updates, turns it back on
//
// Auth: your `az login` session (az account get-access-token). The token is kept in memory
// only - never printed, logged or written to disk.
// Only erasable TypeScript syntax is used so Node can run this file directly.
//
// WHERE EACH SHAPE COMES FROM:
//   [TEMP]  Copied from the designer-built "Send an email (V2)" step in "IQA - TEMP shape copy":
//           host shared_office365 / SendEmailV2, parameter keys emailMessage/To, /Subject, /Body,
//           /Importance, and the shared_office365 connectionReferences entry.
//   [FLOW]  Read from the live flow: step names, and the vendor/score expressions used by its Teams step.
//   [Learn] Microsoft Learn "Work with cloud flows using code": PATCH workflows(id) with If-Match: *;
//           statecode 0 = Draft (Off), 1 = Activated (On). Workflow table reference: statuscode 1 = Draft,
//           2 = Activated (set together with statecode).

import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'

const DRY_RUN = process.argv.includes('--dry-run')
const ORG = (process.env.DATAVERSE_URL ?? 'https://org6dfa3e19.crm8.dynamics.com').replace(/\/$/, '')
const API = `${ORG}/api/data/v9.2`
const SOLUTION = 'InboundQualityAudit'
const FLOW_NAME = 'IQA - Failed audit creates corrective action'

const EMAIL_TO = 'sohail.sk@xebia.com'
const EMAIL_IMPORTANCE = 'High' // TEMP step saved "Normal" in this same field; the designer's choices are Low / Normal / High

const EMAIL_ACTION = 'Send_failed_audit_email'
const CONDITION = 'Condition_no_action_yet' // [FLOW] the "If yes" branch lives here
const TEAMS_STEP = 'Post_Teams_alert' // [FLOW] the email runs after this
const VENDOR_STEP = 'Get_vendor' // [FLOW] "Get a row by ID" on the vendor
const OUTLOOK_API = 'shared_office365' // [TEMP]

const BACKUP_DIR = 'scripts/backups'

type Json = Record<string, unknown>

// ---------- helpers ----------

function az(args: string[]): string {
  // shell:true because on Windows `az` is az.cmd
  return execFileSync('az', args, { shell: true, encoding: 'utf8' }).trim()
}

const TOKEN = az(['account', 'get-access-token', '--resource', ORG, '--query', 'accessToken', '-o', 'tsv'])

async function dv(
  method: 'GET' | 'PATCH',
  path: string,
  body?: Json,
  extraHeaders: Record<string, string> = {},
): Promise<Json | null> {
  const res = await fetch(`${API}/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      'OData-MaxVersion': '4.0',
      'OData-Version': '4.0',
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...extraHeaders,
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const raw = await res.text()
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${raw}`)
  return raw ? (JSON.parse(raw) as Json) : null
}

const rows = async (path: string) => ((await dv('GET', path))?.value as Json[]) ?? []

class Stop extends Error {}

// Every action name in the definition, including those nested in conditions/scopes.
function allActionNames(actions: Json | undefined, out: string[] = []): string[] {
  for (const [name, action] of Object.entries(actions ?? {})) {
    out.push(name)
    const a = action as Json
    allActionNames(a.actions as Json | undefined, out)
    allActionNames((a.else as Json | undefined)?.actions as Json | undefined, out)
  }
  return out
}

// ---------- the new step ----------

const T = (column: string) => `triggerOutputs()?['body/${column}']`

// [FLOW] same expressions as the existing Teams message
const VENDOR_EXPR =
  `if(empty(outputs('${VENDOR_STEP}')?['body/new_vendorname']), ` +
  `coalesce(outputs('${VENDOR_STEP}')?['body/new_vendorcode'], 'Unknown vendor'), ` +
  `outputs('${VENDOR_STEP}')?['body/new_vendorname'])`
const SCORE_EXPR = `if(equals(${T('new_score')}, null), 'No score', concat(string(${T('new_score')}), '%'))`

function emailAction(): Json {
  return {
    // Same condition as Teams: Teams itself only runs when the corrective action was created,
    // so "after Teams, whether it succeeded or failed" = "only when the action was created".
    runAfter: { [TEAMS_STEP]: ['Succeeded', 'Failed'] },
    metadata: {},
    type: 'OpenApiConnection', // [TEMP]
    inputs: {
      host: { connectionName: OUTLOOK_API, operationId: 'SendEmailV2', apiId: `/providers/Microsoft.PowerApps/apis/${OUTLOOK_API}` }, // [TEMP]
      parameters: {
        'emailMessage/To': EMAIL_TO, // [TEMP] key
        'emailMessage/Subject': `Inbound audit failed - Shipment @{${T('new_shipmentref')}}`, // [TEMP] key
        'emailMessage/Body': // [TEMP] key; HTML
          `<p><strong>An inbound audit has failed</strong> and a corrective action was created.</p>` +
          `<p>Shipment: @{${T('new_shipmentref')}}<br>` +
          `PO number: @{${T('new_ponumber')}}<br>` +
          `Vendor: @{${VENDOR_EXPR}}<br>` +
          `Score: @{${SCORE_EXPR}}<br>` +
          `Result: Fail</p>` +
          `<p>Please review it in the QA review queue in the Inbound Quality Audit app.</p>`,
        'emailMessage/Importance': EMAIL_IMPORTANCE, // [TEMP] key
      },
      authentication: "@parameters('$authentication')", // [TEMP]
    },
  }
}

// [TEMP]
const outlookConnectionReference = (logicalName: string): Json => ({
  runtimeSource: 'embedded',
  connection: { connectionReferenceLogicalName: logicalName },
  api: { name: OUTLOOK_API },
})

// ---------- checks (read-only) ----------

async function solutionId(): Promise<string> {
  const found = await rows(`solutions?$select=solutionid&$filter=uniquename eq '${SOLUTION}'`)
  if (!found[0]) throw new Stop(`Solution ${SOLUTION} was not found in ${ORG}.`)
  return found[0].solutionid as string
}

async function solutionObjectIds(solId: string): Promise<Set<string>> {
  const comps = await rows(`solutioncomponents?$select=objectid&$filter=_solutionid_value eq ${solId}`)
  return new Set(comps.map((c) => (c.objectid as string).toLowerCase()))
}

async function findFlow(inSolution: Set<string>): Promise<string> {
  const same = await rows(`workflows?$select=workflowid&$filter=category eq 5 and name eq '${FLOW_NAME.replace(/'/g, "''")}'`)
  const ours = same.filter((w) => inSolution.has((w.workflowid as string).toLowerCase()))
  if (ours.length === 0) throw new Stop(`No flow named "${FLOW_NAME}" in ${SOLUTION}. Create it first (scripts/create-flow.ts).`)
  if (ours.length > 1) throw new Stop(`${ours.length} flows named "${FLOW_NAME}" are in ${SOLUTION}; not sure which to update.`)
  return ours[0].workflowid as string
}

// The Outlook connection reference must be IN the solution and have a connection.
async function findOutlookReference(inSolution: Set<string>): Promise<string> {
  const refs = await rows(
    `connectionreferences?$select=connectionreferenceid,connectionreferencelogicalname,connectionid` +
      `&$filter=connectorid eq '/providers/Microsoft.PowerApps/apis/${OUTLOOK_API}'`,
  )
  const ours = refs.filter((r) => inSolution.has((r.connectionreferenceid as string).toLowerCase()))
  if (ours.length === 0) {
    const elsewhere = refs.map((r) => r.connectionreferencelogicalname).join(', ')
    throw new Stop(
      `No Office 365 Outlook connection reference is in ${SOLUTION}.` +
        (elsewhere ? ` Found outside the solution: ${elsewhere} - add it to the solution (Add existing > Connection reference).` : ''),
    )
  }
  if (ours.length > 1)
    throw new Stop(`More than one Office 365 Outlook connection reference is in ${SOLUTION}: ${ours.map((r) => r.connectionreferencelogicalname).join(', ')}.`)
  const ref = ours[0]
  if (!ref.connectionid) throw new Stop(`Connection reference ${ref.connectionreferencelogicalname} has no connection selected.`)
  console.log(`ok:   Outlook connection reference ${ref.connectionreferencelogicalname} (in the solution, has a connection)`)
  return ref.connectionreferencelogicalname as string
}

// ---------- state changes ----------

// [Learn] PATCH with If-Match: *. statecode/statuscode pairs: Off = 0/1, On = 1/2.
async function setOn(flowId: string, on: boolean) {
  await dv('PATCH', `workflows(${flowId})`, on ? { statecode: 1, statuscode: 2 } : { statecode: 0, statuscode: 1 }, { 'If-Match': '*' })
}

// ---------- main ----------

async function main() {
  console.log(`Org:      ${ORG}`)
  console.log(`Solution: ${SOLUTION}`)
  console.log(`Flow:     ${FLOW_NAME}`)
  console.log(`Mode:     ${DRY_RUN ? 'DRY RUN (read-only, nothing is updated)' : 'LIVE'}\n`)

  const solId = await solutionId()
  const inSolution = await solutionObjectIds(solId)
  const flowId = await findFlow(inSolution)

  const flow = (await dv('GET', `workflows(${flowId})?$select=name,statecode,statuscode,modifiedon,clientdata`)) as Json
  const oldClientData = flow.clientdata as string
  const clientdata = JSON.parse(oldClientData) as Json
  const properties = clientdata.properties as Json
  const definition = properties.definition as Json
  const actions = definition.actions as Json
  console.log(`ok:   flow ${flowId} found (${flow.statecode === 1 ? 'ON' : 'OFF'}, last modified ${flow.modifiedon})`)

  // Safe to re-run: stop if the email step is already there.
  if (allActionNames(actions).includes(EMAIL_ACTION))
    throw new Stop(`The flow already has a step named ${EMAIL_ACTION}. Nothing to do.`)

  const condition = actions[CONDITION] as Json | undefined
  const ifYes = condition?.actions as Json | undefined
  if (!ifYes) throw new Stop(`The flow has no "${CONDITION}" condition. Was it changed in the designer?`)
  if (!ifYes[TEAMS_STEP]) throw new Stop(`"${TEAMS_STEP}" is not in the "If yes" branch of ${CONDITION}. Was it renamed?`)
  if (!ifYes[VENDOR_STEP]) throw new Stop(`"${VENDOR_STEP}" is not in the "If yes" branch of ${CONDITION}. Was it renamed?`)
  console.log(`ok:   "If yes" branch has ${VENDOR_STEP} and ${TEAMS_STEP}`)

  const outlookRef = await findOutlookReference(inSolution)

  // connectionReferences change
  const connRefs = (properties.connectionReferences as Json | undefined) ?? {}
  const existing = connRefs[OUTLOOK_API] as Json | undefined
  const existingName = (existing?.connection as Json | undefined)?.connectionReferenceLogicalName
  let connRefChange: string
  if (existing && existingName !== outlookRef)
    throw new Stop(`The flow already maps ${OUTLOOK_API} to ${String(existingName)}, not ${outlookRef}. Not changing it.`)
  if (existing) {
    connRefChange = `none: connectionReferences.${OUTLOOK_API} already points to ${outlookRef}`
  } else {
    connRefs[OUTLOOK_API] = outlookConnectionReference(outlookRef)
    properties.connectionReferences = connRefs
    connRefChange = `add connectionReferences.${OUTLOOK_API}`
  }

  const newAction = emailAction()
  ifYes[EMAIL_ACTION] = newAction
  const newClientData = JSON.stringify(clientdata)

  if (DRY_RUN) {
    console.log(`\n--- new action "${EMAIL_ACTION}" (inside ${CONDITION} > If yes) ---`)
    console.log(JSON.stringify(newAction, null, 2))
    console.log(`\n--- connectionReferences change: ${connRefChange} ---`)
    if (!existing) console.log(JSON.stringify({ [OUTLOOK_API]: connRefs[OUTLOOK_API] }, null, 2))
    console.log('\nDry run finished. Nothing was updated.')
    return
  }

  // 1. Back up the current definition first.
  mkdirSync(BACKUP_DIR, { recursive: true })
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const backupFile = `${BACKUP_DIR}/flow-clientdata-${stamp}.json`
  writeFileSync(
    backupFile,
    JSON.stringify(
      { workflowid: flowId, name: flow.name, statecode: flow.statecode, statuscode: flow.statuscode, modifiedon: flow.modifiedon, clientdata: oldClientData },
      null,
      2,
    ),
  )
  console.log(`\nbackup: ${backupFile}`)

  // 2. Don't overwrite edits someone made in the designer since we read the flow.
  const latest = (await dv('GET', `workflows(${flowId})?$select=modifiedon`)) as Json
  if (latest.modifiedon !== flow.modifiedon) throw new Stop('The flow was changed while this script ran. Run it again.')

  const wasOn = flow.statecode === 1
  if (wasOn) {
    await setOn(flowId, false)
    console.log('off:    flow turned off')
  }

  // 3. Update the definition.
  try {
    await dv('PATCH', `workflows(${flowId})`, { clientdata: newClientData }, { 'If-Match': '*' })
    console.log(`update: added ${EMAIL_ACTION}${existing ? '' : ` and the ${OUTLOOK_API} connection reference`}`)
  } catch (err) {
    if (wasOn) {
      try {
        await setOn(flowId, true) // old definition is unchanged, so turn it back on as it was
        console.error('Update failed; the flow was turned back on with its old definition.')
      } catch {
        console.error('Update failed AND the flow could not be turned back on. Turn it on in the designer.')
      }
    }
    throw err
  }

  // 4. Turn it back on if it was on.
  if (wasOn) {
    try {
      await setOn(flowId, true)
      console.log('on:     flow turned back on')
    } catch (err) {
      console.error(
        `The email step was added, but the flow could not be turned back on:\n  ${err instanceof Error ? err.message : String(err)}\n` +
          'Open it in the designer to see what it needs, then turn it on.',
      )
      process.exit(1)
    }
  }

  console.log(`\nDone. Backup of the old definition: ${backupFile}`)
}

main().catch((err: unknown) => {
  console.error(err instanceof Stop ? `STOPPED: ${err.message}` : err instanceof Error ? err.message : err)
  process.exit(1)
})
