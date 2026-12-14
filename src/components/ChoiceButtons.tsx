import { Button, makeStyles, mergeClasses, tokens } from '@fluentui/react-components'

// Colour of a button when it is selected.
export type ChoiceTone = 'green' | 'red' | 'grey' | 'yellow' | 'orange'

export interface ChoiceButtonOption<V> {
  value: V
  label: string
  tone: ChoiceTone
}

// A selected button keeps its colour on hover/press, so the choice is always obvious.
function filled(background: string, foreground: string = tokens.colorNeutralForegroundOnBrand) {
  const look = { backgroundColor: background, color: foreground, border: `2px solid ${background}` }
  return { ...look, ':hover': look, ':hover:active': look }
}

const useStyles = makeStyles({
  group: { display: 'flex', flexWrap: 'wrap', gap: tokens.spacingHorizontalS },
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
  invalid: { border: `2px solid ${tokens.colorPaletteRedBorder2}` },
  green: filled(tokens.colorPaletteGreenBackground3),
  red: filled(tokens.colorPaletteRedBackground3),
  grey: filled(tokens.colorNeutralStrokeAccessible),
  yellow: filled(tokens.colorPaletteMarigoldBackground3, tokens.colorNeutralForeground1), // dark text for contrast
  orange: filled(tokens.colorPaletteDarkOrangeBackground3),
})

interface ChoiceButtonsProps<V> {
  options: readonly ChoiceButtonOption<V>[]
  value?: V
  onChange: (value: V) => void
  label: string // for screen readers: what this group answers
  invalid?: boolean
  ref?: React.Ref<HTMLDivElement> // points at the group so a form can move focus to it
}

// A row of large single-choice buttons (Pass/Fail/N/A, Minor/Major/Critical, ...).
export default function ChoiceButtons<V extends string | number>({
  options,
  value,
  onChange,
  label,
  invalid,
  ref,
}: ChoiceButtonsProps<V>) {
  const styles = useStyles()
  return (
    <div ref={ref} role="group" aria-label={label} aria-invalid={invalid || undefined} className={styles.group}>
      {options.map((o) => {
        const selected = value === o.value
        return (
          <Button
            key={o.value}
            size="large"
            aria-pressed={selected}
            className={mergeClasses(
              styles.button,
              selected ? styles[o.tone] : styles.unselected,
              invalid && !selected && styles.invalid,
            )}
            onClick={() => onChange(o.value)}
          >
            {selected ? `✓ ${o.label}` : o.label}
          </Button>
        )
      })}
    </div>
  )
}
