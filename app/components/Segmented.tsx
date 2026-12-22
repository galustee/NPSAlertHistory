'use client'

/** A row of joined buttons where one is always chosen. */
export default function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: readonly (readonly [T, string])[]
  /** null when another control has taken over the choice. */
  value: T | null
  onChange: (v: T) => void
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex shrink-0 divide-x divide-rule border border-rule bg-surface text-sm">
      {options.map(([key, text]) => (
        <button
          key={key}
          type="button"
          aria-pressed={value === key}
          onClick={() => onChange(key)}
          className={`cursor-pointer px-3 py-1 font-medium transition-colors ${
            value === key ? 'bg-band text-band-ink' : 'text-ink-muted hover:text-ink'
          }`}
        >
          {text}
        </button>
      ))}
    </div>
  )
}
