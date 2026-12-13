// Supabase (PostgREST) returns at most 1,000 rows per request by default.
// fetchAllRows pages through a query with .range() until a short page comes back.

const PAGE_SIZE = 1000

interface PageResult<T> {
  data: T[] | null
  error: unknown
}

/**
 * `buildPage(from, to)` must return a fresh query for that row range, with a
 * stable order (for example `.order('id')`) so pages do not overlap or skip.
 */
export async function fetchAllRows<T>(
  buildPage: (from: number, to: number) => PromiseLike<PageResult<T>>
): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await buildPage(from, from + PAGE_SIZE - 1)
    if (error) throw error
    const page = data ?? []
    rows.push(...page)
    if (page.length < PAGE_SIZE) return rows
  }
}
