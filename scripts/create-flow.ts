// Creates the Power Automate cloud flow "IQA - Failed audit creates corrective action"
// in the InboundQualityAudit solution, turned OFF (draft), via the Dataverse Web API.
//
// Usage (from my-app/):
//   node scripts/create-flow.ts --dry-run   # read-only checks + prints the full flow JSON; creates nothing
//   node scripts/create-flow.ts             # really creates the flow (OFF)
//
// Auth: your `az login` session (az account get-access-token). The token is kept in memory
// only - never printed, logged or written to disk.
// Org URL: DATAVERSE_URL env var, otherwise sk-dev below.
// Only erasable TypeScript syntax is used so Node can run this file directly.
//
// WHERE EACH SHAPE COMES FROM (so nothing is silently guessed):
//   [Learn] Microsoft Learn "Work with cloud flows using code" (manage-flows-with-code):
//           POST /workflows with category 5, type 1, primaryentity "none", clientdata string;
//           flows created this way start as statecode 0 (Draft/Off); ListRecords with entityName/$select/$top.
//   [TEMP]  Copied from the designer-built flow "IQA - TEMP shape copy" in this solution:
//           connectionReferences block, Dataverse trigger (OpenApiConnectionWebhook /
//           SubscribeWebhookTrigger, message 3 = Modified, scope 4 = Organization), Teams
//           PostMessageToConversation (poster / location / body/recipient / body/messageBody).
//   [Logic] Standard Logic Apps workflow definition language (If condition, runAfter,
//           runtimeConfiguration.concurrency).
//   [CHECK] Not shown in TEMP or Learn: written to match the Dataverse connector, but CHECK
//           these in the designer before turning the flow on (see the list printed at the end).
//
// Tables/columns/choices come from src/generated/models and src/data/choices.ts.

import { execFileSync } from 'node:child_process'

const DRY_RUN = process.argv.includes('--dry-run')
const ORG = (process.env.DATAVERSE_URL ?? 'https://org6dfa3e19.crm8.dynamics.com').replace(/\/$/, '')
const API = `${ORG}/api/data/v9.2`
const SOLUTION = 'InboundQualityAudit'
const FLOW_NAME = 'IQA - Failed audit creates corrective action'
const TEAMS_RECIPIENT = 'sohail.sk@xebia.com;' // [TEMP] the designer stores recipients ';'-separated

// Connection references in the solution (logical names read from sk-dev, not the display names).
const CONNREF_DATAVERSE = 'new_sharedcommondataserviceforapps_4283e'
const CONNREF_TEAMS = 'new_sharedteams_c6d9a'

// From src/data/choices.ts
const AUDIT_STATUS_SUBMITTED = 100000001 // AuditStatusChoice.Submitted (new_audit.new_status)
const AUDIT_RESULT_FAIL = 100000001 // AuditResultChoice.Fail (new_audit.new_result)
const CA_STATUS_OPEN = 123000000 // CorrectiveActionStatusChoice.Open (cr123_correctiveaction.cr123_status)

const WORKFLOW_COMPONENT_TYPE = 29 // solutioncomponents.componenttype of the TEMP flow in this solution

type Json = Record<string, unknown>

// ---------- helpers ----------

function az(args: string[]): string {
  // shell:true because on Windows `az` is az.cmd
  return execFileSync('az', args, { shell: true, encoding: 'utf8' }).trim()
}

const TOKEN = az(['account', 'get-access-token', '--resource', ORG, '--query', 'accessToken', '-o', 'tsv'])

async function dv(
  method: 'GET' | 'POST',
  path: string,
  body?: Json,
  extraHeaders: Record<string, string> = {},
): Promise<{ status: number; json: Json | null; entityId: string | null }> {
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
  const header = res.headers.get('OData-EntityId')
  return { status: res.status, json: raw ? (JSON.parse(raw) as Json) : null, entityId: header?.match(/\(([^)]+)\)/)?.[1] ?? null }
}

