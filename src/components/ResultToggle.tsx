import { Button, makeStyles, mergeClasses, tokens } from '@fluentui/react-components'
import { AuditItemResultChoice } from '../data/choices'

const OPTIONS = [
  { value: AuditItemResultChoice.Pass, label: 'Pass', tone: 'pass' },
  { value: AuditItemResultChoice.Fail, label: 'Fail', tone: 'fail' },
  { value: AuditItemResultChoice.NotApplicable, label: 'N/A', tone: 'na' },
] as const

// A selected button keeps its colour on hover/press, so the choice is always obvious.
function filled(background: string) {
  const look = { backgroundColor: background, color: tokens.colorNeutralForegroundOnBrand, border: `2px solid ${background}` }
  return { ...look, ':hover': look, ':hover:active': look }
}

const useStyles = makeStyles({
  group: { display: 'flex', gap: tokens.spacingHorizontalS },
  button: {
    minHeight: '56px',
    minWidth: '96px',
    fontSize: tokens.fontSizeBase400,
    fontWeight: tokens.fontWeightSemibold,
  },
  unselected: {
    backgroundColor: tokens.colorNeutralBackground1,
    color: tokens.colorNeutralForeground2,
    border: `2px solid ${tokens.colorNeutralStroke1}`,
  },
  pass: filled(tokens.colorPaletteGreenBackground3),
  fail: filled(tokens.colorPaletteRedBackground3),
  na: filled(tokens.colorNeutralStrokeAccessible),
})

interface ResultToggleProps {
  value?: AuditItemResultChoice
  onChange: (value: AuditItemResultChoice) => void
  itemLabel: string // for screen readers: which item these buttons answer
}

// Pass / Fail / N/A for one checklist item.
export default function ResultToggle({ value, onChange, itemLabel }: ResultToggleProps) {
  const styles = useStyles()
  return (
    <div role="group" aria-label={`Result for ${itemLabel}`} className={styles.group}>
      {OPTIONS.map((o) => {
        const selected = value === o.value
        return (
          <Button
            key={o.value}
            size="large"
            aria-pressed={selected}
            className={mergeClasses(styles.button, selected ? styles[o.tone] : styles.unselected)}
            onClick={() => onChange(o.value)}
          >
            {selected ? `✓ ${o.label}` : o.label}
          </Button>
        )
      })}
    </div>
  )
}
