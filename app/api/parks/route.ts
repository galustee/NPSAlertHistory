import { supabase } from '@/lib/supabase'
import { publicCache } from '@/lib/validation'

export async function GET() {
  try {
    const { data: parks, error } = await supabase
      .from('parks')
      .select('id, park_code, name, designation, created_at')
      .order('name')

    if (error) throw error

    return Response.json(parks, { headers: publicCache(3600) })
  } catch (err) {
    console.error('Error fetching parks:', err)
    return Response.json(
      { error: 'Failed to fetch parks' },
      { status: 500 }
    )
  }
}
