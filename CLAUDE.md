# Project: Inbound Quality Audit – Power Apps code app
Purpose: Tablet app for auditors at a distribution center to audit inbound shipments. Auditors scan a shipment, complete a checklist, log defects with photos, and submit. Failed audits are handled by a separate Power Automate flow (not in this app). QA leads review and close corrective actions in the app.

Stack:
- Power Apps code app (React + TypeScript + Vite template from Microsoft)
- @microsoft/power-apps client library; data access ONLY through the generated services in src/generated/
- Fluent UI React v9 (@fluentui/react-components) for all UI
- React Router for navigation
- Dataverse tables in sk-dev, solution InboundQualityAudit. Prefixes are MIXED — use these exact logical names, never assume a single prefix:
  - new_vendorname (Vendor)
  - new_checklisttemplate (Checklist template)
  - new_audit (Audit)
  - cr123_audititem (Audit Item)
  - cr123_correctiveaction (Corrective Action)
  - new_defectphoto (Defect Photo: one row per photo, lookup new_AuditItem -> cr123_audititem, image column new_photo)
- Column prefixes may also be mixed (new_ vs cr123_), even within related tables. Always take column and navigation property names from the generated model in src/generated/models/, never from the table prefix.
- Office 365 Users connector for the signed-in user

Rules:
- I am new to code apps. Explain what you changed and why in plain words after each task.
- Follow current Microsoft Learn docs for Power Apps code apps. Do not invent SDK methods; read the generated service and model files before using them.
- Wait for the Power Apps SDK to finish initializing before any data call.
- On create, never send read-only/system columns (primary key, owner fields).
- On update, send only the columns that changed.
- Set lookups with the @odata.bind pattern, e.g. "new_Vendor@odata.bind": "/new_vendornames(<guid>)". Check the exact navigation property name in the generated model.
- Never hardcode secrets, environment IDs, or connection IDs in components.
- Keep components small: one screen per file in src/screens/, shared parts in src/components/, data functions in src/data/.
- Design for a 10-inch tablet first: large touch targets (min 44px), works one-handed.
- Handle loading and error states on every screen.
- Do not run pac code push unless I ask.
