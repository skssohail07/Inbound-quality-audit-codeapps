import { Title2, Body1 } from '@fluentui/react-components'
import { useParams } from 'react-router-dom'

export default function QaAction() {
  const { actionId } = useParams()
  return (
    <>
      <Title2>Corrective action (placeholder)</Title2>
      <Body1 block>Action: {actionId}</Body1>
    </>
  )
}
