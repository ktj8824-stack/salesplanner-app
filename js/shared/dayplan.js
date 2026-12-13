/* =========================================================================
   세일즈플래너 하루 일정 한 번에 짜기 — 시간 계산 (화면 없음 · 서버 없음)
   2026-12-13: 일정을 하나씩 넣던 것을, 갈 곳 여러 개를 순서대로 넣으면 하루 시간표를 자동으로 만들게
   - 장소마다 '약속 시간'이나 '머무는 시간' 중 하나는 꼭 있어야 함
   - 약속 시간이 정해진 곳을 기준으로 앞은 거꾸로, 뒤는 앞으로 계산
   - 구간 사이 간격 = 이동 + 주차 등 추가 시간 + 길 막힘 여유 + 미리 도착 (일정표 역산과 같은 규칙)
     → 등록한 뒤 일정표가 다시 계산해도 같은 출발 시각이 나옴
   - 첫 장소 앞: 집에서 출발 시각 · 기상 시각
   ========================================================================= */
(function (root) {
  'use strict';
  const B = () => root.Backtime || (typeof Backtime !== 'undefined' ? Backtime : null);
  const toMin = hm => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(hm || '').trim()); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
  const hm = min => { const m = ((Math.round(min) % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
  const up5 = m => Math.ceil(m / 5) * 5, down5 = m => Math.floor(m / 5) * 5;

  const DayPlan = {
    toMin, hm,
    DEFAULT_STAY: 60,     // 약속 시간만 있고 머무는 시간이 비었을 때 (화면에 '1시간으로 잡음' 표시)
    DEFAULT_START: '10:00',

    /** 이동 수단 · 일정 종류에 따른 고정 여유 (분): 주차 등 + 길 막힘 여유 + 미리 도착 */
    margins(mode = 'car', category = 'external') {
      const bt = B();
      const def = (bt && bt.MODES[mode]) || { extraMin: 0 };
      const cat = (bt && bt.CATEGORIES[category]) || { arriveEarlyMin: 10 };
      const buffer = mode === 'none' ? 0 : (bt ? bt.DEFAULT_BUFFER_MIN : 10);
      return { extra: def.extraMin || 0, buffer, early: cat.arriveEarlyMin || 0 };
    },

    /**
     * 시간표 계산.
     * stops: [{ fixed: 'HH:MM' | '', stay: 분 | null }]  (순서대로)
     * travel: [집→1, 1→2, 2→3 ...] 이동 분 (집 주소가 없으면 첫 값은 어림)
     * opts: { firstStart: 약속이 하나도 없을 때 첫 장소 시작, prepMin, mode, category }
     * 반환: { ok, errors: [{ i, msg }], rows: [{ start, end, stay, assumed, fixed, leave, slack, late }], leaveHome, wake, warns: [] }
     */
    solve(stops, travel, opts = {}) {
      const errors = [], warns = [];
      if (!stops || !stops.length) return { ok: false, errors: [{ i: -1, msg: '갈 곳을 하나 이상 넣어 주세요' }], rows: [], warns };
      const fixed = stops.map(s => toMin(s.fixed));
      const stay = stops.map(s => Number(s.stay) > 0 ? Math.round(Number(s.stay)) : null);
      stops.forEach((s, i) => { if (fixed[i] == null && stay[i] == null) errors.push({ i, msg: '약속 시간이나 머무는 시간 중 하나는 넣어 주세요' }); });
      let prevFix = null;
      fixed.forEach((f, i) => { if (f == null) return; if (prevFix != null && f <= prevFix) errors.push({ i, msg: '앞 약속보다 늦은 시간이어야 해요' }); prevFix = f; });
      if (errors.length) return { ok: false, errors, rows: [], warns };

      const g = this.margins(opts.mode, opts.category);
      const T = stops.map((_, i) => Math.max(0, Math.round(Number(travel && travel[i]) || 0)));
      const gap = i => T[i] + g.extra + g.buffer + g.early;   // 앞 장소 끝 → 이 장소 시작까지 필요한 시간
      const st = stay.map(x => x == null ? this.DEFAULT_STAY : x);
      const S = new Array(stops.length).fill(null);

      let k = fixed.findIndex(f => f != null);
      if (k < 0) { k = 0; S[0] = toMin(opts.firstStart) ?? toMin(this.DEFAULT_START); } else S[k] = fixed[k];
      for (let i = k - 1; i >= 0; i--) S[i] = down5(S[i + 1] - gap(i + 1) - st[i]);   // 기준 약속 앞: 거꾸로

      const rows = [];
      for (let i = 0; i < stops.length; i++) {
        if (i > k) {
          const earliest = S[i - 1] + st[i - 1] + gap(i);
          if (fixed[i] != null) S[i] = fixed[i]; else S[i] = up5(earliest);
        }
        const row = { start: S[i], end: S[i] + st[i], stay: st[i], assumed: stay[i] == null, fixed: fixed[i] != null, travel: T[i] };
        row.leave = S[i] - g.early - T[i] - g.extra - g.buffer;   // 앞 장소(또는 집)에서 떠날 시각
        if (i > 0) {
          row.slack = row.leave - rows[i - 1].end;                  // 앞 장소 끝나고 남는 시간 (음수면 늦음)
          if (row.slack < 0) { row.late = -row.slack; warns.push({ i, kind: 'late', min: -row.slack }); }
        }
        rows.push(row);
      }
      const leaveHome = rows[0].leave;
      const wake = leaveHome - Number(opts.prepMin ?? (B() ? B().DEFAULT_PREP_MIN : 60));
      if (rows[rows.length - 1].end > 24 * 60) errors.push({ i: rows.length - 1, msg: '자정을 넘어가요. 머무는 시간을 줄이거나 장소를 빼 주세요' });
      if (leaveHome < 0) errors.push({ i: 0, msg: '출발이 전날로 넘어가요. 약속 시간을 늦춰 주세요' });
      else if (wake < 5 * 60) warns.push({ i: 0, kind: 'early', min: wake });
      return { ok: !errors.length, errors, rows, leaveHome, wake, warns, margins: g };
    },

    /**
     * 실제 이동 시간을 넣어 다시 계산 (길찾기는 출발 시각에 따라 달라서 두 번까지 맞춤)
     * leg(i, departMin) → Promise<{ min, km, src }>  i=0 은 집 → 첫 장소
     */
    async build(stops, leg, opts = {}) {
      let travel = (opts.guess || []).slice();
      let r = this.solve(stops, travel, opts), legs = [];
      if (!r.ok) return { ...r, legs };
      for (let round = 0; round < 2; round++) {
        const departs = r.rows.map((row, i) => i === 0 ? r.leaveHome : r.rows[i - 1].end);
        legs = await Promise.all(departs.map((d, i) => leg(i, d).catch(() => null)));
        const next = legs.map((l, i) => (l && l.min > 0 ? l.min : travel[i]) || 0);
        const same = next.every((m, i) => Math.abs(m - (travel[i] || 0)) < 3);
        travel = next;
        r = this.solve(stops, travel, opts);
        if (!r.ok || same) break;
      }
      return { ...r, legs };
    },
  };

  root.DayPlan = DayPlan;
  if (typeof module !== 'undefined') module.exports = DayPlan;
})(typeof window !== 'undefined' ? window : globalThis);
