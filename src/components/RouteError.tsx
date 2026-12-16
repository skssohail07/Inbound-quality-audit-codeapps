import { useEffect } from 'react'
import { useNavigate, useRouteError } from 'react-router-dom'
import { Body1, Button, Card, Title2, makeStyles, tokens } from '@fluentui/react-components'

const useStyles = makeStyles({
  card: {
    maxWidth: '560px',
    margin: `${tokens.spacingVerticalXXXL} auto`,
    padding: tokens.spacingHorizontalXXL,
    gap: tokens.spacingVerticalL,
    textAlign: 'center',
    alignItems: 'center',
  },
  home: { minHeight: '56px', minWidth: '200px', fontSize: tokens.fontSizeBase400 },
})

// Error boundary for all screens (the router's errorElement): shown instead of a blank
// page when a screen crashes while rendering. The top bar stays visible.
export default function RouteError() {
  const styles = useStyles()
  const error = useRouteError()
  const navigate = useNavigate()

  useEffect(() => {
    console.error('Screen crashed:', error) // the real error, for whoever debugs this
  }, [error])

  return (
    <Card className={styles.card} role="alert">
      <Title2>Something went wrong</Title2>
      <Body1>This screen ran into a problem. Your unsubmitted checklist answers are kept on this device.</Body1>
      <Button appearance="primary" size="large" className={styles.home} onClick={() => navigate('/')}>
        Back to Home
      </Button>
    </Card>
  )
}
