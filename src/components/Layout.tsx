import { useEffect, useState } from 'react'
import { Outlet } from 'react-router-dom'
import { Subtitle1, Body1, makeStyles, tokens } from '@fluentui/react-components'
import { getCurrentUser } from '../data/currentUser'

const useStyles = makeStyles({
  root: { display: 'flex', flexDirection: 'column', height: '100%' },
  topBar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: '56px',
    padding: `0 ${tokens.spacingHorizontalL}`,
    backgroundColor: tokens.colorBrandBackground,
    color: tokens.colorNeutralForegroundOnBrand,
  },
  content: { flex: 1, overflow: 'auto', padding: tokens.spacingHorizontalL },
})

// fallbackName comes from the SDK context and is shown until (or if) the
// Office 365 Users lookup fails.
export default function Layout({ fallbackName }: { fallbackName?: string }) {
  const styles = useStyles()
  const [userName, setUserName] = useState<string>()

  useEffect(() => {
    let cancelled = false
    getCurrentUser()
      .then((u) => {
        if (!cancelled && u.displayName) setUserName(u.displayName)
      })
      .catch((err) => console.error(err))
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <div className={styles.root}>
      <header className={styles.topBar}>
        <Subtitle1>Inbound Quality Audit</Subtitle1>
        <Body1>{userName ?? fallbackName ?? 'Signed-in user'}</Body1>
      </header>
      <main className={styles.content}>
        <Outlet />
      </main>
    </div>
  )
}
