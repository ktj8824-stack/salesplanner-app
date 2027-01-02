/* =========================================
   세일즈플래너 — 고객 관리 계산 (화면 · 네트워크와 상관없는 순수 계산 → tests/care-test.cjs)
   시안 13개의 '머리':
     공통   온도 점수 · 오늘 연락할 사람 · 기억할 것 · 꺼낼 말 · 이번 주 효율
     개인형 계약 후 관리 일정 · 소개 지도 · 가족 다음 기회 · 출고 진행판
     순회형 A·B·C 등급 · 오늘 들를 순서 · 방문 비중 · 주문 글 → 주문서 · 미수금 나이 · 위험 신호
     기업형 미팅 한마디 → 예산 · 결정권자 · 경쟁 · 다음 단계 · 딜 멈춤 경고 · 이번 달 수주 · 주간 보고
   고객 카드에 따로 칸을 만들지 않고 fields 안의 '__' 로 시작하는 값에 저장 (서버 표 바꾸지 않음)
   ========================================= */
(function (root) {
  const DAY = 864e5;
  const toDay = s => { const [y, m, d] = String(s).split('-').map(Number); return Date.UTC(y, m - 1, d) / DAY; };
  const fromDay = n => new Date(n * DAY).toISOString().slice(0, 10);
  const add = (s, n) => fromDay(toDay(s) + n);
  const isYmd = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && fromDay(toDay(s)) === s;
  const diff = (a, b) => toDay(a) - toDay(b);              // a - b (일)
  const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
  const F = c => (c && c.fields) || {};
  const typeId = t => t.type || 'personal';
  const winOf = t => (t.win && t.stages.includes(t.win) ? t.win : t.stages[t.stages.length - 1]);
  const pct = c => parseInt(F(c).chance, 10) || 0;
  const amt = c => Number(F(c).amount) || 0;
  const plain = n => String(n || '').replace(/\s*님$/, '').replace(/\s*\(.*\)$/, '').trim();

  /** 이 고객의 활동 (최신 먼저) */
  const actsOf = (acts, c) => (acts || []).filter(a => a.customerId === c.id).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  // 통화 · 만난 뒤 누른 결과 (좋았어요 · 고민 중 · 거절) — 만나고 기록한 반응도 온도에 반영 (2026-12-05 실사용 점검)
  const lastCall = (acts, c) => actsOf(acts, c).find(a => (a.kind === 'call' && !(a.body && a.body.dial && !a.body.result)) || (a.kind === 'visit' && a.body && a.body.result));

  // ───────── 통화 (2026-12-30) ─────────
  // 통화 기록 body: { at 'HH:MM', minutes, result, text, dir 'in'(걸려 옴), dial 1(앱에서 걸었지만 결과를 안 남김) }
  /** 걸기만 하고 이야기는 못 한 전화 — 안 받음 · 결과 없이 1분도 안 돼 돌아옴 */
  const callTry = a => { const b = a.body || {}; return a.kind === 'call' && (b.result === 'noans' || (!!b.dial && !b.result && !(b.minutes >= 1))); };
  const talked = a => a.kind === 'call' && !callTry(a);
  const callAt = a => `${a.date} ${(a.body && a.body.at) || ''}`.trim();
  /** 한 고객의 통화 → { calls(최신 먼저), last { date, at }, days, miss(마지막 통화 뒤 안 받은 횟수), open(결과를 안 남긴 최근 전화) }
   *  last 는 고객 카드에 적어 둔 날(__call)도 봄 — 오래된 기록은 다 내려받지 않으므로 */
  function callInfo(c, acts, today) {
    const calls = (acts || []).filter(a => a.kind === 'call' && a.customerId === c.id && isYmd(a.date)).sort((a, b) => (callAt(a) < callAt(b) ? 1 : -1));
    const f = String(F(c).__call || ''), t = calls.find(talked), s = [t ? callAt(t) : '', isYmd(f.slice(0, 10)) ? f : ''].sort().pop();
    const last = s ? { date: s.slice(0, 10), at: s.slice(11) || null } : null;
    const top = calls[0], open = top && top.body && top.body.dial && !top.body.result && diff(today, top.date) <= 3 ? top : null;
    return { calls, last, days: last ? Math.max(0, diff(today, last.date)) : null, miss: calls.filter(a => a.body && a.body.result === 'noans' && callAt(a) > s).length, open };
  }
  /** 통화한 지 오래된 순서로 나누기 → { d30, d14, d7, recent, never } 각각 [{ c, i }] */
  function callGroups(list, acts, today) {
    const by = {}; for (const a of acts || []) if (a.kind === 'call') (by[a.customerId] = by[a.customerId] || []).push(a);
    const g = { d30: [], d14: [], d7: [], recent: [], never: [] };
    for (const c of list) { if (F(c).__lost) continue; const i = callInfo(c, by[c.id] || [], today); g[i.days == null ? 'never' : i.days >= 30 ? 'd30' : i.days >= 14 ? 'd14' : i.days >= 7 ? 'd7' : 'recent'].push({ c, i }); }
    for (const k of Object.keys(g)) g[k].sort((a, b) => (b.i.days || 0) - (a.i.days || 0));
    return g;
  }

  // ───────── 온도 ─────────
  /**
   * 온도 점수 0~100 — 최근 연락 · 통화 반응 · 단계 · 남은 날짜로 매김 (직접 고칠 필요 없음)
   * 돌려줌 { score, level: 'hot'|'warm'|'cool', label, cooling, idle }
   *   cooling: 진행 중인(첫 단계 · 성과 단계 이후가 아닌) 고객이 7일 넘게 연락이 끊김 → '식는 중'
   */
  function temp(t, c, acts, today) {
    const st = t.stages, i = Math.max(0, st.indexOf(c.stage)), wi = st.indexOf(winOf(t));
    const idle = isYmd(c.lastActivityAt) ? Math.max(0, diff(today, c.lastActivityAt)) : 90;
    const active = i > 0 && i < wi;                          // 상담~성과 전: 뜨거워질 수 있는 단계
    let s = active ? 45 + Math.round(25 * i / Math.max(1, wi)) : i >= wi ? 58 : 35;
    s -= idle <= 3 ? 0 : idle <= 7 ? 5 : idle <= 14 ? 15 : idle <= 30 ? 25 : idle <= 60 ? 35 : 45;
    const lc = lastCall(acts, c);
    if (lc && lc.body && diff(today, lc.date) <= 21) s += { good: 18, hold: 3, later: 0, noans: -4, no: -30 }[lc.body.result] || 0;
    if (c.nextContact && isYmd(c.nextContact.date) && diff(c.nextContact.date, today) >= 0 && diff(c.nextContact.date, today) <= 3) s += 6;   // 곧 만남 · 연락 약속
    const soon = Object.values(F(c)).some(v => isYmd(v) && diff(v, today) >= 0 && diff(v, today) <= 30);
    if (soon) s += 8;                                        // 만기 · 납품 · 결정일이 다가옴
    if (typeId(t) === 'b2b') s += Math.round((pct(c) - 30) / 5);
    s = clamp(Math.round(s), 0, 100);
    if (F(c).__lost) return { score: Math.min(s, 20), level: 'cool', label: '쉬는 중', cooling: false, idle };   // 안 하기로 한 고객은 '식는 중'으로 재촉하지 않음 (2026-12-30)
    const cooling = active && idle > 7 && !(lc && lc.body && lc.body.result === 'good' && diff(today, lc.date) <= 7);
    const level = s >= 70 && !cooling ? 'hot' : cooling || (s < 40 && idle > 30) ? 'cool' : 'warm';
    return { score: s, level, label: { hot: '뜨거움', warm: '따뜻함', cool: '식는 중' }[level], cooling, idle };
  }

  // ───────── 기억할 것 · 꺼낼 말 ─────────
  /** 고객이 한 말 (메모 · 통화 한마디). 보낸 메시지 · 할 일 · 자동 기록은 빼고 최근 n개 */
  function memos(c, acts, n) {
    const seen = new Set(), out = [];
    for (const a of actsOf(acts, c)) {
      const b = a.body || {};
      if (b.message || b.todo || b.pk || b.paid || b.payUndo) continue;   // 입금 기록은 '기억할 것'이 아님   // pk: 업종 서랍이 남긴 기록 (출석 · 샘플 · 사진 …)
      let txt = a.kind === 'memo' ? b.text : a.kind === 'call' ? b.text : b.meeting ? b.meeting.text : '';
      txt = String(txt || '').replace(/\s+/g, ' ').trim();
      if (!txt || txt === '메시지 보냄' || seen.has(txt)) continue;
      seen.add(txt); out.push({ date: a.date, text: txt.length > 60 ? txt.slice(0, 58) + '…' : txt });
      if (out.length >= (n || 3)) break;
    }
    return out;
  }

  /** 오늘 꺼낼 말 한 줄 — 기록에서 규칙으로 (짐작이라는 걸 화면에 밝힘) */
  function talk(t, c, acts, today) {
    const m = memos(c, acts, 3).map(x => x.text).join(' ');
    const f = F(c), out = [];
    if (/부담|비싸|비쌈|가격|예산/.test(m)) out.push('부담을 줄인 안을 2가지로 비교해서 보여 주기');
    if (/경쟁|다른 (데|업체|곳)|타사|비교/.test(m)) out.push('비교한 곳과 다른 점 한 가지를 분명하게');
    if (/상의|가족|남편|아내|배우자|부모/.test(m)) out.push('같이 결정할 분도 함께 볼 수 있는 자료 챙기기');
    const fam = (f.__family || []).find(x => !x.has);
    if (fam) out.push(`${fam.rel}${fam.name ? '(' + fam.name + ')' : ''} 쪽도 같이 점검 제안`);
    const soon = Object.entries(f).find(([k, v]) => !k.startsWith('__') && isYmd(v) && diff(v, today) >= 0 && diff(v, today) <= 60);
    if (soon) { const fl = (t.fields || []).find(x => x.key === soon[0]); out.push(`${fl ? fl.label : '날짜'}(${soon[1].slice(5).replace('-', '.')}) 미리 안내`); }
    if (!out.length && m) out.push(`지난번 이야기("${memos(c, acts, 1)[0].text.slice(0, 24)}")부터 다시 꺼내기`);
    return out.slice(0, 2);
  }

  // ───────── 계약 후 관리 (개인형) ─────────
  // base: 이 단계에 들어간 날부터 셈 (보험 청약 · 자동차 출고 · 그 밖에는 성과 단계)
  // 사용자가 바꾼 단계 이름 ↔ 원래 이름 (Templates 가 없으면 그대로)
  const stOf = (t, st) => (typeof Templates !== 'undefined' && Templates.st ? Templates.st(t, st) : st);
  const canonOf = (t, st) => (typeof Templates !== 'undefined' && Templates.toCanon ? Templates.toCanon(t.base || t.id, st) : st);
  const CARE = {
    insurance: { base: '청약', steps: [[7, '증권 잘 받았는지'], [30, '안부 + 보장 다시 설명'], [180, '병원 다녀오신 일 있는지 · 청구 도움 제안'], [365, '보장 점검 + 가족 보험']] },
    auto: { base: '출고', steps: [[3, '사용해 보니 불편한 점 없는지'], [30, '만족도 평가 전 마지막 확인'], [180, '첫 정기점검 안내'], [1095, '재구매 · 보험 갱신 시기']] },
    _: { base: null, steps: [[7, '사용 · 진행 잘 되는지'], [30, '1개월 안부'], [180, '6개월 점검 연락'], [365, '1년 안부 · 다시 필요한 것']] },
  };
  /** 관리 일정: [{ days, label, date, state: 'done'|'due'|'later' }]. 관리 단계 전이면 [] */
  function careSteps(t, c, acts, today) {
    if (typeId(t) !== 'personal') return [];
    const plan = CARE[t.base || t.id] || CARE._;
    const pb = plan.base && stOf(t, plan.base);   // 사용자가 단계 이름을 바꿨어도 같은 단계
    const base = pb && t.stages.includes(pb) ? pb : winOf(t);
    if (t.stages.indexOf(c.stage) < t.stages.indexOf(base)) return [];
    const cb = canonOf(t, base), ca = F(c).__care;   // 들어간 날은 원래 단계 이름으로 적어 둠 (예전 기록은 화면 이름일 수 있어 둘 다 봄)
    const start = (ca && (ca[cb] || ca[base])) || (c.stage === base ? c.stageAt : null) || F(c).__winAt;
    if (!isYmd(start)) return [];
    const touched = actsOf(acts, c).filter(a => a.by === 'user' || (a.body && a.body.message));
    return plan.steps.map(([days, label]) => {
      const date = add(start, days);
      const done = touched.some(a => diff(a.date, date) >= -5 && diff(a.date, date) <= 20);
      return { days, label, date, state: done ? 'done' : diff(date, today) <= 0 ? 'due' : 'later' };
    }).filter(s => !(s.state === 'due' && diff(today, s.date) > 30));   // 한 달 넘게 지난 건 접음
  }

  /** 가족 중 아직 가입(구매) 안 한 사람 → 다음 기회 */
  const familyChances = c => (F(c).__family || []).filter(x => !x.has);

  // ───────── 소개 지도 ─────────
  /** 소개해 준 분 → 소개받은 고객들. 소개해 준 분이 고객 목록에 있으면 그 고객과 연결 */
  function referrals(t, list) {
    const win = winOf(t), wi = t.stages.indexOf(win), map = new Map();
    for (const c of list) {
      const r = plain(F(c).referrer); if (!r) continue;
      if (!map.has(r)) map.set(r, { name: r, customer: list.find(x => plain(x.name) === r) || null, kids: [], wins: 0 });
      const g = map.get(r); g.kids.push(c);
      if (t.stages.indexOf(c.stage) >= wi) g.wins++;
    }
    return [...map.values()].sort((a, b) => b.kids.length - a.kids.length || b.wins - a.wins);
  }
  /** 소개로 온 고객 계약률 vs 그 밖 (둘 다 3명 이상일 때만 비교) */
  function referralLift(t, list) {
    const wi = t.stages.indexOf(winOf(t)), won = c => t.stages.indexOf(c.stage) >= wi;
    const r = list.filter(c => plain(F(c).referrer)), o = list.filter(c => !plain(F(c).referrer));
    if (r.length < 3 || o.length < 3) return null;
    const a = r.filter(won).length / r.length, b = o.filter(won).length / o.length;
    return { ref: Math.round(a * 100), other: Math.round(b * 100), times: b ? Math.round(a / b * 10) / 10 : null };
  }

  // ───────── 출고 진행판 (자동차) ─────────
  const SHIP = ['계약 · 계약금 입금', '서류 받기', '배정 · 출고일 확정', '옵션 작업 (썬팅 · 블랙박스 등)', '출고 전 검수', '인도 · 사용법 설명'];
  /** { steps: [{ label, date|null, state }], at: 지금 단계 번호 } */
  function ship(c) {
    const s = F(c).__ship || {};
    let at = SHIP.findIndex((_, i) => !s[i]); if (at < 0) at = SHIP.length;
    return { at, steps: SHIP.map((label, i) => ({ label, date: s[i] || null, state: s[i] ? 'done' : i === at ? 'now' : 'later' })) };
  }
  function shipText(c, rep, today) {
    const sh = ship(c), f = F(c), car = f.model ? ` ${f.model}` : '';
    const name = plain(c.name);
    const del = isYmd(f.delivery) ? `${Number(f.delivery.slice(5, 7))}월 ${Number(f.delivery.slice(8))}일 출고 예정이에요` : '출고일이 잡히는 대로 바로 알려 드릴게요';
    const now = sh.at < SHIP.length ? SHIP[sh.at].replace(/ \(.*\)$/, '') : '인도';
    return `${name}님, 안녕하세요. ${rep || ''}입니다.`.replace(' 입니다', '입니다') + `\n주문하신${car} 지금 '${now}' 단계예요. ${del}.\n궁금하신 점 편하게 물어보세요.`;
  }

  // ───────── 거래처 순회: 등급 · 오늘 순서 · 방문 비중 ─────────
  const grade = c => (['A', 'B', 'C'].includes(F(c).__grade) ? F(c).__grade : 'B');
  const isVisit = a => a.kind === 'visit' || a.kind === 'checkin';
  const lastVisit = (acts, c) => { const v = actsOf(acts, c).find(isVisit); return v ? v.date : null; };
  /** 이번 달 방문 비중 { A, B, C (퍼센트), n, warn: [A급인데 3주째 못 간 곳] } */
  function visitMix(list, acts, today) {
    const m = today.slice(0, 7), cnt = { A: 0, B: 0, C: 0 };
    for (const a of acts || []) if (isVisit(a) && String(a.date).startsWith(m)) { const c = list.find(x => x.id === a.customerId); if (c) cnt[grade(c)]++; }
    const n = cnt.A + cnt.B + cnt.C, p = k => (n ? Math.round(cnt[k] * 100 / n) : 0);
    const warn = list.filter(c => grade(c) === 'A').map(c => ({ c, last: lastVisit(acts, c) || c.lastActivityAt }))
      .filter(x => !x.last || diff(today, x.last) >= 21).map(x => ({ c: x.c, days: x.last ? diff(today, x.last) : null }));
    return { A: p('A'), B: p('B'), C: p('C'), n, warn, cBias: n >= 5 && p('C') > p('A') };
  }
  const CYCLE = { '매주': 7, '2주': 14, '3주': 21, '한 달': 30, '두 달': 60 };
  /** 오늘 들를 곳: 주기가 됐거나 지난 곳 + 3주째 못 간 A급. A → B → C, 같은 등급은 오래 밀린 순 */
  function routeToday(t, list, acts, today) {
    const out = [];
    for (const c of list) {
      if (F(c).__lost) continue;
      const g = grade(c), last = lastVisit(acts, c) || c.lastActivityAt, n = CYCLE[F(c).cycle];
      const re = again(acts, c);
      if (re) {   // 못 만난 곳: 정한 날까지는 빼고, 그날부터는 맨 앞 묶음에 (2026-12-25)
        if (re > today) continue;
        const u = Number(F(c).unpaid);
        out.push({ c, grade: g, late: diff(today, re), why: ['지난번 못 만남 · 다시 가기', ...(u > 0 ? [`미수 ${Math.round(u * 10) / 10}만`] : [])], phone: false, again: true });
        continue;
      }
      const late = isYmd(last) ? diff(today, last) - (n || 999) : null;
      const aLong = g === 'A' && (!isYmd(last) || diff(today, last) >= 21);
      if (!((n && late != null && late >= 0) || aLong)) continue;
      const why = [];
      if (aLong && isYmd(last)) why.push(`${Math.floor(diff(today, last) / 7)}주째 못 감`);
      else if (n) why.push(`주기 ${F(c).cycle}${late > 0 ? ` · ${late}일 지남` : ''}`);
      if (Number(F(c).unpaid) > 0) why.push(`미수 ${Math.round(Number(F(c).unpaid) * 10) / 10}만`);
      out.push({ c, grade: g, late: late || 0, why, phone: g === 'C' });
    }
    return out.sort((a, b) => a.grade.localeCompare(b.grade) || (b.again ? 1 : 0) - (a.again ? 1 : 0) || b.late - a.late);
  }
  /** 못 만나서 다시 가기로 한 날 (그 뒤에 다녀왔으면 null) — fields.__again = { from: 못 만난 날, to: 다시 갈 날 } */
  function again(acts, c) {
    const a = F(c).__again; if (!a || !isYmd(a.to) || !isYmd(a.from)) return null;
    const last = lastVisit(acts, c);
    return last && last > a.from ? null : a.to;
  }
  /** 다시 갈 날 고르기: 내일 · 이번 주 금요일 · 다음 주 월요일 (주말이 '내일'이면 월요일부터) */
  function againDays(today) {
    const w = new Date(today + 'T00:00:00Z').getUTCDay(), mon = add(today, ((8 - w) % 7) || 7), out = [];
    if (w <= 4) out.push(['내일', add(today, 1)]);
    if (w <= 3) out.push([w === 0 ? '금요일' : '이번 주 금요일', add(today, 5 - w)]);
    if (w === 5) out.push(['내일 (토)', add(today, 1)]);
    if (!out.some(x => x[1] === mon)) out.push(['다음 주 월요일', mon]);
    return out;
  }
  const VISIT_TAGS = ['만남', '못 만남', '경쟁사 왔다 감', '불만 있음', '신제품 관심', '재고 많음'];

  // ───────── 주문 글 → 주문서 ─────────
  const KNUM = { 한: 1, 하나: 1, 두: 2, 둘: 2, 세: 3, 셋: 3, 석: 3, 네: 4, 넷: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10, 반: 0.5 };
  const UNITS = { '박스': '박스', '상자': '박스', 'box': '박스', '단': '단', '키로': 'kg', '킬로': 'kg', 'kg': 'kg', 'k': 'kg', '키로그램': 'kg', '개': '개', '병': '병', '짝': '짝', '판': '판', '봉': '봉', '봉지': '봉', '포': '포', '통': '통', '캔': '캔', '묶음': '묶음', '팩': '팩', '마리': '마리', '근': '근', '말': '말', '포대': '포대', '케이스': '케이스', '리터': 'L', 'l': 'L', '줄': '줄', '모': '모', '판넬': '판', '망': '망', '자루': '자루', '포기': '포기', '세트': '세트', '롤': '롤', '드럼': '드럼', '장': '장' };
  const UNIT_RE = Object.keys(UNITS).sort((a, b) => b.length - a.length).join('|');
  // 포장 크기 — '양파 20kg 2박스' · '식용유 (18L) 2통' · '계란 30구 5판'의 20kg · 18L · 30구는 수량이 아니라 품목 이름의 일부 (2027-01-01 점검)
  const QTY = `(?:\\d+(?:\\.\\d+)?|${Object.keys(KNUM).join('|')})`;
  const SIZE = '(\\d+(?:\\.\\d+)?)\\s*(kg|키로그램|키로|킬로|g|그램|ml|미리|l|리터|구|입|개입|매|호|인치|cm)';
  const SIZE_RE = new RegExp(`\\(\\s*${SIZE}\\s*\\)|${SIZE}(?:\\s*(?:짜리|들이))?(?=\\s*(?:으로|로)?\\s*(?:${QTY}\\s*(?:${UNIT_RE})(?![a-z])|\\d{1,3}(?:\\s|,|$)))`, 'gi');
  const sizeOf = (n, u) => n + ({ 키로그램: 'kg', 키로: 'kg', 킬로: 'kg', 그램: 'g', 미리: 'ml', 리터: 'L', l: 'L' }[u.toLowerCase()] || u.toLowerCase());
  const ITEM_RE = new RegExp(`([가-힣A-Za-z][가-힣A-Za-z()·\\s\uE000-\uE0FF]{0,16}?)\\s*(\\d+(?:\\.\\d+)?|${Object.keys(KNUM).join('|')})\\s*(${UNIT_RE})(?=$|[^가-힣]|랑|이랑|하고|와|과|요|에|씩|만|이요|주|정도|그리고)`, 'gi');
  const STOP = /^(그리고|하고|이랑|랑|또|와|과|내일|모레|오늘|저번처럼|지난번처럼|주세요|주세여|보내|좀|요|추가|추가로|빼고|말고|사장님|안녕하세요|네|넵)(?=\s|$)\s*/;   // 뒤를 띄운 말만 — '과자 · 요구르트 · 와인'의 첫 글자를 자르지 않게
  /** 배송 날짜 · 시각 말 — 품목 이름에 붙지 않게 미리 뺌 ('월요일에 양파' · '아침에 삼겹살' · '5일까지 쌀') (2027-01-02 점검) */
  const WHEN_TAIL = '(?:까지|에는|에|날|쯤|중에|일찍)?(?=[\\s,.]|$)';
  const WHEN_RE = new RegExp(`(?:(?:다다음|다음|이번|담)\\s*주\\s*)?[일월화수목금토]요일${WHEN_TAIL}|(?:다다음|다음|이번|담)\\s*주${WHEN_TAIL}|(?:(?:\\d{1,2}\\s*월|다음\\s*달|이번\\s*달)\\s*)?\\d{1,2}\\s*일${WHEN_TAIL}|\\d{1,2}\\s*\\/\\s*\\d{1,2}${WHEN_TAIL}|(?:오늘|내일모레|내일|모레|글피)${WHEN_TAIL}|(?:오전|오후|아침|점심|저녁|새벽)${WHEN_TAIL}|\\d{1,2}\\s*시(?:\\s*반|\\s*\\d{1,2}\\s*분)?${WHEN_TAIL}`, 'g');
  const MINUS = /^\s*(?:은|는)?\s*(?:빼|취소|말고|제외|안\s?주|필요\s?없)[^\s,]*/;
  const BARE_RE = /([가-힣A-Za-z][가-힣A-Za-z()·\s\uE000-\uE0FF]{0,16}?)\s*(\d{1,3}|하나|둘|셋|넷)(?=\s*(?:이요|요|주세요|씩|랑|하고)?(?:\s|$|[.!~]|,(?!\d)))/g;
  const NOT_ITEM = /(합계|총|번호|전화|현관|비번|비밀번호|동|호|층|번|금액|외상|계좌|페이지)$/;
  /** "내일 양파 2박스랑 대파 한단 삼겹 10키로 주세여 저번처럼 오전에요" → { items, date, time } */
  function parseOrder(text, today, unitOf) {
    const sizes = [];
    const src = String(text || '').replace(/\r/g, ' ').slice(0, 500).replace(SIZE_RE, (_, a, b, c, d) => { if (sizes.length > 200) return ' '; sizes.push(sizeOf(a || c, b || d)); return String.fromCharCode(0xE000 + sizes.length - 1) + ' '; }).replace(/\s+(?=[\uE000-\uE0FF])/g, '');
    const full = s => s.replace(/[\uE000-\uE0FF]/g, ch => ` (${sizes[ch.charCodeAt(0) - 0xE000]})`).trim();
    const nameOf = s => {
      let name = s.replace(/(이랑|랑|하고|그리고|,|및|와|과)\s*$/, '').trim();
      for (let k = 0; k < 3; k++) name = name.replace(STOP, '').trim();
      return name.split(/\s+/).slice(-2).join(' ').replace(/(이랑|랑|하고)$/, '').replace(/([가-힣]{2})(은|는|을|를)$/, '$1').trim();
    };
    const items = [], spans = [];
    let m; ITEM_RE.lastIndex = 0;
    const body = src.replace(/\d[\d,]*\s*원(?=[\s,.]|$)/g, ' , ').replace(WHEN_RE, ' , ');
    while ((m = ITEM_RE.exec(body))) {
      const minus = body.slice(ITEM_RE.lastIndex).match(MINUS);
      if (minus) ITEM_RE.lastIndex += minus[0].length;   // '양파 1박스 빼고' → 주문이 아님
      spans.push([m.index, ITEM_RE.lastIndex]);
      const name = nameOf(m[1]); if (minus || !name) continue;
      const q = /^\d/.test(m[2]) ? Number(m[2]) : KNUM[m[2]];
      items.push({ name: full(name), qty: q, unit: UNITS[m[3].toLowerCase()] || m[3], at: m.index });
    }
    // 단위 없이 '양파2 대파 3 무 하나' (2027-01-02): 위에서 읽은 자리를 지우고 남은 글에서. 단위는 이 거래처가 늘 시키던 것으로, 모르면 화면에서 고르게
    let rest = body; spans.forEach(([a, b]) => { rest = rest.slice(0, a) + ' , '.padEnd(b - a, ' ').slice(0, b - a) + rest.slice(b); });
    for (const b of rest.matchAll(BARE_RE)) {
      if (MINUS.test(rest.slice(b.index + b[0].length))) continue;
      const name = nameOf(b[1]); if (!name || NOT_ITEM.test(name)) continue;
      const q = /^\d/.test(b[2]) ? Number(b[2]) : KNUM[b[2]], known = unitOf ? unitOf(full(name)) : null;
      if (q > 0) items.push({ name: full(name), qty: q, unit: known || '박스', guess: known ? 'past' : 'ask', at: b.index });
    }
    items.sort((a, b) => a.at - b.at); items.forEach(x => { delete x.at; });
    let date = null, dateText = '';
    if (/모레/.test(src)) { date = add(today, 2); dateText = '모레'; }
    else if (/내일/.test(src)) { date = add(today, 1); dateText = '내일'; }
    else if (/오늘/.test(src)) { date = today; dateText = '오늘'; }
    else if (root.NoteParse) { const p = root.NoteParse.parse(src, today); if (p && p.date) { date = p.date; dateText = p.dateText; } }
    const time = /오전|아침/.test(src) ? '오전' : /오후|저녁/.test(src) ? '오후' : '';
    const same = /저번처럼|지난번처럼|늘 하던|평소처럼/.test(src);
    return { items, date, dateText, time, same };
  }
  /** 이름에 적힌 포장 크기 ('양파 (20kg)' → '20kg'), 없으면 '' */
  const packOf = s => { const m = String(s || '').match(new RegExp(SIZE, 'i')); return m ? sizeOf(m[1], m[2]) : ''; };
  /** 단가표에서 이 품목 찾기 → { key, many: 크기가 달라 어느 것인지 모르는 것들 } */
  function pickPrice(keys, name) {
    const n = normItem(name), size = packOf(name);
    let c = keys.filter(k => normItem(k) === n); if (!c.length) c = keys.filter(k => normItem(k).startsWith(n) || n.startsWith(normItem(k)));
    const flat = s => String(s).replace(/\s+/g, '').toLowerCase(), same = c.find(k => flat(k) === flat(name));
    if (same) return { key: same };
    if (size) { const s = c.filter(k => packOf(k) === size); return { key: s.length === 1 ? s[0] : c.length === 1 && !packOf(c[0]) ? c[0] : undefined }; }
    return c.length > 1 ? { many: c } : { key: c[0] };
  }
  const normItem = s => String(s || '').replace(/\s+/g, '').replace(/\(.*\)/, '');
  /** 단가표(원) · 지난 주문으로 금액 · 확인할 점 */
  function priceOrder(items, prices, history) {
    const P = prices || {};
    const rows = items.map(it => {
      const { key, many } = pickPrice(Object.keys(P), it.name);
      let unit = key ? Number(P[key]) : null;
      // 단가가 '20kg 한 포장' 값인데 kg 으로 주문하면 포장 수로 나눠 셈 (딱 안 떨어지면 금액은 비워 둠)
      const pack = key && it.unit === 'kg' && (key.match(/(\d+(?:\.\d+)?)\s*(?:kg|키로)/i) || [])[1];
      if (pack && !packOf(it.name)) unit = Number.isInteger(it.qty / pack) ? unit / pack : null;
      const past = (history || []).flatMap(o => (o.items || []).filter(x => normItem(x.name) === normItem(it.name) && x.unit === it.unit && (!packOf(x.name) || !packOf(it.name) || packOf(x.name) === packOf(it.name))).map(x => x.qty)).slice(0, 4);
      const avg = past.length ? past.reduce((a, b) => a + b, 0) / past.length : null;
      const odd = avg && (it.qty >= avg * 1.8 || it.qty <= avg / 2.5) ? { avg: Math.round(avg * 10) / 10, n: past.length } : null;
      return Object.assign({}, it, { label: key || it.name, unitPrice: unit, total: unit != null ? Math.round(unit * it.qty) : null, odd, many, noPrice: !key && !many });
    });
    const known = rows.filter(r => r.total != null);
    return { rows, total: known.reduce((a, r) => a + r.total, 0), missing: rows.length - known.length };
  }
  const won = n => Number(n || 0).toLocaleString('ko-KR');
  /** 12월 15일 (화) */
  const dayLabel = d => (isYmd(d) ? `${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일 (${'일월화수목금토'[new Date(d + 'T00:00:00Z').getUTCDay()]})` : '');
  function orderConfirm(name, o, priced) {
    // '내일'만 쓰면 문자를 늦게 본 사장님이 헷갈림 → 날짜 · 요일을 같이 (2026-12-22)
    const near = /^(오늘|내일|모레)$/.test(o.dateText || '') ? o.dateText + ' ' : '';
    const when = [o.date ? near + dayLabel(o.date) : o.dateText, o.time].filter(Boolean).join(' ');
    const list = priced.rows.map(r => `${r.label} ${r.qty}${r.unit}${r.odd ? `(평소 ${r.odd.avg}${r.unit}인데 맞으실까요?)` : ''}`).join(' · ');
    return `${plain(name).replace(/\s*(사장님|원장님)$/, '')} 사장님, ${when ? when + ' ' : ''}${list}${priced.total ? ` 합계 ${won(priced.total)}원` : ''} 보내 드릴게요.`.replace('사장님 사장님', '사장님');
  }

  // ───────── 미수금 ─────────
  /** 열린 외상 목록 [{ d, a(만 원) }] — 없으면 미수금 칸 하나를 마지막 거래일 기준 한 건으로 봄 */
  function arOpen(c) {
    const ar = Array.isArray(F(c).__ar) ? F(c).__ar.filter(x => x && isYmd(x.d) && Number(x.a) > 0) : [];
    if (ar.length) return ar;
    const u = Number(F(c).unpaid) || 0;
    return u > 0 ? [{ d: F(c).__arSince || c.stageAt || c.lastActivityAt, a: u }] : [];
  }
  // 저장은 만 원 단위 그대로 두고 소수 넷째 자리(= 1원)까지 (2026-12-24: 예전엔 천 원 단위로 반올림해 장부와 어긋났음)
  const r4 = n => Math.round(Number(n || 0) * 10000) / 10000;
  const sum = l => r4(l.reduce((n, x) => n + Number(x.a || 0), 0));
  /** 만 원 → 원 (25.05 → 250500) · 글자 '250,500원' */
  const toWon = m => Math.round(Number(m || 0) * 10000);
  const wonText = m => won(toWon(m)) + '원';
  /** 외상 더하기 → 새 fields */
  function arAdd(fields, date, amount) {
    const f = Object.assign({}, fields), ar = arOpen({ fields: f, stageAt: date, lastActivityAt: date });
    ar.push({ d: date, a: r4(amount) });
    f.__ar = ar; f.unpaid = sum(ar); return f;
  }
  /** 입금 → 오래된 외상부터 지움. took(배열)을 주면 어느 날 외상에서 얼마를 지웠는지 담아 줌 (되돌리기용) */
  function arPay(fields, amount, c, took) {
    const f = Object.assign({}, fields);
    let left = r4(amount);
    const ar = arOpen(Object.assign({}, c, { fields: f })).map(x => Object.assign({}, x)).sort((a, b) => (a.d < b.d ? -1 : 1));
    for (const x of ar) { const take = Math.min(x.a, left); x.a = r4(x.a - take); left = r4(left - take); if (took && take > 0) took.push({ d: x.d, a: r4(take) }); if (left <= 0) break; }
    f.__ar = ar.filter(x => x.a > 0); f.unpaid = sum(f.__ar);
    if (!f.unpaid) { delete f.unpaid; f.__ar = []; }
    return f;
  }
  /** 입금 되돌리기 → 지웠던 외상을 원래 날짜로 다시 넣음 */
  function arUndo(fields, took, c, today) {
    const f = Object.assign({}, fields), ar = arOpen(Object.assign({}, c, { fields: f })).map(x => Object.assign({}, x));
    for (const t of took || []) {
      if (!(Number(t.a) > 0)) continue;
      const d = isYmd(t.d) ? t.d : today, same = ar.find(x => x.d === d);
      if (same) same.a = r4(same.a + Number(t.a)); else ar.push({ d, a: r4(t.a) });
    }
    f.__ar = ar.sort((a, b) => (a.d < b.d ? -1 : 1)); f.unpaid = sum(ar); return f;
  }
  /** 고객 칸에서 미수금을 직접 고쳤을 때: 줄면 오래된 것부터 지우고, 늘면 오늘 외상으로 더함 */
  function arSet(fields, amount, c, today) {
    const now = sum(arOpen(Object.assign({}, c, { fields }))), to = Math.max(0, r4(amount));
    return to < now ? arPay(fields, r4(now - to), c) : to > now ? arAdd(fields, today, r4(to - now)) : Object.assign({}, fields);
  }
  /** 되돌릴 수 있는 최근 입금 (30일 안 · 이미 취소한 것 빼고) */
  function payments(acts, today, id) {
    const undone = new Set(acts.map(a => a.body && a.body.payUndo).filter(Boolean));
    return acts.filter(a => a.body && a.body.paid && Array.isArray(a.body.took) && a.body.took.length && !undone.has(a.id) && (!id || a.customerId === id) && diff(today, a.date) <= 30)
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  }
  /** 받을 돈 나이별 { total, b30, b60, over, n, list:[{c, total, oldest, days, risk}] } */
  function receivables(list, acts, today) {
    const out = { total: 0, b30: 0, b60: 0, over: 0, n: 0, list: [] };
    for (const c of list) {
      const ar = arOpen(c); if (!ar.length) continue;
      let t = 0, oldest = null;
      for (const x of ar) {
        const d = isYmd(x.d) ? diff(today, x.d) : 0; t += x.a;
        if (d <= 30) out.b30 += x.a; else if (d <= 60) out.b60 += x.a; else out.over += x.a;
        if (!oldest || x.d < oldest) oldest = x.d;
      }
      const days = isYmd(oldest) ? diff(today, oldest) : 0;
      out.list.push({ c, total: r4(t), oldest, days, risk: risk(c, acts, today, days) });
      out.total += t; out.n++;
    }
    ['total', 'b30', 'b60', 'over'].forEach(k => { out[k] = r4(out[k]); });
    out.list.sort((a, b) => b.risk.length - a.risk.length || b.days - a.days);
    return out;
  }
  /** 위험 신호 (폐업 전 흔한 모습) */
  function risk(c, acts, today, days) {
    const r = [], orders = actsOf(acts, c).filter(a => a.kind === 'visit' && a.body && a.body.order);
    const amtIn = (from, to) => orders.filter(o => diff(today, o.date) >= from && diff(today, o.date) < to).reduce((n, o) => n + (Number(o.body.order.amount) || 0) + (o.body.order.total ? o.body.order.total / 10000 : 0), 0);
    const now = amtIn(0, 21), before = amtIn(21, 42);
    if (before > 0 && now <= before / 2) r.push(`주문이 3주째 ${now ? '절반 아래로' : '없어'} 줄었어요`);
    if (days > 60) r.push(`미수 ${days}일째`);
    const miss = Number(F(c).__miss) || 0; if (miss >= 2) r.push(`결제 약속 ${miss}번 미뤄짐`);
    return r;
  }
  /** 밀린 기간에 맞춘 입금 요청 글 (첫 안내 → 정중한 재요청 → 결제일 약속) */
  function arMessage(c, total, days) {
    const n = plain(c.name).replace(/\s*(사장님|원장님)$/, ''), w = won(Math.round(total * 10000));
    if (days <= 30) return `${n} 사장님, 늘 감사합니다. 거래명세 정리해서 보내 드려요. 합계 ${w}원이고 편하실 때 확인 부탁드릴게요.`;
    if (days <= 60) return `${n} 사장님, 안녕하세요. 지난달 거래분 ${w}원이 아직 확인이 안 돼서 연락드려요. 혹시 빠진 게 있으면 말씀 주세요. 감사합니다.`;
    return `${n} 사장님, 바쁘신데 연락드려 죄송해요. 거래분 ${w}원 정리가 필요해서요. 편하신 결제일을 알려 주시면 그날 맞춰 확인할게요.`;
  }

  // ───────── 기업 수주: 미팅 한마디 → 딜 정보 ─────────
  const TITLES = '회장|부회장|사장|부사장|대표|전무|상무|이사|본부장|센터장|실장|원장|부장|차장|과장|팀장|대리|주임|매니저|담당|소장';
  const BOSS = /회장|사장|대표|전무|상무|이사|본부장|원장/;
  /** "박 상무가 예산은 3천 안쪽이면 된다고, 경쟁사 견적도 받아 놨대. 다음 주 목요일까지 수정 제안서 달라고" */
  function parseMeeting(text, today) {
    const s = String(text || '').replace(/\s+/g, ' ').slice(0, 800), out = { people: [], budget: null, competitor: null, next: null, concerns: [] };
    let m;
    const pr = new RegExp(`([가-힣]{1,3})\\s?(${TITLES})(?:님)?`, 'g');
    while ((m = pr.exec(s))) {
      const name = `${m[1].length > 1 && !/^(우리|그|저|이번|다음|담당)$/.test(m[1]) ? m[1].slice(0, 1) : m[1]} ${m[2]}`;
      if (/^(우리|그|저|이번|다음|담당|저희)/.test(m[1])) continue;
      const near = s.slice(Math.max(0, m.index - 10), m.index + 40);
      const role = BOSS.test(m[2]) || /결정|최종|사인|예산/.test(near) ? '결정권자' : /구매|가격|단가/.test(near) ? '구매' : '실무';
      if (!out.people.some(p => p.name === name)) out.people.push({ name, role });
    }
    if ((m = s.match(/(\d+(?:\.\d+)?)\s*(억|천만|천|백만|만)\s*원?\s*(안쪽|이하|이내|까지|아래|정도|선|내외)?/))) {
      const n = Number(m[1]), mul = { 억: 10000, 천만: 1000, 천: 1000, 백만: 100, 만: 1 }[m[2]];
      out.budget = { max: Math.round(n * mul), text: `${m[0].replace(/\s+/g, ' ').trim()}`, upTo: /안쪽|이하|이내|까지|아래/.test(m[3] || '') };
      out.concerns.push('예산');
    }
    if (/경쟁|타사|다른 (업체|회사|곳|데)|비교 견적|견적.*(받아|비교)/.test(s)) { out.competitor = /견적/.test(s) ? '경쟁사 견적 받음' : '경쟁사 있음'; out.concerns.push('경쟁사'); }
    if (/일정|기간|급하|빨리|납기/.test(s)) out.concerns.push('일정');
    if (root.NoteParse) {
      const p = root.NoteParse.parse(s, today);
      if (p && p.date) out.next = { date: p.date, task: (p.dateSentence || '').replace(/^.*?(까지|에)\s*/, '').replace(/(달라고|달래|해 ?달라|주기로|보내기로).*$/, '').trim().replace(/보내$/, '보내기').slice(0, 30) || '다음 단계', when: p.dateText };
      out.mood = p && p.mood; out.todos = (p && p.todos) || [];
    }
    out.step = /계약서|발주|도장|사인/.test(s) ? 'close' : /수정 제안|가격|할인|조건|단가|네고/.test(s) ? 'negotiate' : /제안서|견적서|데모|시연/.test(s) ? 'propose' : null;
    return out;
  }
  /** 미팅 정리를 딜에 반영할 계획: [{ k, label, ... }] (화면에서 맞는지만 보고 저장) */
  function meetingPlan(t, c, p) {
    const items = [];
    if (p.budget) items.push({ k: 'budget', label: `예산 ${p.budget.max.toLocaleString('ko-KR')}만 원${p.budget.upTo ? ' 이하' : ''}`, value: p.budget.max });
    const known = (F(c).__people || []).map(x => x.name);
    for (const pp of p.people) items.push({ k: 'person', label: `${pp.role} · ${pp.name}${known.includes(pp.name) ? '' : ' (새로 추가)'}`, person: pp });
    if (p.competitor) items.push({ k: 'competitor', label: `경쟁 · ${p.competitor}`, value: p.competitor });
    if (p.next) items.push({ k: 'next', label: `다음 단계 · ${p.next.task} · ${p.next.date.slice(5).replace('-', '.')}까지`, date: p.next.date, task: p.next.task });
    const want = { propose: ['제안', '견적'], negotiate: ['협상'], close: ['계약', '수주'] }[p.step] || [];
    const to = t.stages.find(s => want.some(w => canonOf(t, s).includes(w) || s.includes(w)));   // 원래 단계 이름으로 찾음 (이름 바꿨어도)
    const ci = t.stages.indexOf(c.stage), ti = t.stages.indexOf(to);
    const ch = pct(c), up = p.step && ti > ci ? Math.min(90, ch + 10) : ch;
    if (to && ti > ci) items.push({ k: 'stage', label: `단계 ${c.stage} → ${to} · 가능성 ${ch}→${up}%`, to, chance: up });
    return items;
  }
  /** 딜 멈춤 경고 */
  function dealWarn(t, c, acts, today) {
    // 2026-12-08 점검: 이미 수주한 고객에게 '딜이 멈출 수 있어요 · 결정권자 몰라요' → 수주 단계부터는 딜 경고 없음
    const wi = t.stages.indexOf(winOf(t));
    if (F(c).__lost || (wi >= 0 && t.stages.indexOf(c.stage) >= wi)) return [];
    const w = [], people = F(c).__people || [];
    const boss = people.find(p => p.role === '결정권자');
    if (boss && !boss.met) w.push({ k: 'boss', text: `결정권자 ${boss.name}와 아직 직접 만난 적이 없어요. 실무자만 만난 딜은 끝에서 자주 엎어져요.`, act: `실무자에게 ${boss.name} 미팅 부탁하기` });
    else if (!boss && t.stages.indexOf(c.stage) >= 2) w.push({ k: 'noboss', text: '결정권자가 누구인지 아직 몰라요.', act: '누가 최종 결정하는지 물어보기' });
    const idle = isYmd(c.lastActivityAt) ? diff(today, c.lastActivityAt) : 0;
    if (idle >= 14) w.push({ k: 'idle', text: `${Math.floor(idle / 7)}주째 움직임이 없어요.`, act: '정리할지, 다시 살릴지 정하기' });
    const cb = F(c).closeBy;
    if (isYmd(cb) && diff(today, cb) > 0 && c.stage !== winOf(t)) w.push({ k: 'late', text: `결정 예정일(${cb.slice(5).replace('-', '.')})이 지났어요.`, act: '결정 일정 다시 잡기' });
    return w;
  }
  /** 이번 달 수주 판: 예상(가능성 반영) · 목표 · 이번 주 밀어야 할 딜 3개 */
  function pipeline(t, list, acts, today, target) {
    const win = winOf(t), open = list.filter(c => c.stage !== win && c.stage !== '실주' && !F(c).__lost);
    const m = today.slice(0, 7);
    const wonThis = list.filter(c => c.stage === win && String(c.stageAt || '').startsWith(m)).reduce((n, c) => n + amt(c), 0);
    const exp = Math.round(wonThis + open.filter(c => !isYmd(F(c).closeBy) || diff(F(c).closeBy, today) <= 45).reduce((n, c) => n + amt(c) * pct(c) / 100, 0));
    const push = open.map(c => {
      const w = dealWarn(t, c, acts, today), cb = F(c).closeBy;
      const why = w[0] ? w[0].act : isYmd(cb) && diff(cb, today) <= 14 ? `결정 ${cb.slice(5).replace('-', '.')} · 계약서 초안 보내기` : '다음 미팅 잡기';
      return { c, amount: amt(c), chance: pct(c), why, score: amt(c) * pct(c) / 100 + (w.length ? 0 : 50) };
    }).sort((a, b) => b.score - a.score).slice(0, 3);
    return { expected: exp, won: wonThis, target: target || 0, gap: Math.max(0, (target || 0) - exp), push, open: open.length };
  }

  // ───────── 이번 주 ─────────
  const weekStart = d => add(d, -((new Date(toDay(d) * DAY).getUTCDay() + 6) % 7));   // 월요일
  /** 이번 주 효율 숫자 */
  function week(t, list, acts, today) {
    const ws = weekStart(today), lws = add(ws, -7), ids = new Set(list.map(c => c.id));
    const mineActs = (acts || []).filter(a => ids.has(a.customerId));
    const inR = (a, from, to) => a.date >= from && a.date < to;
    const userTouch = a => a.by === 'user' && a.kind !== 'stage' && !callTry(a);   // 안 받은 전화는 연락한 것으로 안 침
    const people = (from, to) => new Set(mineActs.filter(a => userTouch(a) && inR(a, from, to)).map(a => a.customerId)).size;
    const thisW = mineActs.filter(a => inR(a, ws, add(today, 1)));
    const calls = thisW.filter(a => a.kind === 'call').length, msgs = thisW.filter(a => a.body && a.body.message).length;
    const notes = thisW.filter(a => a.kind === 'memo' && !(a.body && a.body.message)).length + thisW.filter(a => a.body && a.body.meeting).length;
    const visits = thisW.filter(isVisit).length, autos = thisW.filter(a => a.by === 'auto').length;
    const missed = list.filter(c => c.nextContact && isYmd(c.nextContact.date) && c.nextContact.date < today && diff(today, c.nextContact.date) <= 30).length;
    const dateKeys = (t.fields || []).filter(f => f.type === 'date').map(f => f.key);
    const kept = list.filter(c => dateKeys.some(k => isYmd(F(c)[k]) && diff(F(c)[k], today) >= 0 && diff(F(c)[k], today) <= 45) && mineActs.some(a => a.customerId === c.id && userTouch(a) && inR(a, ws, add(today, 1)))).length;
    const moves = {}; thisW.filter(a => a.kind === 'stage' && a.body && a.body.from).forEach(a => { moves[a.body.to] = (moves[a.body.to] || 0) + 1; });
    // 아낀 시간 (추정): 통화 뒤 정리 3분 · 메시지 초안 4분 · 일정 · 동선 계산 6분 · 자동 기록 2분
    const saved = calls * 3 + msgs * 4 + visits * 6 + autos * 2;
    const days = Math.max(1, Math.min(5, diff(today, ws) + 1));
    const recordMin = Math.round((calls * 0.3 + notes * 0.5 + visits * 0.2 + msgs * 0.2) / days * 10) / 10;
    return { from: ws, contacts: people(ws, add(today, 1)), last: people(lws, ws), calls, msgs, visits, notes, missed, kept, moves, saved, recordMin };
  }

  // ───────── 오늘 연락할 사람 ─────────
  /**
   * 급한 순서로 고른 오늘 연락할 사람: [{ c, why, kind, temp, rank }]
   *   1 지난 약속 · 2 오늘 약속 · 3 식는 중(뜨겁던 고객) · 4 관리 일정 · 5 날짜 다가옴 · 6 생일
   * followups: (c) => [...] (Templates.followups 를 그대로 넘김) · extra: (c) => { rank, why, kind } | null (켠 도구)
   */
  function picks(t, list, acts, today, followups, extra, urgent) {
    const out = [], tried = new Set((acts || []).filter(a => a.date === today && callTry(a)).map(a => a.customerId));
    for (const c of list) {
      if (tried.has(c.id) && c.nextContact && c.nextContact.date > today) continue;   // 오늘 걸었는데 안 받음 → 다시 걸 날로 미뤄 둠
      const tp = temp(t, c, acts, today);
      const fu = (followups ? followups(c) : []).filter(f => diff(f.date, today) <= 1);
      let best = null;
      for (const f of fu) {
        const rank = f.overdue ? 1 : f.date === today ? 2 : f.ruleId === 'bday' || /생일/.test(f.task) ? 6 : 5;
        const why = f.overdue ? `${f.task} · ${diff(today, f.date)}일 지남` : f.date === today ? f.task : `${f.task} · 내일`;
        if (!best || rank < best.rank) best = { rank, why, kind: f.ruleId };
      }
      if (tp.cooling && (!best || best.rank > 3)) best = { rank: 3, why: `${tp.idle}일째 연락 없음 · 식는 중`, kind: 'cool' };
      const care = careSteps(t, c, acts, today).find(s => s.state === 'due');
      if (care && (!best || best.rank > 4)) best = { rank: 4, why: `${care.label} (관리 ${care.days >= 365 ? Math.round(care.days / 365) + '년' : care.days >= 30 ? Math.round(care.days / 30) + '개월' : care.days + '일'})`, kind: 'care' };
      const ex = extra && !F(c).__lost ? extra(c) : null;   // 켠 도구가 주는 이유 (관리 늦음 · 주문 뜸함 · 소개 부탁 때 — 2026-12-11)
      if (ex && (!best || best.rank > ex.rank)) best = ex;
      const must = urgent ? fu.find(urgent) : null;   // 쉬는 날에도 챙길 일 (오늘 약속 · 생일) — js/shared/off-days.js
      if (best) out.push(Object.assign(best, { c, temp: tp, must: must ? must.task : null }));
    }
    return out.sort((a, b) => a.rank - b.rank || b.temp.score - a.temp.score);
  }

  const Care = {
    winOf,
    callTry, talked, callAt, callInfo, callGroups, temp, memos, talk, careSteps, familyChances, referrals, referralLift, SHIP, ship, shipText,
    grade, visitMix, routeToday, again, againDays, VISIT_TAGS, lastVisit, parseOrder, priceOrder, orderConfirm, dayLabel,
    arOpen, arAdd, arPay, arUndo, arSet, payments, toWon, wonText, receivables, arMessage, parseMeeting, meetingPlan, dealWarn, pipeline,
    week, weekStart, picks, won, plain, _d: { add, diff, isYmd },
  };
  root.Care = Care;
  if (typeof module !== 'undefined') module.exports = Care;
})(typeof window !== 'undefined' ? window : globalThis);
