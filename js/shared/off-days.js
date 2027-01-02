/* 쉬는 날 알아보기 (2027-01-02) — 토 · 일 · 공휴일에는 급한 연락만 보여 주고, 나머지는 다음 일하는 날로
   공휴일: 날짜가 정해진 것 + 음력(설 · 추석 · 부처님오신날) + 대체공휴일. 노동절 · 제헌절은 2026년부터 공휴일
   선거일 · 임시공휴일은 미리 알 수 없어 안 들어 있음. 화면 · 저장과 상관없는 순수 계산 */
const OffDays = (() => {
  const DAY = 864e5, no = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / DAY; };
  const ymd = n => new Date(n * DAY).toISOString().slice(0, 10), add = (s, n) => ymd(no(s) + n), dow = s => new Date(no(s) * DAY).getUTCDay();
  const MOON = {   // [설날, 부처님오신날, 추석]
    2026: ['02-17', '05-24', '09-25'], 2027: ['02-07', '05-13', '09-15'], 2028: ['01-27', '05-02', '10-03'], 2029: ['02-13', '05-20', '09-22'], 2030: ['02-03', '05-09', '09-12'],
    2031: ['01-23', '05-28', '10-01'], 2032: ['02-11', '05-16', '09-19'], 2033: ['01-31', '05-06', '09-08'], 2034: ['02-19', '05-25', '09-27'], 2035: ['02-08', '05-15', '09-16'],
  };
  // [날짜, 이름, 대체공휴일이 생기는 때: 'we' 토 · 일 / 'su' 일요일 / '' 없음]
  const FIXED = [['01-01', '새해 첫날', ''], ['03-01', '삼일절', 'we'], ['05-01', '노동절', 'we'], ['05-05', '어린이날', 'we'], ['06-06', '현충일', ''], ['07-17', '제헌절', 'we'], ['08-15', '광복절', 'we'], ['10-03', '개천절', 'we'], ['10-09', '한글날', 'we'], ['12-25', '성탄절', 'we']];
  const cache = {};
  /** 그 해 공휴일 { 'YYYY-MM-DD': 이름 } */
  function year(y) {
    if (cache[y]) return cache[y];
    const all = FIXED.map(([d, n, s]) => [`${y}-${d}`, n, s]), m = MOON[y];
    if (m) {
      for (const k of [-1, 0, 1]) { all.push([add(`${y}-${m[0]}`, k), k ? '설 연휴' : '설날', 'su']); all.push([add(`${y}-${m[2]}`, k), k ? '추석 연휴' : '추석', 'su']); }
      all.push([`${y}-${m[1]}`, '부처님오신날', 'we']);
    }
    const out = {}; all.forEach(([d, n]) => { out[d] = out[d] ? out[d] + ' · ' + n : n; });
    const need = [...new Set(all.map(x => x[0]))].sort().filter(d => {
      const same = all.filter(x => x[0] === d), w = dow(d);
      return same.some(x => (x[2] && w === 0) || (x[2] === 'we' && w === 6)) || (same.length > 1 && same.some(x => x[2]));   // 주말이나 다른 공휴일과 겹침
    });
    for (const d of need) { let x = add(d, 1); while (out[x] || [0, 6].includes(dow(x))) x = add(x, 1); out[x] = '대체공휴일'; }
    return (cache[y] = out);
  }
  const holiday = d => year(Number(String(d).slice(0, 4)))[d] || null;
  const ALL = { sat: true, sun: true, hol: true };
  /** 쉬는 날이면 이름('토요일' · '설 연휴'), 아니면 null. set = { sat, sun, hol } */
  function off(d, set) {
    const s = set || ALL, h = holiday(d), w = dow(d);
    if (s.hol && h) return h;
    return s.sun && w === 0 ? '일요일' : s.sat && w === 6 ? '토요일' : null;
  }
  /** 이 날 다음의 첫 일하는 날 */
  function nextWork(d, set) { let x = add(d, 1); for (let i = 0; i < 30 && off(x, set); i++) x = add(x, 1); return x; }
  /** 처음 설정 — 매장 · 매물 영업은 주말이 바쁜 날이라 쉬는 날 없음, 납품은 토요일에도 일함 */
  function preset(t) {
    if (!t) return Object.assign({}, ALL);
    if (t.group === 'store' || t.group === 'listing') return { sat: false, sun: false, hol: false };
    if (t.type === 'route' && t.id !== 'pharma') return { sat: false, sun: true, hol: true };
    return Object.assign({}, ALL);
  }
  /** 쉬는 날에도 챙길 일: 오늘로 잡힌 약속 · 생일 · 만기 당일처럼 미루면 안 되는 것 */
  function urgent(f, t, today) {
    if (!f || f.date !== today) return false;
    if (['next', 'bday', 'drive', 'vow'].includes(f.ruleId) || /^ps-/.test(f.ruleId) || /생일/.test(f.task || '')) return true;
    const r = ((t && t.rules) || []).find(x => (x.id || x.on) === f.ruleId);
    return !!(r && r.on === 'field' && r.days >= -1 && r.days <= 0);
  }
  return { holiday, off, nextWork, preset, urgent, year };
})();
if (typeof window !== 'undefined') window.OffDays = OffDays;
if (typeof module !== 'undefined') module.exports = OffDays;
