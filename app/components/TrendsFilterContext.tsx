'use client'

import { createContext, useCallback, useContext, useMemo, useSyncExternalStore, type ReactNode } from 'react'
import { EXPLORER_CATS, type MainCategory } from '@/lib/data-science'

export interface TrendsFilterState {
  from: string | null
  to: string | null
  cat: MainCategory | null
  park: string | null
}

interface TrendsFilterContextValue extends TrendsFilterState {
  setRange: (from: string | null, to: string | null) => void
  toggleCat: (cat: MainCategory) => void
  setCat: (cat: MainCategory | null) => void
  setPark: (parkCode: string | null) => void
  clearAll: () => void
  hasAnyFilter: boolean
  shareUrl: () => string
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/
const CAT_SET = new Set<string>(EXPLORER_CATS)
const SEARCH_EVENT = 'landlog:trends-search'

const TrendsFilterContext = createContext<TrendsFilterContextValue | null>(null)

function parseSearch(search: string): TrendsFilterState {
  if (!search) return { from: null, to: null, cat: null, park: null }
  const sp = new URLSearchParams(search)
  const rawFrom = sp.get('from')
  const rawTo = sp.get('to')
  const rawCat = sp.get('cat')
  const rawPark = sp.get('park')
  const from = rawFrom && DAY_RE.test(rawFrom) ? rawFrom : null
  const to = rawTo && DAY_RE.test(rawTo) ? rawTo : null
  const cat = rawCat && CAT_SET.has(rawCat) ? (rawCat as MainCategory) : null
  const park = rawPark && /^[a-z0-9]{2,8}$/i.test(rawPark.trim()) ? rawPark.trim().toLowerCase() : null
  return {
    from: from && to && from > to ? to : from,
    to: from && to && from > to ? from : to,
    cat,
    park,
  }
}

function writeSearch(patch: (prev: TrendsFilterState) => TrendsFilterState) {
  if (typeof window === 'undefined') return
  const next = patch(parseSearch(window.location.search))
  const sp = new URLSearchParams(window.location.search)
  if (next.from) sp.set('from', next.from)
  else sp.delete('from')
  if (next.to) sp.set('to', next.to)
  else sp.delete('to')
  if (next.cat) sp.set('cat', next.cat)
  else sp.delete('cat')
  if (next.park) sp.set('park', next.park)
  else sp.delete('park')
  const qs = sp.toString()
  const nextSearch = qs ? `?${qs}` : ''
  const nextUrl = `${window.location.pathname}${nextSearch}${window.location.hash}`
  if (nextUrl !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
    window.history.replaceState(null, '', nextUrl)
    window.dispatchEvent(new Event(SEARCH_EVENT))
  }
}

function subscribe(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {}
  window.addEventListener('popstate', callback)
  window.addEventListener(SEARCH_EVENT, callback)
  return () => {
    window.removeEventListener('popstate', callback)
    window.removeEventListener(SEARCH_EVENT, callback)
  }
}

function getClientSnapshot(): string {
  return typeof window === 'undefined' ? '' : window.location.search
}

function getServerSnapshot(): string {
  return ''
}

/**
 * Shared URL-synced cross-filter state for `/trends` (`?from=&to=&cat=&park=`).
 * Backed by `useSyncExternalStore` on `window.location.search` so SSR renders
 * cleanly with zero hydration mismatches and zero cascading effect renders.
 */
export function TrendsFilterProvider({ children }: { children: ReactNode }) {
  const search = useSyncExternalStore(subscribe, getClientSnapshot, getServerSnapshot)
  const state = useMemo(() => parseSearch(search), [search])

  const setRange = useCallback((from: string | null, to: string | null) => {
    writeSearch((prev) => {
      if (from && to && from > to) return { ...prev, from: to, to: from }
      return { ...prev, from, to }
    })
  }, [])

  const toggleCat = useCallback((cat: MainCategory) => {
    writeSearch((prev) => ({ ...prev, cat: prev.cat === cat ? null : cat }))
  }, [])

  const setCat = useCallback((cat: MainCategory | null) => {
    writeSearch((prev) => ({ ...prev, cat }))
  }, [])

  const setPark = useCallback((parkCode: string | null) => {
    writeSearch((prev) => ({ ...prev, park: parkCode ? parkCode.toLowerCase() : null }))
  }, [])

  const clearAll = useCallback(() => {
    writeSearch(() => ({ from: null, to: null, cat: null, park: null }))
  }, [])

  const shareUrl = useCallback(() => {
    if (typeof window === 'undefined') return ''
    return `${window.location.origin}${window.location.pathname}${window.location.search}`
  }, [])

  const value = useMemo<TrendsFilterContextValue>(
    () => ({
      ...state,
      setRange,
      toggleCat,
      setCat,
      setPark,
      clearAll,
      hasAnyFilter: Boolean(state.from || state.to || state.cat || state.park),
      shareUrl,
    }),
    [state, setRange, toggleCat, setCat, setPark, clearAll, shareUrl]
  )

  return <TrendsFilterContext.Provider value={value}>{children}</TrendsFilterContext.Provider>
}

export function useTrendsFilter(): TrendsFilterContextValue | null {
  return useContext(TrendsFilterContext)
}