const rows = (r: { json: Json | null }) => ((r.json?.value as Json[]) ?? [])

class Stop extends Error {}

// ---------- flow definition ----------

const DV = 'shared_commondataserviceforapps'
const TEAMS = 'shared_teams'

// Trigger outputs: the changed Audit row (logical column names, lookups as _<name>_value).
const T = (column: string) => `triggerOutputs()?['body/${column}']`

function buildClientData(): Json {
  // [TEMP]
  const connectionReferences = {
    [DV]: { runtimeSource: 'embedded', connection: { connectionReferenceLogicalName: CONNREF_DATAVERSE }, api: { name: DV } },
    [TEAMS]: { runtimeSource: 'embedded', connection: { connectionReferenceLogicalName: CONNREF_TEAMS }, api: { name: TEAMS } },
  }

  const dvHost = (operationId: string) => ({
    connectionName: DV,
    operationId,
    apiId: `/providers/Microsoft.PowerApps/apis/${DV}`,
  })

  const triggers = {
    When_an_audit_is_submitted_as_Fail: {
      metadata: {},
      type: 'OpenApiConnectionWebhook', // [TEMP]
      inputs: {
        host: dvHost('SubscribeWebhookTrigger'), // [TEMP]
        parameters: {
          'subscriptionRequest/message': 3, // [TEMP] 3 = Modified
          'subscriptionRequest/entityname': 'new_audit', // [TEMP] key; the TEMP flow had the system "audit" table by mistake
          'subscriptionRequest/scope': 4, // [TEMP] 4 = Organization
          'subscriptionRequest/filteringattributes': 'new_status', // [CHECK] "Select columns"
          'subscriptionRequest/filterexpression': `new_status eq ${AUDIT_STATUS_SUBMITTED} and new_result eq ${AUDIT_RESULT_FAIL}`, // [CHECK] "Filter rows"
        },
        authentication: "@parameters('$authentication')", // [TEMP]
      },
      runtimeConfiguration: { concurrency: { runs: 1 } }, // [Logic] trigger concurrency = 1
    },
  }

  const auditName = `if(empty(${T('new_auditno')}), ${T('new_shipmentref')}, ${T('new_auditno')})`
  const vendorName =
    `if(empty(outputs('Get_vendor')?['body/new_vendorname']), ` +
    `coalesce(outputs('Get_vendor')?['body/new_vendorcode'], 'Unknown vendor'), ` +
    `outputs('Get_vendor')?['body/new_vendorname'])`
  const score = `if(equals(${T('new_score')}, null), 'No score', concat(string(${T('new_score')}), '%'))`

  const actions = {
    // Is there already a corrective action for this audit? (the app's QA queue may have created one)
    List_existing_corrective_actions: {
      runAfter: {},
      metadata: {},
      type: 'OpenApiConnection', // [Learn]
      inputs: {
        host: dvHost('ListRecords'), // [Learn]
        parameters: {
          entityName: 'cr123_correctiveactions', // [Learn] entity SET name
          $select: 'cr123_correctiveactionid', // [Learn]
          $filter: `_new_audit_value eq @{${T('new_auditid')}}`, // [CHECK] key name "$filter"
          $top: 1, // [Learn]
        },
        authentication: "@parameters('$authentication')",
      },
    },

    // Only continue when that list is empty: prevents duplicate actions.
    Condition_no_action_yet: {
      runAfter: { List_existing_corrective_actions: ['Succeeded'] },
      type: 'If', // [Logic]
      expression: {
        equals: [`@length(outputs('List_existing_corrective_actions')?['body/value'])`, 0],
      },
      actions: {
        Create_corrective_action: {
          runAfter: {},
          metadata: {},
          type: 'OpenApiConnection',
          inputs: {
            host: dvHost('CreateRecord'), // [CHECK] operationId for "Add a new row"
            parameters: {
              entityName: 'cr123_correctiveactions',
              'item/cr123_name': `Action for @{${auditName}}`, // [CHECK] "item/<column>" keys
              'item/new_Audit@odata.bind': `/new_audits(@{${T('new_auditid')}})`, // [CHECK] lookup key/value format
              'item/cr123_status': CA_STATUS_OPEN,
              'item/cr123_duedate': `@{formatDateTime(addDays(utcNow(), 3), 'yyyy-MM-dd')}`, // date-only column
              // Owner (new_owneremail) and action type (new_actiontypev) are left empty on purpose.
              // cr123_AuditItem is never written.
            },
            authentication: "@parameters('$authentication')",
          },
        },

        // Vendor name for the Teams message (the audit only holds the vendor's id).
        Get_vendor: {
          runAfter: { Create_corrective_action: ['Succeeded'] },
          metadata: {},
          type: 'OpenApiConnection',
          inputs: {
            host: dvHost('GetItem'), // [CHECK] operationId for "Get a row by ID"
            parameters: {
              entityName: 'new_vendornames',
              recordId: `@${T('_new_vendor_value')}`, // [CHECK] key name "recordId"
              $select: 'new_vendorname,new_vendorcode',
            },
            authentication: "@parameters('$authentication')",
          },
        },

        // Runs even if the vendor lookup failed, but NOT if creating the action failed.
        Post_Teams_alert: {
          runAfter: { Get_vendor: ['Succeeded', 'Failed'] }, // [Logic]
          metadata: {},
          type: 'OpenApiConnection', // [TEMP]
          inputs: {
            host: { connectionName: TEAMS, operationId: 'PostMessageToConversation', apiId: `/providers/Microsoft.PowerApps/apis/${TEAMS}` }, // [TEMP]
            parameters: {
              poster: 'Flow bot', // [TEMP]
              location: 'Chat with Flow bot', // [TEMP]
              'body/recipient': TEAMS_RECIPIENT, // [TEMP]
              'body/messageBody': // [TEMP] key; HTML body
                `<p><strong>Inbound audit failed</strong> - a corrective action was created.</p>` +
                `<p>Shipment: @{${T('new_shipmentref')}}<br>` +
                `Vendor: @{${vendorName}}<br>` +
                `Score: @{${score}}<br>` +
                `Result: Fail</p>`,
            },
            authentication: "@parameters('$authentication')",
          },
        },
      },
      else: { actions: {} },
    },
  }

  return {
    properties: {
      connectionReferences,
      definition: {
        $schema: 'https://schema.management.azure.com/providers/Microsoft.Logic/schemas/2016-06-01/workflowdefinition.json#',
        contentVersion: '1.0.0.0',
        parameters: {
          $connections: { defaultValue: {}, type: 'Object' },
          $authentication: { defaultValue: {}, type: 'SecureObject' },
        },
        triggers,
        actions,
      },
    },
    schemaVersion: '1.0.0.0', // [TEMP] outside "properties", as the designer saved it
  }
}

