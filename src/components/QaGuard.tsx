import { useEffect, useState } from 'react'
import { Navigate, Outlet } from 'react-router-dom'
import { Spinner } from '@fluentui/react-components'
import { isQaLead } from '../config'
import { getCurrentUser } from '../data/currentUser'

type Access = { status: 'checking' } | { status: 'allowed' } | { status: 'denied'; notice: string }

// Wraps the /qa routes: only emails in QA_LEAD_EMAILS (src/config.ts) get through.
// Everyone else goes to Home, which shows `notice`.
export default function QaGuard() {
  const [access, setAccess] = useState<Access>({ status: 'checking' })

  useEffect(() => {
    let cancelled = false
    getCurrentUser()
      .then((user) => {
        if (cancelled) return
        setAccess(
          isQaLead(user.mail)
            ? { status: 'allowed' }
            : { status: 'denied', notice: 'The QA screens are only available to QA leads.' },
        )
      })
      .catch((err: unknown) => {
        console.error(err)
        if (!cancelled) setAccess({ status: 'denied', notice: "We couldn't check your access to the QA screens. Try again later." })
      })
    return () => {
      cancelled = true
    }
  }, [])

  if (access.status === 'checking') return <Spinner size="large" label="Checking access..." style={{ padding: '48px' }} />
  if (access.status === 'denied') return <Navigate to="/" replace state={{ notice: access.notice }} />
  return <Outlet />
}
