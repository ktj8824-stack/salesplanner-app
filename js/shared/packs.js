/* =========================================
   세일즈플래너 — 업종 서랍 (2026-12-10)
   업종을 고르면 그 업종에만 필요한 도구가 열려요. 앱은 하나 그대로, 업종마다 '서랍'만 다르게.
   · 공통 뼈대(일정 · 고객 카드 · 알림) → 묶음 도구(care.js) → 업종 서랍(이 파일)
   · 데이터는 고객 카드 fields 안 '__' 칸에 저장 (서버 표 바꾸지 않음)
   · 화면 · 네트워크와 상관없는 순수 계산 → tests/packs-test.cjs. 화면은 js/app/pack-ui.js
   · 숫자(보장 금액 · 금리 · 가격)는 지어내지 않아요. 영업사원이 넣은 값만 씀
   ========================================= */
(function (root) {
  const DAY = 864e5;
  const toDay = s => { const [y, m, d] = String(s).split('-').map(Number); return Date.UTC(y, m - 1, d) / DAY; };
  const fromDay = n => new Date(n * DAY).toISOString().slice(0, 10);
  const add = (s, n) => fromDay(toDay(s) + n);
  const isYmd = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && fromDay(toDay(s)) === s;
  const diff = (a, b) => toDay(a) - toDay(b);
  const addMonths = (s, n) => { const [y, m, d] = s.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1 + n, 1)); const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate(); t.setUTCDate(Math.min(d, last)); return t.toISOString().slice(0, 10); };
  const F = c => (c && c.fields) || {};
  const plain = n => String(n || '').replace(/\s*님$/, '').replace(/\s*\(.*\)$/, '').trim();
  const md = d => `${Number(String(d).slice(5, 7))}월 ${Number(String(d).slice(8, 10))}일`;
  const won = n => Number(n || 0).toLocaleString('ko-KR');
  /** 만 원 단위 금액을 읽기 쉽게: 30000 → '3억 원', 28500 → '2억 8,500만 원', 2350 → '2,350만 원' */
  const eok = n => { n = Math.round(Number(n) || 0); return n >= 10000 ? `${won(Math.floor(n / 10000))}억${n % 10000 ? ` ${won(n % 10000)}만` : ''} 원` : `${won(n)}만 원`; };
  const baseOf = t => (t && (t.base || t.id)) || '';
  const sig = me => (me ? `${me}입니다. ` : '');
  /** 받침 있으면 '이', 없으면 '가' (할부가 · 36개월이) */
  const ga = w => { const ch = String(w).trim().slice(-1), k = ch.charCodeAt(0) - 0xAC00; return w + (k >= 0 && k <= 11171 && k % 28 ? '이' : '가'); };

  // ───────── 서랍 목록 ─────────
  // 2026-12-10 고침: 도구를 업종이 아니라 '하는 일'로 묶음. 업종은 추천만 하고, 영업사원이 켜고 끔
  //   cat: 기능 묶음 · tip: 한 줄 설명 · for: 원래 어느 업종 말투인지(다른 업종도 켤 수 있음) · need: 켜려면 필요한 것
  const CATS = {
    sign: { name: '상담 · 계약', desc: '견적 · 서류 · 설명을 빠짐없이' },
    keep: { name: '계약 뒤 관리', desc: '다시 연락할 때를 먼저 알려 줘요' },
    work: { name: '진행 · 일정', desc: '공정 · 오픈 · 청약 · 보고 날짜' },
    listing: { name: '매물', desc: '매물 가격 · 소개' },
    order: { name: '주문 · 납품', desc: '거래처 주문 · 재고 · 매대' },
  };
  const DEFS = {
    quote: { name: '견적 한 장', where: 'card', cat: 'sign', tip: '조건 2~3개를 한 장 글로 비교해 보내요' },
    quotehist: { name: '제안 · 견적 버전', where: 'card', cat: 'sign', tip: '새 견적을 주면 지난 견적을 고친 것으로 이어서 · 예상 금액도 함께 바꿔요' },
    docs: { name: '서류 진행판', where: 'card', cat: 'sign', tip: '받을 서류 체크 · 빠진 것만 요청 글' },
    explain: { name: '상담 설명 체크표', where: 'card', cat: 'sign', tip: '꼭 설명할 것을 했는지 날짜로 남겨요', for: '보험 · 금융 · 상조' },
    testdrive: { name: '시승 예약', where: 'card', cat: 'sign', tip: '시승 날짜 · 확인 문자', for: '자동차' },
    // 유료 도구 (2026-12-11): 통화 녹음 → 글 → 요점 정리. 서버 비용이 드는 것만 유료. 추천 목록에는 넣지 않음 (직접 켜기)
    callnote: { name: '통화 녹음 정리', where: 'card', cat: 'sign', tip: '휴대폰이 자동 녹음한 통화를 올리면 요점 · 약속 · 다음 연락을 정리해요', paid: true, flag: 'callNote' },
    carecycle: { name: '관리 방문 주기', where: 'card', cat: 'keep', tip: '몇 달마다 들를지 정하면 때 맞춰 알리고, 늦어지면 경고해요' },
    refask: { name: '소개 부탁 타이밍', where: 'card', cat: 'keep', tip: '청구 도운 뒤 · 계약 1주년 · 좋은 반응 직후에 알려요' },
    attend: { name: '이탈 신호', where: 'card', cat: 'keep', tip: '평소보다 오래 안 오는 회원을 먼저', for: '회원제' },
    swap: { name: '교체 시기 레이더', where: 'view', cat: 'keep', tip: '산 지 몇 년 · 할부 · 약정 끝 · 보험 만기', for: '자동차 · 휴대폰' },
    cover: { name: '가족 보장 빈칸 표', where: 'card', cat: 'keep', tip: '가족별 가입 · 빈칸을 한눈에', for: '보험' },
    claimmsg: { name: '보험금 청구 서류 안내', where: 'card', cat: 'keep', tip: '통원 · 입원 · 수술별 서류 글', for: '보험' },
    progress: { name: '공정 진행 · 사진', where: 'card', cat: 'work', tip: '공정 단계 · 현장 사진 · 진행 문자', for: '시공' },
    opencheck: { name: '오픈 준비 체크표', where: 'card', cat: 'work', tip: '오픈일에서 거꾸로 할 일', for: '가맹' },
    presale: { name: '청약 달력', where: 'view', cat: 'work', tip: '청약 · 발표 · 계약 · 중도금 날짜', for: '분양' },
    adreport: { name: '월 성과 보고', where: 'card', cat: 'work', tip: '매달 보고 날짜 · 보고 글' },
    pricedrop: { name: '가격 내림 알림', where: 'listing', cat: 'listing', tip: '값 내리면 찾던 고객에게 바로', need: 'listing' },
    sheet: { name: '매물 한 장', where: 'listing', cat: 'listing', tip: '사진 · 조건을 한 장 글로', need: 'listing' },
    reorder: { name: '지난 주문 다시 넣기', where: 'order', cat: 'order', tip: '지난 주문 그대로 · 마감 시각 알림', need: 'route' },
    soldout: { name: '품절 · 대체 안내', where: 'home', cat: 'order', tip: '그 품목 사는 거래처에만 안내', need: 'route' },
    quiet: { name: '주문 주기 깨짐 알림', where: 'home', cat: 'order', tip: '평소보다 오래 주문이 없는 거래처를 먼저', need: 'route' },
    samples: { name: '샘플 전달 기록', where: 'view', cat: 'order', tip: '누구에게 몇 개 · 남은 샘플' },
    detail: { name: '디테일링 기록', where: 'card', cat: 'order', tip: '어떤 제품을 설명했는지' },
    shelf: { name: '매대 사진 기록', where: 'card', cat: 'order', tip: '방문 때 매대 사진 · 비교' },
    promo: { name: '행사 기간', where: 'card', cat: 'order', tip: '행사 끝나기 전에 알려요' },
  };
  const NEED = { listing: '매물을 다루는 업종에서만', route: '거래처 순회 영업에서만 (주문 창이 있어야 해요)' };
  const FEATURES = {
    insurance: ['cover', 'claimmsg', 'explain', 'refask'],
    finance: ['docs', 'explain', 'refask'], card: ['docs', 'explain', 'refask'],
    edu: ['attend'], fitness: ['attend'],
    auto: ['testdrive', 'swap', 'quote', 'refask'],
    phone: ['quote', 'swap'],
    rental: ['carecycle', 'quote'],
    interior: ['progress', 'quote'],
    furniture: ['quote'],
    door: ['samples', 'carecycle'],
    sangjo: ['explain', 'docs', 'refask'],
    usedcar: ['docs', 'swap', 'pricedrop', 'sheet'],
    realty: ['docs', 'pricedrop', 'sheet'],
    presale: ['presale', 'pricedrop', 'sheet'],
    'gen-listing': ['pricedrop', 'sheet'],
    'gen-personal': ['docs'], 'gen-store': ['quote'],
    b2b: ['quotehist'], equipment: ['quotehist'], staffing: ['quotehist'], 'gen-b2b': ['quotehist'],
    ad: ['quotehist', 'adreport'],
    franchise: ['quotehist', 'opencheck'],
    food: ['reorder', 'soldout', 'quiet'], goods: ['reorder', 'soldout', 'quiet'], 'gen-route': ['reorder', 'soldout', 'quiet'],
    pharma: ['samples', 'detail'],
    liquor: ['reorder', 'shelf', 'promo', 'quiet'],
  };
  /** 이 도구를 이 업종에서 켤 수 있나 (매물 · 주문 창이 있어야 하는 도구) */
  // 서버가 아직 없는 도구는 기능 스위치(config FEATURES)가 켜질 때까지 숨겨요 · 데모에서는 보여요
  const flagOn = f => { if (!f) return true; const g = typeof window !== 'undefined' ? window : globalThis; const F = g.CEOP_CONFIG && g.CEOP_CONFIG.FEATURES; if (F && F[f]) return true; return (typeof Store !== 'undefined' && Store.mode === 'demo') || !F; };
  const fits = (t, k) => { const d = DEFS[k]; if (!d) return false; if (!flagOn(d.flag)) return false; if (d.need === 'listing') return !!(t && t.listing); if (d.need === 'route') return !!t && t.type === 'route'; return true; };
  /** 업종이 추천하는 도구 (처음 켜져 있는 것) */
  const recommended = t => (FEATURES[baseOf(t)] || []).filter(k => fits(t, k));
  /** 이 업종에서 켤 수 있는 도구 전부 (기능 묶음 순서) */
  const available = t => Object.keys(DEFS).filter(k => fits(t, k));
  /** 이 업종에 열린 서랍 — 영업사원이 고른 게 있으면(t.features) 그것, 없으면 추천 */
  const features = t => (t && Array.isArray(t.features) ? t.features : FEATURES[baseOf(t)] || []).filter(k => DEFS[k] && fits(t, k));
  const has = (t, k) => features(t).includes(k);
  /** 고르는 창용: 기능 묶음별 [{ cat, name, desc, tools:[{ k, name, tip, for, on, rec, ok, why }] }] */
  function catalog(t, chosen) {
    const on = new Set(Array.isArray(chosen) ? chosen : recommended(t)), rec = new Set(recommended(t));
    return Object.entries(CATS).map(([cat, c]) => ({ cat, name: c.name, desc: c.desc,
      tools: Object.entries(DEFS).filter(([, d]) => d.cat === cat && flagOn(d.flag)).map(([k, d]) => ({ k, name: d.name, tip: d.tip, for: d.for || '', paid: !!d.paid, on: on.has(k) && fits(t, k), rec: rec.has(k), ok: fits(t, k), why: fits(t, k) ? '' : NEED[d.need] || '' })) }))
      .filter(g => g.tools.some(x => x.ok));
  }
  /** 저장할 도구 목록 정리 — 없는 · 못 켜는 도구 빼고, 추천과 똑같으면 null (업종 바꿀 때 추천을 따라가게) */
  function normalize(t, list) {
    const pick = [...new Set((list || []).filter(k => fits(t, k)))].sort((a, b) => Object.keys(DEFS).indexOf(a) - Object.keys(DEFS).indexOf(b));
    const rec = recommended(t).slice().sort((a, b) => Object.keys(DEFS).indexOf(a) - Object.keys(DEFS).indexOf(b));
    return pick.join() === rec.join() ? null : pick;
  }

  // ───────── 보험: 가족 보장 빈칸 표 ─────────
  const COVER_DEFAULT = ['종신', '정기', '실손', '암', '연금', '운전자'];
  /** 보장 종류 (업종 템플릿의 '가입 상품' 보기 · '기타' 뺌) */
  function coverKinds(t) {
    const f = ((t && t.fields) || []).find(x => x.key === 'products' && Array.isArray(x.options));
    return (f ? f.options : COVER_DEFAULT).filter(x => x !== '기타');
  }
  /** 사람 목록: 본인 + 가족 칸 */
  function coverPeople(c) {
    return ['본인'].concat((F(c).__family || []).map(x => x.rel + (x.name ? ' · ' + x.name : ''))).slice(0, 8);
  }
  /** 칸 상태 { who: { 실손: true } }. 처음에는 '가입 상품' 칸과 가족 칸의 has 글자에서 채움 */
  function coverGrid(t, c) {
    const kinds = coverKinds(t), saved = F(c).__cover;
    const g = {};
    for (const who of coverPeople(c)) g[who] = {};
    if (saved && typeof saved === 'object') {
      for (const who of Object.keys(g)) for (const k of kinds) g[who][k] = !!(saved[who] && saved[who][k]);
      return g;
    }
    for (const k of kinds) if (String(F(c).products || '').includes(k) || String(F(c).coverage || '').includes(k)) g['본인'][k] = true;
    (F(c).__family || []).forEach(x => { const who = x.rel + (x.name ? ' · ' + x.name : ''); for (const k of kinds) if (typeof x.has === 'string' && x.has.includes(k)) g[who][k] = true; });
    return g;
  }
  /** 빈칸: 핵심 보장(실손 · 암) 중 빈 것 먼저 → [{ who, missing:[...], core:[...] }] */
  const CORE = ['실손', '암'];
  function coverGaps(t, c) {
    const g = coverGrid(t, c), kinds = coverKinds(t);
    return Object.entries(g).map(([who, row]) => {
      const missing = kinds.filter(k => !row[k]);
      return { who, missing, core: missing.filter(k => CORE.includes(k)) };
    }).filter(x => x.core.length);
  }
  function coverText(c, gaps, me) {
    const n = plain(c.name);
    const lines = gaps.slice(0, 3).map(x => `· ${x.who === '본인' ? n + '님' : x.who.split(' · ')[0]} — ${x.core.join(' · ')}`);
    return `${n}님, 안녕하세요. ${sig(me)}가족분들 보장을 한 번 정리해 보니 비어 있는 곳이 보였어요.\n${lines.join('\n')}\n지금 당장 가입을 권하려는 건 아니고, 10분만 같이 보시면 좋겠어요. 편하신 시간 알려 주세요.`;
  }

  // ───────── 보험: 청구 서류 안내 ─────────
  const CLAIM_DOCS = {
    통원: ['보험금 청구서 (보험사 앱으로도 가능)', '진료비 영수증', '진료비 세부내역서', '처방전 (약제비 청구 시)'],
    입원: ['보험금 청구서', '진료비 영수증 · 세부내역서', '입·퇴원 확인서 (진단명 포함)', '진단서 (진단비 청구 시)'],
    수술: ['보험금 청구서', '진료비 영수증 · 세부내역서', '수술 확인서 (수술명 · 수술 코드)', '진단서 (진단비 청구 시)'],
    진단: ['보험금 청구서', '진단서 (병명 · 진단 코드)', '조직검사 결과지 (암 진단 시)'],
  };
  function claimText(c, kind, me) {
    const docs = CLAIM_DOCS[kind] || CLAIM_DOCS.통원;
    return `${plain(c.name)}님, ${sig(me)}${kind} 보험금 청구에 필요한 서류 정리해 드려요.\n${docs.map(d => '· ' + d).join('\n')}\n병원 원무과에서 한 번에 떼실 수 있어요. 사진 찍어 보내 주시면 접수는 제가 도와드릴게요.\n(서류는 보험사 · 상품마다 조금 다를 수 있어요)`;
  }

  // ───────── 상담 설명 체크표 (보험 · 금융 · 카드 · 상조 · 그 밖의 업종) ─────────
  // 업종마다 꼭 설명할 것이 달라요. 기간 · 금액 숫자는 상품마다 달라 적지 않아요
  const EXPLAIN_SETS = {
    insurance: ['보장 내용과 보험료', '보장하지 않는 경우 (면책 · 감액 기간)', '중도 해지 시 돌려받는 돈이 적을 수 있음', '알릴 의무 (병력 · 직업)', '청약 철회 가능 기간', '상품 설명서 · 약관 전달'],
    finance: ['금리와 이자 계산 (고정 · 변동)', '수수료 · 중도상환수수료', '갚는 방법과 기간', '연체하면 생기는 일 (연체 이자 · 신용 점수)', '청약 철회 · 계약 취소 가능 기간', '상품 설명서 · 계약서 전달'],
    card: ['연회비와 혜택 조건 (전월 실적)', '리볼빙 · 현금서비스 이자', '연체하면 생기는 일 (연체 이자 · 신용 점수)', '청약 철회 가능 기간', '경품 · 혜택 약속은 모집 규정 안에서만', '상품 설명서 · 약관 전달'],
    sangjo: ['납입 기간과 총 납입금', '서비스에 들어 있는 것 · 빠진 것', '중도 해약하면 돌려받는 돈 (해약환급금)', '선수금 보전 확인 방법 (공제조합 · 은행 예치)', '청약 철회 가능 기간', '계약서 · 약관 전달'],
    _: ['가격 · 비용과 내는 방법', '계약 기간 · 해지 조건', '취소 · 환불 가능 기간', '들어 있는 것 · 빠진 것', '계약서 · 설명서 전달'],
  };
  const EXPLAIN = EXPLAIN_SETS.insurance;   // 예전 이름 (보험)
  const explainList = t => (EXPLAIN_SETS[baseOf(t)] || (t ? EXPLAIN_SETS._ : EXPLAIN)).slice();
  /** t 를 주면 그 업종 목록, 없으면 보험 목록 (예전 호출) */
  function explainState(c, t) {
    const e = F(c).__explain || {};
    const items = explainList(t).map((label, i) => ({ i, label, date: e[i] || null }));
    return { items, done: items.filter(x => x.date).length, total: items.length };
  }

  // ───────── 서류 진행판 (금융 · 카드 · 중고차 · 부동산) ─────────
  const DOC_SETS = {
    finance: {
      신용: ['신분증', '재직증명서', '원천징수영수증 (또는 소득금액증명)', '건강보험 자격득실 확인서'],
      담보: ['신분증', '등기부등본', '소득 증빙', '주민등록등본', '인감증명서'],
      전세: ['신분증', '전세 계약서 사본', '계약금 영수증', '재직 · 소득 증빙', '주민등록등본'],
      사업자: ['신분증', '사업자등록증', '부가세 과세표준증명', '소득금액증명', '재무제표 (법인)'],
      카드: ['신분증', '소득 증빙'],
      _: ['신분증', '소득 증빙', '주민등록등본'],
    },
    card: { _: ['신분증', '소득 증빙 (필요 시)', '결제 계좌'] },
    _any: { _: ['신분증', '계약서', '계약금 · 입금 확인'] },
    usedcar: { _: ['성능 · 상태 점검 기록부', '자동차 등록증', '매매 계약서', '이전 등록 신청 (구청 · 대행)', '보험 가입 (출고 전)', '할부 · 리스 서류 (해당 시)'] },
    realty: { _: ['등기부등본 확인', '건축물대장 확인', '신분증 · 도장', '계약금 입금', '확정일자 · 전입 안내'] },
    sangjo: { _: ['신분증', '가입 신청서', '자동이체 계좌 · 카드', '선수금 보전 증서 (공제 · 예치) 전달', '계약서 · 약관 전달'] },
  };
  function docList(t, c) {
    const set = DOC_SETS[baseOf(t)] || DOC_SETS._any;   // 서류판을 직접 켠 다른 업종 · 직접 만든 업종은 기본 서류
    const prod = F(c).product;
    return (set[prod] || set._ || []).slice();
  }
  function docState(t, c) {
    const got = F(c).__docs || {};
    const items = docList(t, c).map(label => ({ label, date: got[label] || null }));
    return { items, done: items.filter(x => x.date).length, missing: items.filter(x => !x.date).map(x => x.label) };
  }
  function docText(c, missing, me) {
    return `${plain(c.name)}님, ${sig(me)}진행에 아직 필요한 서류만 정리해 드려요.\n${missing.map(d => '· ' + d).join('\n')}\n사진으로 보내 주셔도 돼요. 받는 대로 바로 진행할게요.`;
  }

  // ───────── 교육 · 헬스: 이탈 신호 ─────────
  /** 출석 기록 (활동 body.attend) → { last, n, avgGap, days, risk, level } */
  function attendStats(c, acts, today) {
    const ds = [...new Set((acts || []).filter(a => a.customerId === c.id && a.body && a.body.attend).map(a => a.date))].filter(isYmd).sort();
    if (!ds.length) return { last: null, n: 0, avgGap: null, days: null, risk: false, level: 'none' };
    const last = ds[ds.length - 1], days = diff(today, last);
    const gaps = ds.slice(1).map((d, i) => diff(d, ds[i]));
    const avgGap = gaps.length ? Math.round(gaps.reduce((a, b) => a + b, 0) / gaps.length * 10) / 10 : null;
    const limit = Math.max(10, avgGap ? Math.round(avgGap * 2.5) : 14);
    const risk = days >= limit;
    return { last, n: ds.length, avgGap, days, risk, level: risk ? 'risk' : days >= limit / 2 ? 'watch' : 'ok' };
  }
  function attendRisk(customers, acts, today) {
    return customers.map(c => ({ c, s: attendStats(c, acts, today) })).filter(x => x.s.risk).sort((a, b) => b.s.days - a.s.days);
  }

  // ───────── 자동차: 시승 ─────────
  function testDriveText(c, td, me) {
    return `${plain(c.name)}님, ${sig(me)}시승 예약 확인드려요.\n· ${md(td.date)} ${td.time}${td.model ? '\n· 차종: ' + td.model : ''}${td.place ? '\n· 장소: ' + td.place : ''}\n운전면허증 꼭 챙겨 주세요. 시간 바뀌면 편하게 연락 주세요.`;
  }

  // ───────── 교체 시기 레이더 (자동차 · 중고차 · 휴대폰 · 그 밖) ─────────
  // 업종마다 바꾸는 주기 · 말투가 달라요. 휴대폰은 약정(보통 24개월), 차는 3 · 4 · 5 · 7년
  const SWAP = {
    car: { years: [3, 4, 5, 7], ins: true, since: '산 지', thing: '타시는 차가', title: '차 바꿀 때', bought: '산 날 (출고일)', list: '차 바꿀 때가 된 고객', home: '차 바꿀 때가 다가온 고객',
      ask: '요즘 차 상태는 괜찮으세요?', offer: '지금 차 시세와 새 차 조건을 한 장으로 정리해 드릴게요', empty: '계약 · 출고한 고객의 산 날 · 할부 · 보험 만기를 보고 3 · 4 · 5년째, 할부 끝, 보험 만기를 찾아 드려요', note: "새 차 영업의 절반은 '이미 산 사람'에게서 나와요." },
    phone: { years: [2, 3], ins: false, since: '개통', thing: '쓰시는 휴대폰이', title: '기기 바꿀 때', bought: '개통한 날', list: '기기 바꿀 때가 된 고객', home: '약정이 끝나 가는 고객',
      ask: '요즘 배터리나 속도는 괜찮으세요?', offer: '지금 요금과 기기를 바꿨을 때 조건을 한 장으로 정리해 드릴게요', empty: '개통한 고객의 개통일 · 약정 끝나는 날을 보고 약정 끝 · 2 · 3년째를 찾아 드려요', note: '약정이 끝나는 달이 기기 변경 · 요금제 상담을 꺼내기 가장 좋은 때예요.' },
    _: { years: [3, 5, 7], ins: false, since: '산 지', thing: '쓰시는 제품이', title: '바꿀 때', bought: '산 날', list: '바꿀 때가 된 고객', home: '바꿀 때가 다가온 고객',
      ask: '요즘 쓰시기에 불편한 곳은 없으세요?', offer: '지금 쓰시는 것과 새 제품 조건을 한 장으로 정리해 드릴게요', empty: '산 고객의 산 날 · 할부 · 약정 끝나는 날을 보고 3 · 5 · 7년째, 할부 · 약정 끝을 찾아 드려요', note: '이미 산 고객이 다음에도 가장 먼저 사요.' },
  };
  const SWAP_OF = { auto: 'car', usedcar: 'car', phone: 'phone' };
  /** 이 업종의 교체 시기 설정 · 화면 글 */
  const swapCopy = t => SWAP[SWAP_OF[baseOf(t)] || '_'];
  /** 산 날: __boughtAt → 계약(성사) 단계 기록 → 출고 예정일(지났으면) */
  function boughtAt(t, c, today) {
    const f = F(c);
    if (isYmd(f.__boughtAt)) return f.__boughtAt;
    if (isYmd(f.__winAt)) return f.__winAt;
    if (isYmd(f.delivery) && f.delivery <= today) return f.delivery;
    return null;
  }
  /** 앞으로 window일 안(지난 30일 포함)에 '바꿀 때' 신호가 있는 고객 → [{ c, date, why, kinds }] */
  function swapRadar(t, customers, today, window) {
    const W = window || 60, out = [], S = swapCopy(t);
    for (const c of customers) {
      const f = F(c), hits = [];
      const b = boughtAt(t, c, today);
      if (b) for (const y of S.years) { const d = addMonths(b, y * 12); const k = diff(d, today); if (k >= -30 && k <= W) hits.push({ date: d, why: `${S.since} ${y}년`, kind: 'year' }); }
      if (isYmd(f.__loanEnd)) { const k = diff(f.__loanEnd, today); if (k >= -30 && k <= W) hits.push({ date: f.__loanEnd, why: `${/리스|렌트/.test(f.payment || '') ? f.payment : '할부'} 끝`, kind: 'loan' }); }
      else if (b && /할부|리스|렌트/.test(f.payment || '')) { const mo = Number(f.__loanMonths) || 36; const d = addMonths(b, mo); const k = diff(d, today); if (k >= -30 && k <= W) hits.push({ date: d, why: `${f.payment} ${mo}개월 끝`, kind: 'loan' }); }
      if (isYmd(f.contractEnd)) { const k = diff(f.contractEnd, today); if (k >= -30 && k <= W) hits.push({ date: f.contractEnd, why: '약정 끝', kind: 'contract' }); }
      const ins = S.ins ? f.insurance || f.__insEnd : null;
      if (isYmd(ins)) { const k = diff(ins, today); if (k >= -7 && k <= Math.min(W, 45)) hits.push({ date: ins, why: '보험 만기', kind: 'ins' }); }
      if (hits.length) { hits.sort((a, b2) => (a.date < b2.date ? -1 : 1)); out.push({ c, date: hits[0].date, why: hits.map(h => h.why).join(' · '), kinds: hits.map(h => h.kind) }); }
    }
    return out.sort((a, b) => (a.date < b.date ? -1 : 1));
  }
  /** 30일 안에 교체 안내 글을 보낸 고객인가 — 같은 글이 두 번 가지 않게 (2026-12-30) */
  const swapAsked = (c, today) => { const d = F(c).__swapAskAt; return isYmd(d) && diff(today, d) < 30 ? d : null; };
  /** 안부 + 교체 안내 글. r: swapRadar 한 줄(또는 예전처럼 why 글자) · t: 업종 */
  function swapText(c, r, me, t) {
    const S = swapCopy(t), why = typeof r === 'string' ? r : (r && r.why) || '', first = why.split(' · ')[0];
    const y = /(\d+)년/.exec(first);
    const lead = /약정 끝/.test(first) ? '약정이 곧 끝나요.'
      : /보험 만기/.test(first) ? '차 보험 만기가 다가왔어요.'
      : /끝/.test(first) ? `${ga(first.replace(/ 끝$/, ''))} 곧 끝나요.`
      : y ? `${S.thing} 벌써 ${S.since === '개통' ? '개통한 지' : '산 지'} ${y[1]}년이 됐네요.`
      : `${S.thing} 꽤 오래됐네요.`;
    return `${plain(c.name)}님, 안녕하세요. ${sig(me)}${lead} ${S.ask}\n바꾸실 생각이 조금이라도 있으시면 ${S.offer}. 부담 없이 말씀 주세요.`;
  }

  // ───────── 견적 한 장 (자동차 · 휴대폰 · 인테리어 · 가구 · 렌탈 · 매장) ─────────
  const QUOTE_NOTE = { interior: '실측 · 자재 선택에 따라', furniture: '재고 · 배송 일정에 따라', rental: '프로모션 · 약정 기간에 따라', _: '프로모션 · 재고에 따라' };
  /** opts: [{ name, price, monthly, note }] — 금액은 영업사원이 넣은 그대로 · t: 업종(안내 문구) */
  function quoteText(c, opts, me, t) {
    const why = QUOTE_NOTE[baseOf(t)] || QUOTE_NOTE._;
    const L = opts.filter(o => o && o.name).slice(0, 3).map((o, i) => `${['①', '②', '③'][i]} ${o.name}${o.price ? ` · ${won(o.price)}만 원` : ''}${o.monthly ? ` · 월 ${won(o.monthly)}원` : ''}${o.note ? `\n   ${o.note}` : ''}`);
    return `${plain(c.name)}님, ${sig(me)}말씀 나눈 조건으로 견적 정리해 드려요.\n${L.join('\n')}\n금액은 오늘 기준이고 ${why} 바뀔 수 있어요. 궁금한 건 편하게 물어봐 주세요.`;
  }

  // ───────── 렌탈: 관리 방문 주기 ─────────
  const CARE_CYCLE = [1, 2, 3, 4, 6, 12];
  function careNext(c) {
    const f = F(c), m = Number(f.__careCycle) || 0;
    if (!m) return null;
    const from = isYmd(f.__careLast) ? f.__careLast : isYmd(f.__winAt) ? f.__winAt : null;
    return from ? addMonths(from, m) : null;
  }
  function careDue(customers, today, ahead) {
    return customers.map(c => ({ c, date: careNext(c) })).filter(x => x.date && diff(x.date, today) <= (ahead == null ? 7 : ahead)).sort((a, b) => (a.date < b.date ? -1 : 1));
  }
  // 관리 방문 지연 경고 (2026-12-11 · 다음 기능 ⑤): 렌탈 · 방문판매는 관리가 늦으면 그게 해지 사유가 돼요.
  //   예정일보다 7일 넘게 지나면 '늦음', 30일 넘으면 '해지 위험'. 오래 늦은 순서.
  const CARE_LATE = 7, CARE_RISK = 30;
  function careLate(customers, today, grace) {
    const g = grace == null ? CARE_LATE : grace;
    return customers.map(c => ({ c, date: careNext(c) })).filter(x => x.date && diff(today, x.date) >= g)
      .map(x => Object.assign(x, { late: diff(today, x.date), risk: diff(today, x.date) >= CARE_RISK })).sort((a, b) => b.late - a.late);
  }
  function careLateText(c, late, me) {
    return `${plain(c.name)}님, 안녕하세요. ${sig(me)}정기 관리 날짜가 ${late >= CARE_RISK ? '한참 ' : ''}지나서 연락드려요. 늦어져서 죄송해요.\n이번 주 편하신 날과 시간을 알려 주시면 맞춰서 찾아뵐게요.`;
  }

  // ───────── 소개 부탁 타이밍 (2026-12-11 · 다음 기능 ③) ─────────
  // 소개는 고객이 고마움을 느낀 직후에 부탁해야 잘 들어줘요. 그 순간을 놓치지 않게 알려요.
  //   ① 보험금 청구를 도운 뒤 2~14일 ② 최근 7일 안 '좋았어요' ③ 계약 2주 ~ 2달 (처음 만족할 때) ④ 계약 n주년 ±14일
  //   한 번 부탁했으면(__refAskAt) 120일 동안은 다시 안 알림. 계약(성과 단계) 전 고객은 제외.
  const REF_QUIET = 120;
  const winStageOf = t => (t.win && t.stages.includes(t.win) ? t.win : t.stages[t.stages.length - 1]);
  function refMoment(t, c, acts, today) {
    const f = F(c), wi = t.stages.indexOf(winStageOf(t));
    if (!t.stages || t.stages.indexOf(c.stage) < wi) return null;
    if (isYmd(f.__refAskAt) && diff(today, f.__refAskAt) < REF_QUIET) return null;
    if (isYmd(f.__claimAt)) { const d = diff(today, f.__claimAt); if (d >= 2 && d <= 14) return { kind: 'claim', why: '보험금 청구를 도와드린 뒤', date: f.__claimAt }; }
    const good = (acts || []).filter(a => a.customerId === c.id && a.body && a.body.result === 'good' && isYmd(a.date) && diff(today, a.date) >= 0 && diff(today, a.date) <= 7)
      .sort((a, b) => (a.date < b.date ? 1 : -1))[0];
    if (good) return { kind: 'good', why: `${diff(today, good.date) ? diff(today, good.date) + '일 전' : '오늘'} 반응이 좋았어요`, date: good.date };
    const won = isYmd(f.__winAt) ? f.__winAt : c.stage === winStageOf(t) && isYmd(c.stageAt) ? c.stageAt : null;
    if (won) {
      const d = diff(today, won), y = Math.round(d / 365);
      if (d >= 14 && d <= 60) return { kind: 'first', why: `계약 ${d < 30 ? Math.round(d / 7) + '주' : Math.round(d / 30) + '달'} · 처음 만족할 때`, date: won };
      if (y >= 1 && Math.abs(d - y * 365) <= 14) return { kind: 'anniv', why: `계약 ${y}주년`, date: won, years: y };
    }
    return null;
  }
  function refDue(t, list, acts, today) {
    return (list || []).map(c => ({ c, m: refMoment(t, c, acts, today) })).filter(x => x.m);
  }
  const REF_NEED = { insurance: '보장 점검이 필요한', finance: '대출 · 금융 상담이 필요한', card: '카드를 알아보시는', auto: '차를 알아보시는', sangjo: '상조를 알아보시는', interior: '집 고칠 계획이 있는', fitness: '운동을 시작하려는', edu: '공부할 곳을 찾는' };
  /** 소개 부탁 글 — 부담 주지 않게, 감사 먼저 · kids: 이미 소개해 준 사람 수 */
  function refText(c, m, me, t, kids) {
    const lead = { claim: '청구는 잘 처리되셨죠? 조금이라도 도움이 됐다면 다행이에요.', good: '지난번 시간 내주셔서 정말 감사했어요.',
      first: '요즘 써 보시니 불편한 점은 없으세요?', anniv: `벌써 함께한 지 ${(m && m.years) || 1}년이 됐네요.` }[(m && m.kind) || 'good'];
    const need = REF_NEED[baseOf(t)] || '비슷한 고민이 있는';
    return `${plain(c.name)}님, 안녕하세요. ${sig(me)}${lead}\n${kids ? '전에 좋은 분 소개해 주신 것도 늘 감사하게 생각하고 있어요.\n' : ''}혹시 주변에 ${need} 분이 계시면 편하게 소개해 주세요. 부담 드리지 않고 꼭 필요한 것만 정성껏 안내해 드릴게요.`;
  }

  // ───────── 주문 주기 깨짐 (2026-12-11 · 다음 기능 ④) ─────────
  // 거래처가 경쟁사로 넘어갈 때 가장 먼저 보이는 신호는 '주문이 뜸해짐'이에요.
  // 주문이 3번 이상 있는 곳의 평소 간격(최근 6번의 가운데 값)보다 1.5배(최소 3일 더) 넘게 조용하면 알려요.
  const median = a => { const s = a.slice().sort((x, y) => x - y), h = s.length >> 1; return s.length % 2 ? s[h] : Math.round((s[h - 1] + s[h]) / 2); };
  function orderGap(acts, c, today) {
    const ds = [...new Set((acts || []).filter(a => a.customerId === c.id && a.body && a.body.order && isYmd(a.date) && a.date <= today).map(a => a.date))].sort();
    if (ds.length < 3) return null;
    const gaps = ds.slice(1).map((d, i) => diff(d, ds[i])).slice(-6), usual = Math.max(1, median(gaps));
    const last = ds[ds.length - 1], since = diff(today, last), limit = Math.max(Math.ceil(usual * 1.5), usual + 3);
    return { usual, since, last, n: ds.length, quiet: since >= limit, over: since - usual };
  }
  function quietList(list, acts, today) {
    return (list || []).map(c => ({ c, g: orderGap(acts, c, today) })).filter(x => x.g && x.g.quiet).sort((a, b) => b.g.since / b.g.usual - a.g.since / a.g.usual);
  }
  function quietText(c, g, me, honor) {
    const who = honor && honor !== '님' ? `${plain(c.name)} ${honor}` : `${plain(c.name)}님`;
    return `${who}, 안녕하세요. ${sig(me)}요즘 주문이 뜸하셔서 안부 겸 연락드려요.\n혹시 불편하셨던 점이나 필요한 물건 있으시면 편하게 말씀 주세요. 들를 때 챙겨 갈게요.`;
  }

  // ───────── 인테리어: 공정 진행 ─────────
  const PROGRESS = ['철거', '설비 · 전기', '목공', '타일 · 욕실', '도장 · 도배', '바닥', '가구 · 조명', '청소 · 마감'];
  function progressState(c) {
    const p = F(c).__progress || {};
    const steps = PROGRESS.map((label, i) => ({ i, label, date: p[i] || null }));
    const done = steps.filter(s => s.date).length;
    return { steps, done, now: steps.find(s => !s.date) || null, pct: Math.round(done * 100 / steps.length) };
  }
  function progressText(c, st, me) {
    const doneL = st.steps.filter(s => s.date).map(s => s.label);
    return `${plain(c.name)}님, ${sig(me)}오늘 공사 진행 알려 드려요.\n· 끝남: ${doneL.length ? doneL.join(', ') : '아직 없음'}\n· 지금: ${st.now ? st.now.label : '마감까지 끝났어요'}\n전체 ${st.pct}% 진행됐어요. 현장 사진은 따로 보내 드릴게요.`;
  }

  // ───────── 매물: 가격 내림 · 한 장 ─────────
  function dropText(c, l, oldPrice, noun, me) {
    const n = plain(c.name);
    return `${n}님, ${sig(me)}보셨던 조건에 맞는 ${noun || '매물'} 가격이 내려갔어요.\n${l.title}: ${eok(oldPrice)} → ${eok(l.price)} (${eok(oldPrice - l.price)} ↓)\n다른 분 문의도 있어서 먼저 알려 드려요. 보러 오실래요?`;
  }
  function sheetText(l, line, me, photo) {
    return `[${l.title}]\n${line}${photo ? '\n사진: ' + photo : ''}\n${me ? '문의: ' + me : ''}`.trim();
  }

  // ───────── 분양: 청약 달력 ─────────
  const PRESALE = [['sub', '청약일'], ['win', '당첨 발표'], ['sign', '계약일'], ['mid', '중도금']];
  /** 앞으로 days일 안의 날짜 → [{ c, key, label, date }] */
  function presaleDates(customers, today, days) {
    const out = [];
    for (const c of customers) { const p = F(c).__presale || {}; for (const [k, label] of PRESALE) if (isYmd(p[k]) && diff(p[k], today) >= -1 && diff(p[k], today) <= (days || 60)) out.push({ c, key: k, label, date: p[k] }); }
    return out.sort((a, b) => (a.date < b.date ? -1 : 1));
  }
  /** today 를 주면 남은 날에 맞춰 말함 (2026-12-30: 일주일 뒤인데 '내일'이라고 하던 것) */
  function presaleText(c, label, date, me, today) {
    const n = isYmd(today) ? diff(date, today) : 1, when = n === 1 ? `내일(${md(date)})이` : n === 0 ? `오늘(${md(date)})이` : `${md(date)}이`;
    return `${plain(c.name)}님, ${sig(me)}${when} ${label}이에요. 준비하실 것 있으면 미리 챙겨 드릴게요.`;
  }

  // ───────── 광고 대행: 월 성과 보고 ─────────
  /** 보고일: 매달 __reportDay일 (없으면 1일). 이번 달 보고했으면 다음 달 · 계약한 날보다 앞선 보고일은 건너뜀 (2026-12-30) */
  function reportDue(c, today) {
    const f = F(c), day = Math.min(28, Math.max(1, Number(f.__reportDay) || 1)), m = today.slice(0, 7);
    const thisDue = `${m}-${String(day).padStart(2, '0')}`;
    const sent = isYmd(f.__reportAt) && f.__reportAt.slice(0, 7) === m;
    const fresh = !sent && isYmd(f.__winAt) && thisDue <= f.__winAt;   // 이번 달 보고일이 지난 뒤 계약한 새 광고주
    const date = sent || fresh ? addMonths(thisDue, 1) : thisDue;
    return { date, sent, late: !sent && today > date, soon: !sent && diff(date, today) <= 3 };
  }
  /** 보고 글의 달 — 보름 전에 쓰면 지난달 성과, 그 뒤에는 이번 달 (화면에서 바꿀 수 있음) */
  function reportMonth(today) {
    return Number(today.slice(8, 10)) <= 15 ? addMonths(`${today.slice(0, 7)}-01`, -1).slice(0, 7) : today.slice(0, 7);
  }
  function adReportText(c, n, month) {
    const pct = (a, b) => (Number(a) && Number(b) ? Math.round(Number(b) * 1000 / Number(a)) / 10 : null);
    const ctr = pct(n.imp, n.click), cvr = pct(n.click, n.conv), cpa = Number(n.cost) && Number(n.conv) ? Math.round(Number(n.cost) / Number(n.conv)) : null;
    const L = [`[${plain(c.name)} · ${month} 성과 보고]`];
    if (n.imp) L.push(`· 노출 ${won(n.imp)}회`);
    if (n.click) L.push(`· 클릭 ${won(n.click)}회${ctr != null ? ` (클릭률 ${ctr}%)` : ''}`);
    if (n.conv) L.push(`· 전환 ${won(n.conv)}건${cvr != null ? ` (전환율 ${cvr}%)` : ''}`);
    if (n.cost) L.push(`· 광고비 ${won(n.cost)}원${cpa != null ? ` · 전환당 ${won(cpa)}원` : ''}`);
    if (n.note) L.push(`· 앞으로: ${n.note}`);
    return L.join('\n');
  }

  // ───────── 프랜차이즈: 오픈 준비 체크표 ─────────
  const OPEN = [[-60, '상권 · 점포 계약'], [-45, '인테리어 착공'], [-30, '점주 교육'], [-21, '직원 채용'], [-14, '첫 발주 · 집기 입고'], [-7, '오픈 홍보 시작'], [-3, '시식 · 리허설'], [-1, '최종 점검']];
  function openState(c, today) {
    const f = F(c), at = isYmd(f.openAt) ? f.openAt : null, done = f.__open || {};
    if (!at) return { at: null, steps: [], late: [], done: 0 };
    const steps = OPEN.map(([d, label], i) => { const due = add(at, d), date = done[i] || null; return { i, label, due, date, state: date ? 'done' : today > due ? 'late' : diff(due, today) <= 3 ? 'soon' : 'later' }; });
    return { at, steps, late: steps.filter(s => s.state === 'late'), done: steps.filter(s => s.date).length, dLeft: diff(at, today) };
  }

  // ───────── 순회: 지난 주문 · 품절 ─────────
  function lastOrder(acts, c) {
    const a = (acts || []).filter(x => x.customerId === c.id && x.kind === 'visit' && x.body && x.body.order && x.body.order.items).sort((x, y) => (x.date < y.date ? 1 : -1))[0];
    return a ? { date: a.date, items: String(a.body.order.items), total: a.body.order.total || null } : null;
  }
  /** "양파 2박스 · 대파 1단" → 주문 붙여넣기 글 */
  const reorderText = o => String(o.items).split(/\s*·\s*/).filter(Boolean).join('\n');
  const norm = s => String(s || '').replace(/\s+/g, '').replace(/\(.*?\)/g, '').toLowerCase();
  /** 이 품목을 받는 거래처: 단가표 · 주요 품목 · 지난 주문에 이름이 있으면 */
  function whoBuys(item, customers, acts) {
    const k = norm(item); if (k.length < 1) return [];
    return customers.filter(c => {
      const f = F(c);
      if (Object.keys(f.__prices || {}).some(p => norm(p).includes(k))) return true;
      if (norm(f.items).includes(k)) return true;
      return (acts || []).some(a => a.customerId === c.id && a.body && a.body.order && norm(a.body.order.items).includes(k));
    });
  }
  function soldoutText(c, item, alt, until, me) {
    const who = F(c).owner || '사장님';
    return `${who}, ${sig(me)}${item} 물량이 ${until ? md(until) + '까지 ' : ''}부족해요. 미리 말씀드려요.\n${alt ? `대신 ${alt}로 맞춰 드릴 수 있어요. 괜찮으실지 답 주시면 바로 챙길게요.` : '들어오는 대로 바로 연락드릴게요.'}`;
  }
  /** 주문 마감까지 남은 분 (마감 'HH:MM', 지금 Date) */
  function cutLeft(cut, now) {
    if (!/^\d{1,2}:\d{2}$/.test(String(cut || ''))) return null;
    const [h, m] = cut.split(':').map(Number);
    return h * 60 + m - (now.getHours() * 60 + now.getMinutes());
  }

  // ───────── 제약: 샘플 · 디테일링 ─────────
  /** 받은 샘플(재고 기록) - 전달 기록 → 품목별 남은 수 */
  function sampleStock(stock, acts) {
    const got = {}, given = {};
    for (const s of stock || []) got[s.item] = (got[s.item] || 0) + (Number(s.qty) || 0);
    for (const a of acts || []) if (a.body && a.body.sample) given[a.body.sample.item] = (given[a.body.sample.item] || 0) + (Number(a.body.sample.qty) || 0);
    return [...new Set(Object.keys(got).concat(Object.keys(given)))].map(item => ({ item, got: got[item] || 0, given: given[item] || 0, left: (got[item] || 0) - (given[item] || 0), known: item in got }))
      .sort((a, b) => a.item.localeCompare(b.item));
  }
  function sampleLog(acts, c) {
    return (acts || []).filter(a => (!c || a.customerId === c.id) && a.body && a.body.sample).sort((a, b) => (a.date < b.date ? 1 : -1));
  }
  function detailLog(acts, c) {
    return (acts || []).filter(a => a.customerId === c.id && a.body && a.body.detail).sort((a, b) => (a.date < b.date ? 1 : -1));
  }

  // ───────── 주류: 행사 기간 ─────────
  function promoAlerts(customers, today, ahead) {
    return customers.map(c => ({ c, p: F(c).__promo })).filter(x => x.p && isYmd(x.p.until) && diff(x.p.until, today) >= 0 && diff(x.p.until, today) <= (ahead == null ? 3 : ahead))
      .sort((a, b) => (a.p.until < b.p.until ? -1 : 1));
  }

  // ───────── 예시 데이터 (Samples.build 가 부름) ─────────
  /** 예시 고객에 서랍 데이터 넣기. customers: 예시 고객(key 순서), A(n): 오늘 ± n 일 */
  function seed(t, customers, activities, A) {
    const b = baseOf(t), C = i => customers[i] && customers[i].fields, act = (i, kind, ago, body) => customers[i] && activities.push({ key: customers[i].key, kind, date: A(ago), body });
    if (!customers.length) return;
    if (b === 'insurance') {
      if (C(2)) C(2).__props = [{ id: 'sp1', kind: 'prop', title: '암 · 입원비 보장 제안', won: null, date: A(-3), until: null, lines: ['암 진단비 3,000만 원 → 5,000만 원', '입원비 하루 5만 원 추가', '월 보험료 6만 2천 원 · 20년 납'], st: 'wait', check: A(4), file: '', prev: null }];
      if (C(1)) C(1).__family = [{ rel: '아내', name: '', has: '실손 · 암' }, { rel: '아들', name: '중2', has: false }];
      if (C(6)) C(6).__family = [{ rel: '남편', name: '', has: '종신' }, { rel: '딸', name: '초5', has: '실손' }];
      if (C(4)) C(4).__explain = { 0: A(-10), 1: A(-10), 3: A(-10) };
    }
    if (b === 'finance' && C(2)) C(2).__docs = { 신분증: A(-3), 등기부등본: A(-2) };
    if (b === 'edu' || b === 'fitness') {
      [[4, [-30, -27, -23, -20, -16]], [5, [-12, -9, -5, -2]], [9, [-40, -33, -26, -19]]].forEach(([i, ds]) => ds.forEach(d => act(i, 'memo', d, { pk: 1, text: '출석', attend: 1 })));
    }
    if (b === 'auto') {
      if (C(6)) Object.assign(C(6), { __boughtAt: A(-3 * 365 + 20), payment: '할부' });
      if (C(9)) Object.assign(C(9), { __boughtAt: A(-4 * 365 - 10) });
      if (C(5)) Object.assign(C(5), { __boughtAt: A(-34 * 30), payment: '리스', __loanMonths: 36 });
      if (C(2)) C(2).__quoteOpts = [{ name: '세단 2.5 프리미엄', price: 3850, monthly: 620000, note: '36개월 할부 · 선수금 30%' }, { name: '세단 하이브리드', price: 4210, monthly: 680000, note: '보조 혜택 확인 필요' }];
    }
    if (b === 'usedcar') {
      if (C(6)) Object.assign(C(6), { __boughtAt: A(-3 * 365 + 15) });
      if (C(4)) C(4).__docs = { '성능 · 상태 점검 기록부': A(-2), '자동차 등록증': A(-2) };
    }
    if (b === 'rental') {
      [[4, 2, -58], [6, 3, -105], [9, 4, -20]].forEach(([i, m, last]) => { if (C(i)) Object.assign(C(i), { __careCycle: m, __careLast: A(last) }); });
    }
    // 2026-12-11 예시: 청구 도와드린 지 4일 된 보험 고객(소개 부탁 때) · 평소 7일마다 주문하다 15일째 조용한 거래처
    const wonAt = (() => { const w = t.win && t.stages.includes(t.win) ? t.win : t.stages[t.stages.length - 1], wi = t.stages.indexOf(w); return customers.map((c, i) => [c, i]).filter(([c]) => t.stages.indexOf(c.stage) >= wi).map(([, i]) => i); })();
    if (b === 'insurance' && wonAt.length && C(wonAt[wonAt.length - 1])) C(wonAt[wonAt.length - 1]).__claimAt = A(-4);
    if (t.type === 'route' && wonAt.length) {
      const i = wonAt.find(j => !activities.some(x => customers[j] && x.key === customers[j].key && x.body && x.body.order));
      if (i != null) [-29, -22, -15].forEach(d => act(i, 'visit', d, { tags: ['만남'], text: '', order: { items: '정기 주문' } }));
    }
    if (b === 'interior' && C(4)) C(4).__progress = { 0: A(-6), 1: A(-3) };
    if (b === 'presale') {
      if (C(4)) C(4).__presale = { sub: A(1), win: A(8), sign: A(20) };
      if (C(9)) C(9).__presale = { sign: A(3), mid: A(45) };
    }
    if (t.type === 'b2b') {
      const pr = (id, ago, title, man, lines, more) => Object.assign({ id, kind: 'quote', title, won: man * 10000, date: A(ago), until: A(ago + 30), lines, st: 'old', check: null, file: '', prev: null }, more);
      if (C(3)) C(3).__props = [pr('sp1', -20, '1년 이용 견적', 4200, ['기본 구성 전체 · 12개월', '설치 · 교육 포함']), pr('sp2', -9, '1년 이용 견적', 3900, ['교육 2회 → 1회로 줄임', '12개월 · 월 나눠 내기 가능'], { prev: 'sp1' }),
        pr('sp3', -2, '1년 이용 견적', 3750, ['12개월 · 한 번에 내면 4% 할인', '설치 무료 · 교육 1회', '계약 뒤 2주 안에 시작'], { prev: 'sp2', st: 'wait', check: A(5) })];
      if (C(2)) C(2).__props = [pr('sp4', -6, '업무 시간 줄이기 제안', 2800, ['담당자 반복 업무 하루 1시간 절감 예상', '첫 달 무료로 써 보고 결정', '기존 자료 옮기기 무상 지원'], { kind: 'prop', st: 'wait', check: A(1) })];
    }
    if (b === 'ad') { [4, 5].forEach(i => { if (C(i)) C(i).__reportDay = Number(A(2).slice(8)); }); }
    if (b === 'franchise' && C(4)) Object.assign(C(4), { openAt: A(12), __open: { 0: A(-50), 1: A(-30) } });
    if (b === 'pharma') {
      act(0, 'memo', -14, { pk: 1, text: '샘플 전달', sample: { item: '소염진통 패치', qty: 5, to: '원장님' } });
      act(1, 'memo', -7, { pk: 1, text: '샘플 전달', sample: { item: '위장약 정', qty: 3, to: '원장님' } });
      act(0, 'memo', -14, { pk: 1, text: '디테일링 · 소염진통 패치', detail: { product: '소염진통 패치', point: '1일 1회 · 기존 대비 피부 자극 적음', reaction: 'good' } });
      act(2, 'memo', -9, { pk: 1, text: '디테일링 · 위장약', detail: { product: '위장약 정', point: '식후 복용 · 다른 약과 같이 써도 됨', reaction: 'hold' } });
    }
    if (b === 'liquor') {
      if (C(0)) C(0).__promo = { name: '봄 신제품 1+1', until: A(2) };
      if (C(2)) C(2).__promo = { name: '생맥주 서버 지원', until: A(20) };
    }
  }

  const Packs = {
    CATS, DEFS, FEATURES, NEED, features, has, fits, recommended, available, catalog, normalize,
    COVER_DEFAULT, coverKinds, coverPeople, coverGrid, coverGaps, coverText,
    CLAIM_DOCS, claimText, EXPLAIN, EXPLAIN_SETS, explainList, explainState,
    DOC_SETS, docList, docState, docText,
    attendStats, attendRisk,
    testDriveText, SWAP, swapCopy, boughtAt, swapRadar, swapText, QUOTE_NOTE, quoteText,
    CARE_CYCLE, careNext, careDue, careLate, careLateText, CARE_LATE, CARE_RISK,
    refMoment, refDue, refText, REF_QUIET, orderGap, quietList, quietText,
    PROGRESS, progressState, progressText,
    dropText, sheetText, eok,
    PRESALE, presaleDates, presaleText, reportMonth, swapAsked,
    reportDue, adReportText, OPEN, openState,
    lastOrder, reorderText, whoBuys, soldoutText, cutLeft,
    sampleStock, sampleLog, detailLog, promoAlerts,
    seed,
    _d: { add, addMonths, diff, isYmd, md },
  };
  if (typeof module !== 'undefined') module.exports = Packs;
  else root.Packs = Packs;
})(typeof window !== 'undefined' ? window : globalThis);
