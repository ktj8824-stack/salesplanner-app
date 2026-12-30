/* =========================================
   세일즈플래너 — 서류 읽기 규칙 (2026-12-16)
   파일 이름 · 글자에서 → 서류 종류(견적서 · 세금계산서 …) · 거래처 · 사업자번호 · 금액 · 날짜를 뽑고
   "청운건설 견적서", "11월 세금계산서 300만 원 이상" 같은 검색어를 풀어서 찾음
   화면 · 파일 접근 없음 (본사 웹 서류함과 테스트가 같이 씀)
   ========================================= */
const DocKit = {
  KINDS: [
    { id: 'tax', name: '세금계산서', re: /세\s*금\s*계\s*산\s*서|tax\s*invoice/i },
    { id: 'statement', name: '거래명세서', re: /거\s*래\s*명\s*세/ },
    { id: 'quote', name: '견적서', re: /견\s*적\s*서|견적\s*(금액|번호|일자|내역)|quotation|estimate/i },
    { id: 'order', name: '발주서', re: /발\s*주\s*서|구매\s*주문서|purchase\s*order/i },
    { id: 'invoice', name: '청구서', re: /청\s*구\s*서|invoice/i },
    { id: 'contract', name: '계약서', re: /계\s*약\s*서|contract|agreement/i },
    { id: 'receipt', name: '영수증', re: /영\s*수\s*증|입\s*금\s*표|receipt/i },
  ],
  kindName(id) { const k = this.KINDS.find(x => x.id === id); return k ? k.name : '기타'; },

  /** 서류 종류: 파일 이름이 먼저, 없으면 글자 앞부분 */
  classify(name, text) {
    const base = String(name || '').replace(/\.[^.]+$/, '');
    for (const k of this.KINDS) if (k.re.test(base)) return k.id;
    const head = String(text || '').slice(0, 3000);
    let best = null, at = Infinity;
    for (const k of this.KINDS) { const m = head.search(k.re); if (m >= 0 && m < at) { at = m; best = k.id; } }
    return best || 'etc';
  },

  num(s) { const n = Number(String(s).replace(/[,\s]/g, '')); return Number.isFinite(n) ? n : null; },
  pad: n => String(n).padStart(2, '0'),

  /** 날짜를 모두 YYYY-MM-DD 로 */
  dates(text) {
    const out = [], t = String(text || '');
    const push = (y, m, d) => { y = Number(y); m = Number(m); d = Number(d); if (y < 100) y += 2000; if (y >= 2000 && y <= 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) out.push(`${y}-${this.pad(m)}-${this.pad(d)}`); };
    for (const m of t.matchAll(/(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/g)) push(m[1], m[2], m[3]);
    for (const m of t.matchAll(/(?<!\d)(\d{4})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})(?!\d)/g)) push(m[1], m[2], m[3]);
    return out;
  },

  /** 거래처 이름 다듬기: (주) · 주식회사 · 띄어쓰기 빼기 */
  norm(s) { return String(s || '').replace(/\(주\)|㈜|주식회사|\(유\)|유한회사|\s+/g, '').toLowerCase(); },

  extract(text, name) {
    const t = String(text || ''), out = { bizNos: [], companies: [], amount: null, date: null };
    out.bizNos = [...new Set([...t.matchAll(/(?<!\d)(\d{3})-(\d{2})-(\d{5})(?!\d)/g)].map(m => `${m[1]}-${m[2]}-${m[3]}`))];
    // 금액: 이름표가 붙은 숫자 중 믿을 만한 순서로
    const LABELS = [/합\s*계\s*금\s*액|총\s*합\s*계|총\s*금\s*액|총\s*액|청\s*구\s*금\s*액/, /견\s*적\s*금\s*액|계\s*약\s*금\s*액/, /합\s*계/, /공\s*급\s*가\s*액/];
    const amtAfter = re => { const m = t.match(new RegExp('(?:' + re.source + ')[^\\d₩\\\\\\n]{0,24}(?:₩|\\\\|금)?\\s*([\\d]{1,3}(?:,\\d{3})+|\\d{4,})')); return m ? this.num(m[1]) : null; };
    for (const re of LABELS) { const v = amtAfter(re); if (v && v >= 100) { out.amount = v; break; } }
    if (!out.amount) { const w = [...t.matchAll(/[₩\\]\s*([\d]{1,3}(?:,\d{3})+|\d{4,})/g)].map(m => this.num(m[1])).filter(Boolean); if (w.length) out.amount = Math.max(...w); }
    // 날짜: 작성일 · 견적일 같은 이름표 옆 → 없으면 처음 나온 날짜 → 없으면 파일 이름 속 날짜(20261203)
    const lab = t.match(/(작\s*성\s*일\s*자?|견\s*적\s*일\s*자?|발\s*행\s*일\s*자?|일\s*자|날\s*짜|date)\s*[:：]?\s*([^\n]{6,20})/i);
    const dl = lab && this.dates(lab[2]); out.date = (dl && dl[0]) || this.dates(t)[0] || null;
    if (!out.date) { const m = String(name || '').match(/(20\d{2})[-_.]?(\d{2})[-_.]?(\d{2})/); if (m) out.date = this.dates(`${m[1]}-${m[2]}-${m[3]}`)[0] || null; }
    // 거래처: '…귀하/귀중', '상호 …', '(주)…', '공급받는자 …'
    const co = [];
    for (const m of t.matchAll(/([가-힣A-Za-z0-9()㈜&·.\s]{2,24}?)\s*(?:님\s*)?(?:귀하|귀중|앞)\b/g)) co.push(m[1]);
    for (const m of t.matchAll(/상\s*호\s*(?:\(\s*법\s*인\s*명\s*\))?\s*[:：]?\s*([가-힣A-Za-z0-9()㈜&·]{2,20})/g)) co.push(m[1]);
    for (const m of t.matchAll(/(?:\(주\)|㈜|주식회사)\s*([가-힣A-Za-z0-9]{1,15})/g)) co.push(m[1]);
    for (const m of t.matchAll(/([가-힣A-Za-z0-9]{1,15})\s*(?:\(주\)|㈜)/g)) co.push(m[1]);
    const seen = new Set();
    out.companies = co.map(s => s.replace(/^[\s:：]+|[\s:：]+$/g, '').replace(/\s+/g, ' ').replace(/^(수\s*신|받는\s*분|고객명|거래처)\s*[:：]?\s*/, ''))
      .filter(s => s.length >= 2 && !/^(대표|성명|주소|업태|종목|공급|등록번호|사업자|합계|금액|견적)/.test(s))
      .filter(s => { const k = this.norm(s); if (!k || k.length < 2 || seen.has(k)) return false; seen.add(k); return true; }).slice(0, 6);
    return out;
  },

  /** 고객 목록에서 이 서류와 이어지는 고객 (이름 · 회사가 서류에 나오면) */
  matchCustomers(doc, customers) {
    const hay = this.norm((doc.companies || []).join(' ') + ' ' + (doc.name || '') + ' ' + String(doc.text || '').slice(0, 4000));
    return (customers || []).filter(c => [c.name, c.org].some(n => { const k = this.norm(n); return k.length >= 2 && hay.includes(k); })).map(c => c.id).slice(0, 3);
  },

  /** 파일 하나를 정리한 결과 */
  analyze(name, text) {
    const ex = this.extract(text, name);
    return Object.assign({ kind: this.classify(name, text) }, ex);
  },

  // ───────── 검색 ─────────
  STOP: /(을|를|이|가|은|는|의|에서|에|좀|파일|문서|서류|자료|찾아\s*줘|찾아\s*봐|보여\s*줘|알려\s*줘|있어\??|전부|모두|다)$/,
  parseQuery(q, today) {
    let s = ' ' + String(q || '').trim() + ' ';
    const now = today || new Date().toISOString().slice(0, 10), Y = Number(now.slice(0, 4)), M = Number(now.slice(5, 7));
    const out = { kind: null, from: null, to: null, min: null, max: null, words: [] };
    const KQ = [['tax', /세\s*금\s*계\s*산\s*서|세금\s*계산/], ['statement', /거\s*래\s*명\s*세\s*서?/], ['quote', /견\s*적\s*서?/], ['order', /발\s*주\s*서?/], ['invoice', /청\s*구\s*서/], ['contract', /계\s*약\s*서/], ['receipt', /영\s*수\s*증|입\s*금\s*표/]];
    for (const [id, re] of KQ) if (re.test(s)) { out.kind = id; s = s.replace(re, ' '); break; }
    const ym = (y, m) => { const last = new Date(y, m, 0).getDate(); out.from = `${y}-${this.pad(m)}-01`; out.to = `${y}-${this.pad(m)}-${this.pad(last)}`; };
    let m;
    if ((m = s.match(/(\d{4})\s*년\s*(\d{1,2})\s*월/))) { ym(Number(m[1]), Number(m[2])); s = s.replace(m[0], ' '); }
    else if ((m = s.match(/(\d{4})\s*[-./]\s*(\d{1,2})(?![\d-./])/))) { ym(Number(m[1]), Number(m[2])); s = s.replace(m[0], ' '); }
    else if ((m = s.match(/(작년|지난\s*해|올해|올\s*해)?\s*(\d{1,2})\s*월/))) { const mm = Number(m[2]); const y = /작년|지난/.test(m[1] || '') ? Y - 1 : (m[1] ? Y : (mm <= M ? Y : Y - 1)); if (mm >= 1 && mm <= 12) ym(y, mm); s = s.replace(m[0], ' '); }
    else if (/이번\s*달/.test(s)) { ym(Y, M); s = s.replace(/이번\s*달/, ' '); }
    else if (/지난\s*달/.test(s)) { const d = new Date(Y, M - 2, 1); ym(d.getFullYear(), d.getMonth() + 1); s = s.replace(/지난\s*달/, ' '); }
    else if (/올해|올\s*해/.test(s)) { out.from = `${Y}-01-01`; out.to = `${Y}-12-31`; s = s.replace(/올해|올\s*해/, ' '); }
    else if (/작년/.test(s)) { out.from = `${Y - 1}-01-01`; out.to = `${Y - 1}-12-31`; s = s.replace(/작년/, ' '); }
    const UNIT = { 억: 1e8, 천만: 1e7, 백만: 1e6, 만: 1e4 };
    for (const mm of [...s.matchAll(/(\d+(?:\.\d+)?)\s*(억|천만|백만|만)?\s*원?\s*(이상|넘는|넘은|초과|이하|미만|까지|아래)/g)]) {
      const v = Number(mm[1]) * (UNIT[mm[2]] || 1);
      if (/이상|넘|초과/.test(mm[3])) out.min = v; else out.max = v;
      s = s.replace(mm[0], ' ');
    }
    out.words = s.split(/[\s,]+/).map(w => w.replace(this.STOP, '').replace(this.STOP, '')).filter(w => w && w.length >= 1 && !/^(관련|건|것|거|내|우리)$/.test(w));
    return out;
  },

  /** 검색: 조건을 다 맞는 서류만, 최근 날짜 순 */
  search(docs, q, today) {
    const p = typeof q === 'string' ? this.parseQuery(q, today) : q;
    return (docs || []).filter(d => {
      if (p.kind && d.kind !== p.kind) return false;
      const day = d.date || (d.mtime ? new Date(d.mtime).toISOString().slice(0, 10) : null);
      if (p.from && (!day || day < p.from || day > p.to)) return false;
      if (p.min != null && !(d.amount >= p.min)) return false;
      if (p.max != null && !(d.amount != null && d.amount <= p.max)) return false;
      if (p.words.length) {
        const hay = this.norm([d.name, d.path, (d.companies || []).join(' '), (d.bizNos || []).join(' '), (d.custNames || []).join(' '), d.text].join(' '));
        if (!p.words.every(w => hay.includes(this.norm(w)))) return false;
      }
      return true;
    }).sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || (b.mtime || 0) - (a.mtime || 0));
  },
};
if (typeof module !== 'undefined') module.exports = DocKit;
