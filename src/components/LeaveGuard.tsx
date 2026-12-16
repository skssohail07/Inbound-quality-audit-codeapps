import { useEffect } from 'react'
import { useBlocker } from 'react-router-dom'
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
} from '@fluentui/react-components'

interface LeaveGuardProps {
  when: boolean // true while there is unsaved work
  title: string
  message: string
  allow?: (nextPath: string) => boolean // destinations that never need a confirmation
}

// Asks before leaving a screen with unsaved work:
// - inside the app (links, buttons, browser Back): a Stay / Leave dialog,
// - refresh, closing the tab or leaving the site: the browser's own prompt.
export default function LeaveGuard({ when, title, message, allow }: LeaveGuardProps) {
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      when && currentLocation.pathname !== nextLocation.pathname && !allow?.(nextLocation.pathname),
  )

  useEffect(() => {
    if (!when) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = '' // older browsers need this to show the prompt
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [when])

  return (
    <Dialog open={blocker.state === 'blocked'} onOpenChange={(_, d) => !d.open && blocker.reset?.()}>
      <DialogSurface>
        <DialogBody>
          <DialogTitle>{title}</DialogTitle>
          <DialogContent>{message}</DialogContent>
          <DialogActions>
            <Button size="large" style={{ minHeight: '48px' }} onClick={() => blocker.reset?.()}>
              Stay
            </Button>
            <Button size="large" appearance="primary" style={{ minHeight: '48px' }} onClick={() => blocker.proceed?.()}>
              Leave
            </Button>
          </DialogActions>
        </DialogBody>
      </DialogSurface>
    </Dialog>
  )
}
