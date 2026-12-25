/**
 * 한국시간 오전 9시 이후 매시간, 일정·혜택 브리핑을 이어서 보낸다.
 * 예약은 UTC 매시 10분(한국시간 매시 19분).
 */
import { createVirtualBotClient, jsonResponse, readSchedulePayload } from '../lib/virtualBotRuntime.mjs'
import { publishHighlightsDigest } from '../lib/highlightsDigest.mjs'

export default async (req) => {
  await readSchedulePayload(req)

  const { supabase } = createVirtualBotClient()
  if (!supabase) {
    console.error('[highlights-digest] VITE_SUPABASE_URL/SUPABASE_URL 또는 SUPABASE_SERVICE_ROLE_KEY 없음')
    return jsonResponse({ ok: false, error: 'missing env' }, 500)
  }

  try {
    const result = await publishHighlightsDigest(supabase, new Date())
    console.log('[highlights-digest]', {
      slot: result.slotKey,
      skipped: result.skipped || null,
      processed: result.processed || 0,
      notifCount: result.notifCount || 0,
      emailCount: result.emailCount || 0,
      done: Boolean(result.done),
    })
    return jsonResponse({ ok: true, result })
  } catch (error) {
    console.error('[highlights-digest]', error?.message || error)
    return jsonResponse({ ok: false, error: error?.message || String(error) }, 500)
  }
}
