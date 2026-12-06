
import { supabase } from './supabaseClient'

export async function testSupabaseConnection() {
  const { data, error } = await supabase
    .from('departments')
    .select('*')
    .limit(5)

  if (error) {
    console.error('Supabase connection error:', error.message)
    return
  }

  console.log('Supabase connection successful!')
  console.log('Departments:', data)
}
