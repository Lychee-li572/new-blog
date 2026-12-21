import { createClient, type SupabaseClient } from "@supabase/supabase-js"

// 独立预览构建不注入 Supabase 凭据，客户端在首次使用前不会初始化。
let client: SupabaseClient | undefined

function getClient(): SupabaseClient {
  if (!client) {
    const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL as string) || "https://placeholder.invalid"
    const supabaseAnonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string) || "placeholder-anon-key"
    client = createClient(supabaseUrl, supabaseAnonKey)
  }
  return client
}

export const supabase = new Proxy({} as SupabaseClient, {
  get(_target, prop) {
    const instance = getClient()
    const value = Reflect.get(instance, prop, instance)
    return typeof value === "function" ? value.bind(instance) : value
  },
})
