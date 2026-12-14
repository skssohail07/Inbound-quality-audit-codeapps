import { useEffect, useState } from 'react'
import { BrowserRouter, Route, Routes } from 'react-router-dom'
import { MessageBar, MessageBarBody, MessageBarTitle, Spinner } from '@fluentui/react-components'
import { getContext } from '@microsoft/power-apps/app'
import Layout from './components/Layout'
import Home from './screens/Home'
import Scan from './screens/Scan'
import AuditChecklist from './screens/AuditChecklist'
import AuditSummary from './screens/AuditSummary'
import QaQueue from './screens/QaQueue'
import QaAction from './screens/QaAction'

type SdkState =
  | { status: 'loading' }
  | { status: 'ready'; userName?: string }
  | { status: 'error'; message: string }

function App() {
  const [sdk, setSdk] = useState<SdkState>({ status: 'loading' })

  // getContext() resolves once the Power Apps host is ready, so it is our gate.
  useEffect(() => {
    let cancelled = false
    getContext()
      .then((ctx) => {
        if (!cancelled) setSdk({ status: 'ready', userName: ctx.user.fullName })
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setSdk({ status: 'error', message: err instanceof Error ? err.message : String(err) })
      })
    return () => {
      cancelled = true
    }
  }, [])

  if (sdk.status === 'loading') return <Spinner size="extra-large" label="Starting app..." style={{ height: '100vh' }} />

  if (sdk.status === 'error')
    return (
      <MessageBar intent="error">
        <MessageBarBody>
          <MessageBarTitle>Could not start the app</MessageBarTitle>
          {sdk.message}
        </MessageBarBody>
      </MessageBar>
    )

  return (
    <BrowserRouter>
      <Routes>
        <Route element={<Layout fallbackName={sdk.userName} />}>
          <Route path="/" element={<Home />} />
          <Route path="/scan" element={<Scan />} />
          <Route path="/audit/:auditId/checklist" element={<AuditChecklist />} />
          <Route path="/audit/:auditId/summary" element={<AuditSummary />} />
          <Route path="/qa" element={<QaQueue />} />
          <Route path="/qa/action/:actionId" element={<QaAction />} />
        </Route>
      </Routes>
    </BrowserRouter>
  )
}

export default App