// ---------- checks (read-only) ----------

async function solutionId(): Promise<string> {
  const found = rows(await dv('GET', `solutions?$select=solutionid&$filter=uniquename eq '${SOLUTION}'`))
  if (!found[0]) throw new Stop(`Solution ${SOLUTION} was not found in ${ORG}.`)
  return found[0].solutionid as string
}

async function inSolution(objectId: string, solId: string): Promise<boolean> {
  return rows(await dv('GET', `solutioncomponents?$select=componenttype&$filter=objectid eq ${objectId} and _solutionid_value eq ${solId}`)).length > 0
}

async function checkConnectionReference(logicalName: string, solId: string) {
  const found = rows(
    await dv('GET', `connectionreferences?$select=connectionreferenceid,connectionid,statecode&$filter=connectionreferencelogicalname eq '${logicalName}'`),
  )
  const ref = found[0]
  if (!ref) throw new Stop(`Connection reference ${logicalName} does not exist.`)
  if (!ref.connectionid) throw new Stop(`Connection reference ${logicalName} has no connection selected.`)
  if (!(await inSolution(ref.connectionreferenceid as string, solId)))
    throw new Stop(`Connection reference ${logicalName} exists but is not in solution ${SOLUTION}.`)
  console.log(`ok:   connection reference ${logicalName} (has a connection, in the solution)`)
}

