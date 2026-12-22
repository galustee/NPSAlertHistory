'use client'

import { useRouter } from 'next/navigation'
import { useId, useMemo, useRef, useState } from 'react'
import { foldName } from '@/lib/park-names'
import { parkPath } from '@/lib/paths'

export interface ParkOption {
  code: string
  name: string
}

const MAX_RESULTS = 8

function rankMatches(parks: ParkOption[], rawQuery: string): ParkOption[] {
  const q = foldName(rawQuery.trim())
  if (!q) return []

  const exactCode: ParkOption[] = []
  const prefix: ParkOption[] = []
  const wordPrefix: ParkOption[] = []
  const contains: ParkOption[] = []

  for (const p of parks) {
    const nameLower = foldName(p.name)
    if (p.code === q) {
      exactCode.push(p)
    } else if (nameLower.startsWith(q)) {
      prefix.push(p)
    } else if (nameLower.includes(` ${q}`)) {
      wordPrefix.push(p)
    } else if (nameLower.includes(q) || p.code.startsWith(q)) {
      contains.push(p)
    }
  }

  return [...exactCode, ...prefix, ...wordPrefix, ...contains].slice(0, MAX_RESULTS)
}

/**
 * Custom accessible park autocomplete combobox replacing native <datalist>,
 * which renders full-viewport OS menus that obscure the page in Chromium.
 */
export default function ParkCombobox({
  parks,
  id,
  name,
  defaultValue = '',
  placeholder = 'Find a park (e.g. Yosemite)',
  inputClassName = 'field-control',
  menuClassName = 'inset-x-0',
  navigateOnSelect = false,
  onSelectPark,
  clearOnSelect = false,
}: {
  parks: ParkOption[]
  id?: string
  name: string
  defaultValue?: string
  placeholder?: string
  inputClassName?: string
  menuClassName?: string
  navigateOnSelect?: boolean
  onSelectPark?: (park: ParkOption) => void
  clearOnSelect?: boolean
}) {
  const router = useRouter()
  const listId = useId()
  const inputRef = useRef<HTMLInputElement>(null)
  const [value, setValue] = useState(defaultValue)
  const [open, setOpen] = useState(false)
  const [activeIdx, setActiveIdx] = useState(-1)

  const matches = useMemo(() => rankMatches(parks, value), [parks, value])
  const showMenu = open && matches.length > 0

  const selectPark = (park: ParkOption) => {
    setValue(clearOnSelect ? '' : park.name)
    setOpen(false)
    setActiveIdx(-1)
    if (onSelectPark) {
      onSelectPark(park)
    } else if (navigateOnSelect) {
      router.push(parkPath(park.code))
    }
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showMenu) return
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setActiveIdx((i) => (i + 1) % matches.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveIdx((i) => (i <= 0 ? matches.length - 1 : i - 1))
    } else if (e.key === 'Escape') {
      e.preventDefault()
      setOpen(false)
      setActiveIdx(-1)
    } else if (e.key === 'Enter' && activeIdx >= 0 && matches[activeIdx]) {
      e.preventDefault()
      selectPark(matches[activeIdx])
    }
  }

  return (
    <div className="relative flex-1">
      <input
        ref={inputRef}
        id={id}
        name={name}
        type="search"
        value={value}
        autoComplete="off"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showMenu}
        aria-controls={listId}
        aria-activedescendant={showMenu && activeIdx >= 0 ? `${listId}-opt-${activeIdx}` : undefined}
        placeholder={placeholder}
        className={inputClassName}
        onChange={(e) => {
          setValue(e.target.value)
          setOpen(true)
          setActiveIdx(-1)
        }}
        onFocus={() => {
          if (value.trim().length > 0) setOpen(true)
        }}
        onBlur={() => {
          setOpen(false)
          setActiveIdx(-1)
        }}
        onKeyDown={handleKeyDown}
      />

      {showMenu && (
        <ul
          id={listId}
          role="listbox"
          className={`absolute top-full z-30 mt-1 max-h-72 overflow-y-auto border border-rule-strong bg-surface shadow-lg ${menuClassName}`}
        >
          {matches.map((p, idx) => {
            const isActive = idx === activeIdx
            return (
              <li
                key={p.code}
                id={`${listId}-opt-${idx}`}
                role="option"
                aria-selected={isActive}
                onMouseDown={(e) => {
                  // Prevent input blur before selection fires.
                  e.preventDefault()
                  selectPark(p)
                }}
                onMouseEnter={() => setActiveIdx(idx)}
                className={`flex cursor-pointer items-baseline justify-between gap-3 border-b border-rule/60 px-3 py-2 text-sm last:border-b-0 ${
                  isActive ? 'bg-paper-raised text-ink' : 'text-ink hover:bg-paper-raised/60'
                }`}
              >
                <span className="truncate font-medium">{p.name}</span>
                <span className="shrink-0 text-xs text-ink-muted">
                  {p.code}
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
