/* =========================================
   세일즈플래너 — 매물 짝 맞추기 (매물 중개 영업: 중고차 · 부동산 · 분양) · 2026-12-08
   사려는 분이 적은 '찾는 조건' 한 줄  →  낱말 · 예산 · 주행거리 · 연식
   매물이 들어오면 "이 차 찾던 고객 3명", 고객 카드에는 "맞는 매물 2대"
   오래 안 팔린 매물(재고 일수)도 여기서 계산
   (화면 · 네트워크와 상관없는 순수 계산 → tests/listing-test.cjs)
   ========================================= */
(function (root) {
  const num = s => Number(String(s).replace(/,/g, ''));
  const toDay = s => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
  const STOP = /^(이하|이상|이후|정도|쯤|내외|안쪽|미만|원|만원|찾음|찾아요|찾는|원해요|원함|사려는|팔려는|분|차|매물|희망|예산|가격|급매|좋은|괜찮은|있으면|구해요|구함|으로|에서)$/;

  /** '그랜저 2,000만 원 5만 km 이하 2020년 이후' → { words, maxPrice(만 원), maxKm, minYear } */
  function parseWant(text) {
    let t = ' ' + String(text || '') + ' ';
    const out = { words: [], maxPrice: null, maxKm: null, minYear: null };
    // 주행거리: '5만 km' · '50000km' · '3만키로'
    let m = t.match(/(\d[\d,.]*)\s*(만)?\s*(km|KM|키로|킬로)/);
    if (m) { out.maxKm = Math.round(num(m[1]) * (m[2] ? 10000 : 1)); t = t.replace(m[0], ' '); }
    // 연식: '2020년 이후' · '20년식' · '2021식'
    m = t.match(/(\d{2,4})\s*년?\s*식|(20\d{2})\s*년\s*(?:이후|이상|부터)?/);
    if (m) { const y = num(m[1] || m[2]); out.minYear = y < 100 ? 2000 + y : y; t = t.replace(m[0], ' '); }
    // 가격 (만 원): '3억' · '3억 5천' · '2,000만' · '2천만 원'
    m = t.match(/(\d[\d,.]*)\s*억(?:\s*(\d[\d,]*)\s*(천|만)?)?/);
    if (m) { out.maxPrice = Math.round(num(m[1]) * 10000 + (m[2] ? num(m[2]) * (m[3] === '천' ? 1000 : 1) : 0)); t = t.replace(m[0], ' '); }
    else {
      m = t.match(/(\d[\d,.]*)\s*(천)?\s*만\s*원?/);
      if (m) { out.maxPrice = Math.round(num(m[1]) * (m[2] ? 1000 : 1)); t = t.replace(m[0], ' '); }
    }
    out.words = t.replace(/[,.()·/]/g, ' ').split(/\s+/)
      .map(w => w.replace(/(으로|에서|이나|이랑|하고|을|를|은|는|이|가|도|만|에|로|랑)$/, ''))
      .filter(w => w.length >= 2 && !/^\d+$/.test(w) && !STOP.test(w));
    return out;
  }

  const F = c => (c && c.fields) || {};
  /** 이 고객이 사려는(구하는) 분인지 — '팔려는 분 · 내놓는 분'이면 짝 맞추기에서 뺌 */
  const isBuyer = c => !/팔려는|내놓는/.test(String(F(c).side || ''));
  /** 고객의 찾는 조건 (한 줄 + 예산 칸) */
  function wantOf(c) {
    // 찾는 조건 한 줄이 없으면 짝 맞추기 안 함 (예산만으로는 너무 많이 맞아서 — 2026-12-08 시험)
    if (!String(F(c).want || '').trim()) return { words: [], maxPrice: null, maxKm: null, minYear: null };
    const w = parseWant(F(c).want || '');
    const b = num(F(c).budget);
    if (!w.maxPrice && Number.isFinite(b) && b > 0) w.maxPrice = b;
    return w;
  }
  const textOf = l => [l.title, F(l).model, F(l).addr].filter(Boolean).join(' ');

  /** 매물 하나가 조건에 맞는지 — 낱말 반 이상 맞고, 가격 · 주행거리 · 연식이 조건 안 */
  function fits(w, l) {
    if (!w || (!w.words.length && !w.maxPrice && !w.maxKm && !w.minYear)) return false;
    const txt = textOf(l).replace(/\s+/g, '');
    if (w.words.length) {
      const hits = w.words.filter(x => txt.includes(x) || txt.includes(x.replace(/(타입|평형|형)$/, ''))).length;   // '59타입' ↔ '59B'
      if (hits < Math.max(1, Math.ceil(w.words.length / 2))) return false;
    }
    const price = num(l.price != null ? l.price : F(l).price);
    if (w.maxPrice && Number.isFinite(price) && price > 0 && price > w.maxPrice * 1.05) return false;   // 5%까지는 흥정 여지
    const km = num(F(l).km);
    if (w.maxKm && Number.isFinite(km) && km > 0 && km > w.maxKm) return false;
    const yr = num(F(l).year);
    if (w.minYear && Number.isFinite(yr) && yr > 0 && yr < w.minYear) return false;
    return true;
  }

  const Listing = {
    parseWant, wantOf, isBuyer, fits,
    /** 이 고객에게 맞는 매물 (팔린 것 빼고) */
    forCustomer(c, listings) {
      if (!isBuyer(c)) return [];
      const w = wantOf(c);
      return (listings || []).filter(l => l.status !== 'sold' && fits(w, l));
    },
    /** 이 매물을 찾던 고객 (계약 끝난 분 · 팔려는 분 빼고) */
    buyersFor(l, customers, t) {
      const done = t && t.stages ? t.stages.slice(t.stages.indexOf(t.win || t.stages[t.stages.length - 1])) : [];
      return (customers || []).filter(c => isBuyer(c) && !done.includes(c.stage) && fits(wantOf(c), l));
    },
    /** 들어온 지 며칠 */
    age(l, today) { return l && l.inAt ? Math.max(0, toDay(today) - toDay(l.inAt)) : 0; },
    /** 오래 안 팔린 매물 (판매 중 · staleDays 넘음) — 오래된 순 */
    stale(listings, today, days) {
      return (listings || []).filter(l => l.status !== 'sold' && this.age(l, today) >= (days || 30)).sort((a, b) => this.age(b, today) - this.age(a, today));
    },
    /** 판매 중 매물 요약 */
    summary(listings, today, days) {
      const open = (listings || []).filter(l => l.status !== 'sold');
      return { open: open.length, hold: open.filter(l => l.status === 'hold').length, stale: this.stale(listings, today, days).length,
        soldMonth: (listings || []).filter(l => l.status === 'sold' && l.soldAt && String(l.soldAt).slice(0, 7) === String(today).slice(0, 7)).length };
    },
    /** 매물 한 줄 (예: '그랜저 IG 2.5 · 2020년 · 4.2만 km · 2,350만 원') */
    line(l) {
      const f = F(l), p = num(l.price != null ? l.price : f.price);
      const won = Number.isFinite(p) && p > 0 ? (p >= 10000 ? `${Math.floor(p / 10000)}억${p % 10000 ? ' ' + (p % 10000).toLocaleString('ko-KR') + '만' : ''} 원` : `${p.toLocaleString('ko-KR')}만 원`) : '';
      const km = num(f.km);
      return [l.title, f.year ? `${f.year}년` : '', Number.isFinite(km) && km > 0 ? `${(km / 10000).toFixed(km % 10000 ? 1 : 0)}만 km` : '', f.size ? `${f.size}평` : '', f.floor ? `${f.floor}층` : '', won].filter(Boolean).join(' · ');
    },
  };

  root.Listing = Listing;
  if (typeof module !== 'undefined') module.exports = Listing;
})(typeof window !== 'undefined' ? window : globalThis);
