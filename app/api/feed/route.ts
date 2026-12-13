import { supabase } from '@/lib/supabase'
import { ALERT_ROWS, ERA2 } from '@/lib/data-model'
import { NextResponse } from 'next/server'
import { parsePaging, safeExternalUrl, publicCache } from '@/lib/validation'

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const { limit, offset } = parsePaging(searchParams)

    // Get recent alert activity (when alerts were updated by NPS)
    // The era 2 view carries the park columns inline; the legacy table embeds parks.
    const columns = ERA2
      ? 'id, nps_alert_id, title, description, category, url, last_updated_by_nps, fetched_at, is_active, park_id, park_code, park_name, park_designation'
      : `
        id,
        nps_alert_id,
        title,
        description,
        category,
        url,
        last_updated_by_nps,
        fetched_at,
        is_active,
        park_id,
        parks (
          park_code,
          name,
          designation
        )
      `
    const { data: recentAlerts, error } = await supabase
      .from(ALERT_ROWS)
      .select(columns)
      .order('fetched_at', { ascending: false })
      .range(offset, offset + limit - 1)

    if (error) throw error

    // Group alerts by fetched_at timestamp to show activity batches
    type Row = Record<string, unknown> & {
      parks?: unknown
      park_code?: string
      park_name?: string
      park_designation?: string | null
    }
    const activityFeed = ((recentAlerts ?? []) as unknown as Row[]).map(alert => ({
      ...alert,
      url: safeExternalUrl(alert.url as string | null),
      park: ERA2
        ? { park_code: alert.park_code, name: alert.park_name, designation: alert.park_designation }
        : alert.parks,
    }))

    return NextResponse.json({
      alerts: activityFeed,
      total: activityFeed.length,
      hasMore: activityFeed.length === limit
    }, { headers: publicCache(120) })
  } catch (err) {
    console.error('Error fetching alert feed:', err)
    return NextResponse.json(
      { error: 'Failed to fetch alert feed' },
      { status: 500 }
    )
  }
}
