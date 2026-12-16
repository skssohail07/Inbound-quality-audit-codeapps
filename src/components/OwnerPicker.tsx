import { useEffect, useRef, useState } from 'react'
import { Combobox, Option, Spinner, makeStyles, tokens } from '@fluentui/react-components'
import { searchPeople, type Person } from '../data/users'

const useStyles = makeStyles({
  combo: { minHeight: '48px', width: '100%' },
  status: { padding: tokens.spacingHorizontalM },
})

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

interface OwnerPickerProps {
  value: string // owner email ('' = none)
  onChange: (email: string) => void
  disabled?: boolean
  invalid?: boolean
  inputRef?: React.Ref<HTMLInputElement>
}

// Person search (Office 365 Users). Stores only the email. A typed full email is accepted too.
export default function OwnerPicker({ value, onChange, disabled, invalid, inputRef }: OwnerPickerProps) {
  const styles = useStyles()
  const [query, setQuery] = useState(value)
  const [options, setOptions] = useState<Person[]>([])
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState<string>()
  const latest = useRef(0) // ignores answers to older searches

  // Debounced search while the user types something other than the chosen email.
  useEffect(() => {
    if (query === value || query.trim().length < 2) return
    const id = ++latest.current
    const timer = setTimeout(() => {
      setSearching(true)
      setError(undefined)
      searchPeople(query)
        .then((people) => id === latest.current && setOptions(people))
        .catch((err: unknown) => id === latest.current && setError(err instanceof Error ? err.message : String(err)))
        .finally(() => id === latest.current && setSearching(false))
    }, 300)
    return () => clearTimeout(timer)
  }, [query, value])

  return (
    <Combobox
      input={{ ref: inputRef }}
      freeform
      size="large"
      className={styles.combo}
      disabled={disabled}
      aria-invalid={invalid || undefined}
      placeholder="Search by name or email"
      value={query}
      selectedOptions={value ? [value] : []}
      onChange={(e) => setQuery(e.target.value)}
      onOptionSelect={(_, d) => {
        if (!d.optionValue) return
        onChange(d.optionValue)
        setQuery(d.optionValue)
      }}
      onBlur={() => {
        const typed = query.trim()
        if (typed === value) return
        if (typed === '') onChange('')
        else if (EMAIL.test(typed)) onChange(typed)
        else setQuery(value) // not a pick and not an email: go back to the saved owner
      }}
    >
      {searching && (
        <div className={styles.status}>
          <Spinner size="tiny" label="Searching..." />
        </div>
      )}
      {error && <div className={styles.status}>Search failed: {error}</div>}
      {options.map((p) => (
        <Option key={p.email} value={p.email} text={p.email}>
          {p.name} · {p.email}
          {p.jobTitle ? ` · ${p.jobTitle}` : ''}
        </Option>
      ))}
    </Combobox>
  )
}
