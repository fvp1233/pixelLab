import { createClient } from 'npm:@supabase/supabase-js@2.120.0'
import { corsHeaders } from 'npm:@supabase/supabase-js@2.120.0/cors'

const ROUND_MINUTES = 3
const PALETTE = [
  '0 negro #000000',
  '1 blanco #ffffff',
  '2 gris #7f7f7f',
  '3 plata #c3c3c3',
  '4 rojo #e81416',
  '5 naranja #ffa500',
  '6 amarillo #faeb36',
  '7 lima #79c314',
  '8 verde #00a86b',
  '9 azul #487de7',
  'a índigo #4b369d',
  'b violeta #70369d',
  'c rosa #ff69b4',
  'd café #8b4513',
  'e cian #00ffff',
  'f menta #3ecf8e',
].join(', ')

const FALLBACK_STENCILS = [
  {
    theme: 'Un corazón valiente',
    stencil: [
      '....44....44....',
      '...4444..4444...',
      '..444444444444..',
      '.44444444444444.',
      '.44444444444444.',
      '.44444444444444.',
      '..444444444444..',
      '...4444444444...',
      '....44444444....',
      '.....444444.....',
      '......4444......',
      '.......44.......',
      '................',
      '................',
      '................',
      '................',
    ],
  },
  {
    theme: 'Un cohete salvadoreño',
    stencil: [
      '.......4........',
      '......444.......',
      '.....44444......',
      '....4444444.....',
      '...444444444....',
      '..44444444444...',
      '.4444444444444..',
      '4444444444444444',
      '.4444444444444..',
      '..44444444444...',
      '...444444444....',
      '....4444444.....',
      '.....44444......',
      '.....55555......',
      '....5555555.....',
      '...666666666....',
    ],
  },
  {
    theme: 'Una carita feliz',
    stencil: [
      '................',
      '.....666666.....',
      '...6666666666...',
      '..666666666666..',
      '.66666666666666.',
      '.66666666666666.',
      '.66699966699666.',
      '.66699966699666.',
      '.66666666666666.',
      '.66666666666666.',
      '.66669999996666.',
      '..666666666666..',
      '...6666666666...',
      '.....666666.....',
      '................',
      '................',
    ],
  },
]

const jsonHeaders = { ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8' }

function jsonResponse(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: jsonHeaders })
}

function validateStencil(value: unknown): value is string[] {
  return Array.isArray(value) &&
    value.length === 16 &&
    value.every((row) => typeof row === 'string' && row.length === 16 && /^[0-9a-f.]{16}$/.test(row)) &&
    value.join('').split('.').length - 1 >= 16 * 16 * 0.4
}

function validateTheme(value: unknown): value is string {
  return typeof value === 'string' &&
    value.trim().length > 0 &&
    value.trim().split(/\s+/).length <= 5
}

function fallbackStencil() {
  return FALLBACK_STENCILS[Math.floor(Math.random() * FALLBACK_STENCILS.length)]
}

function constantTimeEquals(left: string, right: string) {
  const encoder = new TextEncoder()
  const leftBytes = encoder.encode(left)
  const rightBytes = encoder.encode(right)
  let difference = leftBytes.length ^ rightBytes.length
  const length = Math.max(leftBytes.length, rightBytes.length)
  for (let index = 0; index < length; index += 1) {
    difference |= (leftBytes[index] ?? 0) ^ (rightBytes[index] ?? 0)
  }
  return difference === 0
}

async function requestOpenAI(system: string, prompt: string) {
  const apiKey = Deno.env.get('OPENAI_API_KEY')
  const model = Deno.env.get('OPENAI_MODEL')
  if (!apiKey || !model) return null

  const response = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + apiKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      temperature: 0.8,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: prompt },
      ],
    }),
  })

  if (!response.ok) {
    const detail = await response.text()
    throw new Error('OpenAI respondió ' + response.status + ': ' + detail.slice(0, 500))
  }
  const result = await response.json()
  const content = result.choices?.[0]?.message?.content
  if (typeof content !== 'string') throw new Error('OpenAI no devolvió contenido JSON.')
  return JSON.parse(content)
}

async function createStencil(recentThemes: string[]) {
  const system =
    'Eres la directora de arte de PixelLab, un mural de pixel art colaborativo para el Supabase Builder Day × Codex Community San Salvador, powered by AI Labs. ' +
    'Responde solo con un objeto JSON que tenga theme y stencil. theme debe ser un tema divertido y reconocible en español de máximo 5 palabras. ' +
    'stencil debe ser un arreglo de 16 strings de 16 caracteres, usando solo 0-9, a-f y punto. El punto es fondo libre. ' +
    'Haz siluetas claras, usa 3 a 5 tonos y deja al menos 40% de puntos libres. Evita detalles finos.'
  const prompt =
    'Paleta e índices disponibles: ' + PALETTE + '. Temas recientes que debes evitar: ' +
    (recentThemes.length ? recentThemes.join(', ') : 'ninguno') +
    '. Diseña un objeto simple y llamativo para una ronda de tres minutos.'

  if (!Deno.env.get('OPENAI_API_KEY') || !Deno.env.get('OPENAI_MODEL')) {
    return fallbackStencil()
  }

  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const generated = await requestOpenAI(system, prompt + (attempt ? ' Respeta exactamente el tamaño del arreglo y cada fila.' : ''))
      if (validateTheme(generated?.theme) && validateStencil(generated?.stencil)) {
        return { theme: generated.theme.trim(), stencil: generated.stencil }
      }
    } catch (error) {
      console.error('No se pudo generar la plantilla IA:', error)
    }
  }
  return fallbackStencil()
}

