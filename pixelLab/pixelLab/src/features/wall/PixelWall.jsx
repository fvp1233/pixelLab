import { useCallback, useEffect, useRef, useState } from 'react'
import { COLOR_BY_STENCIL } from '../../data/palette'
import { normalizeStencil } from '../../lib/demoData'
import './PixelWall.css'

const MAX_ZOOM = 40

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

function distanceBetween(first, second) {
  return Math.hypot(first.x - second.x, first.y - second.y)
}

function midpointBetween(first, second) {
  return { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 }
}

export default function PixelWall({
  board,
  round,
  selectedColor,
  overlayVisible,
  readOnly = false,
  interactionMode = 'paint',
  flashPixel,
  onPlace,
  onHover,
}) {
  const canvasRef = useRef(null)
  const cameraRef = useRef({ x: 0, y: 0, zoom: 1, minZoom: 1, ready: false })
  const pointersRef = useRef(new Map())
  const gestureRef = useRef(null)
  const drawFrameRef = useRef(0)
  const boardSurfaceRef = useRef(null)
  const propsRef = useRef({})
  const hoverRef = useRef(null)
  const [hover, setHover] = useState(null)

  propsRef.current = {
    board,
    round,
    selectedColor,
    overlayVisible,
    readOnly,
    interactionMode,
    flashPixel,
    onPlace,
    onHover,
  }

  const draw = useCallback(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const bounds = canvas.getBoundingClientRect()
    if (!bounds.width || !bounds.height) return

    const dpr = window.devicePixelRatio || 1
    if (canvas.width !== Math.round(bounds.width * dpr) || canvas.height !== Math.round(bounds.height * dpr)) {
      canvas.width = Math.round(bounds.width * dpr)
      canvas.height = Math.round(bounds.height * dpr)
    }

    const context = canvas.getContext('2d')
    context.setTransform(dpr, 0, 0, dpr, 0, 0)
    context.clearRect(0, 0, bounds.width, bounds.height)
    context.fillStyle = '#111411'
    context.fillRect(0, 0, bounds.width, bounds.height)

    const camera = cameraRef.current
    if (!camera.ready) {
      camera.minZoom = Math.min((bounds.width - 36) / 256, (bounds.height - 36) / 256)
      camera.minZoom = Math.max(0.45, camera.minZoom)
      camera.zoom = camera.minZoom
      camera.x = (bounds.width - 256 * camera.zoom) / 2
      camera.y = (bounds.height - 256 * camera.zoom) / 2
      camera.ready = true
    }

    const wall = propsRef.current
    context.save()
    context.translate(camera.x, camera.y)
    context.scale(camera.zoom, camera.zoom)
    context.shadowColor = 'rgba(0, 0, 0, 0.5)'
    context.shadowBlur = 14 / camera.zoom
    context.fillStyle = '#f8f7f1'
    context.fillRect(-1, -1, 258, 258)
    context.shadowBlur = 0
    context.strokeStyle = 'rgba(20, 26, 21, 0.2)'
    context.lineWidth = 1 / camera.zoom
    context.strokeRect(0, 0, 256, 256)

    context.imageSmoothingEnabled = false
    if (boardSurfaceRef.current) context.drawImage(boardSurfaceRef.current, 0, 0)

    const currentRound = wall.round
    if (wall.overlayVisible && currentRound?.stencil) {
      const rows = normalizeStencil(currentRound.stencil)
      context.save()
      context.globalAlpha = 0.34
      rows.forEach((row, y) => {
        Array.from(row).forEach((id, x) => {
          if (id === '.') return
          context.fillStyle = COLOR_BY_STENCIL[id] ?? '#ffffff'
          context.fillRect(currentRound.zone_x + x, currentRound.zone_y + y, 1, 1)
        })
      })
      context.restore()

      const pulse = 0.62 + Math.sin(performance.now() / 380) * 0.2
      context.save()
      context.strokeStyle = 'rgba(255, 210, 106, ' + pulse + ')'
      context.lineWidth = 0.55
      context.setLineDash([1.6, 1.2])
      context.strokeRect(currentRound.zone_x - 1, currentRound.zone_y - 1, 18, 18)
      context.restore()
    }

    const hoveredPixel = hoverRef.current
    if (!wall.readOnly && camera.zoom > 8 && hoveredPixel) {
      context.save()
      context.globalAlpha = 0.43
      context.fillStyle = wall.selectedColor
      context.fillRect(hoveredPixel.x, hoveredPixel.y, 1, 1)
      context.globalAlpha = 0.95
      context.strokeStyle = '#fffdf2'
      context.lineWidth = 0.09
      context.strokeRect(hoveredPixel.x + 0.05, hoveredPixel.y + 0.05, 0.9, 0.9)
      context.restore()
    }

    if (camera.zoom > 8) {
      context.strokeStyle = 'rgba(14, 22, 18, 0.16)'
      context.lineWidth = 0.035
      context.beginPath()
      for (let line = 0; line <= 256; line += 1) {
        context.moveTo(line, 0)
        context.lineTo(line, 256)
        context.moveTo(0, line)
        context.lineTo(256, line)
      }
      context.stroke()
    }

    if (wall.flashPixel) {
      const age = Date.now() - wall.flashPixel.at
      if (age < 600) {
        context.save()
        context.globalAlpha = 1 - age / 600
        context.strokeStyle = '#fff4bd'
        context.lineWidth = 0.55
        context.strokeRect(wall.flashPixel.x - 0.2, wall.flashPixel.y - 0.2, 1.4, 1.4)
        context.restore()
      }
    }
    context.restore()
  }, [])

  const scheduleDraw = useCallback(() => {
    cancelAnimationFrame(drawFrameRef.current)
    drawFrameRef.current = requestAnimationFrame(draw)
  }, [draw])

  useEffect(() => {
    scheduleDraw()
  }, [board, round, selectedColor, overlayVisible, flashPixel, scheduleDraw])

  useEffect(() => {
    const surface = document.createElement('canvas')
    surface.width = 256
    surface.height = 256
    const context = surface.getContext('2d')
    if (!context) return
    context.fillStyle = '#f8f7f1'
    context.fillRect(0, 0, 256, 256)
    board?.forEach((color, key) => {
      const index = Number(key)
      context.fillStyle = color
      context.fillRect(index % 256, Math.floor(index / 256), 1, 1)
    })
    boardSurfaceRef.current = surface
    scheduleDraw()
  }, [board, scheduleDraw])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined
    const observer = new ResizeObserver(() => {
      const bounds = canvas.getBoundingClientRect()
      const camera = cameraRef.current
      if (camera.ready) {
        const nextMinZoom = Math.min((bounds.width - 36) / 256, (bounds.height - 36) / 256)
        camera.minZoom = Math.max(0.45, nextMinZoom)
        if (camera.zoom < camera.minZoom) {
          camera.zoom = camera.minZoom
          camera.x = (bounds.width - 256 * camera.zoom) / 2
          camera.y = (bounds.height - 256 * camera.zoom) / 2
        }
      }
      scheduleDraw()
    })
    observer.observe(canvas)
    return () => {
      observer.disconnect()
      cancelAnimationFrame(drawFrameRef.current)
    }
  }, [scheduleDraw])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined
    const focusRound = (event) => {
      const bounds = canvas.getBoundingClientRect()
      const camera = cameraRef.current
      const centerX = event.detail?.centerX
      const centerY = event.detail?.centerY
      if (!Number.isFinite(centerX) || !Number.isFinite(centerY)) return
      camera.zoom = Math.min(MAX_ZOOM, Math.max(camera.minZoom, 16))
      camera.x = bounds.width / 2 - centerX * camera.zoom
      camera.y = bounds.height / 2 - centerY * camera.zoom
      scheduleDraw()
    }
    canvas.addEventListener('pixellab:focus-round', focusRound)
    return () => canvas.removeEventListener('pixellab:focus-round', focusRound)
  }, [scheduleDraw])

  useEffect(() => {
    if (!overlayVisible || !round?.stencil) return undefined
    scheduleDraw()
    const interval = window.setInterval(scheduleDraw, 110)
    return () => window.clearInterval(interval)
  }, [overlayVisible, round?.id, round?.stencil, scheduleDraw])

  function pixelAtEvent(event) {
    const bounds = event.currentTarget.getBoundingClientRect()
    const camera = cameraRef.current
    const x = Math.floor((event.clientX - bounds.left - camera.x) / camera.zoom)
    const y = Math.floor((event.clientY - bounds.top - camera.y) / camera.zoom)
    return { x, y }
  }

  function updateHover(pixel) {
    const previous = hoverRef.current
    if (previous?.x === pixel?.x && previous?.y === pixel?.y) return
    hoverRef.current = pixel
    setHover(pixel)
    propsRef.current.onHover?.(pixel)
    scheduleDraw()
  }

  function handlePointerLeave() {
    if (pointersRef.current.size === 0) updateHover(null)
  }

  function beginPinch() {
    const points = Array.from(pointersRef.current.values())
    if (points.length < 2) return
    const middle = midpointBetween(points[0], points[1])
    const camera = cameraRef.current
    gestureRef.current = {
      type: 'pinch',
      startDistance: distanceBetween(points[0], points[1]),
      startZoom: camera.zoom,
      worldX: (middle.x - camera.x) / camera.zoom,
      worldY: (middle.y - camera.y) / camera.zoom,
    }
  }

  function paintStroke(start, end, gesture) {
    if (!start || !end || !gesture?.painted) return
    let x = start.x
    let y = start.y
    const deltaX = Math.abs(end.x - start.x)
    const stepX = start.x < end.x ? 1 : -1
    const deltaY = -Math.abs(end.y - start.y)
    const stepY = start.y < end.y ? 1 : -1
    let error = deltaX + deltaY

    while (true) {
      if (x >= 0 && y >= 0 && x < 256 && y < 256) {
        const key = y * 256 + x
        if (!gesture.painted.has(key)) {
          gesture.painted.add(key)
          propsRef.current.onPlace?.({ x, y })
        }
      }
      if (x === end.x && y === end.y) break
      const doubledError = 2 * error
      if (doubledError >= deltaY) {
        error += deltaY
        x += stepX
      }
      if (doubledError <= deltaX) {
        error += deltaX
        y += stepY
      }
    }
  }

  function handlePointerDown(event) {
    if (readOnly) return
    if (event.button !== 0) return
    event.preventDefault()
    const bounds = event.currentTarget.getBoundingClientRect()
    const point = { x: event.clientX - bounds.left, y: event.clientY - bounds.top }
    pointersRef.current.set(event.pointerId, point)
    event.currentTarget.setPointerCapture(event.pointerId)
    if (pointersRef.current.size === 1) {
      const camera = cameraRef.current
      if (interactionMode === 'paint') {
        const pixel = pixelAtEvent(event)
        const gesture = { type: 'paint', lastPixel: pixel, painted: new Set() }
        gestureRef.current = gesture
        updateHover(pixel)
        paintStroke(pixel, pixel, gesture)
      } else {
        gestureRef.current = {
          type: 'pan',
          startX: point.x,
          startY: point.y,
          originX: camera.x,
          originY: camera.y,
          moved: false,
        }
      }
    } else {
      beginPinch()
    }
  }

  function handlePointerMove(event) {
    const bounds = event.currentTarget.getBoundingClientRect()
    const point = { x: event.clientX - bounds.left, y: event.clientY - bounds.top }
    if (pointersRef.current.has(event.pointerId)) pointersRef.current.set(event.pointerId, point)

    const gesture = gestureRef.current
    const camera = cameraRef.current
    if (pointersRef.current.size >= 2 && gesture?.type === 'pinch') {
      const points = Array.from(pointersRef.current.values())
      const middle = midpointBetween(points[0], points[1])
      camera.zoom = clamp(
        gesture.startZoom * (distanceBetween(points[0], points[1]) / Math.max(1, gesture.startDistance)),
        camera.minZoom,
        MAX_ZOOM,
      )
      camera.x = middle.x - gesture.worldX * camera.zoom
      camera.y = middle.y - gesture.worldY * camera.zoom
      scheduleDraw()
      return
    }

    if (pointersRef.current.has(event.pointerId) && gesture?.type === 'paint') {
      const pixel = pixelAtEvent(event)
      updateHover(pixel)
      paintStroke(gesture.lastPixel, pixel, gesture)
      gesture.lastPixel = pixel
      scheduleDraw()
      return
    }

    if (pointersRef.current.has(event.pointerId) && gesture?.type === 'pan') {
      const deltaX = point.x - gesture.startX
      const deltaY = point.y - gesture.startY
      if (Math.hypot(deltaX, deltaY) > 5) gesture.moved = true
      if (gesture.moved) {
        camera.x = gesture.originX + deltaX
        camera.y = gesture.originY + deltaY
        scheduleDraw()
      }
      return
    }

    const pixel = pixelAtEvent(event)
    if (pixel.x >= 0 && pixel.y >= 0 && pixel.x < 256 && pixel.y < 256) {
      updateHover(pixel)
    } else {
      updateHover(null)
    }
  }

  function handlePointerUp(event) {
    const points = pointersRef.current
    points.delete(event.pointerId)
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId)
    }

    if (points.size >= 2) {
      beginPinch()
      return
    }
    if (points.size === 1) {
      const [pointerId, point] = Array.from(points.entries())[0]
      const camera = cameraRef.current
      if (interactionMode === 'paint') {
        const pixel = {
          x: Math.floor((point.x - camera.x) / camera.zoom),
          y: Math.floor((point.y - camera.y) / camera.zoom),
        }
        gestureRef.current = {
          type: 'paint',
          lastPixel: pixel,
          painted: new Set([pixel.y * 256 + pixel.x]),
          pointerId,
        }
      } else {
        gestureRef.current = {
          type: 'pan',
          startX: point.x,
          startY: point.y,
          originX: camera.x,
          originY: camera.y,
          moved: true,
          pointerId,
        }
      }
      return
    }

    gestureRef.current = null
    scheduleDraw()
  }

  const handleWheel = useCallback((event) => {
    event.preventDefault()
    const bounds = event.currentTarget.getBoundingClientRect()
    const camera = cameraRef.current
    const point = { x: event.clientX - bounds.left, y: event.clientY - bounds.top }
    const worldX = (point.x - camera.x) / camera.zoom
    const worldY = (point.y - camera.y) / camera.zoom
    camera.zoom = clamp(camera.zoom * Math.exp(-event.deltaY * 0.0012), camera.minZoom, MAX_ZOOM)
    camera.x = point.x - worldX * camera.zoom
    camera.y = point.y - worldY * camera.zoom
    scheduleDraw()
  }, [scheduleDraw])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return undefined
    canvas.addEventListener('wheel', handleWheel, { passive: false })
    return () => canvas.removeEventListener('wheel', handleWheel)
  }, [handleWheel])

  function recenter() {
    const canvas = canvasRef.current
    if (!canvas) return
    const bounds = canvas.getBoundingClientRect()
    const camera = cameraRef.current
    camera.zoom = camera.minZoom
    camera.x = (bounds.width - 256 * camera.zoom) / 2
    camera.y = (bounds.height - 256 * camera.zoom) / 2
    scheduleDraw()
  }

  return (
    <div className="wall-stage">
      <canvas
        ref={canvasRef}
        className={
          'pixel-wall' +
          (readOnly
            ? ' pixel-wall--readonly'
            : interactionMode === 'move'
              ? ' pixel-wall--move'
              : ' pixel-wall--paint')
        }
        aria-label="Muro PixelLab de 256 por 256 píxeles"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={handlePointerLeave}
      />
      {!readOnly && (
        <button className="wall-recenter" type="button" onClick={recenter} aria-label="Recentrar muro">
          <span aria-hidden="true">⤢</span>
        </button>
      )}
      <div className="wall-coordinate" aria-live="polite">
        {hover
          ? 'x ' + hover.x + ' · y ' + hover.y
          : readOnly
            ? '256 × 256 · mural en vivo'
            : interactionMode === 'paint'
              ? '256 × 256 · arrastra para pintar'
              : '256 × 256 · arrastra para mover'}
      </div>
    </div>
  )
}
