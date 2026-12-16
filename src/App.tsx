import { lazy, Suspense, useEffect, useState } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { MessageBar, MessageBarBody, MessageBarTitle, Spinner } from '@fluentui/react-components'
import { getContext } from '@microsoft/power-apps/app'
import Layout from './components/Layout'
import Home from './screens/Home'
import Scan from './screens/Scan'
import Checklist from './screens/Checklist'
import { AuditDraftProvider } from './context/AuditDraftContext'
import Summary from './screens/Summary'
import QaQueue from './screens/QaQueue'
import ActionDetail from './screens/ActionDetail'
import QaGuard from './components/QaGuard'

// TEMPORARY: data layer test page, only in dev builds. Delete with src/screens/DevTest.tsx.
const DevTest = import.meta.env.DEV ? lazy(() => import('./screens/DevTest')) : null

type SdkState =
  | { status: 'loading' }
  | { status: 'ready'; userName?: string }
  | { status: 'error'; title: string; message: string }

const SDK_TIMEOUT_MS = 15_000

function App() {
  const [sdk, setSdk] = useState<SdkState>({ status: 'loading' })

  // getContext() resolves once the Power Apps host is ready, so it is our gate.
  // It never settles when there is no host (e.g. localhost opened directly instead of
  // the Local Play URL), so we give up after SDK_TIMEOUT_MS and say so.
  useEffect(() => {
    let cancelled = false
    let timedOut = false

    const timer = setTimeout(() => {
      timedOut = true
      console.error(
        `Power Apps SDK initialization timed out: getContext() did not settle within ${SDK_TIMEOUT_MS / 1000}s. ` +
          'Is the app open through the Local Play URL (apps.powerapps.com/play/...)? ' +
          'If getContext() fails or finishes later, that will be logged below.',
      )
      if (!cancelled)
        setSdk({
          status: 'error',
          title: 'Initialization timed out',
          message: `The Power Apps SDK did not finish starting within ${SDK_TIMEOUT_MS / 1000} seconds. Open the app through the Local Play URL, not localhost directly. Details are in the browser console.`,
        })
    }, SDK_TIMEOUT_MS)

    getContext()
      .then((ctx) => {
        if (timedOut) {
          console.warn('Power Apps SDK getContext() resolved AFTER the timeout:', ctx)
          return
        }
        clearTimeout(timer)
        if (!cancelled) setSdk({ status: 'ready', userName: ctx.user.fullName })
      })
      .catch((err: unknown) => {
        console.error('Power Apps SDK getContext() failed' + (timedOut ? ' (after the timeout)' : '') + ':', err)
        if (timedOut) return
        clearTimeout(timer)
        if (!cancelled)
          setSdk({
            status: 'error',
            title: 'Could not start the app',
            message: err instanceof Error ? err.message : String(err),
          })
      })

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [])

  if (sdk.status === 'loading') return <Spinner size="extra-large" label="Starting app..." style={{ height: '100vh' }} />

  if (sdk.status === 'error')
    return (
      <MessageBar intent="error">
        <MessageBarBody>
          <MessageBarTitle>{sdk.title}</MessageBarTitle>
          {sdk.message}
        </MessageBarBody>
      </MessageBar>
    )

  return (
    <BrowserRouter>
      {/* Checklist answers shared between the Checklist and Summary screens. */}
      <AuditDraftProvider>
        <Routes>
          <Route element={<Layout fallbackName={sdk.userName} />}>
            <Route path="/" element={<Home />} />
            <Route path="/scan" element={<Scan />} />
            <Route path="/audit/:auditId/checklist" element={<Checklist />} />
            <Route path="/audit/:auditId/summary" element={<Summary />} />
            {/* QA leads only (QA_LEAD_EMAILS in src/config.ts). */}
            <Route element={<QaGuard />}>
              <Route path="/qa" element={<QaQueue />} />
              <Route path="/qa/action/:actionId" element={<ActionDetail />} />
            </Route>
            {DevTest && (
              <Route
                path="/dev"
                element={
                  <Suspense fallback={<Spinner label="Loading test page..." />}>
                    <DevTest />
                  </Suspense>
                }
              />
            )}
          </Route>
        </Routes>
      </AuditDraftProvider>
    </BrowserRouter>
  )
}

export default App
