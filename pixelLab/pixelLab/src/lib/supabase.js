import { createClient } from '@supabase/supabase-js'

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.trim()
const publishableKey =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ||
  import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()

export const isSupabaseConfigured = Boolean(supabaseUrl && publishableKey)
export const supabase = isSupabaseConfigured
  ? createClient(supabaseUrl, publishableKey, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
      },
    })
  : null

let anonymousSignInPromise

export async function ensureAnonymousSession() {
  if (!supabase) throw new Error('Falta configurar Supabase.')

  const { data: sessionData, error: sessionError } =
    await supabase.auth.getSession()
  if (sessionError) throw sessionError
  if (sessionData.session?.user) return sessionData.session.user

  if (!anonymousSignInPromise) {
    anonymousSignInPromise = supabase.auth
      .signInAnonymously()
      .then(({ data, error }) => {
        if (error) throw error
        if (!data.user) throw new Error('Supabase no devolvió un usuario.')
        return data.user
      })
      .finally(() => {
        anonymousSignInPromise = null
      })
  }

  return anonymousSignInPromise
}
