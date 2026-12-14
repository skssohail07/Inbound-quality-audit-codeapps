import { Title2, Body1 } from '@fluentui/react-components'
import { useParams } from 'react-router-dom'

export default function AuditSummary() {
  const { auditId } = useParams()
  return (
    <>
      <Title2>Audit summary (placeholder)</Title2>
      <Body1 block>Audit: {auditId}</Body1>
    </>
  )
}