async function checkNoExistingFlow(solId: string) {
  const same = rows(
    await dv('GET', `workflows?$select=workflowid,statecode&$filter=category eq 5 and name eq '${FLOW_NAME.replace(/'/g, "''")}'`),
  )
  for (const w of same) {
    if (await inSolution(w.workflowid as string, solId))
      throw new Stop(`A flow named "${FLOW_NAME}" already exists in ${SOLUTION} (workflowid ${w.workflowid}). Not creating a second one.`)
  }
  if (same.length > 0) console.log(`note: ${same.length} flow(s) with this name exist OUTSIDE the solution; they are not touched.`)
  console.log(`ok:   no flow named "${FLOW_NAME}" in ${SOLUTION}`)
}

// ---------- main ----------

async function main() {
  console.log(`Org:      ${ORG}`)
  console.log(`Solution: ${SOLUTION}`)
  console.log(`Mode:     ${DRY_RUN ? 'DRY RUN (read-only checks, nothing is created)' : 'LIVE'}\n`)

  const solId = await solutionId()
  await checkConnectionReference(CONNREF_DATAVERSE, solId)
  await checkConnectionReference(CONNREF_TEAMS, solId)
  await checkNoExistingFlow(solId)

  const clientdata = buildClientData()
  // [Learn] required properties; statecode is not sent: flows created this way start as 0 (Draft/Off).
  const workflow: Json = {
    category: 5,
    name: FLOW_NAME,
    type: 1,
    description:
      'When an Audit is Submitted with Result = Fail and has no corrective action yet, creates an Open corrective action (due in 3 days) and posts a Teams alert.',
    primaryentity: 'none',
    clientdata: JSON.stringify(clientdata),
  }

  if (DRY_RUN) {
    console.log('\n--- workflow record that WOULD be created (clientdata shown expanded) ---')
    console.log(JSON.stringify({ ...workflow, clientdata }, null, 2))
    console.log('\nDry run finished. Nothing was created.')
    return
  }

  const created = await dv('POST', 'workflows', workflow, { 'MSCRM.SolutionUniqueName': SOLUTION })
  const id = created.entityId
  if (!id) throw new Error('The flow was created but no workflowid came back in OData-EntityId.')
  console.log(`\ncreated: flow ${id} (OFF / draft)`)

  // Belt and braces: make sure it really landed in the solution.
  if (!(await inSolution(id, solId))) {
    await dv('POST', 'AddSolutionComponent', {
      ComponentId: id,
      ComponentType: WORKFLOW_COMPONENT_TYPE,
      SolutionUniqueName: SOLUTION,
      AddRequiredComponents: false,
    })
    console.log(`added:  flow to solution ${SOLUTION}`)
  }

  console.log(`
Next: open Solutions > ${SOLUTION} > Cloud flows > "${FLOW_NAME}" in the designer and check:
  - Trigger: table Audits (new_audit), change type Modified, scope Organization,
    Select columns = new_status, Filter rows = new_status eq ${AUDIT_STATUS_SUBMITTED} and new_result eq ${AUDIT_RESULT_FAIL}.
    Settings > Concurrency control on, degree 1.
  - List rows / Add a new row / Get a row by ID show the right table and fields
    (Audit lookup set, Status = Open, Due date expression, owner and action type empty).
  - Teams step: Flow bot, chat to ${TEAMS_RECIPIENT.replace(';', '')}.
Then turn the flow on.`)
}

main().catch((err: unknown) => {
  console.error(err instanceof Stop ? `STOPPED: ${err.message}` : err instanceof Error ? err.message : err)
  process.exit(1)
})
