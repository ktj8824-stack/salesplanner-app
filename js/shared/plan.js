/* 세일즈플래너 — 요금 (화면용). 규칙은 서버(supabase/functions/sp-account/billing.js)와 같아요. 실제 금액은 서버가 정해요.
   2026-12-10 사장님 결정:
   - 기본 기능 · 도구 22개 · 본사 기능은 무료 → 기간이 끝나도 잠그지 않아요 (state().active 는 늘 true)
   - 유료는 AI 비서 하나: 1명당 월 4,900원 (부가세 포함 · 12-10 9,900원에서 내림) · 영업사원 각자 결제 (회사 없는 개인도)
     AI 비서 = 돈이 드는 서버 AI: 명함 읽기(한 달 100장 · 무료는 10장) · 고객별 AI 문자 초안 (무료는 폰 안 기본 초안)
     말 한마디 일정 정리 · 아침 브리핑은 폰 안 규칙으로 돌아가서 누구나 무료
     결제 1번 = 1개월, 남은 기간이 있으면 그 뒤로 이어 붙임 (자동 결제는 토스 빌링 승인 후)
   - 가입 후 14일은 AI 비서까지 무료 체험 (회사 trial_until)
   - 팀(본사) 요금: 금액 미정 → 팀 결제는 서버에서 막아 둠 */
