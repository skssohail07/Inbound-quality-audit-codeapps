import { useEffect, useState } from 'react'
import { Navigate, RouterProvider, createBrowserRouter } from 'react-router-dom'
import { MessageBar, MessageBarBody, MessageBarTitle, Spinner } from '@fluentui/react-components'
import { getContext } from '@microsoft/power-apps/app'
import Layout from './components/Layout'
import QaGuard from './components/QaGuard'
import RouteError from './components/RouteError'
import { AuditDraftProvider } from './context/AuditDraftContext'
import Home from './screens/Home'
import Scan from './screens/Scan'
import Checklist from './screens/Checklist'
import Summary from './screens/Summary'
import QaQueue from './screens/QaQueue'
import ActionDetail from './screens/ActionDetail'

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
    // Checklist answers shared between the Checklist and Summary screens.
    <AuditDraftProvider>
      <AppRouter userName={sdk.userName} />
    </AuditDraftProvider>
  )
}

// A "data router" (createBrowserRouter) rather than <BrowserRouter>: it is what makes
// useBlocker (LeaveGuard) and errorElement (RouteError) work. Created once.
function AppRouter({ userName }: { userName?: string }) {
  const [router] = useState(() =>
    createBrowserRouter([
      {
        element: <Layout fallbackName={userName} />,
        children: [
          {
            // Pathless wrapper so a crash shows RouteError inside the layout (top bar stays).
            errorElement: <RouteError />,
            children: [
              { path: '/', element: <Home /> },
              { path: '/scan', element: <Scan /> },
              { path: '/audit/:auditId/checklist', element: <Checklist /> },
              { path: '/audit/:auditId/summary', element: <Summary /> },
              {
                // QA leads only (QA_LEAD_EMAILS in src/config.ts).
                element: <QaGuard />,
                children: [
                  { path: '/qa', element: <QaQueue /> },
                  { path: '/qa/action/:actionId', element: <ActionDetail /> },
                ],
              },
              { path: '*', element: <Navigate to="/" replace /> },
            ],
          },
        ],
      },
    ]),
  )
  return <RouterProvider router={router} />
}

export default App