function chooseZone(recentZones: Array<{ zone_x: number; zone_y: number }>) {
  const unavailable = new Set(recentZones.map((zone) => zone.zone_x + ':' + zone.zone_y))
  const options: Array<{ zone_x: number; zone_y: number }> = []
  for (let zone_x = 0; zone_x <= 240; zone_x += 16) {
    for (let zone_y = 0; zone_y <= 240; zone_y += 16) {
      if (!unavailable.has(zone_x + ':' + zone_y)) options.push({ zone_x, zone_y })
    }
  }
  const candidates = options.length ? options : Array.from(
    { length: 16 * 16 },
    (_, index) => ({ zone_x: (index % 16) * 16, zone_y: Math.floor(index / 16) * 16 }),
  )
  return candidates[Math.floor(Math.random() * candidates.length)]
}

async function startRound(client: ReturnType<typeof createClient>) {
  const { data: activeRound, error: activeError } = await client
    .from('rounds')
    .select('*')
    .eq('status', 'active')
    .gt('ends_at', new Date().toISOString())
    .order('id', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (activeError) throw activeError
  if (activeRound) return activeRound

  const { data: recentRounds, error: recentError } = await client
    .from('rounds')
    .select('theme, zone_x, zone_y')
    .order('id', { ascending: false })
    .limit(5)
  if (recentError) throw recentError

  const design = await createStencil((recentRounds ?? []).map((item) => item.theme))
  const zone = chooseZone(recentRounds ?? [])
  const startsAt = new Date()
  const endsAt = new Date(startsAt.getTime() + ROUND_MINUTES * 60 * 1000)
  const { data: inserted, error: insertError } = await client
    .from('rounds')
    .insert({
      theme: design.theme,
      stencil: design.stencil,
      zone_x: zone.zone_x,
      zone_y: zone.zone_y,
      size: 16,
      status: 'active',
      starts_at: startsAt.toISOString(),
      ends_at: endsAt.toISOString(),
    })
    .select('*')
    .single()
  if (insertError) throw insertError
  return inserted
}

function fallbackCritic(score: number) {
  if (score < 40) return 'El comité pide un minuto de silencio por esta obra… y una segunda oportunidad.'
  if (score > 80) return 'Una pieza de precisión orbital. El museo ya está negociando el primer préstamo.'
  return 'Una composición colectiva con carácter. Cada píxel encontró su lugar en la historia.'
}

async function createCritic(theme: string, score: number) {
  if (!Deno.env.get('OPENAI_API_KEY') || !Deno.env.get('OPENAI_MODEL')) return fallbackCritic(score)
  try {
    const result = await requestOpenAI(
      'Eres un crítico de arte de museo, divertido y exagerado. Responde en español, con una o dos oraciones en JSON con la propiedad critic. Si el score es menor a 40, sé dramático; si es mayor a 80, sé épico.',
      'La sala colaboró en el reto "' + theme + '" y obtuvo ' + score + '% de precisión. Escribe la crítica.',
    )
    if (typeof result?.critic === 'string' && result.critic.trim()) return result.critic.trim().slice(0, 500)
  } catch (error) {
    console.error('No se pudo generar la crítica IA:', error)
  }
  return fallbackCritic(score)
}

async function judgeRound(client: ReturnType<typeof createClient>) {
  const { data: activeRound, error: activeError } = await client
    .from('rounds')
    .select('*')
    .eq('status', 'active')
    .order('id', { ascending: false })
    .limit(1)
    .maybeSingle()
  if (activeError) throw activeError
  if (!activeRound) throw new Error('No hay una ronda activa para evaluar.')

  const { data: scoreData, error: scoreError } = await client.rpc('round_score', {
    p_round_id: activeRound.id,
  })
  if (scoreError) throw scoreError
  const score = Number(scoreData?.score ?? 0)
  const critic = await createCritic(activeRound.theme, score)
  const { data: judged, error: updateError } = await client
    .from('rounds')
    .update({
      status: 'judged',
      score,
      critic,
      mvp: scoreData?.mvp ?? null,
    })
    .eq('id', activeRound.id)
    .eq('status', 'active')
    .select('*')
    .maybeSingle()
  if (updateError) throw updateError
  return judged ?? { ...activeRound, status: 'judged', score, critic, mvp: scoreData?.mvp ?? null }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders })
  if (request.method !== 'POST') return jsonResponse({ error: 'Usa una solicitud POST.' }, 405)

  try {
    const hostSecret = Deno.env.get('HOST_CODE')
    const supabaseUrl = Deno.env.get('SUPABASE_URL')
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
    if (!hostSecret || !supabaseUrl || !serviceRoleKey) {
      console.error('Falta configurar HOST_CODE, SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY.')
      return jsonResponse({ error: 'La función no está configurada.' }, 500)
    }

    const body = await request.json()
    if (typeof body?.host_code !== 'string' || !constantTimeEquals(body.host_code, hostSecret)) {
      return jsonResponse({ error: 'Código de anfitrión incorrecto.' }, 403)
    }
    if (body.action !== 'start' && body.action !== 'judge') {
      return jsonResponse({ error: 'Acción no reconocida.' }, 400)
    }

    const client = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
    const round = body.action === 'start'
      ? await startRound(client)
      : await judgeRound(client)
    return jsonResponse({ round })
  } catch (error) {
    console.error('Error en director:', error)
    return jsonResponse({
      error: error instanceof Error ? error.message : 'Error interno del director.',
    }, 500)
  }
})