const Plan = {
  VAT_RATE: 0.1,
  PRICES: { aiAddon: 4900, trialDays: 14, freeCards: 10, aiCards: 100, callMonth: 60 },   // aiAddon = 결제 금액 그대로 (부가세 포함) · callMonth = 통화 녹음 정리 한 달 통 수 (sp-call-note MONTH 와 같게)
  NAMES: { free: '무료 기간', trial: '무료 체험', ai: 'AI 비서', team: 'AI 비서 (팀 요금제)', basic: '무료 · AI 비서 없음' },
  // 출시 무료 기간: 이 날까지 결제를 닫고 모든 기능(AI 비서 포함)을 무료로 (2026-12-26 사장님 결정: 2월 28일 → 4월 30일. 다른 플래너 앱은 2월 28일 그대로)
  // 결제를 열 때: PAY_OPEN 을 true 로 (서버 FREE_UNTIL 도 같이: billing.js · sp-card-read · sp-message-draft · sp-call-note)
  PAY_OPEN: false,
  FREE_UNTIL: '2027-04-30T23:59:59+09:00',
  FREE_TEXT: '2027년 4월 30일까지 무료',
  /** 결제를 숨긴 동안(config FEATURES.payment = false)은 날짜와 상관없이 무료 — 결제 화면 · 결제 버튼이 어디에도 안 나옴 */
  payHidden() { const f = window.CEOP_CONFIG && CEOP_CONFIG.FEATURES; return !!(f && f.payment === false); },
  isFree(now = new Date()) { return this.payHidden() || (!this.PAY_OPEN && now < new Date(this.FREE_UNTIL)); },
  FEATURES: {
    ai: ['명함 읽기 · 한 달 100장 (무료는 10장)', '고객별 AI 문자 초안 (무료는 기본 초안)'],
    free: ['말 한마디로 일정 · 고객 기록 정리', '아침 브리핑', '일정 · 고객 · 도구 22개 · 본사 기능'],
  },

  /** 지금 상태 { plan, active, ai, until, daysLeft } — 서버 planState 와 같은 규칙
   *  plan: free(출시 무료) · ai(AI 비서 결제) · trial(가입 14일 체험) · team(예전 팀 AI 요금제) · basic(무료 · AI 없음) */
  state(now = new Date()) {
    const c = Store.company() || {}, sub = (Store.aiSub && Store.aiSub()) || {};
    const days = u => Math.max(0, Math.ceil((new Date(u) - now) / 86400000));
    const after = d => d && new Date(d) > now;
    if (this.isFree(now)) return { plan: 'free', active: true, ai: true, until: this.FREE_UNTIL, daysLeft: days(this.FREE_UNTIL) };
    if (after(sub.paidUntil)) return { plan: 'ai', active: true, ai: true, until: sub.paidUntil, daysLeft: days(sub.paidUntil) };
    if (c.plan === 'premium' && after(c.paidUntil)) return { plan: 'team', active: true, ai: true, until: c.paidUntil, daysLeft: days(c.paidUntil) };
    if (after(c.trialUntil)) return { plan: 'trial', active: true, ai: true, until: c.trialUntil, daysLeft: days(c.trialUntil) };
    return { plan: 'basic', active: true, ai: false, until: null, daysLeft: 0 };
  },
  can(feature) { const s = this.state(); return feature === 'ai' ? s.ai : s.active; },

  won(n) { return Number(n).toLocaleString('ko-KR') + '원'; },
  /** 부가세 포함 금액 → 공급가 · 부가세 — 서버 splitVat 와 같은 계산 */
  splitVat(amount) { const supply = Math.round(amount / (1 + this.VAT_RATE)); return { supply, vat: amount - supply, amount }; },
  /** AI 비서 견적 — 서버 aiQuote 와 같은 규칙 (화면 미리보기 · 데모용, 실제 금액은 서버가 정함)
   *  sub: { paidUntil } → 오늘부터 또는 남은 기간 뒤로 1개월 */
  quote(sub, now = new Date()) {
    const left = sub && sub.paidUntil && new Date(sub.paidUntil) > now;
    const start = left ? new Date(sub.paidUntil) : now;
    const end = new Date(start); const day = end.getUTCDate(); end.setUTCMonth(end.getUTCMonth() + 1); if (end.getUTCDate() < day) end.setUTCDate(0);
    return { kind: 'month', plan: 'ai', ...this.splitVat(this.PRICES.aiAddon), renew: !!left, periodStart: start.toISOString(), periodEnd: end.toISOString(), orderName: '세일즈플래너 AI 비서 (1개월)' };
  },
  md(iso) { const d = new Date(iso); return `${d.getMonth() + 1}월 ${d.getDate()}일`; },
  untilText(iso) {
    if (!iso) return '';
    const d = new Date(iso);
    return `${d.getFullYear()}.${d.getMonth() + 1}.${d.getDate()}`;
  },
  /** 한 줄 요약 — 예: 'AI 비서 포함 · 12.10까지' / '무료 체험 · 3일 남음' */
  summary() {
    const s = this.state();
    if (s.plan === 'free') return this.FREE_TEXT + ' (AI 비서 포함)';
    if (s.plan === 'basic') return '기본 기능 무료 · AI 비서는 월 ' + this.won(this.PRICES.aiAddon);
    if (s.plan === 'trial') return `무료 체험 (AI 비서 포함) · ${s.daysLeft}일 남음`;
    return `${this.NAMES[s.plan]} · ${this.untilText(s.until)}까지`;
  },

  /** 결제 화면 주소. 아이폰 앱(파일로 열림)에서는 사파리로 웹 결제 화면을 열어요 */
  /** 아이폰 앱 데모에서는 결제 화면이 사파리로 열려 앱에 반영되지 않음 → 안내 한 줄 */
  payNote() { return location.protocol === 'file:' && Store.mode === 'demo' ? '데모에서는 사파리 결제 화면만 보여요 (앱에는 반영되지 않아요)' : ''; },
  payUrl() {
    const from = Store.role === 'secretary' ? 'web' : 'app';
    if (location.protocol === 'file:') return CEOP_CONFIG.PAY_URL + '?from=app';
    return `payment.html?from=${from}`;
  },

  /** 예전 '기간 끝남' 잠금 화면 — 기본 기능이 무료가 되어 쓰지 않음 (state().active 가 늘 true). 부르는 곳이 남아 있어 빈 화면만 돌려줌 */
  lockHtml() { return ''; },
  bindLock() {},
};
if (typeof window !== 'undefined') window.Plan = Plan;
