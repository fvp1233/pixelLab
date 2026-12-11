import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import confetti from 'canvas-confetti'
import QRCode from 'qrcode'
import {
  Activity,
  ArrowUpRight,
  Check,
  ChevronRight,
  CircleHelp,
  Clock3,
  Copy,
  Eye,
  EyeOff,
  Flame,
  Grid2X2,
  Hand,
  Heart,
  Info,
  LoaderCircle,
  LockKeyhole,
  Maximize2,
  Monitor,
  Palette as PaletteIcon,
  PartyPopper,
  Pencil,
  ShieldCheck,
  Sparkles,
  Trophy,
  UsersRound,
  X,
  Zap,
} from 'lucide-react'
import { BRAND } from './data/brand'
import { COLOR_BY_STENCIL, normalizePaletteColor, PALETTE } from './data/palette'
import PixelWall from './features/wall/PixelWall'
import {
  createDemoBoard,
  createDemoRound,
  DEMO_FEED,
  DEMO_LEADERBOARD,
  keyForPixel,
  normalizeStencil,
  pixelName,
} from './lib/demoData'
import { ensureAnonymousSession, isSupabaseConfigured, supabase } from './lib/supabase'
import './App.css'

function parseBoard(rows) {
  if (!Array.isArray(rows)) return new Map()
  return new Map(
    rows
      .map((row) => {
        const [x, y, color] = Array.isArray(row)
          ? row
          : [row.x, row.y, row.color]
        const validColor = normalizePaletteColor(color)
        if (!Number.isInteger(Number(x)) || !Number.isInteger(Number(y)) || !validColor) return null
        return [keyForPixel(Number(x), Number(y)), validColor]
      })
      .filter(Boolean),
  )
}

function formatClock(seconds) {
  const safeSeconds = Math.max(0, Number(seconds) || 0)
  const minutes = String(Math.floor(safeSeconds / 60)).padStart(2, '0')
  const remainder = String(safeSeconds % 60).padStart(2, '0')
  return minutes + ':' + remainder
}

function getRoundScore(round, pixelMap) {
  if (!round?.stencil) return { score: 0, matched: 0, total: 0 }
  const rows = normalizeStencil(round.stencil)
  let matched = 0
  let total = 0
  rows.forEach((row, y) => {
    Array.from(row).forEach((id, x) => {
      if (id === '.') return
      total += 1
      const actual = pixelMap.get(keyForPixel(round.zone_x + x, round.zone_y + y))
      if (actual?.toLowerCase() === COLOR_BY_STENCIL[id]?.toLowerCase()) matched += 1
    })
  })
  return { score: total ? Math.round((matched / total) * 100) : 0, matched, total }
}

function getHostCodeFromSession() {
  try {
    return sessionStorage.getItem('pixellab-host-code') ?? ''
  } catch {
    return ''
  }
}

function PixelMark({ small = false }) {
  return (
    <span className={'pixel-mark' + (small ? ' pixel-mark--small' : '')} aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
    </span>
  )
}

