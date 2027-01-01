/* 안 된 고객 다시 살리기 (2026-12-30) — 안 하기로 한 이유를 남기고, 이유에 맞는 때에 다시 연락
   고객 fields.__lost: { why, note, at(안 하기로 한 날), back(다시 연락할 날, 없으면 null) } · 다시 이야기가 되면 __lostLog 로 옮김
   __lost 가 있는 동안: 단계 · 연락 없음 재촉, 식는 중, 이번 달 수주에서 빠짐 (templates.js · care.js)
   화면은 js/app/vow-ui.js. 화면 · 저장과 상관없는 순수 계산 */
const Lost = (() => {
  const DAY = 864e5, no = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / DAY; };
  const ymd = n => new Date(n * DAY).toISOString().slice(0, 10), add = (s, n) => ymd(no(s) + n), diff = (a, b) => no(a) - no(b);
  const isYmd = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && ymd(no(s)) === s;
  // [이름표, 이름, 며칠 뒤, 왜 그때인지]
  const WHY = [
    ['price', '가격', 90, '조건을 다시 맞춰 볼 만한 때'],
    ['time', '시기', 90, '사정이 달라졌을 만한 때'],
    ['other', '다른 곳', 180, '다른 곳을 써 보고 불편한 점이 나올 때'],
    ['need', '필요 없음', 180, '상황이 바뀌었을 만한 때'],
    ['quiet', '연락 안 됨', 30, '한 달쯤 쉬었다가'],
    ['etc', '기타', 90, '석 달쯤 뒤'],
  ];
  const row = k => WHY.find(w => w[0] === k) || WHY[5];
  const name = k => row(k)[1], days = k => row(k)[2], tip = k => row(k)[3];
  const backFor = (k, today) => add(today, days(k));
  /** 한마디에서 이유 짐작. 모르면 '' */
  function guess(text) {
    const t = String(text || '');
    if (/다른 (데|곳|업체|회사)|다른데|타사|경쟁/.test(t)) return 'other';
    if (/비싸|비싼|가격|금액|단가|보험료|부담|예산|돈/.test(t)) return 'price';
    if (/나중에|시기|아직|지금은|내년|다음에|바빠|바쁘/.test(t)) return 'time';
    if (/필요\s?없|관심\s?없|안 쓴/.test(t)) return 'need';
    return '';
  }
  const of = c => { const x = c && c.fields && c.fields.__lost; return x && isYmd(x.at) ? x : null; };
  const log = c => (c && c.fields && Array.isArray(c.fields.__lostLog) ? c.fields.__lostLog : []).filter(x => x && isYmd(x.at));
  /** 안 하기로 함 → 덧붙일 조각. 답을 기다리던 제안 · 견적도 '안 하기로 함'으로 */
  function mark(c, v) {
    const f = (c && c.fields) || {}, out = { __lost: { why: row(v.why)[0], note: String(v.note || '').replace(/\s+/g, ' ').trim().slice(0, 80), at: v.at, back: isYmd(v.back) ? v.back : null } };
    if (!isYmd(v.at)) throw new Error('안 하기로 한 날을 다시 확인해 주세요');
    if (Array.isArray(f.__props) && f.__props.some(p => p && p.st === 'wait')) out.__props = f.__props.map(p => (p && p.st === 'wait' ? Object.assign({}, p, { st: 'no', check: null }) : p));
    return out;
  }
  /** 이유별 수 (최근 1년) · 다시 살린 수 · 지금 쉬는 고객 (다시 연락할 날이 가까운 순) */
  function board(customers, today) {
    const from = add(today, -365), n = {}; let total = 0, back = 0; const list = [];
    for (const c of customers || []) {
      const x = of(c), l = log(c);
      for (const y of l.concat(x || [])) if (y.at >= from) { const k = row(y.why)[0]; n[k] = (n[k] || 0) + 1; total++; }
      back += l.filter(y => isYmd(y.alive) && y.alive >= from).length;
      if (x) list.push({ c, x });
    }
    list.sort((a, b) => (a.x.back || '9999').localeCompare(b.x.back || '9999') || (a.x.at < b.x.at ? 1 : -1));
    const why = WHY.filter(w => n[w[0]]).map(w => ({ k: w[0], name: w[1], n: n[w[0]] })).sort((a, b) => b.n - a.n);
    return { why, total, back, list, now: list.filter(h => h.x.back && diff(h.x.back, today) <= 7) };
  }
  const ADVICE = {
    price: '금액을 먼저 말하기보다 고객이 얻는 것을 먼저 보여 주고, 조건을 두 가지로 나눠 고르게 해 보세요',
    time: '언제쯤이면 괜찮은지 그 자리에서 물어보고 다시 연락할 날로 넣어 두세요',
    other: '첫 상담에서 지금 비교하는 곳이 있는지 먼저 물어보세요',
    need: '처음에 어떤 점이 불편한지부터 물어보세요',
    quiet: '전화보다 문자를 먼저 남기고, 통화하기 편한 시간을 물어보세요',
  };
  /** 가장 많은 이유가 셋 이상이고 절반 가까이면 한마디 */
  function advice(b) { const w = b.why[0]; return w && w.n >= 3 && w.n * 5 >= b.total * 2 && ADVICE[w.k] ? { why: w, text: ADVICE[w.k] } : null; }
  return { WHY, name, days, tip, backFor, guess, of, log, mark, board, advice, diff, isYmd, add };
})();
if (typeof window !== 'undefined') window.Lost = Lost;
if (typeof module !== 'undefined') module.exports = Lost;
