/**
 * 한국시간 오전 9시·오후 5시에 가장 치열했던 매치업을 고정 공지로 올린다.
 * 예약은 UTC 00:00·08:00(한국시간 09:00·17:00). 같은 슬롯은 한 번만 게시한다.
 */
import { createVirtualBotClient, jsonResponse, readSchedulePayload } from '../lib/virtualBotRuntime.mjs'
import { currentHottestNoticeSlot, publishHottestMatchupNotice } from '../lib/hottestMatchupNotice.mjs'

export default async (req) => {
  await readSchedulePayload(req)

  const { supabase } = createVirtualBotClient()
  if (!supabase) {
    console.error('[hottest-matchup-notice] VITE_SUPABASE_URL/SUPABASE_URL 또는 SUPABASE_SERVICE_ROLE_KEY 없음')
    return jsonResponse({ ok: false, error: 'missing env' }, 500)
  }

  const now = new Date()
  const slot = currentHottestNoticeSlot(now)
  try {
    const result = await publishHottestMatchupNotice(supabase, now)
    console.log('[hottest-matchup-notice]', { slot: slot.slotKey, ...result })
    return jsonResponse({ ok: true, slot: slot.slotKey, result })
  } catch (error) {
    console.error('[hottest-matchup-notice]', error?.message || error)
    return jsonResponse({ ok: false, error: error?.message || String(error) }, 500)
  }
}