function App() {
  const isTv = useMemo(() => new URLSearchParams(window.location.search).has('tv'), [])
  const initialRound = useMemo(() => createDemoRound(), [])
  const [round, setRound] = useState(initialRound)
  const roundRef = useRef(initialRound)
  const [board, setBoard] = useState(() => createDemoBoard(initialRound))
  const boardRef = useRef(board)
  const [selectedColor, setSelectedColor] = useState('#e81416')
  const [interactionMode, setInteractionMode] = useState('paint')
  const [overlayVisible, setOverlayVisible] = useState(true)
  const [charges, setCharges] = useState(10)
  const chargesRef = useRef(10)
  const [nextIn, setNextIn] = useState(15)
  const [pixelsPlaced, setPixelsPlaced] = useState(0)
  const [connection, setConnection] = useState(isSupabaseConfigured ? 'connecting' : 'demo')
  const [presenceCount, setPresenceCount] = useState(isSupabaseConfigured ? 0 : 12)
  const [leaderboard, setLeaderboard] = useState(DEMO_LEADERBOARD)
  const [feed, setFeed] = useState(isSupabaseConfigured ? [] : DEMO_FEED)
  const [toast, setToast] = useState(null)
  const [hover, setHover] = useState(null)
  const hoverRef = useRef(null)
  const [now, setNow] = useState(Date.now())
  const [hostCode, setHostCode] = useState(getHostCodeFromSession)
  const [showHostModal, setShowHostModal] = useState(false)
  const [hostCodeInput, setHostCodeInput] = useState('')
  const [autoRound, setAutoRound] = useState(false)
  const [judgedRound, setJudgedRound] = useState(null)
  const [qrDataUrl, setQrDataUrl] = useState('')
  const [copiedLink, setCopiedLink] = useState(false)
  const [flashPixel, setFlashPixel] = useState(null)
  const toastTimerRef = useRef(null)
  const placeQueueRef = useRef(Promise.resolve())
  const localUserId = useRef('demo-' + Math.random().toString(16).slice(2, 8))
  const refillAtRef = useRef(Date.now() + 15000)
  const judgedIdsRef = useRef(new Set())
  const resultTimerRef = useRef(null)
  const autoStartRef = useRef(null)
  const startRoundRef = useRef(null)
  const judgeRoundRef = useRef(null)
  const hasHostControls = !isSupabaseConfigured || Boolean(hostCode)
  const score = useMemo(() => getRoundScore(round, board), [round, board])
  const secondsLeft = round?.status === 'active'
    ? Math.max(0, Math.ceil((new Date(round.ends_at).getTime() - now) / 1000))
    : 0
  const isRoundActive = round?.status === 'active' && secondsLeft > 0

  const updateCharges = useCallback((value) => {
    const nextCharges = typeof value === 'function' ? value(chargesRef.current) : value
    chargesRef.current = nextCharges
    setCharges(nextCharges)
    return nextCharges
  }, [])

  const updateBoard = useCallback((x, y, color) => {
    const next = new Map(boardRef.current)
    const key = keyForPixel(x, y)
    if (color == null) next.delete(key)
    else next.set(key, color)
    boardRef.current = next
    setBoard(next)
  }, [])

  const addFeedEvent = useCallback((pixel) => {
    const event = {
      id: String(Date.now()) + '-' + Math.random().toString(16).slice(2, 5),
      name: pixelName(pixel.user_id),
      x: Number(pixel.x),
      y: Number(pixel.y),
      color: pixel.color,
      time: 'ahora',
    }
    setFeed((current) => [event, ...current].slice(0, 5))
    setFlashPixel({ x: event.x, y: event.y, at: Date.now() })
    window.setTimeout(() => setFlashPixel(null), 620)
  }, [])

  const updateHover = useCallback((pixel) => {
    const previous = hoverRef.current
    if (previous?.x === pixel?.x && previous?.y === pixel?.y) return
    hoverRef.current = pixel
    setHover(pixel)
  }, [])

  const notify = useCallback((message, tone = 'info') => {
    setToast({ message, tone })
    window.clearTimeout(toastTimerRef.current)
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200)
  }, [])

  const commitRound = useCallback((nextRound) => {
    if (!nextRound) return
    const previous = roundRef.current
    roundRef.current = nextRound
    setRound(nextRound)
    if (previous?.status === 'active' && nextRound.status === 'judged') {
      setJudgedRound(nextRound)
      const duration = isTv ? 10000 : 8000
      window.clearTimeout(resultTimerRef.current)
      resultTimerRef.current = window.setTimeout(() => setJudgedRound(null), duration)
      if (Number(nextRound.score) >= 70) {
        confetti({
          particleCount: 120,
          spread: 72,
          origin: { y: 0.65 },
          colors: ['#e8ff9c', '#8ddaa8', '#f6ab57', '#ee6267'],
        })
      }
    }
  }, [isTv])

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    function handleShortcut(event) {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return
      if (event.key === 'h' || event.key === 'H') {
        setOverlayVisible((visible) => !visible)
        return
      }
      if (!/^[0-9]$/.test(event.key)) return
      const index = event.key === '0' ? 9 : Number(event.key) - 1
      setSelectedColor(PALETTE[index]?.color ?? PALETTE[0].color)
    }
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [])

  useEffect(() => {
    if (isSupabaseConfigured) return undefined
    const timer = window.setInterval(() => {
      const currentTime = Date.now()
      const nextCharges = updateCharges((amount) => {
        if (amount >= 10 || currentTime < refillAtRef.current) return amount
        const restored = Math.min(10 - amount, 1 + Math.floor((currentTime - refillAtRef.current) / 15000))
        refillAtRef.current += restored * 15000
        if (amount + restored >= 10) refillAtRef.current = currentTime + 15000
        return amount + restored
      })
      setNextIn(nextCharges >= 10 ? 0 : Math.max(0, Math.ceil((refillAtRef.current - Date.now()) / 1000)))
    }, 1000)
    return () => window.clearInterval(timer)
  }, [updateCharges])

  useEffect(() => {
    if (!isSupabaseConfigured || !supabase) return undefined
    let cancelled = false
    let channel
    let statusTimer
    let leaderboardTimer

    async function startRealtime() {
      try {
        const user = await ensureAnonymousSession()
        if (cancelled) return

        const [boardResult, statusResult, roundResult, leaderboardResult] = await Promise.all([
          supabase.rpc('get_board'),
          supabase.rpc('my_status'),
          supabase.from('rounds').select('*').order('id', { ascending: false }).limit(1).maybeSingle(),
          supabase.rpc('leaderboard', { p_limit: 5 }),
        ])

        if (cancelled) return
        if (boardResult.error) throw boardResult.error
        const loadedBoard = parseBoard(boardResult.data)
        boardRef.current = loadedBoard
        setBoard(loadedBoard)

        if (!statusResult.error && statusResult.data) {
          updateCharges(Number(statusResult.data.charges ?? 10))
          setNextIn(Number(statusResult.data.next_in ?? 0))
          setPixelsPlaced(Number(statusResult.data.pixels_placed ?? 0))
        }
        if (!roundResult.error && roundResult.data) commitRound(roundResult.data)
        if (!leaderboardResult.error && Array.isArray(leaderboardResult.data)) {
          setLeaderboard(leaderboardResult.data)
        }

        const presenceKey =
          user.id + '-' + (globalThis.crypto?.randomUUID?.() ?? String(Date.now()))
        channel = supabase.channel('presence-wall', { config: { presence: { key: presenceKey } } })
        channel
          .on('postgres_changes', { event: '*', schema: 'public', table: 'pixels' }, (payload) => {
            if (payload.eventType === 'DELETE') {
              updateBoard(payload.old.x, payload.old.y, null)
              return
            }
            if (payload.new?.x != null && payload.new?.y != null) {
              updateBoard(Number(payload.new.x), Number(payload.new.y), payload.new.color)
              addFeedEvent(payload.new)
            }
          })
          .on('postgres_changes', { event: '*', schema: 'public', table: 'rounds' }, (payload) => {
            if (payload.new?.id) commitRound(payload.new)
          })
          .on('presence', { event: 'sync' }, () => {
            setPresenceCount(Object.keys(channel.presenceState()).length)
          })
          .subscribe((status) => {
            if (status === 'SUBSCRIBED') {
              setConnection('live')
              channel.track({ user_id: user.id, joined_at: new Date().toISOString() })
            } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
              setConnection('offline')
            }
          })

        statusTimer = window.setInterval(async () => {
          const { data, error } = await supabase.rpc('my_status')
          if (!error && data) {
            updateCharges(Number(data.charges ?? 0))
            setNextIn(Number(data.next_in ?? 0))
            setPixelsPlaced(Number(data.pixels_placed ?? 0))
          }
        }, 30000)
        leaderboardTimer = window.setInterval(async () => {
          const { data, error } = await supabase.rpc('leaderboard', { p_limit: 5 })
          if (!error && Array.isArray(data)) setLeaderboard(data)
        }, 5000)
      } catch (error) {
        console.error('No se pudo iniciar PixelLab con Supabase:', error)
        setConnection('offline')
        notify('Supabase no respondió. Revisa la URL, la clave y el esquema.', 'warning')
      }
    }

    startRealtime()
    return () => {
      cancelled = true
      window.clearInterval(statusTimer)
      window.clearInterval(leaderboardTimer)
      if (channel) supabase.removeChannel(channel)
    }
  }, [addFeedEvent, commitRound, notify, updateBoard, updateCharges])

  useEffect(() => {
    if (!isTv) return
    const shareUrl = window.location.origin + window.location.pathname
    QRCode.toDataURL(shareUrl, {
      width: 280,
      margin: 1,
      color: { dark: '#192318', light: '#f4f4e9' },
      errorCorrectionLevel: 'M',
    })
      .then(setQrDataUrl)
      .catch((error) => console.error('No se pudo crear el QR:', error))
  }, [isTv])

  useEffect(() => {
    if (!isTv || !autoRound || !judgedRound || !hasHostControls) return undefined
    autoStartRef.current = window.setTimeout(() => {
      startRoundRef.current?.()
    }, 10000)
    return () => window.clearTimeout(autoStartRef.current)
  }, [autoRound, hasHostControls, isTv, judgedRound])

  useEffect(() => {
    if (!isTv || !hasHostControls || !round || round.status !== 'active' || secondsLeft > 0) return
    const id = String(round.id)
    if (judgedIdsRef.current.has(id)) return
    judgedIdsRef.current.add(id)
    judgeRoundRef.current?.()
  }, [hasHostControls, isTv, round, secondsLeft])

  async function handlePlace({ x, y }) {
    if (round?.status !== 'active') {
      notify('La ronda terminó. Espera el próximo reto.', 'muted')
      return
    }
    if (secondsLeft <= 0) {
      notify('El tiempo se acabó. Espera el juicio de la ronda.', 'muted')
      return
    }

    const stencilRow = normalizeStencil(round.stencil)[y - round.zone_y]
    const stencilId = stencilRow?.[x - round.zone_x]
    const bonus = Boolean(
      stencilId &&
      stencilId !== '.' &&
      COLOR_BY_STENCIL[stencilId]?.toLowerCase() === selectedColor.toLowerCase(),
    )
    if (!isSupabaseConfigured && chargesRef.current < 1 && !bonus) {
      notify('Sin cargas · próxima en ' + nextIn + ' s', 'warning')
      return
    }

    const key = keyForPixel(x, y)
    const previousColor = boardRef.current.get(key)
    updateBoard(x, y, selectedColor)
    const optimisticPixel = { x, y, color: selectedColor, user_id: localUserId.current }
    addFeedEvent(optimisticPixel)

    if (!isSupabaseConfigured || !supabase) {
      setPixelsPlaced((count) => count + 1)
      if (!bonus) {
        const currentCharges = chargesRef.current
        updateCharges((amount) => Math.max(0, amount - 1))
        if (currentCharges >= 10) refillAtRef.current = Date.now() + 15000
      }
      if (bonus) notify('✨ ¡Exacto! Carga gratis', 'success')
      else notify('Píxel colocado · la pared ya respondió', 'success')
      return
    }

    const { data, error } = await supabase.rpc('place_pixel', {
      p_x: x,
      p_y: y,
      p_color: selectedColor,
    })
    if (error || !data?.ok) {
      if (boardRef.current.get(key) === selectedColor) updateBoard(x, y, previousColor ?? null)
      if (data?.charges != null) updateCharges(Number(data.charges))
      if (error) console.error('No se pudo pintar el píxel:', error)
      notify(
        data?.next_in != null
          ? 'Sin cargas · próxima en ' + data.next_in + ' s'
          : 'No se pudo guardar el píxel. Revisa la conexión.',
        'warning',
      )
      return
    }
    updateCharges(Number(data.charges ?? chargesRef.current))
    setNextIn(Number(data.next_in ?? nextIn))
    setPixelsPlaced((count) => count + 1)
    if (data.bonus) notify('✨ ¡Exacto! Carga gratis', 'success')
  }

  function queuePlace(pixel) {
    placeQueueRef.current = placeQueueRef.current
      .then(() => handlePlace(pixel))
      .catch((error) => {
        console.error('No se pudo completar el trazo:', error)
        notify('No se pudo completar el trazo.', 'warning')
      })
  }

  async function startRound() {
    if (isSupabaseConfigured) {
      if (!hostCode) {
        setShowHostModal(true)
        return
      }
      const { data, error } = await supabase.functions.invoke('director', {
        body: { action: 'start', host_code: hostCode },
      })
      if (error) {
        console.error('No se pudo iniciar la ronda:', error)
        notify(error.message || 'No se pudo iniciar la ronda.', 'warning')
        return
      }
      commitRound(data?.round ?? data)
      setJudgedRound(null)
      notify('Nuevo reto listo para la sala', 'success')
      return
    }

    const nextRound = {
      ...createDemoRound(),
      id: 'demo-round-' + Date.now(),
      zone_x: Math.floor(Math.random() * 16) * 16,
      zone_y: Math.floor(Math.random() * 16) * 16,
      starts_at: new Date().toISOString(),
      ends_at: new Date(Date.now() + 180000).toISOString(),
      theme: ['Un cohete para todos', 'Un corazón valiente', 'Una carita feliz'][Math.floor(Math.random() * 3)],
    }
    commitRound(nextRound)
    setJudgedRound(null)
    notify('Ronda de demostración iniciada', 'success')
  }
  startRoundRef.current = startRound

  async function judgeRound() {
    if (!round || round.status !== 'active') return
    if (isSupabaseConfigured) {
      if (!hostCode) {
        setShowHostModal(true)
        return
      }
      const { data, error } = await supabase.functions.invoke('director', {
        body: { action: 'judge', host_code: hostCode },
      })
      if (error) {
        judgedIdsRef.current.delete(String(round.id))
        console.error('No se pudo evaluar la ronda:', error)
        notify(error.message || 'No se pudo evaluar la ronda.', 'warning')
        return
      }
      commitRound(data?.round ?? data)
      return
    }

    const result = getRoundScore(round, boardRef.current)
    const critic = result.score < 40
      ? 'El comité pide un minuto de silencio por esta obra… y una segunda oportunidad.'
      : result.score > 80
        ? 'Una pieza de precisión orbital. El museo ya está negociando el primer préstamo.'
        : 'Una composición colectiva con carácter. Cada píxel encontró su lugar en la historia.'
    commitRound({
      ...round,
      status: 'judged',
      score: result.score,
      critic,
      mvp: 'Pintor-' + localUserId.current.slice(-4),
    })
  }
  judgeRoundRef.current = judgeRound

  function saveHostCode(event) {
    event.preventDefault()
    const value = hostCodeInput.trim()
    if (!value) return
    if (isSupabaseConfigured) {
      try {
        sessionStorage.setItem('pixellab-host-code', value)
      } catch {
        notify('El navegador no pudo guardar el código de anfitrión.', 'warning')
      }
    }
    setHostCode(value)
    setHostCodeInput('')
    setShowHostModal(false)
    notify('Controles de anfitrión activados', 'success')
  }

  async function copyJoinLink() {
    const url = window.location.origin + window.location.pathname
    try {
      await navigator.clipboard.writeText(url)
      setCopiedLink(true)
      window.setTimeout(() => setCopiedLink(false), 1600)
      notify('Enlace del muro copiado', 'success')
    } catch {
      notify('No se pudo copiar el enlace en este navegador.', 'warning')
    }
  }

  function jumpToRound() {
    if (!round) return
    const canvas = document.querySelector('.pixel-wall')
    if (!canvas) return
    canvas.dispatchEvent(new CustomEvent('pixellab:focus-round', {
      detail: { centerX: round.zone_x + 8, centerY: round.zone_y + 8 },
    }))
  }

  const chargeLabel = charges >= 10
    ? 'Carga completa'
    : '+1 en ' + formatClock(nextIn).replace('00:', '')
  const connectionLabel = connection === 'live'
    ? 'En vivo'
    : connection === 'connecting'
      ? 'Conectando'
      : connection === 'offline'
        ? 'Sin conexión'
        : 'Modo demo'

  return (
    <div className={'app-shell' + (isTv ? ' app-shell--tv' : '')}>
      <header className="topbar">
        <a className="brand-lockup" href={window.location.pathname} aria-label="PixelLab inicio">
          <PixelMark />
          <span className="brand-name">PixelLab</span>
          <span className="brand-divider" />
          <span className="brand-tagline">un mural, miles de manos</span>
        </a>
        <div className="topbar-actions">
          <span className={'connection-pill connection-pill--' + connection}>
            <span className="connection-dot" />
            {connectionLabel}
          </span>
          {isSupabaseConfigured && !isTv && (
            <span className="identity-pill"><ShieldCheck size={13} /> Pintor-{localUserId.current.slice(-4)}</span>
          )}
          {isTv ? (
            <button className="top-action top-action--host" type="button" onClick={() => setShowHostModal(true)}>
              <LockKeyhole size={14} /> {hasHostControls ? 'Controles activos' : 'Soy anfitrión'}
            </button>
          ) : (
            <a className="top-action" href={window.location.pathname + '?tv'}>
              <Monitor size={14} /> Modo proyector <ArrowUpRight size={13} />
            </a>
          )}
        </div>
      </header>

      {isTv ? (
        <main className="tv-screen">
          <div className="tv-heading">
            <div>
              <div className="eyebrow"><span className="eyebrow-dot" /> SALA EN VIVO</div>
              <h1>PixelLab <span>en comunidad</span></h1>
            </div>
            <div className="tv-brand">
              <span>{BRAND.event}</span>
              <strong>{BRAND.partner}</strong>
            </div>
          </div>
          <div className="tv-layout">
            <section className="tv-wall-column">
              <div className="tv-wall-caption">
                <span><Grid2X2 size={14} /> MURAL EN VIVO</span>
                <span>256 × 256 <i /> {connectionLabel}</span>
              </div>
              <div className="tv-wall-wrap">
                <PixelWall board={board} round={round} selectedColor={selectedColor} overlayVisible={overlayVisible} readOnly flashPixel={flashPixel} />
              </div>
            </section>
            <aside className="tv-sidebar">
              <section className="tv-round-card">
                <div className="panel-heading">
                  <span className="round-icon"><Sparkles size={15} /></span>
                  <span>RETO DE LA RONDA</span>
                  {round?.status === 'active' && <span className="live-ping">ACTIVO</span>}
                </div>
                <h2>{round?.theme ?? 'La siguiente obra espera'}</h2>
                <div className={'tv-countdown' + (secondsLeft <= 20 ? ' tv-countdown--urgent' : '')}>
                  {round?.status === 'judged' ? 'FIN' : formatClock(secondsLeft)}
                </div>
                <div className="precision-row">
                  <span>Precisión en vivo</span>
                  <strong>{round?.status === 'judged' ? round.score : score.score}%</strong>
                </div>
                <div className="precision-track"><span style={{ width: (round?.status === 'judged' ? round.score : score.score) + '%' }} /></div>
                <div className="mini-stencil" aria-label="Vista previa de la plantilla">
                  {normalizeStencil(round?.stencil).flatMap((row, y) =>
                    Array.from(row).map((id, x) => (
                      <i key={y + '-' + x} style={{ backgroundColor: id === '.' ? 'transparent' : COLOR_BY_STENCIL[id] }} />
                    )),
                  )}
                </div>
                {hasHostControls ? (
                  <div className="tv-host-actions">
                    <button className="button button--bright button--full" type="button" onClick={startRound}>
                      <Sparkles size={15} /> Nueva ronda IA
                    </button>
                    <button className="button button--quiet button--full" type="button" onClick={judgeRound} disabled={round?.status !== 'active'}>
                      <Trophy size={15} /> Juzgar ahora
                    </button>
                    <label className="auto-toggle">
                      <input type="checkbox" checked={autoRound} onChange={(event) => setAutoRound(event.target.checked)} />
                      <span className="toggle-track"><i /></span>
                      <span>Auto · siguiente ronda</span>
                    </label>
                  </div>
                ) : (
                  <button className="button button--quiet button--full" type="button" onClick={() => setShowHostModal(true)}>
                    <LockKeyhole size={15} /> Activar controles de anfitrión
                  </button>
                )}
              </section>

              <section className="tv-qr-card">
                <div className="qr-box">
                  {qrDataUrl ? <img src={qrDataUrl} alt="Código QR para entrar al muro" /> : <span className="qr-placeholder"><LoaderCircle size={20} /></span>}
                </div>
                <div className="qr-copy">
                  <span className="eyebrow">SÚMATE A LA PARED</span>
                  <strong>Escanea y pinta <span>✳</span></strong>
                  <button type="button" onClick={copyJoinLink}>
                    {copiedLink ? <Check size={12} /> : <Copy size={12} />}
                    {copiedLink ? 'Copiado' : 'Copiar enlace'}
                  </button>
                </div>
              </section>

              <section className="tv-community-card">
                <div className="panel-heading"><UsersRound size={14} /> COMUNIDAD <strong>{presenceCount}</strong></div>
                <div className="community-line">
                  <div className="avatar-stack"><i>✦</i><i>◈</i><i>✳</i><i>+</i></div>
                  <span>{presenceCount} pintando ahora</span>
                  <span className="community-live"><i /> EN DIRECTO</span>
                </div>
              </section>

              <section className="tv-leaderboard-card">
                <div className="panel-heading"><Trophy size={14} /> TOP 5 DE LA SALA <span>PIXELS</span></div>
                <ol className="leaderboard">
                  {leaderboard.slice(0, 5).map((player, index) => (
                    <li key={player.player + '-' + index}>
                      <span className={'rank rank--' + (index + 1)}>{String(index + 1).padStart(2, '0')}</span>
                      <span className="leader-avatar">{['✦', '◈', '✳', '◇', '⊹'][index]}</span>
                      <span className="leader-name">{player.player}</span>
                      <strong>{player.pixels}</strong>
                    </li>
                  ))}
                </ol>
              </section>

              <section className="tv-feed-card">
                <div className="panel-heading"><Activity size={14} /> ÚLTIMOS TRAZOS <span className="live-ping">LIVE</span></div>
                <ol className="pixel-feed">
                  {feed.slice(0, 4).map((event) => (
                    <li key={event.id}>
                      <i className="feed-swatch" style={{ backgroundColor: event.color }} />
                      <span><strong>{event.name}</strong> pintó <em>({event.x}, {event.y})</em></span>
                      <time>{event.time}</time>
                    </li>
                  ))}
                </ol>
              </section>
            </aside>
          </div>
          <footer className="tv-footer">
            <span><PixelMark small /> {BRAND.event}</span>
            <span>{BRAND.partner} · HAGAMOS ARTE EN EQUIPO</span>
          </footer>
        </main>
      ) : (
        <main className="main-layout">
          <section className="workspace">
            <div className="welcome-row">
              <div>
                <div className="eyebrow"><span className="eyebrow-dot" /> EL MURO ESTÁ DESPIERTO</div>
                <h1>Un píxel a la vez<span>.</span></h1>
                <p>La próxima gran obra está a una idea de distancia.</p>
              </div>
              <div className="daily-mark"><Heart size={15} /> HECHO ENTRE TODOS</div>
            </div>

            <section className="challenge-banner">
              <div className="challenge-mark"><Sparkles size={18} /></div>
              <div className="challenge-copy">
                <span>RETO DE LA IA <i className="banner-live" /></span>
                <strong>{round?.theme ?? 'Preparando el próximo reto'}</strong>
              </div>
              <div className="challenge-time">
                <Clock3 size={14} />
                <strong>{round?.status === 'judged' ? '00:00' : formatClock(secondsLeft)}</strong>
                <span>{isRoundActive ? 'para pintar' : 'ronda cerrada'}</span>
              </div>
              <button className="challenge-jump" type="button" onClick={jumpToRound}>
                Ir al reto <ChevronRight size={15} />
              </button>
            </section>

            <div className="wall-card">
              <div className="wall-card-header">
                <div className="wall-meta">
                  <span className="wall-meta-icon"><Grid2X2 size={14} /></span>
                  <strong>EL GRAN MURO</strong>
                  <span className="wall-meta-separator" />
                  <span>256 × 256</span>
                </div>
                <div className="wall-card-controls">
                  <div className="wall-tool-switch" role="group" aria-label="Herramienta del mural">
                    <button
                      className={interactionMode === 'paint' ? 'wall-tool-button wall-tool-button--active' : 'wall-tool-button'}
                      type="button"
                      aria-label="Pintar"
                      aria-pressed={interactionMode === 'paint'}
                      title="Mantén presionado y arrastra para pintar"
                      onClick={() => setInteractionMode('paint')}
                    >
                      <Pencil size={13} /><span>Pintar</span>
                    </button>
                    <button
                      className={interactionMode === 'move' ? 'wall-tool-button wall-tool-button--active' : 'wall-tool-button'}
                      type="button"
                      aria-label="Mover mural"
                      aria-pressed={interactionMode === 'move'}
                      title="Mantén presionado y arrastra para mover el mural"
                      onClick={() => setInteractionMode('move')}
                    >
                      <Hand size={13} /><span>Mover</span>
                    </button>
                  </div>
                  <button className="guide-button" type="button" onClick={() => setOverlayVisible((visible) => !visible)}>
                    {overlayVisible ? <Eye size={14} /> : <EyeOff size={14} />}
                    Guía {overlayVisible ? 'activa' : 'oculta'}
                  </button>
                </div>
              </div>
              <div className="wall-canvas-area">
                <PixelWall
                  board={board}
                  round={round}
                  selectedColor={selectedColor}
                  overlayVisible={overlayVisible}
                  interactionMode={interactionMode}
                  flashPixel={flashPixel}
                  onPlace={queuePlace}
                  onHover={updateHover}
                />
              </div>
              <div className="wall-card-footer">
                <span><span className="cursor-dot" /> {hover ? 'x ' + hover.x + ' · y ' + hover.y : 'Mueve el cursor para ver las coordenadas'}</span>
                <span><Maximize2 size={12} /> Rueda o pellizca para acercar</span>
              </div>
            </div>

            <section className="palette-panel">
              <div className="palette-heading">
                <div><PaletteIcon size={15} /><strong>Paleta de la comunidad</strong></div>
                <span>16 TONOS · CLIC PARA ELEGIR</span>
              </div>
              <div className="palette-row">
                {PALETTE.map((color) => (
                  <button
                    className={'palette-swatch' + (selectedColor === color.color ? ' palette-swatch--selected' : '')}
                    key={color.id}
                    type="button"
                    title={color.name}
                    aria-label={'Seleccionar ' + color.name}
                    aria-pressed={selectedColor === color.color}
                    onClick={() => setSelectedColor(color.color)}
                    style={{ '--swatch-color': color.color }}
                  >
                    {selectedColor === color.color && <Check size={12} strokeWidth={3} />}
                  </button>
                ))}
                <span className="palette-selected-name">{PALETTE.find((color) => color.color === selectedColor)?.name}</span>
              </div>
              <div className="palette-footer">
                <span><Info size={13} /> Pinta el tono exacto de la guía y conserva tu carga.</span>
                <span className="keyboard-hint"><kbd>1</kbd>–<kbd>0</kbd> elige color</span>
              </div>
            </section>
          </section>

          <aside className="side-column">
            <section className="side-card score-card">
              <div className="side-card-label"><span><Sparkles size={14} /> DIRECCIÓN DE ARTE IA</span><span className="round-index">RONDA {Number.isFinite(Number(round?.id)) ? String(round.id).padStart(2, '0') : 'DEMO'}</span></div>
              <div className="score-theme">{round?.theme ?? 'Reto por comenzar'}</div>
              <p>Entre todos, traduzcan la guía en una obra que viva en el muro.</p>
              <div className="score-meter-head"><span>Precisión del equipo</span><strong>{round?.status === 'judged' ? round.score : score.score}<small>%</small></strong></div>
              <div className="score-meter"><span style={{ width: (round?.status === 'judged' ? round.score : score.score) + '%' }} /></div>
              <div className="score-meter-foot"><span>{score.matched} píxeles correctos</span><span>{score.total} en la guía</span></div>
              {round?.status === 'judged' && (
                <div className="critic-note"><Sparkles size={14} /><span>{round.critic}</span></div>
              )}
              <div className="challenge-note"><Zap size={13} /> Acierta el color guía y pintar es gratis.</div>
            </section>

            <section className="side-card charge-card">
              <div className="side-card-label"><span><Flame size={14} /> TU ENERGÍA</span><span>{pixelsPlaced} píxeles pintados</span></div>
              <div className="charge-count"><strong>{charges}</strong><span>/ 10</span><div className="charge-refill">{charges >= 10 ? <Check size={13} /> : <Clock3 size={13} />}{chargeLabel}</div></div>
              <div className="charge-cells">
                {Array.from({ length: 10 }, (_, index) => (
                  <i className={index < charges ? 'charge-cell charge-cell--full' : 'charge-cell'} key={index} />
                ))}
              </div>
              <div className="charge-caption">Una nueva carga cada 15 segundos</div>
            </section>

            <section className="side-card room-card">
              <div className="side-card-label"><span><UsersRound size={14} /> LA SALA</span><span className="community-pulse"><i /> EN VIVO</span></div>
              <div className="room-count"><strong>{presenceCount}</strong><span>personas creando<br />en este momento</span><div className="avatar-stack avatar-stack--large"><i>✦</i><i>◈</i><i>✳</i><i>⌘</i></div></div>
              <div className="room-footer"><span>Conectados al mismo muro</span><ChevronRight size={13} /></div>
            </section>

            <section className="side-card leaderboard-card">
              <div className="side-card-label"><span><Trophy size={14} /> QUIENES MÁS PINTAN</span><span>TOP 5</span></div>
              <ol className="leaderboard leaderboard--normal">
                {leaderboard.slice(0, 5).map((player, index) => (
                  <li key={player.player + '-normal-' + index}>
                    <span className={'rank rank--' + (index + 1)}>{String(index + 1).padStart(2, '0')}</span>
                    <span className="leader-name">{player.player}</span>
                    <strong>{player.pixels}</strong>
                    <span className="leader-unit">px</span>
                  </li>
                ))}
              </ol>
            </section>

            <div className="side-footnote">
              <PixelMark small />
              <span>Un espacio abierto. Una obra colectiva.<br /><strong>{BRAND.partner}</strong></span>
            </div>
          </aside>
        </main>
      )}

      <footer className="page-footer">
        <span>PixelLab <i /> {BRAND.event}</span>
        <span>UN PÍXEL PUEDE CAMBIARLO TODO <span className="footer-star">✳</span></span>
      </footer>

      {toast && (
        <div className={'toast toast--' + toast.tone} role="status">
          {toast.tone === 'success' ? <Check size={15} /> : toast.tone === 'warning' ? <CircleHelp size={15} /> : <Info size={15} />}
          <span>{toast.message}</span>
          <button type="button" aria-label="Cerrar aviso" onClick={() => setToast(null)}><X size={13} /></button>
        </div>
      )}

      {judgedRound && (
        <div className="result-overlay" role="dialog" aria-modal="true" aria-label="Resultado de la ronda">
          <div className="result-card">
            <button className="modal-close" type="button" onClick={() => setJudgedRound(null)} aria-label="Cerrar resultado"><X size={17} /></button>
            <span className="result-spark"><PartyPopper size={22} /></span>
            <span className="eyebrow">EL MURO TIENE ALGO QUE DECIR</span>
            <h2>{judgedRound.theme}</h2>
            <div className="result-score">{judgedRound.score}<span>%</span></div>
            <div className="result-score-caption">precisión colectiva</div>
            <blockquote>“{judgedRound.critic}”</blockquote>
            {judgedRound.mvp && <div className="result-mvp"><Trophy size={14} /> MVP DE LA RONDA <strong>{judgedRound.mvp}</strong></div>}
            <button className="button button--bright" type="button" onClick={startRound}><Sparkles size={15} /> Crear otra obra</button>
          </div>
        </div>
      )}

      {showHostModal && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setShowHostModal(false)
        }}>
          <form className="host-modal" onSubmit={saveHostCode}>
            <button className="modal-close" type="button" onClick={() => setShowHostModal(false)} aria-label="Cerrar"><X size={17} /></button>
            <span className="result-spark"><LockKeyhole size={19} /></span>
            <span className="eyebrow">ACCESO DEL EQUIPO</span>
            <h2>Controles de anfitrión</h2>
            <p>
              {isSupabaseConfigured
                ? 'El código se guarda solo en esta pestaña y se valida en Supabase.'
                : 'Estás en modo demo local; cualquier código activa los controles de prueba.'}
            </p>
            <label htmlFor="host-code">Código de anfitrión</label>
            <input
              id="host-code"
              type="password"
              autoComplete="off"
              value={hostCodeInput}
              onChange={(event) => setHostCodeInput(event.target.value)}
              placeholder="Escribe el código"
              autoFocus
            />
            <button className="button button--bright button--full" type="submit"><LockKeyhole size={15} /> Activar controles</button>
          </form>
        </div>
      )}
    </div>
  )
}

export default App
