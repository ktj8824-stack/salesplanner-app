/* =========================================
   세일즈플래너 — 고객에게 준 제안서 · 견적서 (2026-12-30)
   · 서류 글자에서 제목 · 금액 · 날짜 · 유효기간 · 요점 몇 줄을 뽑음 (AI 없이 이 기기 안에서 · 서류에 있는 글자만 씀, 지어내지 않음)
   · 기록은 고객 칸 fields.__props 에: [{ id, kind, title, won, date, until, lines, st, check, file, prev }]
     예전 '제안 · 견적 버전'(fields.__quotes · 만 원)은 읽을 때 같은 모양으로 바꿔 보여 주고, 다음에 저장할 때 옮김
   화면 · 파일 접근 없음 (앱 · 본사 웹 · 테스트가 같이 씀)
   ========================================= */
const Props = (() => {
  const KINDS = [['quote', '견적서'], ['prop', '제안서'], ['contract', '계약서'], ['etc', '기타 서류']];
  const ST = { wait: '답 기다림', yes: '하기로 함', no: '안 하기로 함', old: '고쳐서 다시 줌' };
  const MAX = 50, LINES = 6, LEN = 90;
  const kindName = k => (KINDS.find(x => x[0] === k) || KINDS[3])[1];
  const isYmd = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '') && !Number.isNaN(Date.parse(d + 'T00:00:00Z')) && new Date(d + 'T00:00:00Z').toISOString().slice(0, 10) === d;
  const addDays = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const diff = (a, b) => Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 864e5);
  const n0 = n => Number(n || 0).toLocaleString('ko-KR');
  const kit = () => (typeof DocKit !== 'undefined' ? DocKit : require('./doc-kit.js'));

  /** 원 → '3,850만 원' · '1억 2,000만 원' · 만 원으로 안 떨어지면 '1,234,500원' */
  function money(won) {
    const w = Math.round(Number(won) || 0); if (!w) return '';
    if (w % 10000) return n0(w) + '원';
    const man = w / 10000, uk = Math.floor(man / 10000), rest = man % 10000;
    return [uk ? n0(uk) + '억' : '', rest ? n0(rest) + '만' : ''].filter(Boolean).join(' ') + ' 원';
  }
  const tidy = (s, n) => { const t = String(s == null ? '' : s).replace(/\s+/g, ' ').trim(), a = [...t]; return a.length > (n || LEN) ? a.slice(0, (n || LEN) - 1).join('') + '…' : t; };

  // ───────── 기록 ─────────
  /** 고객 하나의 제안 · 견적 (최근 것부터). won: 이미 성사된 고객인지 */
  function list(c, won) {
    const f = (c && c.fields) || {}, now = Array.isArray(f.__props) ? f.__props : [];
    const q = (Array.isArray(f.__quotes) ? f.__quotes : []).filter(x => x && Number(x.amount) > 0);
    const old = q.map((x, i) => ({ id: 'q' + (i + 1), kind: 'quote', title: `${i + 1}차 견적`, won: Math.round(Number(x.amount) * 10000), date: x.date, until: null,
      lines: x.note ? [tidy(x.note)] : [], st: i < q.length - 1 ? 'old' : won ? 'yes' : 'wait', check: null, file: '', prev: i ? 'q' + i : null }));
    return old.concat(now).filter(x => x && x.id).map((x, i) => [x, i]).sort((a, b) => (a[0].date === b[0].date ? b[1] - a[1] : a[0].date < b[0].date ? 1 : -1)).map(x => x[0]);
  }
  /** 저장할 칸 (예전 기록도 함께 옮김) */
  const pack = l => ({ __props: l.slice().reverse().slice(-MAX), __quotes: undefined });
  function clean(x) {
    const won = Math.round(Number(x.won)); const lines = (Array.isArray(x.lines) ? x.lines : String(x.lines || '').split('\n')).map(s => tidy(String(s).replace(/^\s*[-·•*]\s*/, ''))).filter(Boolean).slice(0, 8);
    return { id: x.id, kind: KINDS.some(k => k[0] === x.kind) ? x.kind : 'etc', title: tidy(x.title, 60) || kindName(x.kind), won: won > 0 && won < 1e13 ? won : null,
      date: x.date, until: isYmd(x.until) ? x.until : null, lines, st: ST[x.st] ? x.st : 'wait', check: isYmd(x.check) ? x.check : null, file: tidy(x.file, 80), prev: x.prev || null };
  }
  /** 새로 넣거나 고침. prev 를 주면 그 서류는 '고쳐서 다시 줌'으로 */
  function put(c, rec, won) {
    const r = clean(rec), l = list(c, won), i = l.findIndex(x => x.id === r.id);
    if (i >= 0) l[i] = r; else l.unshift(r);
    if (r.prev) { const p = l.findIndex(x => x.id === r.prev); if (p >= 0 && l[p].st === 'wait') l[p] = Object.assign({}, l[p], { st: 'old', check: null }); }
    return pack(l);
  }
  const setState = (c, id, st, won) => pack(list(c, won).map(x => (x.id === id ? Object.assign({}, x, { st, check: st === 'wait' ? x.check : null }) : x)));
  /** 지움. 고쳐 준 것을 지우면 바로 앞 서류를 다시 '답 기다림'으로 */
  function drop(c, id, won) {
    const l = list(c, won), x = l.find(y => y.id === id); if (!x) return pack(l);
    return pack(l.filter(y => y.id !== id).map(y => (y.prev === id ? Object.assign({}, y, { prev: x.prev || null }) : y.id === x.prev && y.st === 'old' && !l.some(z => z.id !== id && z.prev === y.id) ? Object.assign({}, y, { st: x.st }) : y)));
  }
  /** 몇 번째로 고친 것인지 · 처음보다 얼마 내렸는지 */
  function chain(l, x) {
    const back = []; let y = x;
    for (let g = 0; y && g < MAX; g++) { back.push(y); y = y.prev && !back.some(z => z.id === y.prev) ? l.find(z => z.id === y.prev) : null; }
    const priced = back.filter(z => z.won), first = priced[priced.length - 1], cut = first && x.won && first !== x ? first.won - x.won : 0;
    return { n: back.length, cut, cutPct: cut ? Math.round(cut * 1000 / first.won) / 10 : 0 };
  }
  /** 유효기간: 남은 날 (지났으면 음수) · 없으면 null */
  const left = (x, today) => (isYmd(x.until) && x.st === 'wait' ? diff(x.until, today) : null);
  /** 한 줄: '포장기계 2대 견적서 · 3,850만 원' */
  const oneLine = x => [x.title, money(x.won)].filter(Boolean).join(' · ');

  /** 여러 고객의 것을 모아 찾기. q: 고객 이름 · 회사 · 제목 · 요점 */
  function search(customers, q, st, wonOf) {
    const w = String(q || '').toLowerCase().split(/\s+/).filter(Boolean), out = [];
    for (const c of customers || []) for (const x of list(c, wonOf && wonOf(c))) {
      const hay = [c.name, c.org, x.title, kindName(x.kind), money(x.won), x.file, ...(x.lines || [])].join(' ').toLowerCase();
      if ((!st || st === 'all' || x.st === st) && w.every(k => hay.includes(k))) out.push({ c, x });
    }
    return out.sort((a, b) => (a.x.date < b.x.date ? 1 : a.x.date > b.x.date ? -1 : 0));
  }

  // ───────── 서류에서 요점 뽑기 (규칙 · AI 없음) ─────────
  const NOT_ITEM = /합\s*계|소\s*계|총\s*(액|금|견적|계)|공\s*급\s*가|부\s*가\s*세|세\s*액|견\s*적\s*금\s*액|등\s*록\s*번\s*호|사\s*업\s*자|전\s*화|팩\s*스|계\s*좌|품\s*명|단\s*가\s*금\s*액|우\s*편|vat/i;
  const MONEY = /\d{1,3}(?:,\d{3})+/g, PLAIN = /(?<![\d.\-])[1-9]\d{4,11}(?![\d.\-])/g;   // 쉼표 없이 적힌 금액은 쉼표 있는 것이 없을 때만
  function items(text) {
    const out = [];
    for (const raw of String(text || '').split('\n')) {
      const s = raw.replace(/[₩\\]/g, ' ').replace(/\s+/g, ' ').trim(); if (!s || NOT_ITEM.test(s)) continue;
      let m = [...s.matchAll(MONEY)]; if (!m.length) m = [...s.matchAll(PLAIN)]; if (!m.length) continue;
      const last = Number(m[m.length - 1][0].replace(/,/g, '')); if (last < 1000) continue;
      let head = s.slice(0, m[0].index).replace(/^\d{1,3}[.)]?\s+/, '').trim(), qty = '';
      const q = head.match(/^(.*\S)\s+(\d{1,5})\s*(대|개월|개|식|명|회|건|세트|박스|권|부|장|평|㎡|m2|ea|set|box)?$/i);
      if (q) { head = q[1]; qty = q[2] + ({ ea: '개', set: '세트', box: '박스' }[String(q[3] || '').toLowerCase()] || q[3] || '개'); }
      if (!q) { const u = head.match(/^(.*\S)\s+(대|개|식|ea|set)\s+(\d{1,5})$/i); if (u) { head = u[1]; qty = u[3] + (/ea/i.test(u[2]) ? '개' : /set/i.test(u[2]) ? '세트' : u[2]); } }
      if (!/[가-힣A-Za-z]{2}/.test(head) || [...head].length > 50) continue;
      out.push({ name: head, qty, won: last });
    }
    return out;
  }
  const HEAD = /^(?:\d{1,2}(?:[.)]|-\d)|[■□○●◆◇▶▷◦•※✔✓\-·]|[가나다라마바사아][.)]|[ⅠⅡⅢⅣⅤⅥ][.)]?|제\s*\d+\s*장)\s*(.{3,80})$/;
  const GOOD = /절감|절약|효과|기대|제안|도입|혜택|할인|지원|보장|무상|무료|기간|비용|일정|개선|향상|단축|감소|증가|무료|줄|늘|\d\s*%/;
  const TERMS = /납\s*기|납\s*품|결\s*제|지\s*불|대\s*금|계\s*약\s*기\s*간|보\s*증|a\s*\/\s*s|유\s*지\s*보\s*수|설\s*치|할\s*인|무\s*상|부\s*가\s*세|vat|선\s*수\s*금|계\s*약\s*금|잔\s*금/i;
  /** 서류 하나 → { kind, title, won, date, until, lines, to } */
  function digest(name, text, today) {
    const K = kit(), t = String(text || ''), a = K.analyze(name, t), base = String(name || '').replace(/\.[^.]+$/, '');
    const rows = t.split('\n').map(s => s.replace(/\s+/g, ' ').trim()).filter(Boolean);
    const isProp = /제\s*안/.test(base) || (a.kind === 'etc' && rows.slice(0, 5).some(r => /제\s*안\s*$/.test(r) && [...r].length <= 45)) || (/제\s*안\s*서|제\s*안\s*(드|합|내용|배경|개요)/.test(t.slice(0, 1500)) && !/견\s*적/.test(base) && a.kind !== 'contract');
    const kind = isProp ? 'prop' : a.kind === 'quote' || a.kind === 'contract' ? a.kind : 'etc';
    const date = isYmd(a.date) && (!today || a.date <= today) ? a.date : null;
    // 유효기간: 날짜가 적혀 있으면 그날 · '견적일로부터 30일'이면 더해서
    let until = null; const u = t.match(/유\s*효\s*(?:기\s*간|일\s*자?)[^\n]{0,60}/);
    if (u) { const ds = K.dates(u[0]); until = ds[ds.length - 1] || null; if (!until) { const n = u[0].match(/(\d{1,3})\s*(일|주|개월|달)/), from = date || today; if (n && from) until = addDays(from, Number(n[1]) * ({ 일: 1, 주: 7 }[n[2]] || 30)); } }
    // 제목: '건명 : …' → 파일 이름 → 첫 줄
    const lab = t.match(/(?:건\s*명|공\s*사\s*명|사\s*업\s*명|제\s*목|프\s*로\s*젝\s*트\s*명?)\s*[:：\t ]\s*([^\n\t]{2,60})/);
    let title = lab ? tidy(lab[1], 50) : '';
    // 제안서는 파일 이름보다 첫 장의 큰 제목이 알아보기 쉬움
    const cover = kind === 'prop' && rows.slice(0, 6).find(r => /제\s*안/.test(r) && !HEAD.test(r) && [...r.replace(/제\s*안\s*서?|\s/g, '')].length >= 3 && [...r].length <= 45);
    if (!title && cover) title = cover;
    if (!title) {
      const b = base.replace(/[_\-]+/g, ' ').replace(/(?:20)?\d{2}[. ]?\d{2}[. ]?\d{2}/g, ' ').replace(/\((?:최종|수정|\d+)\)|최종본?|수정본?|v\d+/gi, ' ').replace(/\s+/g, ' ').trim();
      if (/[가-힣]{2}/.test(b) && !/^(견적서|제안서|계약서|문서|새 문서|스캔|사진)\s*\d*$/.test(b)) title = tidy(b, 50);
    }
    if (!title && kind === 'prop') title = tidy(rows.find(r => [...r].length >= 5 && [...r].length <= 45 && !/^제\s*안\s*서$/.test(r)) || '', 50);
    if (!title) title = kindName(kind);
    const lines = [], add = s => { const x = tidy(s); if (x && lines.length < LINES && !lines.some(y => y === x || y.includes(x))) lines.push(x); };
    const it = items(t).filter(x => !(a.amount && x.won === a.amount && /금액|견적/.test(x.name)));
    if (kind !== 'prop' || !rows.some(r => HEAD.test(r))) { it.slice(0, 4).forEach(x => add(`${x.name}${x.qty ? ' ' + x.qty : ''} · ${money(x.won)}`)); if (it.length > 4) add(`그 밖에 ${it.length - 4}가지`); }
    if (kind === 'prop') {
      const hs = rows.map(r => r.match(HEAD)).filter(Boolean).map(m => m[1].trim()).filter(s => !/목\s*차|\.{3,}|…{2,}/.test(s) && /[가-힣]{2}/.test(s));
      const good = hs.filter(s => GOOD.test(s) && [...s].length >= 8);
      (good.length >= 2 ? good : good.concat(hs.filter(s => !good.includes(s)))).forEach(add);
      if (!lines.length) rows.filter(r => [...r].length >= 12 && r !== title).slice(0, 3).forEach(add);
    }
    if (kind !== 'prop') rows.filter(r => TERMS.test(r) && !new RegExp(MONEY.source).test(r) && !new RegExp(PLAIN.source).test(r) && [...r].length >= 5 && [...r].length <= 90 && !/유\s*효/.test(r)).slice(0, 3).forEach(r => add(r.replace(/^[\d.)\-·※*\s]+/, '')));
    // 받는 곳: '…귀하 · 귀중' 앞에 적힌 이름
    const to = (t.match(/([가-힣A-Za-z0-9()㈜&·. ]{2,30}?)\s*(?:님\s*)?(?:귀하|귀중)/) || [])[1];
    return { kind, title, won: a.amount || null, date, until, lines, to: to ? to.replace(/^(수\s*신|받는\s*분|고객명|거래처)\s*[:：]?\s*/, '').trim() : '' };
  }
  /** 서류에 적힌 받는 곳이 이 고객과 다르면 그 이름 (같거나 모르면 '') */
  function wrongName(to, c) {
    const K = kit(), n = K.norm(to); if (n.length < 2) return '';
    return [c.name, c.org].some(x => { const k = K.norm(x); return k.length >= 2 && (n.includes(k) || k.includes(n)); }) ? '' : to;
  }
  return { KINDS, ST, kindName, money, tidy, list, put, setState, drop, chain, left, oneLine, search, items, digest, wrongName, clean, addDays, diff, isYmd };
})();
if (typeof window !== 'undefined') window.Props = Props;
if (typeof module !== 'undefined') module.exports = Props;
