import { AuditItemResultChoice } from '../data/choices'
import ChoiceButtons, { type ChoiceButtonOption } from './ChoiceButtons'

const OPTIONS: readonly ChoiceButtonOption<AuditItemResultChoice>[] = [
  { value: AuditItemResultChoice.Pass, label: 'Pass', tone: 'green' },
  { value: AuditItemResultChoice.Fail, label: 'Fail', tone: 'red' },
  { value: AuditItemResultChoice.NotApplicable, label: 'N/A', tone: 'grey' },
]

interface ResultToggleProps {
  value?: AuditItemResultChoice
  onChange: (value: AuditItemResultChoice) => void
  itemLabel: string // for screen readers: which item these buttons answer
}

// Pass / Fail / N/A for one checklist item.
export default function ResultToggle({ value, onChange, itemLabel }: ResultToggleProps) {
  return <ChoiceButtons options={OPTIONS} value={value} onChange={onChange} label={`Result for ${itemLabel}`} />
}
