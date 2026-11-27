import { deepStrictEqual, equal, match, ok } from 'node:assert/strict'
import { exportJWK, generateKeyPair, SignJWT } from 'npm:jose@6.2.3'
import { crearServidor } from './servidor.ts'

Deno.test('descubre OAuth y solo consulta Supabase con un token del MCP', async () => {
  const recurso = 'https://manglar.example/functions/v1/mcp-panel'
  const issuer = 'https://manglar.example/auth/v1'
  const { privateKey, publicKey } = await generateKeyPair('ES256')
  const jwk = { ...await exportJWK(publicKey), kid: 'test', alg: 'ES256' }
  const generarToken = (aud: string, rol = 'manglar_mcp') => new SignJWT({
    role: rol, scope: 'openid', client_id: 'conector',
  }).setProtectedHeader({ alg: 'ES256', kid: 'test' }).setIssuer(issuer)
    .setAudience(aud).setSubject('revisor').setExpirationTime('5m').sign(privateKey)

  let llamadas = 0
  const servidor = crearServidor({
    recurso, supabaseUrl: 'http://supabase.test', publicKey: 'publica',
    fetch: async (input, init) => {
      if (input.toString() === `${issuer}/.well-known/jwks.json`) return Response.json({ keys: [jwk] })
      llamadas++
      equal(input, 'http://supabase.test/rest/v1/rpc/mcp_informe_reportes')
      equal(new Headers(init?.headers).get('apikey'), 'publica')
      match(new Headers(init?.headers).get('authorization') ?? '', /^Bearer /)
      deepStrictEqual(JSON.parse(String(init?.body)), {
        p_desde: '2026-01-01T05:00:00.000Z', p_hasta: '2026-02-01T05:00:00.000Z',
        p_categoria: null, p_prioridad: null, p_incluir_demo: false,
      })
      return Response.json({ total: 17 })
    },
  })

  function mcp(method: string, params: object, token?: string) {
    return servidor(new Request(recurso, {
      method: 'POST',
      headers: {
        Accept: 'application/json, text/event-stream', 'Content-Type': 'application/json',
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    }))
  }

  const inicio = {
    protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'prueba', version: '1' },
  }
  const informe = { name: 'generar_informe', arguments: { desde: '2026-01-01', hasta: '2026-01-31' } }
  const challenge = await mcp('initialize', inicio)
  equal(challenge.status, 401)
  const metadata = `${recurso}/oauth-protected-resource`
  ok(challenge.headers.get('www-authenticate')?.includes(metadata))
  deepStrictEqual((await (await servidor(new Request(metadata))).json()).authorization_servers, [issuer])

  const anonimo = await (await mcp('tools/call', informe)).json()
  equal(anonimo.result.isError, true)
  ok(anonimo.result._meta['mcp/www_authenticate'][0].includes(metadata))
  equal((await mcp('initialize', inicio, await generarToken('https://otro.example'))).status, 401)
  equal((await mcp('initialize', inicio, await generarToken(recurso, 'authenticated'))).status, 401)
  equal(llamadas, 0)

  const token = await generarToken(recurso)
  const conectado = await (await mcp('initialize', inicio, token)).json()
  equal(conectado.result.serverInfo.name, 'manglar-alerta-panel')
  const { result } = await (await mcp('tools/list', {}, token)).json()
  deepStrictEqual(result.tools.map((t: { name: string }) => t.name), ['buscar_reportes', 'consultar_reporte', 'generar_informe'])
  ok(result.tools.every((t: { annotations: { readOnlyHint: boolean } }) => t.annotations.readOnlyHint))
  const respuesta = await (await mcp('tools/call', informe, token)).json()
  equal(respuesta.result.structuredContent.total, 17)
  equal(respuesta.result.structuredContent.periodo.zona_horaria, 'America/Bogota')
  equal(llamadas, 1)
})
