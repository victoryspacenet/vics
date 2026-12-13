/**
 * 한글 글리프를 Jimp 비트맵에 직접 채운다.
 * sharp는 윈도우에서 만든 함수 묶음에 리눅스 바이너리가 없어 람다에서 실패한다.
 */
const Jimp = require('jimp')
const { getFont } = require('./koreanTextPath.cjs')

function sampleQuad(p0, p1, p2, steps) {
  const pts = []
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps
    const mt = 1 - t
    pts.push({
      x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
      y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
    })
  }
  return pts
}

function sampleCubic(p0, p1, p2, p3, steps) {
  const pts = []
  for (let i = 1; i <= steps; i += 1) {
    const t = i / steps
    const mt = 1 - t
    pts.push({
      x: mt * mt * mt * p0.x + 3 * mt * mt * t * p1.x + 3 * mt * t * t * p2.x + t * t * t * p3.x,
      y: mt * mt * mt * p0.y + 3 * mt * mt * t * p1.y + 3 * mt * t * t * p2.y + t * t * t * p3.y,
    })
  }
  return pts
}

function commandsToContours(commands) {
  const contours = []
  let current = []
  let cx = 0
  let cy = 0
  let sx = 0
  let sy = 0
  const push = (x, y) => {
    current.push({ x, y })
    cx = x
    cy = y
  }
  for (const c of commands) {
    if (c.type === 'M') {
      if (current.length) contours.push(current)
      current = []
      sx = c.x
      sy = c.y
      push(c.x, c.y)
    } else if (c.type === 'L') {
      push(c.x, c.y)
    } else if (c.type === 'Q') {
      const pts = sampleQuad({ x: cx, y: cy }, { x: c.x1, y: c.y1 }, { x: c.x, y: c.y }, 8)
      for (const p of pts) push(p.x, p.y)
    } else if (c.type === 'C') {
      const pts = sampleCubic(
        { x: cx, y: cy },
        { x: c.x1, y: c.y1 },
        { x: c.x2, y: c.y2 },
        { x: c.x, y: c.y },
        8,
      )
      for (const p of pts) push(p.x, p.y)
    } else if (c.type === 'Z') {
      if (current.length) {
        push(sx, sy)
        contours.push(current)
        current = []
      }
    }
  }
  if (current.length) contours.push(current)
  return contours
}

function blend(baseColor, overlayColor) {
  const ba = baseColor & 0xff
  const oa = overlayColor & 0xff
  if (oa >= 255) return overlayColor
  const br = (baseColor >>> 24) & 0xff
  const bg = (baseColor >>> 16) & 0xff
  const bb = (baseColor >>> 8) & 0xff
  const or = (overlayColor >>> 24) & 0xff
  const og = (overlayColor >>> 16) & 0xff
  const ob = (overlayColor >>> 8) & 0xff
  const a = oa / 255
  return Jimp.rgbaToInt(
    Math.round(br * (1 - a) + or * a),
    Math.round(bg * (1 - a) + og * a),
    Math.round(bb * (1 - a) + ob * a),
    Math.min(255, ba + oa),
  )
}

function fillContours(image, contours, color) {
  let minY = Infinity
  let maxY = -Infinity
  for (const contour of contours) {
    for (const p of contour) {
      if (p.y < minY) minY = p.y
      if (p.y > maxY) maxY = p.y
    }
  }
  if (!Number.isFinite(minY)) return
  const y0 = Math.max(0, Math.floor(minY))
  const y1 = Math.min(image.bitmap.height - 1, Math.ceil(maxY))
  const width = image.bitmap.width
  for (let y = y0; y <= y1; y += 1) {
    const scanY = y + 0.5
    const hits = []
    for (const contour of contours) {
      for (let i = 0; i < contour.length - 1; i += 1) {
        const a = contour[i]
        const b = contour[i + 1]
        const crosses = (a.y <= scanY && b.y > scanY) || (b.y <= scanY && a.y > scanY)
        if (!crosses || a.y === b.y) continue
        const t = (scanY - a.y) / (b.y - a.y)
        hits.push({ x: a.x + t * (b.x - a.x), dir: b.y > a.y ? 1 : -1 })
      }
    }
    hits.sort((p, q) => p.x - q.x)
    let wind = 0
    for (let i = 0; i < hits.length - 1; i += 1) {
      wind += hits[i].dir
      if (wind === 0) continue
      const xStart = Math.max(0, Math.ceil(hits[i].x))
      const xEnd = Math.min(width - 1, Math.floor(hits[i + 1].x))
      for (let x = xStart; x <= xEnd; x += 1) {
        const next = (color & 0xff) >= 255 ? color : blend(image.getPixelColor(x, y), color)
        image.setPixelColor(next, x, y)
      }
    }
  }
}

function cssColorToInt(fill, opacity = 1) {
  const hex = String(fill || '#ffffff').replace('#', '')
  const r = parseInt(hex.slice(0, 2), 16)
  const g = parseInt(hex.slice(2, 4), 16)
  const b = parseInt(hex.slice(4, 6), 16)
  const a = Math.max(0, Math.min(255, Math.round(255 * opacity)))
  return Jimp.rgbaToInt(
    Number.isFinite(r) ? r : 255,
    Number.isFinite(g) ? g : 255,
    Number.isFinite(b) ? b : 255,
    a,
  )
}

/**
 * @param {import('jimp')} image
 * @param {{ text: string, x: number, y: number, size: number, fill?: string, opacity?: number, anchor?: 'start'|'middle'|'end' }} opts
 */
function drawGlyphText(image, opts) {
  const value = String(opts.text || '')
  if (!value.trim()) return false
  const font = getFont()
  if (!font) return false
  const size = opts.size
  const width = font.getAdvanceWidth(value, size)
  let startX = opts.x
  if (opts.anchor === 'end') startX = opts.x - width
  else if (opts.anchor !== 'start') startX = opts.x - width / 2
  const scale = size / font.unitsPerEm
  const baseline = opts.y - ((font.ascender + font.descender) * scale) / 2
  const path = font.getPath(value, startX, baseline, size)
  fillContours(image, commandsToContours(path.commands), cssColorToInt(opts.fill, opts.opacity ?? 1))
  return true
}

module.exports = { drawGlyphText, cssColorToInt }
