import { crearServidor } from './servidor.ts'

const recurso = Deno.env.get('MCP_PANEL_URL')
const supabaseUrl = Deno.env.get('SUPABASE_URL')
const llavesPublicas = Deno.env.get('SUPABASE_PUBLISHABLE_KEYS')
const publicKey = (llavesPublicas && JSON.parse(llavesPublicas).default) || Deno.env.get('SUPABASE_ANON_KEY')

if (!recurso || !supabaseUrl || !publicKey) {
  throw new Error('Configura MCP_PANEL_URL y las credenciales públicas de Supabase.')
}

Deno.serve(crearServidor({ recurso, supabaseUrl, publicKey }))
