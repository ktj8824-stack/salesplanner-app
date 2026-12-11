/* =========================================
   세일즈플래너 — AI 비서 추천 문구 (2026-12-11)
   지금 상황에 맞는 말 4개를 골라요. 누르면 그대로 말한 것처럼 처리돼요.
   고른 말은 모두 비서가 알아듣는 말이에요 (tests/ai-hints-test.cjs 가 하나하나 확인).

   상황 (앞에 있을수록 먼저)
     ① 방금 한 대화에 이어서   "오늘 누구한테 연락해?" 다음 → "윤보람한테 안부 문자 보내 줘"
     ② 방금 끝난 방문 (3시간 안 · 기록 없음) → "오태민 만났는데 반응 좋았어"
     ③ 곧 시작하는 일정 (90분 안)          → "길 막혀서 15분 늦어" · "다음 상담 30분 미뤄 줘"
     ④ 오전 · 일정 사이                    → "오늘 누구한테 연락해?" · "○○한테 안부 문자 보내 줘"
     ⑤ 저녁 (오후 5시부터)                 → "내일 일정 알려 줘" · "내일 첫 출발 몇 시야?"
     ⑥ 빈자리 채우기                       → "오늘 일정 알려 줘" · "다음 주 수요일에 ○○ 다시 연락"
   화면 · 저장과 상관없는 순수 계산
   ========================================= */
(function (root) {
  const pad = n => String(n).padStart(2, '0');
  const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const at = (date, hm) => new Date(`${date}T${hm}`).getTime();

  /**
   * ctx: {
   *   now: Date,
   *   schedules: 플래너 일정 [{ id, date, start, end, status, briefing:{ customerId } }],
   *   customers: [{ id, name }],
   *   picks: 오늘 연락할 사람 이름 순서대로 ['윤보람', ...],
   *   visited(customerId, date) → 오늘 기록이 있으면 true,
   *   last: { kind, name } 방금 처리한 말 (cust-ai kind 또는 'plan'),
   *   max: 4
   * }
   */
  function pick(ctx) {
    const now = ctx.now || new Date(), t = now.getTime(), td = ymd(now), h = now.getHours();
    const max = ctx.max || 4;
    const custs = ctx.customers || [];
    const nameOf = id => { const c = custs.find(x => String(x.id) === String(id)); return c && c.name ? String(c.name).trim() : ''; };
    const picks = (ctx.picks || []).filter(Boolean);
    const last = ctx.last || {};
    const out = [];
    // 고객 기능을 안 쓰면(업종을 안 고름) 일정 말만 추천
    const SCHED = /늦어|미뤄|일정 알려|첫 출발/;
    const put = s => { if (s && !out.includes(s) && out.length < max && (ctx.cust !== false || SCHED.test(s))) out.push(s); };
    const today = (ctx.schedules || []).filter(s => s && s.date === td && s.status !== 'cancelled' && s.start);

    // ① 방금 한 대화에 이어서
    if (last.kind === 'list' && picks[0]) { put(`${picks[0]}한테 안부 문자 보내 줘`); put(`${picks[0]} 통화했고 다음 주 화요일 다시 연락`); if (picks[1]) put(`${picks[1]}한테 안부 문자 보내 줘`); }
    else if (last.kind === 'msg' && last.name) { put(`${last.name} 통화했고 다음 주 화요일 다시 연락`); }
    else if (['log', 'next', 'memo', 'won'].includes(last.kind)) {
      put('오늘 누구한테 연락해?');
      const nx = picks.find(n => n !== last.name); if (nx) put(`${nx}한테 안부 문자 보내 줘`);
    }
    else if (last.kind === 'open' && last.name) { put(`${last.name}한테 안부 문자 보내 줘`); put(`${last.name} 만났는데 반응 좋았어`); }

    // ② 방금 끝난 방문 — 기록이 없으면 한마디로 남기게
    const done = today.filter(s => s.end && s.briefing && s.briefing.customerId && at(s.date, s.end) <= t + 10 * 60000 && at(s.date, s.end) >= t - 180 * 60000
      && !(ctx.visited && ctx.visited(s.briefing.customerId, td)))
      .sort((a, b) => at(b.date, b.end) - at(a.date, a.end));
    const dn = done.length ? nameOf(done[0].briefing.customerId) : '';
    if (dn) { put(`${dn} 만났는데 반응 좋았어`); put(`다음 주 수요일에 ${dn} 다시 연락`); }

    // ③ 곧 시작하는 일정 — 늦을 때 · 미룰 때
    const soon = today.find(s => at(s.date, s.start) > t && at(s.date, s.start) <= t + 90 * 60000);
    if (soon) { put('길 막혀서 15분 늦어'); put('다음 상담 30분 미뤄 줘'); }

    // ⑤ 저녁 — 내일 준비
    if (h >= 17) { put('내일 일정 알려 줘'); put('내일 첫 출발 몇 시야?'); }

    // ④ 오늘 연락할 사람
    if (last.kind !== 'list') put('오늘 누구한테 연락해?');
    if (picks[0]) put(`${picks[0]}한테 안부 문자 보내 줘`);

    // ⑥ 빈자리
    put(today.length ? '오늘 일정 알려 줘' : '내일 일정 알려 줘');
    if (picks[1]) put(`다음 주 수요일에 ${picks[1]} 다시 연락`);
    put('다음 상담 30분 미뤄 줘');
    return out;
  }

  const AIHints = { pick };
  root.AIHints = AIHints;
  if (typeof module !== 'undefined') module.exports = AIHints;
})(typeof window !== 'undefined' ? window : globalThis);
