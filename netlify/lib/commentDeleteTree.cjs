'use strict'

function collectCommentIdsToDelete(rows, rootId) {
  const id = String(rootId || '')
  if (!id) return []
  const list = Array.isArray(rows) ? rows : []
  const childrenByParent = new Map()
  for (const row of list) {
    const pid = row?.parent_id ? String(row.parent_id) : ''
    if (!pid) continue
    const bucket = childrenByParent.get(pid) || []
    bucket.push(String(row.id))
    childrenByParent.set(pid, bucket)
  }
  const out = []
  const stack = [id]
  const seen = new Set()
  while (stack.length) {
    const cur = stack.pop()
    if (!cur || seen.has(cur)) continue
    seen.add(cur)
    out.push(cur)
    const kids = childrenByParent.get(cur) || []
    for (const kid of kids) stack.push(kid)
  }
  return out
}

module.exports = { collectCommentIdsToDelete }
