/**
 * OG 썸네일 텍스트 레이어 — 글자를 외곽선 path로 그려 렌더러의 폰트 탐색에 의존하지 않는다.
 */
const Jimp = require('jimp')
const { textToSvgPath, wrapToWidth, measureText } = require('./koreanTextPath.cjs')
const { drawGlyphText } = require('./glyphRaster.cjs')

function escapeXml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

/**
 * 투명 배경 텍스트 레이어를 Jimp 이미지로 만든다. 실패하면 null (텍스트 없이 진행).
 * @param {{ width: number, height: number, nodes: object[] }} opts
 */
async function renderTextLayer({ width, height, nodes }) {
  const list = (nodes || []).filter((n) => n && String(n.text || '').trim())
  if (!list.length) return null
  const layer = new Jimp(width, height, 0x00000000)
  let drew = false
  for (const node of list) {
    drew = drawGlyphText(layer, node) || drew
  }
  return drew ? layer : null
}

module.exports = { escapeXml, wrapToWidth, measureText, textToSvgPath, renderTextLayer }
