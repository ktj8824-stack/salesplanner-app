/* =========================================
   세일즈플래너 — 영업사원 앱 (모바일)
   아래 메뉴: 홈 · 고객 · [가운데 마이크 = AI 비서] · 세일즈톡 · 내 정보
   홈: 인사 + 다음 일정까지 단계(차량 호출 → 출발 → 도착 → 시작) + 오늘 시간선
       시간선은 일정 사이에 이동 시간, 겹치면 그 사이에 빨간 줄 하나
   입력은 비서가 하고, 대표는 확인 · 요청 · 개인 일정만.
   ========================================= */
const App = {
  tab: 'home',
  view: 'timeline',   // 'timeline' | 'calendar'
  day: U.today(),
  openId: null,       // 사용자가 펼친 일정
  seenMsgs: 0,
  _timers: [],

  TABS: [['home', 'home', '홈'], ['customers', 'users', '고객'], ['ai', 'mic', '세리 AI'], ['chat', 'chat', '세일즈톡'], ['me', 'user', '내 정보']],   // 긴급(sos) 화면은 남겨 두고 메뉴에서만 뺌
  // 2026-12-11: 예전 '보통'(1배)은 너무 작아서 빼고 한 단계씩 키움. 이름은 그대로 보통 · 크게 · 아주 (예전 '보통'을 고른 사람은 새 '보통'으로)
  SIZES: { l: ['보통', 1.1], xl: ['크게', 1.22], xxl: ['아주', 1.36] },
  PREP: [30, 45, 60, 75, 90, 120],
  COMMUTE: [15, 20, 30, 40, 50, 60, 75, 90],

  async start() {
    const root = document.getElementById('root');
    this.applySize();
    const wait = setTimeout(() => { root.innerHTML = '<p class="boot-wait" role="status">불러오고 있어요…</p>'; }, 1000);   // 연결이 느릴 때 빈 화면으로 보이지 않게
    try { await Store.init('ceo'); }
    catch (e) { root.innerHTML = U.failBox(e); return; }
    finally { clearTimeout(wait); }
    if (Store.needsLogin) {
      document.getElementById('tabs').hidden = true;   // 로그인 · 가입 중에는 아래 메뉴 숨김
      return Login.render(root, '세일즈플래너 로그인', () => this.boot());
    }
    this.boot();
  },

  boot() {
    this.seenMsgs = Number(localStorage.getItem('CEOP_SEEN_CEO') || 0);
    const nav = document.getElementById('tabs');
    nav.hidden = false;
    nav.innerHTML = this.TABS.map(([k, ic, l]) => k === 'ai'
      ? `<button data-tab="ai" class="mic-tab" aria-label="AI 비서 세리에게 말하기"><span class="mic">${window.Buddy ? '<img src="img/buddy/body.webp" alt="" draggable="false">' : Icon.svg('mic', 28)}</span><span>${l}</span></button>`
      : `<button data-tab="${k}">${Icon.svg(ic, 24)}<span>${l}</span></button>`).join('');
    nav.addEventListener('click', e => { const b = e.target.closest('button[data-tab]'); if (!b) return; if (b.dataset.tab === 'ai') this.openAI(); else this.go(b.dataset.tab); });
    Store.on(() => { this.render(); this.scheduleAlerts(); });
    if (window.Offline) { Offline.on(() => this.netbar()); this.netbar(); }
    if (typeof SalesStore !== 'undefined') SalesStore.load().then(() => { this.render(); this.scheduleAlerts(); if (window.CallUI) CallUI.settle(true); });   // 통화 중에 앱이 꺼졌어도 기록
    window.addEventListener('sp:industry', () => { this.demoRetheme(); this.tab = 'home'; this.render(); this.scheduleAlerts(); });   // 업종을 고르거나 바꾸면 홈부터 다시   // 홈 영업 카드 · 다시 연락 알림
    this.render();
    this.scheduleAlerts();
    // 앱을 다시 볼 때 · 한 시간마다 알림을 다시 예약 (켜 둔 채 날짜가 넘어가도 다음 날 알림이 걸리게)
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') this.scheduleAlerts(); });
    setInterval(() => this.scheduleAlerts(), 3600e3);
    setInterval(() => { if (this.tab === 'home') this.render(); }, 60000);
    this._booted = true;
    // 서비스워커 — 알림을 누르면 앱 열기 · 인터넷이 끊겨도 앱 화면 열기 (화면 파일 한 벌을 저장해 둠)
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('./sw-notify.js').then(() => navigator.serviceWorker.ready).then(r => { if (r.active && navigator.onLine !== false) r.active.postMessage('sp-save'); }).catch(() => { });
    // 뒤로 가기(스와이프·안드로이드 뒤로): 다른 탭이면 홈으로, 열린 창이 있으면 닫기
    try { history.replaceState({ tab: 'home' }, ''); } catch { /* */ }
    window.addEventListener('popstate', e => {
      const open = document.querySelector('.sp-mback, .modal-back, .voice-back');   // 고객 창(.sp-mback)도 뒤로 가기로 닫기
      if (open) { const sheet = open.classList.contains('sp-mback'); if (sheet && typeof Sales !== 'undefined') Sales._kit.closeModal(); else open.remove(); if (!sheet) try { history.pushState({ tab: this.tab }, ''); } catch { /* */ } return; }
      this.go((e.state && e.state.tab) || 'home', true);
    });
    if (window.AutoNav) AutoNav.init();   // 차에 타면 자동 길안내 (?go=next · salesplanner://next)
    if (window.Wake) setTimeout(() => Wake.start(), 2000);   // '세리야'로 부르기 (설정에서 켠 사람만)
    // 방금 끝난 방문을 아직 기록 안 했으면 앱을 열 때 한 번 물어봄 (차에 타서 열렸으면 길안내 쪽에서 물음)
    setTimeout(() => { if (typeof Sales !== 'undefined' && Sales.askVisit && !document.querySelector('.sp-mback, #an-bg') && !window.__ceopGoNext) Sales.askVisit(); }, 1500);
  },

  go(tab, fromHistory) {
    if (window.AutoNav && AutoNav.closeGuide) AutoNav.closeGuide();   // 자동 길안내 가이드가 떠 있으면 닫고 이동
    // 2026-12-08 점검: 고객 창이 떠 있는 채 아래 탭을 누르면 창이 다른 화면 위에 남음 → 탭을 옮기면 열린 창은 모두 닫기
    document.querySelectorAll('.sp-mback, .modal-back').forEach(b => b.remove());
    if (!fromHistory && tab !== this.tab) {
      try { if (tab === 'home') history.replaceState({ tab }, ''); else if (this.tab === 'home') history.pushState({ tab }, ''); else history.replaceState({ tab }, ''); } catch { /* file: 등 */ }
    }
    this.tab = tab;
    this.render();
    window.scrollTo(0, tab === 'chat' ? document.body.scrollHeight : 0);
  },

  // 글자 크기 — 이 기기에만 저장 (보통 · 크게 · 아주, 기본 보통)
  size() { return this.SIZES[localStorage.getItem('CEOP_FONT')] ? localStorage.getItem('CEOP_FONT') : 'l'; },
  applySize() { this.fitZoom(document.getElementById('root'), this.SIZES[this.size()][1]); document.documentElement.dataset.fs = this.size(); },   // data-fs: 아래 메뉴 줄 글씨도 따라가게 (css/app.css)
  /** 글자 크게(zoom): 브라우저마다 '%' 너비를 키우는 방식이 달라서 (아이폰 사파리는 화면보다 넓어짐)
   *  키운 뒤 화면을 넘치면 너비를 줄여 딱 맞춤 */
  fitZoom(el, z) {
    if (!el) return;
    el.style.zoom = z; el.style.width = ''; el.style.maxWidth = '';
    if (z === 1) return;
    requestAnimationFrame(() => {
      const w = el.getBoundingClientRect().width, vw = document.documentElement.clientWidth;
      if (w > vw + 1) { el.style.width = (100 / z) + '%'; el.style.maxWidth = (560 / z) + 'px'; }
    });
  },

  /** 고객 창 · AI 비서 창도 글자 크기를 따라가게 (2026-12-11). 키운 만큼 높이를 줄여 화면 밖으로 안 넘치게 */
  zoomSheet(el, kind) {
    const z = this.SIZES[this.size()][1];
    if (!el || z === 1) return;
    this.fitZoom(el, z);
    if (kind === 'modal') el.style.maxHeight = `calc(88vh / ${z})`;
    if (kind === 'voice') el.style.height = `calc(100% / ${z})`;
  },

  /** 아이폰 · 안드로이드 앱 안: 알림은 폰이 직접 예약해요 (앱이 꺼져 있어도 울림). 웹은 브라우저 알림 */
  native() { return (window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.ceoAlarms) ? 'ios' : window.CEOAndroid ? 'android' : ''; },
  notifState() { return this.native() ? 'granted' : typeof Notification === 'undefined' ? 'unsupported' : Notification.permission; },

  /** 맨 위 한 줄: 인터넷이 끊겼을 때 · 올릴 기록이 있을 때만 */
  netbar() {
    const el = document.getElementById('netbar'), O = window.Offline; if (!el || !O) return;
    const at = O.at ? new Date(O.at) : null, t = at && (U.ymd(at) === U.today() ? U.hm(at) : `${at.getMonth() + 1}월 ${at.getDate()}일 ${U.hm(at)}`);
    const n = O.pending ? ` · 올릴 기록 <b>${O.pending}개</b>` : '';
    const html = O.relogin ? `다시 로그인하면 계속 쓸 수 있어요${n} <button type="button" data-net="login">로그인</button>`
      : O.off ? (O.uid ? `<b>인터넷이 끊겼어요</b> · ${t} 내용이에요${n}<small>기록은 이 휴대폰에 두었다가 연결되면 저절로 올려요</small>` : '<b>인터넷이 끊겼어요</b><small>지도 · AI는 연결된 뒤에 쓸 수 있어요</small>')
        : O.pending ? `기록 <b>${O.pending}개</b>를 올리고 있어요…` : O.failed ? `올리지 못한 기록이 <b>${O.failed}개</b> 있어요 <button type="button" data-net="failed">보기</button>` : '';
    el.innerHTML = html; el.hidden = !html; document.body.classList.toggle('net-on', !!html);
    const b = el.querySelector('[data-net]'); if (b) b.onclick = () => (b.dataset.net === 'login' ? location.reload() : this.failedSheet());
  },
  /** 서버가 받지 않은 기록 보기 */
  async failedSheet() {
    const list = await Offline.failedList();
    const m = this.modal(`<h3>올리지 못한 기록</h3><p class="muted">인터넷이 끊긴 동안 남겼는데 서버가 받지 않았어요. 그 사이에 고객이 지워졌거나 담당이 바뀌면 이럴 수 있어요. 필요한 내용은 적어 두세요.</p>
      <ul class="net-list">${list.map(x => `<li><b>${U.esc(x.label || '기록')}</b>${x.row && x.row.body && x.row.body.text ? `<span>${U.esc(x.row.body.text)}</span>` : ''}</li>`).join('')}</ul>
      <div class="modal-foot"><button class="btn" data-drop>목록에서 지우기</button><button class="btn primary" data-retry>다시 올리기</button></div>`);
    m.querySelector('[data-drop]').onclick = async () => { if (confirm('이 기록들을 지울까요? 되돌릴 수 없어요.')) { await Offline.dropFailed(); m.remove(); } };
    m.querySelector('[data-retry]').onclick = async () => { m.remove(); await Offline.retryFailed(); };
  },

  render() {
    document.querySelectorAll('#tabs button').forEach(b => { b.classList.toggle('on', b.dataset.tab === this.tab); b.setAttribute('aria-current', b.dataset.tab === this.tab ? 'page' : 'false'); });
    // 데모 안내 줄은 대표 앱에 표시하지 않아요 (내 정보 아래에 '데모 데이터 처음으로' · '데모 끝내기')
    const demo = '';
    const root = document.getElementById('root');
    const ps = Plan.state();
    document.getElementById('tabs').hidden = !ps.active;
    if (!ps.active) { root.innerHTML = demo + `<div class="plan-lock-wrap">${Plan.lockHtml()}</div>`; Plan.bindLock(root); return; }
    // 업종을 아직 안 골랐으면: 아래 메뉴를 숨기고 업종 고르기 화면부터
    const first = typeof SalesStore !== 'undefined' && SalesStore.loaded && !SalesStore.data.templateId;
    document.getElementById('tabs').hidden = !!first;
    if (first) { root.innerHTML = '<div id="sales-root" class="sp-wrap sp-in-app sp-first"></div>'; Sales.mount(document.getElementById('sales-root')); return; }
    const noun = typeof Sales !== 'undefined' && SalesStore.data.templateId ? Sales.noun() : '고객';
    const tabLabel = document.querySelector('#tabs button[data-tab="customers"] span'); if (tabLabel) tabLabel.textContent = noun;
    root.innerHTML = demo + { home: () => this.home(), customers: () => '<div id="sales-root" class="sp-wrap sp-in-app"></div>', chat: () => this.chat(), sos: () => this.sos(), me: () => this.me() }[this.tab]();
    if (this.tab === 'customers') {
      Sales.mount(document.getElementById('sales-root'));
      if (this._openCust) { const id = this._openCust; this._openCust = null; Sales.ready().then(() => Sales.openCustomer(id)); }
      this.updateChatDot(); return;
    }
    this.bind(root);
    if (this.tab === 'home') { this.fillRoute(); if (typeof CareUI !== 'undefined') CareUI.bindHome(root); }
    this.updateChatDot();
    if (this.tab === 'home' && this.view === 'calendar') this.calAfter();
  },

  profile() { return Store.profile(); },
  /** 하루 역산. 오늘은 길찾기로 잰 구간 시간(실시간 교통)을 써서 출발 시각 · 알림도 그 값으로 */
  dayPlan(ymd) {
    const legs = ymd === U.today() ? this.routeLegs() : {};
    const list = Store.byDate(ymd).filter(s => s.status !== 'cancelled').map(s => legs[s.id] && s.mode !== 'none' ? { ...s, travelMin: legs[s.id].min } : s);
    return Backtime.planDay(list, { prepMin: this.prepFor(ymd), commuteMin: this.profile().commuteMin });
  },
  /** 그날만 바꾼 아침 준비 시간 (없으면 내 정보의 평소 값) — 이 휴대폰에만 저장 (2026-12-19) */
  prepDays() { try { return JSON.parse(localStorage.getItem('sp_prep_day') || '{}') || {}; } catch { return {}; } },
  prepFor(ymd) { const d = this.prepDays()[ymd]; return d ? Number(d) : Number(this.profile().prepMin || 60); },
  setPrepDay(ymd, min) {
    const all = this.prepDays(), td = U.today();
    Object.keys(all).forEach(k => { if (k < td) delete all[k]; });   // 지난 날은 지움
    if (min) all[ymd] = Number(min); else delete all[ymd];
    try { localStorage.setItem('sp_prep_day', JSON.stringify(all)); } catch { /* */ }
  },
  prepDaySheet(ymd) {
    const base = Number(this.profile().prepMin || 60), cur = this.prepDays()[ymd];
    const opts = [...new Set([...this.PREP, base])].sort((a, b) => a - b);
    const m = this.modal(`<h3>${this.dateTitle(ymd)} 아침 준비 시간</h3><p class="muted small" style="margin:0 0 10px">이날만 바꿔요. 평소 값(${U.durLabel(base)})은 그대로예요.</p>
      <div class="prep-days">${opts.map(v => `<button class="btn ${Number(cur || base) === v ? 'primary' : ''}" data-pd="${v}">${U.durLabel(v)}${v === base ? ' (평소)' : ''}</button>`).join('')}</div>`);
    m.querySelectorAll('[data-pd]').forEach(b => b.addEventListener('click', () => {
      const v = Number(b.dataset.pd); this.setPrepDay(ymd, v === base ? 0 : v); m.remove(); this.render(); this.scheduleAlerts();
      U.toast(v === base ? '평소 준비 시간으로 돌렸어요' : `이날만 준비 ${U.durLabel(v)} — 기상 · 출발 알림도 바꿨어요`);
    }));
  },

  /** 지금 이후 가장 가까운 일정 (오늘·내일) */
  next() {
    const now = new Date();
    for (const ymd of [U.today(), U.addDays(U.today(), 1)]) {
      const hit = this.dayPlan(ymd).find(({ p }) => p.endAt > now);
      if (hit) return hit;
    }
    return null;
  },

  dateTitle(ymd) {
    const d = U.at(ymd, '00:00');
    return `${d.getMonth() + 1}월 ${d.getDate()}일 (${U.WEEK[d.getDay()]})`;
  },

  /** '출발했어요'를 누른 시각 (기기에 저장, 일정 id별) */
  /** 실제 출발·도착 기록 (대표가 누른 것 + 기사님이 보낸 상태) — 쌓이면 이동 시간을 배워요 */
  actualOf(s) { return Learn.actual(s, Store.messages()); },
  /** 혼자 쓰는 영업사원 (회사 없음) → 팀장에게 보낼 곳이 없음 */
  solo() { return Store.mode === 'supabase' && !Store.companyId; },
  /** 카카오톡 · 문자 등으로 내보내기 (혼자 쓰는 사람의 마감 보고 · 주간 보고). 공유 창이 없는 기기는 복사 */
  async share(text) {
    if (navigator.share) { try { await navigator.share({ text }); return true; } catch (e) { if (e && e.name === 'AbortError') return false; } }
    try { await navigator.clipboard.writeText(text); U.toast('복사했어요 · 카카오톡이나 문자에 붙여 넣어 주세요'); return true; }
    catch { U.toast('복사하지 못했어요. 글을 길게 눌러 복사해 주세요'); return false; }
  },
  /** 이 일정의 고객 (고객 카드에서 잡은 일정 · 예시 일정) */
  custOf(s) { const id = s && s.briefing && s.briefing.customerId; return id && typeof Sales !== 'undefined' ? Sales.customer(id) : null; },
  /** 2026-12-05 실사용 점검: 늦을 때 기다리는 사람은 고객 → 고객에게 보낼 문자를 바로 열어요 (팀 소속이면 팀장에게도 알림) */
  /** 되돌릴 수 있게 몇 초 기다렸다가 실행 (2026-12-14 점검: '늦어요'를 잘못 눌러도 팀장에게 바로 가던 것)
      → true: 실행됨, false: 되돌림 */
  undoable(msg, sec, fn) {
    document.getElementById('undo-bar')?.remove();
    const bar = document.createElement('div');
    bar.id = 'undo-bar'; bar.setAttribute('role', 'status');
    bar.innerHTML = `<span>${U.esc(msg)} <b>${sec}</b>초</span><button type="button">되돌리기</button>`;
    document.body.appendChild(bar);
    return new Promise(res => {
      let left = sec;
      const tick = setInterval(() => { left--; const b = bar.querySelector('b'); if (b) b.textContent = left; if (left <= 0) done(true); }, 1000);
      const done = go => { clearInterval(tick); bar.remove(); if (go) Promise.resolve(fn()).then(() => res(true), e => { U.toast(window.Offline ? Offline.say(e) : '보내지 못했어요: ' + (e.message || e)); res(false); }); else { U.toast('보내지 않았어요'); res(false); } };
      bar.querySelector('button').addEventListener('click', () => done(false));
    });
  },
  async lateTell(s, min, extra) {
    const c = this.custOf(s), me = (this.profile().name || '').trim();
    const cut = !!(window.Offline && Offline.uid && Offline.off), team = !this.solo() && !cut;   // 끊기면 세일즈톡은 못 가니 고객 문자로 바로
    if (cut && !this.solo()) U.toast('인터넷이 끊겨서 팀장에게는 못 보냈어요. 전화나 문자로 알려 주세요');
    if (team && !(await this.undoable(`팀장에게 '${min}분 늦어요'를 보내요`, 5, () => Store.send(extra || `'${s.title}' ${min}분 정도 늦을 것 같아요.`, { ref: s.id })))) return;
    if (c && c.phone && typeof MsgDraft !== 'undefined') {
      const text = `${String(c.name).replace(/\s*님$/, '')}님, ${me ? me + '입니다. ' : ''}죄송해요, 길이 막혀서 ${s.start} 약속에 ${min}분 정도 늦을 것 같아요. 조금만 기다려 주세요.`;
      U.toast(team ? '팀장에게 알렸어요 · 고객 문자 창을 열게요' : '고객 문자 창을 열게요');
      setTimeout(() => { location.href = MsgDraft.smsHref(c.phone, text, /iPhone|iPad/.test(navigator.userAgent)); }, 300);
    } else U.toast(team ? '팀장에게 보냈어요 · 고객 번호가 없어 문자는 직접 보내 주세요' : '고객 번호가 없어요. 고객 카드에 번호를 넣으면 다음부터 문자 창이 열려요');
  },
  departedAt(id) { const s = Store.get(id); return s ? this.actualOf(s).departAt || null : null; },

  /** 이 일정에 대해 대표가 이미 보낸 요청이 있는지 (조정 요청 등) */
  sentAbout(id, word) { return Store.messages().some(m => m.from === 'ceo' && m.ref === id && m.body.includes(word)); },

  // ───────── 홈 ─────────
  home() {
    return this.hero() + `<div class="body">${this.view === 'calendar' ? this.calendar() : ''}${this.briefCard()}${this.newCard()}${this.meetCard()}${this.salesCards()}${window.AutoNav && AutoNav.promoHtml ? AutoNav.promoHtml() : ''}${this.view === 'timeline' ? this.dayList() : ''}</div>`;
  },

  // ───────── 약속 확인 문자 (2026-12-26) — 전날 한 번 눌러 보내서 헛걸음을 줄임 ─────────
  /** 거래처를 하루 수십 곳 도는 영업은 매번 확인 문자를 보내지 않음 */
  meetOn() { return typeof Sales !== 'undefined' && typeof MsgDraft !== 'undefined' && SalesStore.loaded && !!SalesStore.data.templateId && Templates.type(Sales._kit.tpl()).id !== 'route'; },
  meetKey(s) { return `${s.id}@${s.date} ${s.start}`; },   // 시간을 바꾸면 다시 '안 보냄'
  meetSent(s) { const k = this.meetKey(s), from = U.addDays(s.date, -1); return (SalesStore.data.activities || []).some(a => a.body && a.body.meet === k && a.date >= from); },
  /** 그날 고객 약속 중 확인 문자를 보낼 수 있는 것 (번호 있음 · 고객마다 첫 약속 하나) */
  meetList(ymd) {
    if (!this.meetOn()) return [];
    const seen = new Set();
    return Store.byDate(ymd).filter(s => s.status === 'scheduled' && s.visibility !== 'private' && U.at(s.date, s.start) > new Date())
      .map(s => ({ s, c: this.custOf(s) })).filter(x => x.c && x.c.phone && !seen.has(x.c.id) && seen.add(x.c.id));
  },
  meetText(s, c, old) {
    const t = Sales._kit.tpl(), sq = v => String(v || '').replace(/\s/g, ''), at = !!sq(s.location) && !!sq(c.address) && (sq(c.address).includes(sq(s.location)) || sq(s.location).includes(sq(c.address)));
    return MsgDraft.meet({ today: U.today(), name: c.name, honor: Templates.word(t, 'honor'), visit: Templates.word(t, 'visit'), date: s.date, start: s.start, location: s.location, atCustomer: at, old, rep: { name: (this.profile().name || '').trim() } });
  },
  /** 글을 보여 주고 한 명씩 보내기. old = 바꾸기 전 날짜 · 시각 */
  meetSend(list, old) {
    if (!list.length) return;
    Sales._kit.reviewSend(list.map(({ s, c }) => ({ c, reason: null, meet: this.meetKey(s), why: old ? '약속 시간을 바꿨어요' : `${this.dateTitle(s.date)} ${s.start} 약속 확인` })), 'care', '', Object.fromEntries(list.map(({ s, c }) => [c.id, this.meetText(s, c, old)])));
  },
  meetCard() {
    const d = U.addDays(U.today(), 1);
    if (new Date().getHours() < 15 || localStorage.getItem('sp_meet_skip') === d) return '';
    const L = this.meetList(d), wait = L.filter(x => !this.meetSent(x.s));
    if (!wait.length) return '';
    return `<div class="sp-home"><section class="sp-card" id="meetCard"><h2>내일 약속 확인 <span class="sp-muted">${wait.length}건 · 문자 한 통이면 헛걸음이 줄어요</span></h2>
      ${L.map(({ s, c }) => `<div class="sp-stoprow"><b class="num">${s.start}</b><span class="sp-rt"><b>${U.esc(c.name)}</b><small>${U.esc(s.location || s.title)}</small></span>${this.meetSent(s) ? `<span class="sp-muted">${Icon.svg('check', 13)} 보냄</span>` : `<button class="sp-btn" data-meetmsg="${s.id}">확인 문자</button>`}</div>`).join('')}
      <div class="sp-actions"><button class="sp-btn" data-meetskip="${d}">오늘은 안 보내요</button>${wait.length > 1 ? `<button class="sp-btn sp-dark" data-meetall="${d}">${wait.length}명에게 차례로</button>` : ''}</div></section></div>`;
  },

  /** 영업 하루 카드: 오늘 브리핑(규칙으로 만든 요약) + 다시 연락할 고객. 고객 데이터를 아직 못 불러왔으면 비움 */
  salesCards() {
    if (typeof Sales === 'undefined' || !SalesStore.loaded) return '';
    if (!SalesStore.data.templateId) return '';   // 업종을 아직 안 골랐으면 render() 가 업종 고르기 화면을 띄움
    const visits = Store.byDate(U.today()).filter(s => s.status !== 'cancelled' && s.category === 'external');   // 오늘 외부 방문
    const rep = Sales.dayReport(U.today(), visits, this.profile().name);
    const showRep = new Date().getHours() >= 16 || rep.counts.calls + rep.counts.memos + rep.counts.moves > 0;
    let care = '';
    try { care = CareUI.home(); } catch (e) { console.error(e); }
    let li = ''; try { li = window.ListingUI ? ListingUI.home() : ''; } catch (e) { console.error(e); }
    return `<div class="sp-home">
      ${care}${li}
      ${showRep ? `<section class="sp-card"><h2>오늘 마감 보고서 <span class="sp-muted">자동 작성</span></h2><p class="sp-brief">방문 <b>${rep.counts.visits}</b> · 통화 <b>${rep.counts.calls}</b> · 단계 이동 <b>${rep.counts.moves}</b> · 메모 <b>${rep.counts.memos}</b></p><button class="sp-btn sp-dark" data-report style="width:100%;margin-top:8px">보고서 보기 · 보내기</button></section>` : ''}
    </div>`;
  },

  /** 데모: 고른 업종의 예시 고객을 찾아가는 하루로 바꾸기 (실제 계정에서는 아무것도 안 함) */
  demoRetheme() {
    if (Store.mode !== 'demo' || typeof Demo === 'undefined' || !SalesStore.data.templateId) return;
    const t = Templates.get(SalesStore.data.templateId, SalesStore.data.industryName);
    const mine = SalesStore.data.customers.filter(c => c.templateId === SalesStore.data.templateId);
    const keep = Store.data.schedules.filter(s => !s.demoDay);
    // 2026-12-05 실사용 점검: 예시 일정(samples)과 데모 하루가 겹쳐 같은 시각 상담 2건 · 같은 고객 하루 2번이 나왔어요 → 겹치는 데모 방문은 빼요
    const td = U.today(), mins = hm => { const [h, m] = String(hm).split(':').map(Number); return h * 60 + m; };
    const busy = keep.filter(s => s.date === td && s.status !== 'cancelled');
    const met = new Set(keep.filter(s => s.briefing && s.briefing.customerId && s.date >= td).map(s => s.briefing.customerId));
    const clash = d => busy.some(s => mins(d.start) < mins(s.end || s.start) + 60 && mins(s.start) < mins(d.end || d.start) + 60);   // 이동 1시간 여유
    const day = Demo.dayFor(t, mine, Templates.type(t).id).filter(d => d.category === 'meeting' || !((d.briefing && met.has(d.briefing.customerId)) || (d.date === td && clash(d))));
    Store.data.schedules = keep.concat(day);
    Store._saveDemo();
  },

  /** 오늘 장소가 있는 일정 (시간순). 고객 방문이면 고객 주소를 먼저 씀 */
  routeStops() {
    if (typeof DayRoute === 'undefined') return [];
    return Store.byDate(U.today()).filter(s => s.status !== 'cancelled' && this.placeOf(s)).sort((a, b) => a.start.localeCompare(b.start));
  },
  placeOf(s) {
    const c = s.briefing && s.briefing.customerId && typeof Sales !== 'undefined' ? Sales.customer(s.briefing.customerId) : null;
    return String((c && c.address) || s.location || '').trim();
  },
  /** 오늘 동선 계산 (주소 좌표 → 구간 거리 · 이동 시간). 결과는 아래 일정표에 합쳐서 보여 줌
   *  좌표 찾기가 비동기라 그린 뒤 계산하고, 값이 바뀌었을 때만 한 번 더 그림 */
  async fillRoute() {
    if (this.tab !== 'home' || this.view === 'calendar' || this.day !== U.today() || typeof DayRoute === 'undefined') return;
    const stops = this.routeStops();
    if (stops.length < 2) { if (this._route) { this._route = null; this._routeKey = ''; this.render(); } return; }
    if (typeof AutoNav !== 'undefined') AutoNav.prefetch();   // 길안내 좌표도 미리
    const seq = (this._routeSeq = (this._routeSeq || 0) + 1);
    let r = null;
    try { r = await DayRoute.plan(stops, s => this.placeOf(s)); } catch { r = null; }
    if (seq !== this._routeSeq) return;
    const key = r ? JSON.stringify([r.items.map(x => [x.s.id, x.leg && x.leg.km, x.leg && x.leg.min]), r.better && r.better.saveKm]) : '';
    if (key === this._routeKey) return;
    this._routeKey = key; this._route = r; this.render();
    this.scheduleAlerts();   // 교통이 바뀌어 출발 시각이 달라졌으면 출발 알림도 다시
  },
  /** 일정 id → 앞 장소에서 오는 실제 구간 { km, min } (오늘만) */
  routeLegs() {
    const out = {};
    if (this._route) this._route.items.forEach(x => { if (x.leg && x.s.date === U.today()) out[x.s.id] = x.leg; });
    return out;
  },
  /** 구간 한 줄: 실시간 교통 · 그 시각 교통 예상 · 거리로 어림 */
  legLabel(l, mode) {
    const dur = U.durLabel(l.min), m = mode ? ` · ${U.esc(mode)}` : '';
    if (l.src === 'live') return `<span>이동 <b>${dur}</b>${m} · ${l.km}km</span> <span class="tl-live">실시간 교통</span>`;
    if (l.src === 'future') return `<span>이동 <b>${dur}</b>${m} · ${l.km}km</span> <span class="tl-live fut">출발 시각 교통 예상</span>`;
    return `<span>이동 약 ${dur}${m} · ${l.km}km</span> <span class="tl-live est">거리로 어림</span>`;
  },
  /** 일정표 위 한 줄: 전체 길안내 · 다음 장소 · 더 짧은 순서 */
  routeBar() {
    const r = this._route; if (!r || this.day !== U.today() || r.items.length < 2) return '';
    const total = r.items.reduce((n, x) => n + (x.leg ? x.leg.km : 0), 0);
    const now = new Date(), next = r.items.find(x => U.at(x.s.date, x.s.start) > now);
    if (!next) return '';   // 오늘 들를 곳을 다 지났으면 길안내 줄은 숨김
    const nav = DayRoute.naverApp(r.items.filter(x => U.at(x.s.date, x.s.start) >= U.at(next.s.date, next.s.start) || x === r.items[0]));
    return `<div class="route-bar">
        <div class="rb-top"><span>${Icon.svg('pin', 14)} ${r.items.length}곳${total ? ' · 약 ' + total.toFixed(1) + 'km' : ''}</span>
          <span class="rb-btns">${nav ? `<a class="rb-go" href="${U.esc(nav)}">전체 길안내</a>` : ''}<a class="rb-next" target="_blank" rel="noopener" href="${U.esc(DayRoute.webTo(next))}">다음 장소</a></span></div>
        ${r.better && r.items.every(x => U.at(x.s.date, x.s.start) > now) ? `<p class="rb-tip">약속을 옮길 수 있다면 이 순서가 약 <b>${r.better.saveKm}km</b> 짧아요: ${r.better.order.map(U.esc).join(' → ')}</p>` : ''}
        ${r.missing.length ? '<p class="rb-tip muted">위치를 못 찾은 곳은 고객 카드에 주소를 넣으면 다음부터 계산돼요</p>' : ''}
      </div>`;
  },

  /** 기사님 최근 상태 한 줄 (대기 중 · 출발 · 현장 도착) + 출발했으면 도착 예상 · 늦을 것 같으면 경고 */
  driverLine(s) {
    const msgs = Store.messages();
    const st = (s.mode === 'driver' || (s.trip && s.trip.accessMode === 'driver')) ? Learn.driverStatus(s, msgs) : null;
    const name = U.esc(this.profile().driverName || '기사');
    const txt = st && { wait: '대기 중', depart: '출발했어요', arrive: '현장 도착' }[st.kind];
    const e = Learn.eta(s, msgs, Store.list());
    let html = st && (!e || st.kind !== 'depart') ? `<p class="drv-line ${st.kind}">${Icon.svg('car', 15)} ${name}님 ${txt} · ${U.hm(new Date(st.at))}</p>` : '';
    if (e) {
      html += `<p class="drv-line eta ${e.late > 0 ? 'late' : ''}">${Icon.svg('car', 15)} 출발 ${U.hm(e.depart)} · 도착 예상 <b>${U.hm(e.at)}</b>${e.learned ? `<small>${e.slotLabel || '지난 기록'} 평균 ${e.min}분</small>` : ''}</p>`;
      if (e.late > 0) {
        const sent = msgs.some(m => m.ref === s.id && /늦을 것 같아요/.test(m.body) && m.at >= e.depart.toISOString());
        html += `<div class="late-box"><span>${Icon.svg('alert', 16)} 약 <b>${e.late}분</b> 늦을 것 같아요</span>${s.visibility === 'private' || (this.solo() && !this.custOf(s)) ? '' : sent ? '<small>팀장에게 알렸어요</small>' : `<button class="btn" data-latenote="${s.id}" data-min="${e.late}">${this.custOf(s) ? '고객에게 알리기' : '팀장에게 알리기'}</button>`}</div>`;
      }
    }
    return html;
  },

  /** 비서가 보낸 브리핑 — 확인 대기 일정이 남아 있으면 '모두 확인' */
  latestBrief() {
    const m = [...Store.messages()].reverse().find(x => x.from === 'secretary' && String(x.ref || '').startsWith('brief:'));
    if (!m) return null;
    const ymd = m.ref.slice(6);
    if (ymd < U.today()) return null;
    const pending = Store.byDate(ymd).filter(x => x.status !== 'cancelled' && x.visibility !== 'private' && !x.ackAt);
    return { m, ymd, pending, total: Store.byDate(ymd).filter(x => x.status !== 'cancelled').length };
  },
  briefCard() {
    const b = this.latestBrief();
    if (!b || !b.pending.length) return '';
    const rel = b.ymd === U.today() ? '오늘' : b.ymd === U.addDays(U.today(), 1) ? '내일' : this.dateTitle(b.ymd);
    return `<section class="brief-card"><div class="bc-top"><span class="ico">${Icon.svg('file', 18)}</span>
        <span class="t"><b>${rel} 브리핑이 왔어요</b><small>${U.esc(this.profile().secretaryName || '팀장')} · ${U.hm(new Date(b.m.at))} · 일정 ${b.total}건 · 확인 대기 ${b.pending.length}건</small></span></div>
      <div class="bc-acts"><button class="btn" data-briefview>내용 보기</button><button class="btn primary" data-ackall="${b.ymd}">${Icon.svg('check', 16)} 모두 확인</button></div></section>`;
  },

  /** 팀장이 넣은 내일 이후 일정 가운데 아직 확인 안 한 것 (2026-12-28) — 오늘 것은 일정 목록에, 브리핑이 온 날은 브리핑 칸에 이미 나와요 */
  newCard() {
    const b = this.latestBrief(), skip = b && b.pending.length ? b.ymd : '', t = U.today();
    const L = Store.list().filter(s => s.date > t && s.date !== skip && s.createdBy === 'secretary' && !s.ackAt && s.status === 'scheduled' && s.visibility !== 'private' && !s.masked)
      .sort((a, c) => (a.date + a.start).localeCompare(c.date + c.start));
    if (!L.length) return '';
    return `<div class="sp-home"><section class="sp-card" id="newCard"><h2>새로 들어온 일정 <span class="sp-muted">${L.length}건 · 확인하면 팀장에게 알려요</span></h2>
      ${L.slice(0, 3).map(s => `<div class="sp-stoprow"><b class="num">${s.start}</b><span class="sp-rt"><b>${U.esc(s.title)}</b><small>${this.dateTitle(s.date)}${s.location ? ' · ' + U.esc(s.location) : ''}</small></span><button class="sp-btn" data-ack="${s.id}">확인</button></div>`).join('')}
      ${L.length > 3 ? `<p class="sp-muted small">확인하면 다음 일정 ${L.length - 3}건이 이어서 나와요</p>` : ''}</section></div>`;
  },

  /** 끝난 식사 일정 평가 — 쌓이면 비서 등록 창에서 '좋았던 곳'을 추천 */
  rateTarget() {
    const now = new Date(), from = U.addDays(U.today(), -1);
    return Store.list().filter(s => s.category === 'dinner' && s.location && s.status !== 'cancelled' && s.date >= from && !(s.actual && s.actual.rating)
      && U.addMin(U.at(s.date, s.end || s.start), 0) < now).sort((a, b) => (b.date + b.end).localeCompare(a.date + a.end))[0] || null;
  },
  rateCard() {
    const s = this.rateTarget();
    if (!s) return '';
    return `<section class="rate-card"><button class="rc-x" data-rate="${s.id}" data-v="skip" aria-label="평가 건너뛰기">${Icon.svg('x', 16)}</button>
      <p><b>${U.esc(s.location)}</b> 어떠셨어요?<small>${U.esc(s.title)} · ${s.date === U.today() ? '오늘' : '어제'} ${s.start} · 다음 식사 장소 고를 때 참고해요</small></p>
      <div class="rc-acts">${Object.entries(Learn.RATING).map(([k, l]) => `<button class="btn ${k === 'good' ? 'primary' : ''}" data-rate="${s.id}" data-v="${k}">${l}</button>`).join('')}</div></section>`;
  },

  greet() { const h = new Date().getHours(); return h < 11 ? '좋은 아침이에요' : h < 18 ? '좋은 오후예요' : '오늘도 수고하셨어요'; },
  longDate(ymd) { const d = U.at(ymd, '00:00'); return `${d.getMonth() + 1}월 ${d.getDate()}일 ${U.WEEK[d.getDay()]}요일`; },

  /** 다음 일정까지 단계 — 기사 호출 → 출발 → 도착 → 시작 (움직이지 않는 일정은 시작 → 종료) */
  steps(s, pl) {
    const names = { driver: '차량 호출', leave: '출발', arrive: '도착', start: '시작', end: '종료' };
    const want = s.mode !== 'none' ? ['driver', 'leave', 'arrive', 'start'] : ['start', 'end'];
    const seen = new Set();
    return pl.items.filter(it => want.includes(it.kind) && !seen.has(it.kind) && seen.add(it.kind)).map(it => ({ kind: it.kind, label: names[it.kind], at: it.at }));
  },

  hero() {
    const p = this.profile();
    const now = new Date();
    const fresh = this.unreadNotices();
    const top = `<div class="hero-top"><div class="hello"><small>${this.longDate(U.today())}</small><b>${U.esc(p.name || '영업')}님, ${this.greet()}</b></div>
      <button class="hero-bell" data-bell aria-label="공지사항${fresh ? ` (새 공지 ${fresh}개)` : ''}">${Icon.svg('bell', 20)}${fresh ? '<i></i>' : ''}</button></div>`;
    const n = this.next();
    if (!n) return `<header class="hero">${top}<div class="next-card rest"><b>남은 일정이 없어요</b><span>고객 카드에서 방문 일정을 잡으면 출발 시간을 거꾸로 계산해 여기에 보여요.</span>${typeof DayPlanUI !== 'undefined' ? `<button class="na light rest-plan" data-dayplan="${U.addDays(U.today(), new Date().getHours() >= 15 ? 1 : 0)}">${Icon.svg('route', 16)} ${new Date().getHours() >= 15 ? '내일' : '오늘'} 일정 한 번에 짜기</button>` : ''}</div></header>`;
    const { s, p: pl } = n;
    const priv = s.visibility === 'private';
    const steps = this.steps(s, pl);
    // 출발 시각이 지났는데 '출발했어요'를 안 눌렀으면 출발 단계에서 멈추고 알려 줌
    const departed = this.departedAt(s.id);
    const leaveIdx = steps.findIndex(st => st.kind === 'leave');
    const overdue = leaveIdx >= 0 && !departed && steps[leaveIdx].at <= now && pl.startAt > now ? U.diffMin(now, steps[leaveIdx].at) : 0;
    // 출발을 기록했으면(대표 또는 기사님) 출발 단계까지는 끝난 것으로
    let cur = overdue ? leaveIdx : steps.findIndex(st => st.at > now);   // 지금 기다리는 단계 (-1 = 모두 지남 → 진행 중)
    if (departed && leaveIdx >= 0 && cur >= 0 && cur <= leaveIdx) cur = leaveIdx + 1 < steps.length ? leaveIdx + 1 : -1;
    const target = cur >= 0 ? steps[cur] : null;
    // 출발이 기록됐으면 '도착'은 원래 계획 대신 도착 예상 시각으로 (아래 '도착 예상' 줄과 같은 숫자)
    const eta = target && target.kind === 'arrive' && departed ? Learn.eta(s, Store.messages(), Store.list()) : null;
    const left = target ? U.diffMin(eta ? eta.at : target.at, now) : 0;
    const tLabel = eta ? '도착 예상' : target && target.label;
    const pill = overdue ? `출발 ${U.durLabel(overdue)} 지남` : !target ? `${s.end}까지 진행 중` : left <= 0 && eta ? '곧 도착' : left < 60 ? `${tLabel} ${left}분 전` : `${tLabel}까지 ${U.durLabel(left)}`;
    // 내일 새벽 일정인데 기사 호출·출발이 오늘 밤이면 '오늘 밤'을 앞에
    const tonight = s.date !== U.today() && steps.some(st => U.ymd(st.at) === U.today());
    const leaveStep = steps.find(st => st.kind === 'leave');
    const headLabel = s.date === U.today() ? (pl.startAt <= now ? '지금 일정' : '다음 일정') : tonight && leaveStep ? '오늘 밤 출발 · 내일' : '내일 첫 일정';
    const mode = Backtime.MODES[s.mode] || Backtime.MODES.none;
    const sub = [s.location ? U.esc(s.location) : '', s.mode !== 'none' ? `<span class="nw">${mode.label}${s.travelMin ? ' ' + U.durLabel(s.travelMin) : ''}</span>` : ''].filter(Boolean).join(' · ');
    const fill = steps.length > 1 ? (cur < 0 ? 1 : cur / (steps.length - 1)) : 0;
    const stepHtml = `<ol class="steps" style="--n:${steps.length};--fill:${fill.toFixed(3)}">${steps.map((st, i) =>
      `<li class="${cur < 0 || i < cur ? 'done' : i === cur ? (overdue ? 'now late' : 'now') : ''}"><i>${cur < 0 || i < cur ? Icon.svg('check', 12) : ''}</i><span>${st.label}</span><b>${tonight && U.ymd(st.at) === U.today() ? '<small>오늘</small>' : ''}${U.hm(st.at)}</b></li>`).join('')}</ol>`;
    const acts = [];
    if (s.mode === 'driver' && p.driverPhone) acts.push(`<a class="na light" href="${U.telLink(p.driverPhone)}">${Icon.svg('phone', 16)} ${U.esc(p.driverName || '기사')}님</a>`);
    // 영업사원은 직접 운전 → 장소가 있으면 길안내가 맨 앞 (브리핑은 그 옆). CEO플래너는 기사 차량이라 브리핑이 앞이었음
    else if (s.location && s.mode !== 'none' && !mode.trip) {
      acts.push(`<button class="na light" data-navgo="${s.id}">${Icon.svg('nav', 16)} 길안내</button>`);
      if (s.briefing && s.briefing.who) acts.push(`<button class="na" data-brief="${s.id}">${Icon.svg('file', 16)} 브리핑</button>`);
    }
    else if (s.briefing && s.briefing.who) acts.push(`<button class="na light" data-brief="${s.id}">${Icon.svg('file', 16)} 미팅 브리핑</button>`);
    else if (!priv && !this.solo()) acts.push(`<button class="na light" data-tabgo="chat">${Icon.svg('chat', 16)} 세일즈톡</button>`);   // 회사 안 회의: 길안내 대신
    const act = this.actualOf(s);
    const canArrive = !overdue && departed && !act.arriveAt && s.mode !== 'none' && !mode.trip && pl.startAt > now;
    if (overdue) acts.unshift(`<button class="na light" data-departed="${s.id}">${Icon.svg('check', 16)} 출발했어요</button>`);
    else if (canArrive) acts.unshift(`<button class="na light" data-arrived="${s.id}">${Icon.svg('check', 16)} 도착했어요</button>`);
    if (!priv) acts.push(`<button class="na" data-late="${s.id}">10분 늦어요</button>`);
    if (!overdue && !canArrive && s.mode === 'driver' && p.driverPhone && s.briefing && s.briefing.who) acts.push(`<button class="na" data-brief="${s.id}">${Icon.svg('file', 16)} 브리핑</button>`);
    const ack = !priv && !s.ackAt ? `<button class="next-ack" data-ack="${s.id}">${Icon.svg('check', 16)} 이 일정 확인했어요</button>` : '';
    return `<header class="hero">${top}
      <div class="next-card">
        <div class="nc-head"><div><small>${headLabel} ${s.start}</small><b>${priv ? Icon.svg('lock', 16) + ' ' : ''}${U.esc(s.title)}</b>${sub ? `<span>${sub}</span>` : ''}</div>
          <span class="pill ${overdue ? 'late' : ''}">${pill}</span></div>
        ${stepHtml}${this.driverLine(s)}
        <div class="nc-acts n${acts.length}">${acts.join('')}</div>${ack}
      </div></header>`;
  },

  dayList() {
    const isToday = this.day === U.today();
    const list = this.dayPlan(this.day);
    const legs = this.routeLegs();   // 실제 주소 거리로 잰 이동 시간이 있으면 그 값으로 (동선 계산과 같은 숫자)
    const warns = Backtime.conflictsOn(Store.list().map(x => legs[x.id] ? { ...x, travelMin: legs[x.id].min } : x), this.day);
    const now = new Date();
    const next = this.next();
    const head = `<div class="list-head">
        ${isToday ? '' : `<button class="link" data-today>${Icon.svg('left', 16)} 오늘</button>`}
        <h2>${isToday ? '오늘' : this.dateTitle(this.day)} ${list.length}건</h2>
        <button class="link" data-view="calendar">캘린더 ${Icon.svg('chevron', 16)}</button></div>${isToday ? this.routeBar() : ''}`;
    const rows = list.map(({ s, p }, i) => {
      const w = warns.find(x => x.b.id === s.id);
      let gap = '';
      if (i > 0) {
        if (w) gap = this.conflictGap(w, legs[s.id]);
        else if (legs[s.id] && s.mode !== 'none') gap = `<span></span><div class="tl-gap move">${Icon.mode(s.mode, 14)} ${this.legLabel(legs[s.id], (Backtime.MODES[s.mode] || {}).label || '')}</div>`;
        else if (s.mode !== 'none' && s.travelMin) { const adj = this.adjustedTo(s.id); gap = `<span></span><div class="tl-gap move">${Icon.mode(s.mode, 14)} 이동 ${U.durLabel(s.travelMin)} · ${U.esc((Backtime.MODES[s.mode] || {}).label || '')}${adj ? ` <b class="adj">${Icon.svg('check', 12)} ${adj}${adj.slice(-2) === '00' || adj.endsWith('5') ? '로' : '으로'} 조정됨</b>` : ''}</div>`; }
        else gap = '<span></span><div class="tl-gap"></div>';
      } else if (w) gap = this.conflictGap(w, legs[s.id]);
      const past = p.endAt < now;
      const isNext = next && next.s.id === s.id;
      const item = this.openId === s.id ? this.card(s, p, isNext) : past ? this.rowPast(s) : this.row(s, isNext);
      return `${gap}<span class="tl-t ${past ? 'past' : ''} ${isNext ? 'next' : ''}">${s.start}</span>${item}`;
    }).join('');
    // 2026-12-14 점검: 버튼이 일정 목록 맨 아래라 일정이 많으면 안 보였음 → 목록 바로 위로
    const planBtn = typeof DayPlanUI !== 'undefined' && this.day >= U.today()
      ? `<button class="add-day${rows ? ' slim' : ''}" data-dayplan>${Icon.svg('route', 17)} ${rows ? '이 날 갈 곳 더 넣어 한 번에 짜기' : '하루 일정 한 번에 짜기'}<small>${rows ? '이미 있는 일정은 피해서 출발 · 도착 시각 계산' : '갈 곳만 순서대로 넣으면 출발 · 도착 시각 자동 계산'}</small></button>` : '';
    return head + planBtn + (rows ? `<div class="tl">${rows}</div>` : '<div class="empty-day">이 날은 일정이 없어요.</div>') +
      `<button class="add-private" data-addprivate>${Icon.svg('plus', 16)} 개인 일정 추가</button>`;
  },

  /** 겹침: 두 일정 사이에 빨간 줄 하나 + 조정 요청 */
  /** 조정 요청 단계: none → asked(요청함) → seen(비서 확인 중) */
  adjustStage(id) {
    const msgs = Store.messages();
    const req = [...msgs].reverse().find(m => m.from === 'ceo' && m.ref === id && m.body.includes('조정'));
    if (!req) return 'none';
    return msgs.some(m => m.from === 'secretary' && m.ref === id && String(m.at) > String(req.at)) ? 'seen' : 'asked';
  },
  /** 비서가 미뤄서 해결된 일정 → "11:30으로 조정됨" */
  adjustedTo(id) {
    const m = [...Store.messages()].reverse().find(x => x.from === 'secretary' && x.ref === id && /미뤘어요/.test(x.body));
    const t = m && m.body.match(/시작을 (\d{1,2}:\d{2})/);
    return t && Store.get(id)?.start === t[1] ? t[1] : '';
  },

  conflictGap(w, leg) {
    const stage = this.adjustStage(w.b.id);
    const name = this.profile().secretaryName || '팀장';
    const txt = w.shortMin && !/겹/.test(w.msg) ? `이동 시간이<br>${w.shortMin}분 부족해요` : '앞 일정과<br>시간이 겹쳐요';
    const label = stage === 'seen' ? `${Icon.svg('check', 14)} ${U.esc(name)} 확인 중` : stage === 'asked' ? '조정 요청함' : '팀장에게 조정';
    // 둘 다 대표 개인 일정이면 비서가 조정할 일이 아님 → 버튼 없이 안내만
    // 2026-12-11 실사용: 버튼 없는 안내는 옆으로 놓으면 제목이 네 줄로 꺾였어요 → 위아래로 쌓고, 실제 걸리는 시간도 함께
    const took = leg ? `<small class="took">${leg.km}km · ${leg.src === 'est' ? '약 ' : ''}${U.durLabel(leg.min)} 걸려요${leg.src === 'live' ? ' (실시간 교통)' : leg.src === 'future' ? ' (출발 시각 교통 예상)' : ''}</small>` : '';
    const note = m => `<span></span><div class="tl-gap conflict" role="note"><i class="bar"></i><div class="cg col"><span>${txt.replace('<br>', ' ')}</span>${took}<small class="muted">${m}</small></div></div>`;
    if (this.solo()) return note('일정을 눌러 시간을 바꾸거나 고객에게 미리 연락해 주세요');
    if (w.a.visibility === 'private' && w.b.visibility === 'private') return note('개인 일정끼리라 팀장에겐 안 보여요');
    return `<span></span><div class="tl-gap conflict" role="note"><i class="bar"></i><div class="cg"><span title="${U.esc(w.msg)}">${txt}${took ? took.replace('class="took"', 'class="took in"') : ''}</span>
      <button class="${stage === 'seen' ? 'sent' : stage === 'asked' ? 'asked' : ''}" data-adjust="${w.b.id}" data-prev="${w.a.id}" ${stage !== 'none' ? 'disabled' : ''}>${label}</button></div></div>`;
  },

  rowPast(s) {
    // 2026-12-05 실사용 점검: 상담이 끝나도 '끝남'만 보여서, 차에 타기 전 가장 기억이 생생할 때 기록할 곳이 없었어요 → 한 번 누르기 기록
    const c = s.status !== 'cancelled' && this.custOf(s);
    const done = c && typeof Sales !== 'undefined' && Sales.visited(c.id, s.date);
    const rec = c && !done ? `<button class="tl-rec" data-visitnote="${U.esc(c.id)}">어땠어요? 기록</button>` : '';
    return `<div class="tl-item past"><span class="n">${U.esc(s.title)}</span>${rec || `<span class="done">${done ? '기록함' : '끝남'}</span>`}</div>`;
  },

  privTag() { return this.solo() ? '개인 일정' : "팀장에겐 '바쁨'"; },
  /** 내가 잡은 일정 (팀장이 넣어 준 일정은 '변경 요청'으로) → 시간 바꾸기 · 약속 취소를 바로 */
  mineSch(s) { return s.visibility !== 'private' && s.createdBy !== 'secretary' && U.at(s.date, s.end || s.start) > new Date(); },

  row(s, isNext) {
    const priv = s.visibility === 'private';
    if (priv) return `<div class="tl-item private" data-open="${s.id}"><span class="n">${Icon.svg('lock', 14)} ${U.esc(s.title)}</span><span class="tag">${this.privTag()}</span></div>`;
    const bits = [s.location ? U.esc(s.location) : '', s.end ? `${s.end}까지` : '', s.briefing && s.briefing.who ? '브리핑 있음' : ''].filter(Boolean).join(' · ');
    return `<div class="tl-item ${isNext ? 'is-next' : ''}" data-open="${s.id}"><span class="n">${U.esc(s.title)}<small>${s.ackAt ? '' : '<em>확인 대기</em>' + (bits ? ' · ' : '')}${bits}</small></span>
      ${s.ackAt ? `<span class="ok" aria-label="확인함">${Icon.svg('check', 16)}</span>` : `<button class="mini" data-ack="${s.id}">확인</button>`}</div>`;
  },

  card(s, p, isNext) {
    const priv = s.visibility === 'private';
    const mode = Backtime.MODES[s.mode] || Backtime.MODES.none;
    const go = s.mode !== 'none';
    const now = new Date();
    const steps = go ? p.items.filter(it => !['start', 'end'].includes(it.kind)) : [];
    const route = steps.length ? `<ol class="route">${steps.map(it =>
      it.kind === 'wake' && it.at > now   // 기상: '준비 50분 · 바꾸기' 단추 하나로 (이날만 준비 시간 바꾸기)
        ? `<li class="wake"><b>${U.hm(it.at)}</b><span>${U.esc(it.title)} <button class="prep-day" data-prepday="${s.date}" aria-label="이날만 준비 시간 바꾸기">${U.esc(it.detail || '')} · ${this.prepDays()[s.date] ? '이날만' : '바꾸기'}</button></span></li>`
        : `<li class="${it.kind} ${it.at < now ? 'done' : ''}"><b>${U.hm(it.at)}</b><span>${U.esc(it.title)}${it.detail ? ` <small>${U.esc(it.detail)}</small>` : ''}</span></li>`).join('')}</ol>` : '';
    const badge = priv ? `<span class="tag">${this.privTag()}</span>` : this.solo() && s.ackAt ? '' : s.ackAt ? '<span class="badge ok">확인함</span>' : '<span class="badge warn">확인 대기</span>';
    const acts = [];
    if (!priv && !s.ackAt) acts.push(`<button class="primary" data-ack="${s.id}">확인</button>`);
    if (s.briefing && s.briefing.who) acts.push(`<button data-brief="${s.id}">${Icon.svg('file', 16)} 브리핑</button>`);
    if (s.location && go) acts.push(`<button data-navgo="${s.id}">${Icon.svg('nav', 16)} 길안내</button>`);
    const soon = !priv && s.date <= U.addDays(U.today(), 1) && this.meetList(s.date).some(x => x.s.id === s.id);   // 오늘 · 내일 약속이면 확인 문자
    if (soon) acts.push(`<button data-meetmsg="${s.id}">${Icon.svg(this.meetSent(s) ? 'check' : 'chat', 16)} ${this.meetSent(s) ? '확인 문자 보냄' : '확인 문자'}</button>`);
    if (this.mineSch(s)) acts.push(...(s.trip ? [] : [`<button data-retime="${s.id}">${Icon.svg('clock', 16)} 시간 바꾸기</button>`]), `<button class="danger" data-cancelsch="${s.id}">약속 취소</button>`);
    else if (!priv && this.solo()) { /* 끝난 일정 · 알릴 팀장 없음 */ }
    else if (!priv) acts.push(`<button data-postpone="${s.id}" ${this.sentAbout(s.id, '미뤄') ? 'disabled' : ''}>${this.sentAbout(s.id, '미뤄') ? '변경 요청 보냄' : '변경 요청'}</button>`);
    else acts.push(`<button data-delprivate="${s.id}">삭제</button>`);
    return `<article class="card ${isNext ? 'is-next' : ''} ${priv ? 'private' : ''}">
      <div class="card-top"><span class="n"><strong>${priv ? Icon.svg('lock', 16) + ' ' : ''}${U.esc(s.title)}</strong><small>${[`${s.start}–${s.end}`, s.location ? U.esc(s.location) : '', go ? mode.label : ''].filter(Boolean).join(' · ')}</small></span>${badge}</div>
      ${route}<div class="card-actions">${acts.join('')}</div>
      <button class="fold" data-fold>접기</button></article>`;
  },

  /* ── 캘린더: 로드플래너 캘린더와 같은 틀 (2026-11-29)
     맨 위 '2026년 11월' · 오늘 · ◀ ▶ → 한 달 달력(날짜마다 일정 종류 색 점)
     날짜를 누르면 그 주 바로 아래에 그날 일정이 펼쳐지고, 그 주가 화면 맨 위로 올라와요 (스크롤 안 해도 보이게)
     영업사원용 표시: 확인 대기 있는 날 주황 점 · 일정 겹치는 날 빨간 줄 · 개인 일정 자물쇠 */
  CAL_COLORS: { meeting: '#2A3D5C', external: '#A7864B', dinner: '#2E7D5B', golf: '#6F8F22', trip: '#2F6FB0', event: '#0E7C86', personal: '#5B54B8' },
  CAL_LEGEND: [['external', '고객 미팅'], ['meeting', '회의'], ['dinner', '식사'], ['event', '행사'], ['personal', '개인']],
  calSel: null, calY: null, calM: null, calScroll: null,
  calColor(s) { return this.CAL_COLORS[s.category] || this.CAL_COLORS.external; },
  calLive(ymd) { return Store.byDate(ymd).filter(s => s.status !== 'cancelled'); },
  calYmd(y, m, d) { return `${y}-${String(m + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`; },
  /** 달력을 처음 열 때: 보고 있던 날(this.day)이 있는 달 · 그날 선택 */
  calOpen() {
    this.calSel = this.day || U.today();
    const d = U.at(this.calSel, '00:00');
    this.calY = d.getFullYear(); this.calM = d.getMonth();
  },
  /** 달 넘기기: 이번 달이면 오늘, 아니면 그달 1일을 골라 둠 (고른 날 일정이 늘 달력 안에 펼쳐지게) */
  calShift(n) {
    const d = new Date(this.calY, this.calM + n, 1);
    this.calY = d.getFullYear(); this.calM = d.getMonth();
    const today = U.today();
    this.calSel = today.slice(0, 7) === this.calYmd(this.calY, this.calM, 1).slice(0, 7) ? today : this.calYmd(this.calY, this.calM, 1);
  },
  /** 그리고 난 뒤 스크롤: 'head' = 달력 맨 위, 'sel' = 고른 날이 있는 주 */
  calAfter() {
    const what = this.calScroll; this.calScroll = null;
    if (!what) return;
    const el = document.querySelector(what === 'sel' ? '.cv-wk.has-sel' : '.cv');
    if (el) el.scrollIntoView({ block: 'start', behavior: what === 'sel' ? 'smooth' : 'auto' });
  },

  calCell(ymd, d, wd, today, all) {
    const list = this.calLive(ymd);
    const wait = list.some(s => !s.ackAt && s.visibility !== 'private' && s.status !== 'done' && ymd >= today);
    const clash = list.length > 1 && Backtime.conflictsOn(all, ymd).length > 0;
    const dots = list.slice(0, 3).map(s => `<i style="background:${this.calColor(s)}"></i>`).join('') + (list.length > 3 ? '<b>+</b>' : '');
    const cls = ['cv-cell', ymd === this.calSel ? 'sel' : '', ymd === today ? 'today' : '', wd === 0 ? 'sun' : wd === 6 ? 'sat' : '', ymd < today ? 'past' : '', clash ? 'clash' : ''].filter(Boolean).join(' ');
    const [, mm] = ymd.split('-').map(Number);
    const say = [`${mm}월 ${d}일`, list.length ? `일정 ${list.length}건` : '', wait ? '확인 대기 있음' : '', clash ? '시간 겹침' : ''].filter(Boolean).join(', ');
    return `<button type="button" class="${cls}" data-cal-sel="${ymd}" aria-pressed="${ymd === this.calSel}" aria-label="${say}">
      <span class="cv-n">${d}${wait ? '<em class="cv-wait" aria-hidden="true"></em>' : ''}</span><span class="cv-dots">${dots}</span></button>`;
  },

  /** 고른 날 일정 — 그 주 바로 아래에 펼쳐지는 칸 */
  calDay(sel, today, all) {
    const selList = this.calLive(sel);
    const rows = selList.map(s => {
      const priv = s.visibility === 'private';
      const sub = [s.end ? `${s.end}까지` : '', s.location ? U.esc(s.location) : ''].filter(Boolean).join(' · ');
      const tag = priv ? `<span class="cv-tag priv">${this.privTag()}</span>`
        : s.status === 'done' || sel < today ? '<span class="cv-tag done">끝남</span>'
        : this.solo() && s.ackAt ? '' : s.ackAt ? `<span class="cv-tag ok">${Icon.svg('check', 12)} 확인함</span>` : '<span class="cv-tag wait">확인 대기</span>';
      return `<button type="button" class="cv-row" data-cal-open="${s.id}" data-date="${sel}">
        <span class="cv-t">${s.start}</span><span class="cv-bar" style="background:${this.calColor(s)}"></span>
        <span class="cv-body"><b>${priv ? Icon.svg('lock', 13) + ' ' : ''}${U.esc(s.title)}</b><small>${sub}</small></span>${tag}</button>`;
    }).join('');
    const selClash = selList.length > 1 ? Backtime.conflictsOn(all, sel).length : 0;
    return `<section class="cv-list" aria-live="polite">
        <div class="cv-list-h"><b>${sel === today ? '오늘' : this.dateTitle(sel)}</b><span>${selList.length ? `일정 ${selList.length}건` : ''}</span></div>
        ${selClash ? `<p class="cv-clash">${Icon.svg('alert', 14)} 이 날 시간이 겹치는 일정이 있어요</p>` : ''}
        ${rows || '<div class="cv-empty">이 날은 일정이 없어요</div>'}
        ${selList.length ? `<button type="button" class="cv-go" data-pick="${sel}">이 날 동선 · 출발 시간 보기</button>` : ''}
      </section>`;
  },

  calendar() {
    if (this.calY === null || !this.calSel) this.calOpen();
    const y = this.calY, m = this.calM, today = U.today();
    const lead = new Date(y, m, 1).getDay();            // 일요일 시작
    const days = new Date(y, m + 1, 0).getDate();
    const all = Store.list();
    // 한 주(7칸)씩 묶어서, 고른 날이 있는 주 바로 아래에 그날 일정을 끼워 넣어요
    const slots = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => i + 1)];
    while (slots.length % 7) slots.push(null);
    let weeks = '';
    for (let w = 0; w < slots.length; w += 7) {
      const wk = slots.slice(w, w + 7);
      const hasSel = wk.some(d => d && this.calYmd(y, m, d) === this.calSel);
      const cells = wk.map((d, i) => d ? this.calCell(this.calYmd(y, m, d), d, i, today, all) : '<span class="cv-cell blank" aria-hidden="true"></span>').join('');
      weeks += `<div class="cv-wk ${hasSel ? 'has-sel' : ''}">${cells}</div>${hasSel ? this.calDay(this.calSel, today, all) : ''}`;
    }

    return `<div class="cv">
      <div class="cv-head">
        <h2>${y}년 ${m + 1}월</h2>
        <span class="cv-arrows">
          <button type="button" class="cv-today" data-cal-today>오늘</button>
          <button type="button" data-cal-shift="-1" aria-label="이전 달">${Icon.svg('left', 18)}</button>
          <button type="button" data-cal-shift="1" aria-label="다음 달">${Icon.svg('chevron', 18)}</button>
        </span>
      </div>
      <div class="cv-month">
        <div class="cv-week" aria-hidden="true"><span class="sun">일</span><span>월</span><span>화</span><span>수</span><span>목</span><span>금</span><span class="sat">토</span></div>
        ${weeks}
      </div>
      <div class="cv-legend" aria-hidden="true">${this.CAL_LEGEND.map(([k, t]) => `<span><i style="background:${this.CAL_COLORS[k]}"></i>${t}</span>`).join('')}<span><em class="cv-wait"></em>확인 대기</span></div>
      <button type="button" class="cv-back" data-view="timeline">${Icon.svg('list', 15)} 오늘 일정으로 돌아가기</button>
    </div>`;
  },

  // ───────── 비서톡 ─────────
  QUICK: ['확인했어요', '방문 끝났어요', '10분 늦어요', '견적 · 조건 확인 부탁드려요', '계약 진행해도 될까요?', '전화 주세요'],
  /** 세일즈톡: 오늘 남긴 고객 기록 중 가장 최근 것 (아직 팀에 안 보낸 것) — 다시 칠 필요 없이 한 번에 보고 (2026-12-19) */
  lastRecord() {
    if (typeof SalesStore === 'undefined' || !SalesStore.data) return null;
    let sent = ''; try { sent = localStorage.getItem('sp_rec_sent') || ''; } catch { /* */ }
    const a = (SalesStore.data.activities || []).find(x => x.date === U.today() && x.by !== 'auto' && x.body && x.body.text && !x.body.message && ['visit', 'call', 'memo'].includes(x.kind));
    if (!a || a.id === sent) return null;
    const c = (SalesStore.data.customers || []).find(x => x.id === a.customerId);
    return c ? { a, c } : null;
  },
  recText(r) {
    const kind = r.a.kind === 'visit' ? '방문 기록' : r.a.kind === 'call' ? '통화 기록' : '메모';
    return `[${kind}] ${r.c.name}${r.c.stage ? ' (' + r.c.stage + ')' : ''}\n${String(r.a.body.text).trim().slice(0, 600)}`;
  },
  recChip() {
    const r = this.lastRecord();
    return r ? `<button class="rec" data-rec="${U.esc(r.a.id)}">${Icon.svg('file', 14)} 방금 기록 보내기 · ${U.esc(r.c.name)}</button>` : '';
  },
  chat() {
    const msgs = Store.messages();
    this.seenMsgs = msgs.length;
    localStorage.setItem('CEOP_SEEN_CEO', String(msgs.length));
    const name = this.profile().secretaryName || '팀장';
    const list = msgs.map(m => {
      const ref = m.ref && Store.get(m.ref);
      return `<div class="msg ${m.from === 'ceo' ? 'me' : 'them'} ${m.urgent ? 'urgent' : ''}">${U.esc(m.body)}${ref && m.from !== 'ceo' ? `<button class="ref" data-goto="${U.esc(m.ref)}">${Icon.svg('calendar', 14)} 일정 보기</button>` : ''}<small>${m.urgent ? '긴급 · ' : ''}${U.hm(new Date(m.at))}</small></div>`;
    }).join('') || `<p class="muted small" style="text-align:center">${U.esc(name)}님과 주고받은 메시지가 여기에 표시돼요.<br>방문 루트 · 고객 배정 · 공지도 여기로 와요.</p>`;
    if (Store.mode === 'supabase' && !Store.companyId) return `<header class="page-head"><h1>세일즈톡</h1><p>팀과 주고받는 곳</p></header>
      <div class="empty-note"><p>혼자 쓰는 중이라 대화할 팀이 없어요.</p><p class="muted small">회사에 들어가면 팀장님의 방문 루트 · 고객 배정 · 공지가 여기로 와요. 팀장님께 회사 코드를 받아 새 아이디로 가입해 주세요.</p></div>`;
    return `<header class="page-head"><h1>세일즈톡</h1><p>${U.esc(name)}</p></header>
      <div class="chat">${list}</div>
      <div class="composer"><div class="quick">${this.recChip()}${this.QUICK.map(q => `<button data-quick="${U.esc(q)}">${U.esc(q)}</button>`).join('')}</div>
      <form id="chatForm"><input name="body" placeholder="메시지 입력" autocomplete="off" aria-label="메시지"><button class="btn primary" aria-label="보내기">${Icon.svg('send', 18)}</button></form></div>`;
  },

  updateChatDot() {
    const btn = document.querySelector('#tabs button[data-tab="chat"]');
    if (!btn) return;
    btn.querySelector('.dot')?.remove();
    const unread = Store.messages().slice(this.seenMsgs).some(m => m.from !== 'ceo');
    if (unread && this.tab !== 'chat') btn.insertAdjacentHTML('beforeend', '<span class="dot"></span>');
  },

  // ───────── 긴급 ─────────
  sos() {
    const p = this.profile();
    return `<header class="page-head"><h1>긴급</h1><p>누르면 바로 연결돼요</p></header>
      <div class="list">
        <button class="list-row danger" data-urgent><span class="ico">${Icon.svg('siren', 22)}</span><span class="t"><b>팀장에게 긴급 요청</b><small>'지금 바로 연락 주세요'를 바로 보내요</small></span></button>
        <a class="list-row" href="${U.telLink(p.secretaryPhone)}"><span class="ico">${Icon.svg('phone', 22)}</span><span class="t"><b>${U.esc(p.secretaryName || '팀장')}에게 전화</b><small class="num">${U.esc(p.secretaryPhone || '번호를 내 정보에서 입력하세요')}</small></span></a>
        <a class="list-row" href="${U.telLink(p.driverPhone)}"><span class="ico">${Icon.svg('car', 22)}</span><span class="t"><b>${U.esc(p.driverName || '기사님')}에게 전화</b><small class="num">${U.esc(p.driverPhone || '번호를 내 정보에서 입력하세요')}</small></span></a>
      </div>
      <p class="list-note">긴급 요청은 본사 웹 맨 위에 빨간 띠로 바로 표시돼요.</p>`;
  },

  // ───────── 내 정보 ─────────
  me() {
    const p = this.profile();
    const n = this.notifState();
    const ps = Plan.state();
    const person = (initial, name, role, phone, chat) => `<div class="person"><span class="av">${U.esc(initial)}</span>
      <span class="who"><b>${U.esc(name)}</b><span>${role} · ${U.esc(phone || '연락처 없음')}</span></span>
      ${phone ? `<a class="sq call" href="${U.telLink(phone)}" aria-label="${U.esc(name)}에게 전화">${Icon.svg('phone', 18)}</a>` : ''}
      ${chat ? `<button class="sq" data-tabgo="chat" aria-label="${U.esc(name)}에게 세일즈톡">${Icon.svg('chat', 18)}</button>` : `<a class="sq" href="sms:${String(phone || '').replace(/[^0-9+]/g, '')}" aria-label="${U.esc(name)}에게 문자">${Icon.svg('sms', 18)}</a>`}</div>`;
    const row = (attrs, label, value, sub) => `<button class="set-row" ${attrs}><span class="l">${label}${sub ? `<small>${sub}</small>` : ''}</span><span class="v">${U.esc(value)}${Icon.svg('chevron', 16)}</span></button>`;
    const notifRow = n === 'unsupported' ? '' : n === 'granted'
      ? `<div class="set-row static"><span class="l">기상 · 출발 알림<small>미리 깨워 드려요</small></span><span class="switch on" aria-hidden="true"></span></div>`
      : `<button class="set-row" data-notif><span class="l">기상 · 출발 알림<small class="warn">${n === 'denied' ? '차단돼 있어요 — 눌러서 방법 보기' : '꺼져 있어요 — 켜 두면 미리 깨워 드려요'}</small></span><span class="switch" aria-hidden="true"></span></button>`;
    const sizes = `<div class="set-row static"><span class="l">글자 크기</span><span class="seg-mini" role="group" aria-label="글자 크기">${Object.entries(this.SIZES).map(([k, [l]]) => `<button class="sz-${k}" data-size="${k}" aria-pressed="${this.size() === k}">${l}</button>`).join('')}</span></div>`;
    const off = typeof CareUI !== 'undefined' && typeof Sales !== 'undefined' && SalesStore.data.templateId ? CareUI.offSet() : null;
    return `<header class="page-head"><h1>내 정보</h1></header>
      <div class="me">
        <div class="me-card"><span class="av big">${U.esc((p.name || '영').slice(0, 1))}</span>
          <span class="who"><b>${U.esc(p.name || '영업사원')}</b><small>${Store.myLogin ? '아이디 ' + U.esc(Store.myLogin) : '데모 계정'}${Store.mode === 'supabase' ? (Store.companyId ? ' · 회사 소속' : ' · 혼자 쓰는 중') : ''}</small></span>
          <span class="plan-badge ${ps.plan}">${U.esc(Plan.NAMES[ps.plan])}</span></div>
        <section class="group"><h2>함께 일하는 사람</h2><div class="box">
          ${Store.mode === 'supabase' && !Store.companyId ? '<p class="muted small" style="margin:8px 12px">혼자 쓰는 중이에요. 팀장 · 거래처 연락처는 고객 탭에 넣어 두면 통화 기록이 자동으로 남아요.</p>' : person((p.secretaryName || '팀').slice(0, 1), p.secretaryName || '팀장', '팀장', p.secretaryPhone, true)}
          ${row('data-edit="contacts"', '연락처 고치기', '')}</div></section>
        <section class="group"><h2>영업</h2><div class="box">
          ${row('data-changeind', '업종', typeof Sales !== 'undefined' ? Sales.templateName() : '', typeof Sales !== 'undefined' && SalesStore.data.templateId ? Sales.typeOf().name + ' — 메뉴 · 단계 · 알림이 여기에 맞춰져요' : '')}
          ${row('data-report="1"', '오늘 마감 보고', '', this.solo() ? '방문 · 통화 · 단계 변화를 자동으로 정리해 드려요' : '방문 · 통화 · 단계 변화를 자동으로 정리해 팀장에게 보내요')}
          <div class="set-row static"><span class="l">자동 알림<small>다시 연락할 고객 아침 9시${this.meetOn() ? ' · 내일 약속 확인 오후 5시' : ''} · 마감 보고 저녁 6시</small></span></div>
          ${off ? `<div class="set-row static off-row"><span class="l">쉬는 날<small>급한 연락만 보여 드리고, 나머지는 다음 일하는 날 알려 드려요</small></span><span class="seg-mini" role="group" aria-label="쉬는 날">${[['sat', '토'], ['sun', '일'], ['hol', '공휴일']].map(([k, l]) => `<button data-off="${k}" aria-pressed="${off[k]}">${l}</button>`).join('')}</span></div>` : ''}</div></section>
        <section class="group"><h2>알림 · 화면</h2><div class="box">
          ${notifRow}
          ${row('data-edit="prep"', '아침 준비 · 출근 시간', `준비 ${U.durLabel(p.prepMin || 60)} · 출근 ${U.durLabel(p.commuteMin || 40)}`)}
          ${row('data-autonav', '차에 타면 자동 길안내', '', '차와 연결되면 다음 일정 장소로 내비가 켜져요')}
          ${window.Wake && Wake.supported() ? `<button class="set-row" data-wake aria-pressed="${Wake.enabled()}"><span class="l">'세리야'로 부르기<small>앱 화면이 켜져 있을 때 "세리야" 하고 부르면 바로 들어요</small></span><span class="switch${Wake.enabled() ? ' on' : ''}" aria-hidden="true"></span></button>` : ''}
          ${row('data-edit="name"', '이름', p.name || '')}
          ${sizes}</div></section>
        <section class="group"><h2>구독</h2><div class="box">
          ${Plan.isFree() ? `<div class="set-row"><span class="l">${U.esc(Plan.NAMES.free)}<small>${U.esc(Plan.summary())}</small></span></div>` : `<a class="set-row" href="${U.esc(Plan.payUrl())}"><span class="l">${U.esc(Plan.NAMES[ps.plan])}<small>${U.esc(Plan.summary())}${Plan.payNote() ? '<br>' + U.esc(Plan.payNote()) : ''}</small></span><span class="v strong">${ps.plan === 'ai' ? '연장' : 'AI 비서 결제'}${Icon.svg('chevron', 16)}</span></a>`}</div></section>
        ${Store.mode === 'demo' ? '' : `<section class="group"><div class="box"><button type="button" class="set-row logout-row" data-logout>로그아웃</button></div></section>`}
        <p class="me-foot">${Store.mode === 'demo' ? `<button data-reset>데모 데이터 처음으로</button>${Store.forcedDemo ? ' · <button data-exitdemo>데모 끝내기</button>' : ''} · ` : ''}<a href="privacy.html" target="_blank">개인정보 처리방침</a> · <button data-withdraw>회원 탈퇴</button> · 버전 1.0</p>
      </div>`;
  },

  editProfile(key) {
    const p = this.profile();
    const f = (name, label, val, type = 'text') => `<label>${label}<input name="${name}" type="${type}" value="${U.esc(val ?? '')}"></label>`;
    const body = {
      name: ['이름', f('name', '이름', p.name)],
      prep: ['아침 준비 · 출근 시간', `<label>기상부터 출발까지<select name="prepMin">${this.PREP.map(m => `<option value="${m}" ${Number(p.prepMin || 60) === m ? 'selected' : ''}>${U.durLabel(m)}</option>`).join('')}</select></label>`
        + `<label>집에서 회사까지 (사내 회의로 시작하는 날 기상 계산)<select name="commuteMin">${this.COMMUTE.map(m => `<option value="${m}" ${Number(p.commuteMin || 40) === m ? 'selected' : ''}>${U.durLabel(m)}</option>`).join('')}</select></label>`],
      contacts: ['연락처 고치기', f('ceoPhone', '내 휴대폰 (본사 웹 긴급 전화용)', p.ceoPhone, 'tel') + f('secretaryName', '팀장 이름', p.secretaryName) + f('secretaryPhone', '팀장 연락처', p.secretaryPhone, 'tel')],
    }[key];
    if (!body) return;
    const m = this.modal(`<h3>${body[0]}</h3><form id="pf"><div class="form-list">${body[1]}</div>
      <div class="modal-foot"><button type="button" class="btn" data-close>취소</button><button class="btn primary">저장</button></div></form>`);
    m.querySelector('#pf').addEventListener('submit', async e => {
      e.preventDefault();
      const patch = Object.fromEntries(new FormData(e.target));
      if (patch.prepMin) patch.prepMin = Number(patch.prepMin);
      if (patch.commuteMin) patch.commuteMin = Number(patch.commuteMin);
      if ('name' in patch && !String(patch.name).trim()) return U.toast('이름을 넣어 주세요');
      try { await Store.saveProfile(patch); m.remove(); U.toast('저장했어요'); this.render(); }
      catch (err) { U.toast('저장하지 못했어요: ' + (err.message || err)); }
    });
    m.querySelector('input,select')?.focus();
  },

  // ───────── 모달 ─────────
  modal(html) {
    const back = document.createElement('div');
    back.className = 'modal-back';
    back.innerHTML = `<div class="modal" role="dialog">${html}</div>`;
    // 글자 크게: 바깥 배경이 아니라 창 안쪽만 키움 (배경을 키우면 화면보다 넓어져 아이폰에서 옆이 잘림)
    const z = this.SIZES[this.size()][1], box = back.firstElementChild;
    if (z !== 1) this.fitZoom(box, z);
    back.addEventListener('click', e => { if (e.target === back || e.target.closest('[data-close]')) back.remove(); });
    document.body.appendChild(back);
    return back;
  },

  // ───────── 공지사항 (오른쪽 위 종) ─────────
  /** 아직 안 본 공지 수 — 마지막으로 연 시각보다 새 공지 */
  noticeSeen() {
    let seen = ''; try { seen = localStorage.getItem('CEOP_NOTICE_SEEN') || ''; } catch { /* */ }
    const acc = this.profile().noticeSeenAt || '';
    return acc > seen ? acc : seen;
  },
  unreadNotices() {
    const seen = this.noticeSeen();
    return Store.notices().filter(n => n.at > seen).length;
  },
  openNotices() {
    const list = Store.notices();
    const seen = this.noticeSeen();
    const d = iso => { const t = new Date(iso); return `${t.getFullYear()}.${t.getMonth() + 1}.${t.getDate()}`; };
    this.modal(`<div class="notices">
      <div class="sheet-head"><h3>공지사항</h3><button class="sq" data-close aria-label="닫기">${Icon.svg('x', 18)}</button></div>
      ${list.length ? `<ul class="notice-list">${list.map((n, i) => `<li>
        <details ${i === 0 ? 'open' : ''}><summary><span class="t">${n.pinned ? '<em>고정</em>' : ''}${n.at > seen ? '<i class="new">새 글</i>' : ''}<b>${U.esc(n.title)}</b></span><small>${d(n.at)}</small></summary>
        <p>${U.esc(n.body).replace(/\n/g, '<br>')}</p></details></li>`).join('')}</ul>`
        : '<p class="muted" style="padding:20px 0;text-align:center">아직 공지사항이 없어요.</p>'}
    </div>`);
    const latest = list.reduce((m, n) => n.at > m ? n.at : m, '');
    try { if (latest) localStorage.setItem('CEOP_NOTICE_SEEN', latest); } catch { /* */ }
    if (latest && latest > (this.profile().noticeSeenAt || '')) Store.saveProfile({ noticeSeenAt: latest }).catch(() => {});
    this.render();
  },

  briefing(id) {
    const s = Store.get(id); if (!s) return;
    const b = s.briefing || {};
    const row = (k, v) => v ? `<dt>${k}</dt><dd>${U.esc(v)}</dd>` : '';
    this.modal(`<div class="brief-head"><span class="ico">${Icon.svg('file', 22)}</span><div><h3>${U.esc(s.title)}</h3><p>${this.dateTitle(s.date)} ${s.start}${s.location ? ' · ' + U.esc(s.location) : ''}</p></div></div>
      <dl class="kv">${row(s.category === 'golf' ? '동반자' : '만날 분', b.who)}${row('회사 · 직함', b.company)}${row('목적', b.purpose)}${row('지난 미팅', b.last)}${row('메모', b.notes)}${row('준비물', b.bring)}</dl>
      <div class="modal-foot"><button class="btn primary" data-close>닫기</button></div>`);
  },

  /** 하루 마감 보고서: 자동으로 쓴 글을 보고 고친 뒤 복사하거나 세일즈톡으로 보냄 */
  openReport() {
    const visits = Store.byDate(U.today()).filter(s => s.status !== 'cancelled' && s.category === 'external');
    const rep = Sales.dayReport(U.today(), visits, this.profile().name);
    const m = this.modal(`<h3>오늘 마감 보고서</h3><p class="muted small" style="margin:0">방문 · 통화 · 기록을 모아 자동으로 썼어요. 고쳐서 보내도 돼요.</p>
      <textarea id="repText" rows="10" style="width:100%;margin:10px 0;font:inherit;border:1px solid var(--line);border-radius:10px;padding:10px">${U.esc(rep.text)}</textarea>
      <div class="modal-foot"><button class="btn" data-close>닫기</button><button class="btn" data-copy>복사</button><button class="btn primary" data-sendrep>${this.solo() ? '공유하기' : `${U.esc(this.profile().secretaryName || '팀장')}님께 보내기`}</button></div>`);
    const txt = () => m.querySelector('#repText').value.trim();
    m.querySelector('[data-copy]').onclick = async () => { try { await navigator.clipboard.writeText(txt()); U.toast('복사했어요'); } catch { U.toast('복사하지 못했어요. 글을 길게 눌러 복사해 주세요'); } };
    m.querySelector('[data-sendrep]').onclick = e => U.once(e.currentTarget, async () => { if (this.solo()) { if (await this.share(txt())) m.remove(); return; } try { await Store.send(txt().slice(0, 1000)); m.remove(); U.toast('세일즈톡으로 보냈어요'); } catch (e) { U.toast('보내지 못했어요: ' + (e.message || e)); } });
  },

  /** 고객 카드의 '다음 약속'이 이 일정을 가리키면 함께 고침 (15:00 약속을 옮겼는데 카드에 옛 시각이 남지 않게) */
  async nextOf(s, make) {
    const c = this.custOf(s), n = c && c.nextContact;
    if (!c) return null;
    // 시승 일정을 옮기거나 취소하면 카드의 시승 날짜(다음 날 연락의 기준)도 같이 (2026-12-29)
    const td = c.fields && c.fields.__testDrive, cur = Store.get(s.id), drive = !!(td && td.date === s.date && td.time === s.start);
    if (drive) { c.fields = { ...c.fields, __testDrive: cur && cur.status !== 'cancelled' ? { ...td, date: cur.date, time: cur.start } : null }; if (n && /^시승 다음 날/.test(n.task || '')) c.nextContact = null; }
    const same = n && n.date === s.date && (n.task || '').includes(s.start), v = make(same, n);
    if (v === undefined) { if (drive) await SalesStore.updateCustomer(c); return null; }
    c.nextContact = v; await SalesStore.updateCustomer(c); return c;
  },
  /** 내가 잡은 일정의 날짜 · 시작 바꾸기 — 걸리는 시간은 그대로 */
  retime(id) {
    const s = Store.get(id); if (!s) return;
    const min = t => { const [h, m] = String(t || '0:0').split(':').map(Number); return h * 60 + m; }, dur = Math.max(10, min(s.end) - min(s.start) || 60);
    const m = this.modal(`<h3>시간 바꾸기</h3><p class="muted small" style="margin:0">${U.esc(s.title)} · 지금 ${U.esc(this.dateTitle(s.date))} ${s.start}</p>
      <form id="rtForm"><div class="form-list">
          <label>날짜<input name="date" type="date" required value="${s.date}" min="${U.today()}"></label>
          <label>시작<input name="start" type="time" required value="${s.start}"></label></div>
        <p class="muted small" id="rtEnd" aria-live="polite" style="margin:8px 2px 0"></p>
        <div class="modal-foot"><button type="button" class="btn" data-close>닫기</button><button class="btn primary">바꾸기</button></div></form>`);
    const f = m.querySelector('#rtForm'), endOf = () => { const e = Math.min(min(f.start.value) + dur, 1439); return `${U.pad(Math.floor(e / 60))}:${U.pad(e % 60)}`; };
    const next = () => ({ ...s, date: f.date.value, start: f.start.value, end: endOf() });
    const hint = () => {
      if (!f.date.value || !f.start.value) return;
      const x = next(), w = Backtime.conflictsOn([...Store.byDate(x.date).filter(v => v.id !== id && v.status !== 'cancelled'), x], x.date).filter(v => v.a === x || v.b === x);
      m.querySelector('#rtEnd').innerHTML = `${x.start}–${x.end} · 출발 시각과 알람도 새 시간으로 다시 맞춰요` + (U.at(x.date, x.start) < new Date() ? '<br><b style="color:var(--signal)">지난 시각이에요</b>' : w.length ? `<br><b style="color:var(--signal)">주의: ${U.esc(w[0].msg)}</b>` : '');
    };
    f.addEventListener('input', hint); hint();
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const x = next(); if (x.date === s.date && x.start === s.start) return m.remove();
      if (U.at(x.date, x.start) < new Date()) return hint();
      const btn = f.querySelector('.primary'), when = v => `${v.date !== s.date || x.date !== s.date ? this.dateTitle(v.date) + ' ' : ''}${v.start}`;
      btn.disabled = true;
      try {
        const old = { ...s }, a = { ...(s.actual || {}) }; delete a.departAt; delete a.arriveAt;   // 옛 시각에 누른 '출발했어요'는 지움
        await Store.upsert({ ...x, actual: a });
        m.remove(); this.openId = null; this.render();
        await this.nextOf(old, (same, n) => same ? { date: x.date, task: n.task.replace(old.start, x.start) } : undefined).catch(err => console.error(err));
        const told = !this.solo() && await Store.send(`'${old.title}' 시간을 ${when(old)} → ${Assistant.ro(when(x))} 바꿨어요. 참고로 알려 드려요.`, { ref: id }).then(() => true, () => false);
        U.toast(`${Assistant.ro(when(x))} 바꿨어요${told ? ' · 팀장에게도 알렸어요' : ''}`);
        this.meetMoved(id, old);
      } catch (err) { btn.disabled = false; U.toast(window.Offline ? Offline.say(err) : '바꾸지 못했어요: ' + (err.message || err)); }
    });
  },
  /** 시간을 바꾼 뒤: 고객에게 보낼 글을 바로 보여 줌 (번호가 있을 때만) */
  meetMoved(id, old) { const s = Store.get(id), c = s && this.custOf(s); if (c && c.phone && typeof MsgDraft !== 'undefined') this.meetSend([{ s, c }], { date: old.date, start: old.start }); },
  /** 약속 취소 — 지우지 않고 '취소됨'으로 두고, 고객이 잊히지 않게 내일 다시 연락할 사람에 넣어 줌 */
  cancelSch(id) {
    const s = Store.get(id); if (!s) return;
    const c = this.custOf(s);
    const m = this.modal(`<h3>약속을 취소할까요?</h3><p class="muted small" style="margin:0">${U.esc(s.title)} · ${U.esc(this.dateTitle(s.date))} ${s.start}<br>출발 알람도 함께 꺼져요.</p>
      ${c ? `<label class="sp-chk" style="margin:14px 0 0"><input type="checkbox" id="cxNext" checked> <span>내일 ${U.esc(c.name)}님께 '약속 다시 잡기' 연락으로 넣기</span></label>` : ''}
      <div class="modal-foot"><button class="btn" data-close>그대로 두기</button><button class="btn primary" data-yes>약속 취소</button></div>`);
    m.querySelector('[data-yes]').onclick = async e => {
      const again = !!m.querySelector('#cxNext:checked'); e.target.disabled = true;
      try {
        await Store.upsert({ ...s, status: 'cancelled' });
        m.remove(); this.openId = null; this.render();
        await this.nextOf(s, (same, n) => again ? { date: U.addDays(U.today(), 1), task: `약속 다시 잡기${!same && n && n.date >= U.today() && !/^(시승 다음 날|약속 다시)/.test(n.task || '') ? ` · 그다음 ${n.date.slice(5).replace('-', '.')} ${n.task || '연락'}` : ''}`.slice(0, 80) } : same ? null : undefined).catch(err => console.error(err));
        const told = !this.solo() && await Store.send(`'${s.title}' (${this.dateTitle(s.date)} ${s.start}) 약속이 취소됐어요. 참고로 알려 드려요.`, { ref: id }).then(() => true, () => false);
        U.toast(`약속을 취소했어요${told ? ' · 팀장에게도 알렸어요' : ''}`);
      } catch (err) { e.target.disabled = false; U.toast(window.Offline ? Offline.say(err) : '취소하지 못했어요: ' + (err.message || err)); }
    };
  },

  addPrivate() {
    const m = this.modal(`<h3>개인 일정 추가</h3><p class="muted small" style="margin:0">${this.solo() ? '새 약속을 잡을 때 이 시간은 비켜서 추천해요.' : "팀장에게는 이 시간이 '바쁨'으로만 보여요."}</p>
      <form id="privForm">
        <div class="form-list">
          <label>제목<input name="title" required placeholder="예: 가족 행사"></label>
          <label>날짜<input name="date" type="date" required value="${this.day}"></label>
          <label>시작<input name="start" type="time" required value="18:00"></label>
          <label>종료<input name="end" type="time" required value="19:00"></label>
        </div>
        <div class="modal-foot"><button type="button" class="btn" data-close>취소</button><button class="btn primary">저장</button></div>
      </form>`);
    m.querySelector('#privForm').addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.target;
      if (f.end.value < f.start.value && !confirm(`끝나는 시간이 시작보다 빨라요.\n다음 날 ${f.end.value}에 끝나는 일정으로 저장할까요?`)) return;
      await U.once(f, async () => { try {
        await Store.upsert({ title: f.title.value.trim(), category: 'personal', date: f.date.value, start: f.start.value, end: f.end.value, mode: 'none', visibility: 'private', location: '', briefing: {}, status: 'scheduled', ackAt: new Date().toISOString() });
        m.remove(); U.toast('개인 일정을 저장했어요');
      } catch (err) { U.toast('저장하지 못했어요: ' + (err.message || err)); } });
    });
    m.querySelector('[name=title]').focus();
  },

  // ───────── AI 비서 (데모: 정해진 말투만 · 서버 연결 후 실제 AI로 교체) ─────────
  /** AI 비서 예시 — 고객 말 2개 + 일정 말 2개 (고객 이름은 내 고객에서) */
  /** 추천 문구 — 지금 상황 · 방금 한 말에 맞춰 (js/shared/ai-hints.js) */
  aiExamples(last) {
    if (window.AIHints) {
      try {
        const ok = !!(window.CustAI && typeof Sales !== 'undefined' && typeof SalesStore !== 'undefined' && SalesStore.loaded && SalesStore.data.templateId);
        const picks = ok && typeof CareUI !== 'undefined' ? CareUI.picks().map(p => p.c.name) : [];
        return AIHints.pick({ now: new Date(), schedules: Store.list(), customers: ok ? Sales._kit.mine() : [], picks, cust: ok,
          visited: (id, d) => { try { return Sales.visited(id, d); } catch { return false; } }, last });
      } catch (e) { console.error(e); }
    }
    let nm = '';
    try { const ps = typeof CareUI !== 'undefined' && SalesStore.loaded ? CareUI.picks() : []; nm = ps[0] ? ps[0].c.name : (Sales._kit.mine()[0] || {}).name || ''; } catch { /* */ }
    const cust = window.CustAI ? ['오늘 누구한테 연락해?', nm ? `${nm} 통화했고 다음 주 화요일 다시 연락` : ''] : [];
    return cust.filter(Boolean).concat(Assistant.EXAMPLES.slice(0, 2), Assistant.EXAMPLES.slice(2, 3)).slice(0, 5);
  },

  /** AI 비서 — 고객 말 처리 (js/shared/cust-ai.js 가 알아들은 것) */
  custAsk(ci, add, back) {
    const K = Sales._kit, t = K.tpl(), td = K.today(), esc = U.esc, word = Templates.word(t, 'visit');
    const close = () => back.remove();
    const btn = (label, attr, cls) => `<button type="button" class="btn ${cls || ''}" ${attr}>${esc(label)}</button>`;
    if (ci.kind === 'list') {
      const ps = CareUI.picks();
      if (!ps.length) return add('v-bot', '오늘은 꼭 연락할 사람이 없어요. 홈의 \'식는 고객\'을 한 번 보세요.');
      const card = add('v-card', `<span class="k">오늘 연락할 사람 ${ps.length}${Templates.type(t).id === 'personal' ? '명' : '곳'}</span>
        <ul class="ai-cust">${ps.slice(0, 8).map(p => `<li><button type="button" data-open="${esc(p.c.id)}"><b>${esc(p.c.name)}</b><small>${esc(p.why)}</small></button>
          ${p.c.phone ? `<a class="btn" href="tel:${esc(String(p.c.phone).replace(/[^0-9+]/g, ''))}" data-call="${esc(p.c.id)}">전화</a>` : ''}</li>`).join('')}</ul>
        ${ps.length > 8 ? `<p class="muted small">외 ${ps.length - 8}명 · 홈에서 모두 보기</p>` : ''}`);
      card.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => { close(); Sales.openCustomer(b.dataset.open); }));
      card.querySelectorAll('[data-call]').forEach(a => a.addEventListener('click', () => { const c = Sales.customer(a.dataset.call); if (c) K.markCall(c.id); close(); }));
      return;
    }
    if (ci.kind === 'vows') {
      const l = Vows.gather(K.mine(), td); if (!l.length) return add('v-bot', '지킬 약속이 없어요. 통화하고 "금요일까지 자료 보내 드리기로"처럼 말해 주시면 챙겨 둘게요.');
      const card = add('v-card', `<span class="k">내가 한 약속 ${l.length}건</span><ul class="ai-cust">${l.slice(0, 8).map(h => `<li><button type="button" data-open="${esc(h.c.id)}"><b>${esc(h.c.name)}</b><small>${esc(h.x.t)} · ${esc(Vows.when(h.x, td))}</small></button></li>`).join('')}</ul>${l.length > 8 ? `<p class="muted small">외 ${l.length - 8}건 · 고객 탭 '내 약속'에서 모두 보기</p>` : ''}`);
      card.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => { close(); Sales.openCustomer(b.dataset.open); }));
      return;
    }
    const c = ci.c, nm = esc(c.name);
    if (ci.kind === 'open') { add('v-bot', `${nm}님 카드를 열게요`); setTimeout(() => { close(); Sales.openCustomer(c.id); }, 350); return; }
    if (ci.kind === 'msg') {
      add('v-bot', `${nm}님에게 보낼 문자를 열게요. 보내기 전에 한 번 확인해 주세요`);
      setTimeout(() => { close(); K.reviewSend([{ c, reason: K.reasonOf(c) }], 'care', ''); }, 350); return;
    }
    if (ci.kind === 'log' || ci.kind === 'next') {
      add('v-bot', ci.kind === 'log' ? `${nm}님 ${ci.how === 'meet' ? esc(word) : '통화'} 기록을 정리했어요. 맞는지 보고 저장해 주세요` : `${nm}님 다음 연락을 정리했어요`);
      setTimeout(() => { close(); K.noteSheet(c.id, null, { call: ci.kind === 'log' && ci.how === 'call', visit: ci.kind === 'log' && ci.how === 'meet', text: ci.text || '', mood: ci.mood || null }); }, 350); return;
    }
    if (ci.kind === 'memo') {
      if (!ci.text) return add('v-bot', `${nm}님에 대해 무엇을 남길까요? 예: "${nm} 메모: 점심시간 통화 편함"`);
      const card = add('v-card', `<span class="k">확인해 주세요</span><b>${nm}님 기억할 것</b><ul><li>${esc(ci.text)}</li></ul><div class="ai-do">${btn('취소', 'data-no')}${btn('남기기', 'data-yes', 'primary')}</div>`);
      card.querySelector('[data-no]').addEventListener('click', () => { card.querySelector('.ai-do').innerHTML = '<span class="muted small">취소했어요</span>'; });
      card.querySelector('[data-yes]').addEventListener('click', ev => U.once(ev.currentTarget, async () => {
        try { await SalesStore.addActivity(c, 'memo', { text: ci.text.slice(0, 300) }, 'user', td); card.querySelector('.ai-do').innerHTML = `<span class="ok">${Icon.svg('check', 15)} 남겼어요</span>`; this.render && this.render(); }
        catch (e) { U.toast('남기지 못했어요: ' + (e.message || e)); }
      }));
      return;
    }
    if (ci.kind === 'won') {
      const win = Templates.winStage(t);
      if (c.stage === win || t.stages.indexOf(c.stage) > t.stages.indexOf(win)) return add('v-bot', `${nm}님은 이미 '${esc(c.stage)}' 단계예요`);
      const card = add('v-card', `<span class="k">확인해 주세요</span><b>${nm}님 ${esc(win)}</b><ul><li>단계: ${esc(c.stage)} → ${esc(win)}</li><li>뒤이은 관리 알림이 자동으로 잡혀요</li></ul><div class="ai-do">${btn('취소', 'data-no')}${btn('이대로 바꾸기', 'data-yes', 'primary')}</div>`);
      card.querySelector('[data-no]').addEventListener('click', () => { card.querySelector('.ai-do').innerHTML = '<span class="muted small">취소했어요</span>'; });
      card.querySelector('[data-yes]').addEventListener('click', ev => U.once(ev.currentTarget, async () => {
        try {
          const r = Templates.moveStage(t, c, win, td, 'user'); Object.assign(c, r.customer);
          await SalesStore.addActivity(c, 'stage', { from: r.activity.from, to: r.activity.to }, 'user', td);
          await K.stageHook(t, c, win, td); await SalesStore.updateCustomer(c);
          card.querySelector('.ai-do').innerHTML = `<span class="ok">${Icon.svg('check', 15)} ${esc(win)}(으)로 바꿨어요</span>`; this.render && this.render();
        } catch (e) { U.toast('바꾸지 못했어요: ' + (e.message || e)); }
      }));
    }
  },

  /** AI 비서 '세리' (2026-12-11 이름 붙임). o.ask: 바로 처리할 말 ('세리야 ○○' 로 부른 경우) · o.called: '세리야'로 부름 */
  openAI(o = {}) {
    if (document.querySelector('.voice-back')) return;
    if (window.Wake) Wake.stop();   // 마이크는 한 곳만
    // 말 한마디는 폰 안 규칙 해석기라 누구나 무료 (2026-12-10). 유료 AI 비서는 명함 읽기 · AI 문자 초안
    const SR0 = window.SpeechRecognition || window.webkitSpeechRecognition;
    // 고음질 서버 받아쓰기(js/shared/voice-stt.js): 로그인한 실제 계정에서만 · 안 되면 기기 받아쓰기
    const cfg = window.CEOP_CONFIG || {};
    const vo = { url: cfg.SUPABASE_URL, anon: cfg.SUPABASE_KEY, app: 'ceo',
      token: async () => { const { data } = await Store.client.auth.getSession(); return data?.session?.access_token || ''; } };
    // 개인정보처리방침 변경(OpenAI 추가) 시행일 2026-11-23 부터 사용 (방침의 '시행 7일 전 알림' 약속)
    const svOk = typeof ServerVoice !== 'undefined' && ServerVoice.supported() && Store.client && Store.mode !== 'demo' && Date.now() >= Date.parse('2026-11-23T00:00:00+09:00');
    const SR = SR0 || svOk;
    const back = document.createElement('div');
    back.className = 'voice-back';
    back.innerHTML = `<div class="voice" role="dialog" aria-label="AI 비서 세리">
      <div class="v-head"><span class="v-ava"></span><span class="v-state"><i></i><span id="vState">${SR ? '듣고 있어요' : '적어 주시면 일정을 바꿔 드려요'}</span></span>
        <span class="v-head-r">${window.Buddy ? `<button class="v-snd" data-snd aria-label="목소리 켜고 끄기"></button>` : ''}<button class="v-close" data-close aria-label="닫기">${Icon.svg('x', 20)}</button></span></div>
      ${window.Buddy ? '<div class="v-stage"></div>' : ''}
      <div class="v-log" id="aiLog"><p class="v-bot">세리예요. 무엇을 도와드릴까요?${Store.mode === 'demo' ? '<br><small>데모라 정해진 말투만 알아들어요</small>' : ''}</p></div>
      <div class="v-bottom">
        <div class="v-ex" id="aiEx"></div>
        <form id="aiForm" class="v-type" ${SR ? 'hidden' : ''}><input name="q" placeholder="예: 남궁진 통화했고 다음 주 화요일 다시 연락" autocomplete="off" aria-label="AI 비서에게 적기"><button aria-label="보내기">${Icon.svg('send', 18)}</button></form>
        ${SR ? `<button type="button" class="v-mic" data-mic aria-label="말하기">${Icon.svg('mic', 34)}</button>
        <p class="v-hint">말이 끝나면 저절로 멈춰요 · <button type="button" data-typing>글로 쓰기</button></p>` : ''}
      </div></div>`;
    back.addEventListener('click', e => { if (e.target === back || e.target.closest('[data-close]')) { try { rec && rec.abort(); } catch { /* */ } if (typeof ServerVoice !== 'undefined') ServerVoice.cancel(); if (bd) bd.destroy(); back.remove(); } });
    document.body.appendChild(back);
    // 창이 닫히면(어느 길로든) 다시 '세리야'를 기다려요
    if (window.Wake) { const mo = new MutationObserver(() => { if (!document.body.contains(back)) { mo.disconnect(); Wake.resume(); } }); mo.observe(document.body, { childList: true }); }
    this.zoomSheet(back.querySelector('.voice'), 'voice');
    const log = back.querySelector('#aiLog');
    const f = back.querySelector('#aiForm');
    const state = back.querySelector('#vState');
    // 캐릭터 버디 (js/app/buddy.js): 들을 때 귀 기울이고, 답할 때 입을 움직여 말해요
    const bd = window.Buddy ? Buddy.mount(back.querySelector('.v-stage')) : null;
    const snd = back.querySelector('[data-snd]');
    const sndShow = () => { if (!snd) return; const on = bd.voiceOn(); snd.innerHTML = Icon.svg(on ? 'sound' : 'soundOff', 20); snd.classList.toggle('off', !on); snd.setAttribute('aria-pressed', on ? 'true' : 'false'); };
    if (snd) { sndShow(); snd.addEventListener('click', () => { bd.setVoice(!bd.voiceOn()); sndShow(); U.toast(bd.voiceOn() ? '목소리를 켰어요' : '목소리를 껐어요'); }); }
    const add0 = (cls, html) => { log.insertAdjacentHTML('beforeend', `<div class="${cls}">${html}</div>`); log.scrollTop = log.scrollHeight; return log.lastElementChild; };
    const add = (cls, html) => {
      const el = add0(cls, html);
      if (bd && /^v-(bot|card)/.test(cls)) {
        const k = el.querySelector('.k'), b = el.querySelector('b');
        const line = cls.startsWith('v-card') ? [k && k.textContent, b && b.textContent].filter(Boolean).join('. ') : html;
        if (!cls.includes('draft')) { bd.react(line); bd.say(line); }
      }
      return el;
    };
    // 추천 문구: 누르면 말한 것처럼 · 대답마다 다음에 할 만한 말로 바꿔요
    const exBox = back.querySelector('#aiEx');
    const renderEx = last => {
      exBox.innerHTML = this.aiExamples(last).map(e => `<button type="button" data-ex="${U.esc(e)}">${U.esc(e)}</button>`).join('');
      exBox.querySelectorAll('[data-ex]').forEach(b => b.addEventListener('click', () => ask(b.dataset.ex)));
    };
    // 대화가 시작되면 문자 앱처럼: 캐릭터는 위 왼쪽 작은 얼굴로, 아래는 입력칸 + 마이크 한 줄
    const chat = () => {
      const v = back.querySelector('.voice'); if (v.classList.contains('v-chat')) return;
      v.classList.add('v-chat');
      if (bd) back.querySelector('.v-ava').appendChild(bd.el);
      f.hidden = false;
      f.q.placeholder = mic && !mic.hidden ? '말하거나 적어 주세요' : '적어 주세요';
    };
    const ask = text => {
      if (!text.trim()) return;
      chat();
      if (bd) { bd.think(); setTimeout(() => { if (bd.el.dataset.s === 'think') bd.idle(); }, 1800); }
      add0('v-said', U.esc(text));
      // 여러 곳 하루 일정 (2026-12-13): "내일 수원 고객 한 시간, 2시 강남 두 시간, 그다음 시청" → 하루 일정 짜기 화면을 채워서 엶
      try {
        const dp = typeof DayPlanUI !== 'undefined' && window.DayPlan ? DayPlan.parse(text, { now: new Date(), customers: typeof Sales !== 'undefined' && SalesStore.loaded ? Sales._kit.mine() : [] }) : null;
        if (dp) {
          const say = `${dp.stops.length}곳 하루 일정을 짜 볼게요. 시간을 계산한 화면을 열어 드릴게요`;
          add('v-bot', U.esc(say) + `<br><small class="muted">${dp.stops.map((x, i) => `${i + 1}. ${U.esc(x.q)}${x.fixed ? ' ' + x.fixed : ''}${x.stay ? ' · ' + U.durLabel(x.stay) : ''}`).join('<br>')}</small>`);
          if (bd) { bd.pose('thumb', 1600); bd.say(say); }
          renderEx({ kind: 'plan' });
          setTimeout(() => {
            try { rec && rec.abort(); } catch { /* */ }
            if (typeof ServerVoice !== 'undefined') ServerVoice.cancel();
            if (bd) bd.destroy();
            back.remove(); DayPlanUI.open(dp.date || this.day, dp);
          }, 1800);
          return;
        }
      } catch (e) { console.error(e); }
      // 고객 말 먼저 (2026-12-10): "남궁진 통화했고 다음 주 화요일 다시 연락" · "오늘 누구한테 연락해?" · "표지원한테 안부 문자"
      try {
        const ci = window.CustAI && typeof Sales !== 'undefined' && typeof SalesStore !== 'undefined' && SalesStore.loaded && SalesStore.data.templateId ? CustAI.parse(text, Sales._kit.mine()) : null;
        if (ci) { renderEx({ kind: ci.kind, name: ci.c && ci.c.name }); return this.custAsk(ci, add, back); }
      } catch (e) { console.error(e); }
      const r = Assistant.interpret(text, { schedules: Store.list(), now: new Date(), profile: this.profile(), solo: this.solo() });
      // 2026-12-14 점검: "내일 3시 남궁진 상담"이 고객 카드에 주소가 있어도 '장소 없음'으로 들어갔어요 → 고객 주소로 채움
      try {
        const mine = typeof Sales !== 'undefined' && SalesStore.loaded ? Sales._kit.mine() : [];
        if (r.kind === 'action') r.changes.forEach(ch => {
          const sc = ch.schedule; if (!sc || sc.location || Store.get(sc.id) || ch.op === 'cancel') return;
          const c = mine.filter(x => x.address && x.name && x.name.length >= 2 && (sc.title || '').includes(x.name)).sort((a, b) => b.name.length - a.name.length)[0];
          if (!c) return;
          Object.assign(sc, { location: c.address.slice(0, 80), mode: 'car', travelMin: 30, briefing: { ...(sc.briefing || {}), customerId: c.id, who: c.name } });
          r.lines = r.lines.map(l => /^장소 없음|^장소:/.test(l) ? `${c.address} (고객 카드 주소) · 자가용 · 이동 시간은 길찾기로 계산` : l);
          r.choices = [];
        });
      } catch (e) { console.error(e); }
      renderEx({ kind: 'plan' });
      if (r.kind !== 'action') return add('v-bot', U.esc(r.say));
      const op = (r.changes[0] || {}).op;
      const yes = !r.changes.length ? (r.notify ? '팀장에게 보내기' : '문자 만들기') : op === 'cancel' ? '취소하기' : r.changes[0].schedule && !Store.get(r.changes[0].schedule.id) ? '등록하기' : '이대로 바꾸기';
      const card = add('v-card', `<span class="k">확인해 주세요</span><b>${U.esc(r.say)}</b><ul>${r.lines.map(l => `<li class="${l.startsWith('주의') ? 'warn' : ''}">${U.esc(l)}</li>`).join('')}</ul>
        ${r.choices && r.choices.length ? `<div class="ai-pick"><span class="lbl">전에 좋았다고 한 곳</span>${r.choices.map((c, i) => `<button type="button" data-pick="${i}"><b>${U.esc(c.location)}</b><small>${U.esc(c.sub)}</small></button>`).join('')}</div>` : ''}
        <div class="ai-do"><button class="btn" data-no>${op === 'cancel' ? '그대로 두기' : '취소'}</button><button class="btn primary" data-yes>${yes}</button></div>`);
      card.querySelectorAll('[data-pick]').forEach(b => b.addEventListener('click', () => {
        const c = r.choices[b.dataset.pick], s = r.changes[0].schedule, on = !b.classList.contains('on');
        card.querySelectorAll('[data-pick]').forEach(x => x.classList.remove('on'));
        if (on) {
          b.classList.add('on');
          const t = Learn.travel(Store.list(), Store.messages(), { origin: s.origin, location: c.location, at: U.addMin(U.at(s.date, s.start), -40) });
          Object.assign(s, { location: c.location, mode: 'car', travelMin: t ? t.avg : 30 });
        } else Object.assign(s, { location: '', mode: 'none', travelMin: 0 });
      }));
      card.querySelector('[data-no]').addEventListener('click', () => { card.querySelector('.ai-do').innerHTML = '<span class="muted small">취소했어요</span>'; });
      card.querySelector('[data-yes]').addEventListener('click', ev => U.once(ev.currentTarget, async () => {
        try {
          let moved = null; const did = r.changes.length && r.changes.every(c => !Store.get(c.schedule.id)) ? '등록했어요' : '바꿨어요';
          for (const c of r.changes) {
            const o = Store.get(c.schedule.id), old = o && { ...o };
            await Store.upsert(c.schedule);
            if (old && c.op !== 'cancel' && (old.date !== c.schedule.date || old.start !== c.schedule.start)) moved = { id: old.id, old };
            if (old) await this.nextOf(old, (same, n) => !same ? undefined : c.op === 'cancel' ? { date: U.addDays(U.today(), 1), task: '약속 다시 잡기' } : { date: c.schedule.date, task: n.task.replace(old.start, c.schedule.start) }).catch(err => console.error(err));
          }
          // 일정은 바뀌었는데 팀장에게 못 알린 경우: '바꾸지 못했어요'라고 하지 않고 못 알린 것만 말해 줌 (2026-12-28)
          let told = !!r.notify; if (r.notify) try { await Store.send(r.notify.body, { ref: r.notify.ref }); } catch (err) { if (!r.changes.length) throw err; told = false; }
          card.querySelector('.ai-do').innerHTML = `<span class="ok">${Icon.svg('check', 15)} ${r.changes.length ? did : r.notify ? '' : '문자를 만들었어요'}${r.notify ? (r.changes.length ? '. ' : '') + (told ? '팀장에게 알렸어요' : '팀장에게는 못 알렸어요 · 세일즈톡으로 다시 보내 주세요') : ''}</span>`;
          if (bd) { bd.pose('thumb', 2400); bd.say(r.changes.length ? did : r.notify ? '팀장에게 알렸어요' : '문자를 만들었어요'); }
          const mc = moved && this.custOf(Store.get(moved.id));
          if (mc && mc.phone && typeof MsgDraft !== 'undefined') {   // 말로 옮겼을 때도 고객에게 알릴 글을 바로
            const d = add('v-card draft', `<span class="k">${U.esc(mc.name)}님께 보낼 문자</span><p>${U.esc(this.meetText(Store.get(moved.id), mc, moved.old)).replace(/\n/g, '<br>')}</p><button class="btn" data-meetgo>고쳐서 보내기</button>`);
            d.querySelector('[data-meetgo]').addEventListener('click', () => { back.querySelector('[data-close]').click(); setTimeout(() => this.meetMoved(moved.id, moved.old), 350); });
          }
          if (r.draft) {
            const d = add('v-card draft', `<span class="k">상대방에게 보낼 문자 초안</span><p>${U.esc(r.draft)}</p><button class="btn" data-copy>복사</button>`);
            d.querySelector('[data-copy]').addEventListener('click', async () => { try { await navigator.clipboard.writeText(r.draft); U.toast('복사했어요'); } catch { U.toast('복사하지 못했어요. 길게 눌러 복사해 주세요'); } });
          }
        } catch (err) { U.toast('바꾸지 못했어요: ' + (err.message || err)); }
      }));
    };
    f.addEventListener('submit', e => { e.preventDefault(); const v = f.q.value; f.q.value = ''; ask(v); });

    back.querySelector('[data-typing]')?.addEventListener('click', () => { f.hidden = false; f.q.focus(); });
    const mic = back.querySelector('[data-mic]');
    let rec = null;
    const hints = () => { const n = []; try { Store.list().slice(-40).forEach(s => { if (s && s.location) n.push(s.location); }); } catch { /* */ } return [...new Set(n)].slice(-25); };
    const deviceOff = () => { state.textContent = '마이크를 쓸 수 없어요 · 아래에 글로 적어 주세요'; f.hidden = false; mic.hidden = true; const h = back.querySelector('.v-hint'); if (h) h.hidden = true; };
    const listen = async () => {
      if (typeof ServerVoice !== 'undefined' && ServerVoice.active()) { ServerVoice.stop(); return; }
      if (svOk && await ServerVoice.ready(vo)) {
        ServerVoice.start(Object.assign({}, vo, {
          hints: hints(),
          onState: s => { if (bd) { if (s === 'listening') bd.listen(); else if (s === 'busy') bd.think(); else bd.idle(); } mic.classList.toggle('on', s === 'listening'); state.textContent = s === 'listening' ? '듣고 있어요' : s === 'busy' ? '받아쓰는 중이에요…' : '마이크를 눌러 말씀해 주세요'; },
          onText: t => ask(t),
          onFail: (why, msg) => {
            if (why === 'mic_denied') return deviceOff();
            if (why === 'no_recorder') return deviceListen();
            state.textContent = msg || '잘 못 들었어요. 마이크를 눌러 다시 말씀해 주세요';
          }
        }));
        return;
      }
      if (!SR0) return deviceOff();
      deviceListen();
    };
    const deviceListen = () => {
      try {
        rec = new SR0(); rec.lang = 'ko-KR'; rec.interimResults = false;
        mic.classList.add('on'); state.textContent = '듣고 있어요'; if (bd) bd.listen();
        rec.onresult = e => ask(e.results[0][0].transcript);
        rec.onerror = e => {
          // 마이크 권한이 없거나 쓸 수 없으면 바로 글로 쓰기로 (열자마자 '잘 못 들었어요'가 뜨지 않게)
          if (['not-allowed', 'service-not-allowed', 'audio-capture', 'network'].includes(e && e.error)) {
            state.textContent = '마이크를 쓸 수 없어요 · 아래에 글로 적어 주세요'; f.hidden = false; mic.hidden = true;
            const h = back.querySelector('.v-hint'); if (h) h.hidden = true;
            return;
          }
          state.textContent = e && e.error === 'no-speech' ? '말씀이 들리지 않았어요. 마이크를 눌러 다시 말씀해 주세요' : '잘 못 들었어요. 마이크를 눌러 다시 말씀해 주세요';
        };
        rec.onend = () => { if (bd && bd.el.dataset.s === 'listen') bd.idle(); mic.classList.remove('on'); if (state.textContent === '듣고 있어요') state.textContent = '마이크를 눌러 말씀해 주세요'; };
        rec.start();
      } catch { state.textContent = '마이크를 쓸 수 없어요. 글로 적어 주세요'; f.hidden = false; }
    };
    renderEx();
    // '세리야 오늘 누구한테 연락해?' → 인사 없이 바로 처리
    if (o.ask) { if (bd) bd.pose('wave', 1600); if (mic) mic.addEventListener('click', () => { if (bd) bd.quiet(); listen(); }); ask(o.ask); return; }
    const hi = o.called ? '네, 말씀하세요' : '세리예요. 무엇을 도와드릴까요?';
    if (mic) {
      mic.addEventListener('click', () => { if (bd) bd.quiet(); listen(); });
      if (bd && bd.voiceOn()) bd.hello(hi, () => { if (document.body.contains(back) && !mic.classList.contains('on')) listen(); });
      else { if (bd) bd.hello(hi); listen(); }
    } else { if (bd) bd.hello(hi); f.q.focus(); }
  },

  async ackAll(ymd) {
    const ids = Store.byDate(ymd).filter(x => x.status !== 'cancelled' && x.visibility !== 'private' && !x.ackAt).map(x => x.id);
    if (!ids.length) return;
    try {
      await Store.ackMany(ids);
      const rel = ymd === U.today() ? '오늘' : ymd === U.addDays(U.today(), 1) ? '내일' : this.dateTitle(ymd);
      await Store.send(`${rel} 일정 ${ids.length}건 모두 확인했어요.`, { ref: 'brief:' + ymd });
      U.toast(`${ids.length}건 모두 확인했어요. 팀장에게 전달됐어요`);
    } catch (err) { U.toast('확인하지 못했어요: ' + (err.message || err)); }
  },

  /** 알림 띄우기: 알림 전용 서비스워커가 있으면 그것으로(안드로이드·아이폰 홈 화면 앱은 이 방법만 됨). nav면 누르면 ?go=next → 바로 길안내 */
  async notify(title, body, nav, tag) {
    try {
      const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
      if (reg && reg.showNotification) {
        return await reg.showNotification(title, { body, icon: new URL('icon.svg', reg.scope).href, ...(tag ? { tag } : {}),
          data: { url: new URL(nav ? './?go=next' : './', reg.scope).href } });
      }
      const n = new Notification(title, { body });
      if (nav) n.onclick = () => { try { window.focus(); n.close(); } catch (e) { /* */ } if (typeof AutoNav !== 'undefined') AutoNav.start(); };
    } catch (e) { /* 알림을 못 띄워도 앱은 그대로 */ }
  },

  async askNotif() {
    if (this.notifState() === 'denied') return this.notifHelp();
    // 휴대폰 허용 창은 한 번 '허용 안 함'을 누르면 다시 못 띄움 → 무엇을 알려 주는지 먼저 보여 주고 묻기 (2026-12-19)
    const n = this.next(), ex = n ? n.p.items.find(it => it.kind === 'wake') || n.p.items.find(it => it.kind === 'leave') : null;
    const m = this.modal(`<h3>알림을 켜면 이렇게 알려 드려요</h3>
      <ul class="notif-why"><li><b>기상</b> — 첫 일정에 맞춰 준비 시간만큼 먼저 깨워요</li><li><b>출발</b> — 길 막히는 것까지 계산해서 나갈 때를 알려요</li>${this.meetOn() ? '<li><b>내일 약속</b> — 전날 오후 5시에 확인 문자를 보내라고 알려요</li>' : ''}<li><b>길안내</b> — 알림을 누르면 바로 길안내가 떠요</li></ul>
      ${ex ? `<p class="notif-ex">예: ${U.esc(this.dateTitle(n.s.date))} ${U.hm(ex.at)} ${U.esc(ex.title)} 알림 · ${U.esc(n.s.title)}</p>` : ''}
      <p class="muted small" style="margin:0 0 12px">다음에 뜨는 휴대폰 창에서 <b>'허용'</b>을 눌러 주세요. '허용 안 함'을 누르면 휴대폰 설정에서 다시 켜야 해요.</p>
      <div class="notif-acts"><button class="btn" data-close>나중에</button><button class="btn primary" data-notif-go>알림 켜기</button></div>`);
    m.querySelector('[data-notif-go]').addEventListener('click', async () => {
      m.remove();
      const r = await Notification.requestPermission();
      this.render(); this.scheduleAlerts();
      U.toast(r === 'granted' ? '알림을 켰어요 · 기상 · 출발 때 알려 드려요' : r === 'denied' ? "알림이 막혔어요 — 내 정보에서 '방법 보기'를 눌러 주세요" : '알림을 아직 켜지 않았어요');
    });
  },

  /** 알림이 막혀 있을 때 — 휴대폰 설정에서 다시 켜는 방법 (앱 안에서는 다시 물어볼 수 없음) */
  notifHelp() {
    const ua = navigator.userAgent || '';
    const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
    const steps = ios
      ? ['아이폰 <b>설정</b> 앱을 열어요', '아래로 내려 <b>세일즈플래너</b>를 눌러요 (홈 화면에 추가한 앱)', '<b>알림</b> → <b>알림 허용</b>을 켜요', '이 앱으로 돌아와 다시 열면 켜져 있어요']
      : ['주소창 왼쪽 <b>자물쇠(또는 설정) 표시</b>를 눌러요', '<b>권한</b> 또는 <b>사이트 설정</b> → <b>알림</b>을 눌러요', '<b>허용</b>으로 바꿔요', '홈 화면 앱이면: 휴대폰 <b>설정 → 애플리케이션 → 세일즈플래너 → 알림</b>에서 켜요'];
    this.modal(`<h3>알림 다시 켜는 방법</h3>
      <p class="notif-help-lead">예전에 '허용 안 함'을 눌러서 막혀 있어요. 앱 안에서는 다시 물어볼 수 없어서 휴대폰 설정에서 켜 주셔야 해요.</p>
      <ol class="notif-help">${steps.map(t => `<li>${t}</li>`).join('')}</ol>
      <button class="btn primary block" data-close>알겠어요</button>`);
  },

  // ───────── 이벤트 ─────────
  bind(root) {
    const on = (sel, fn) => root.querySelectorAll(sel).forEach(el => el.addEventListener('click', e => { e.stopPropagation(); fn(el, e); }));
    const safe = fn => async (...a) => { try { await (a[0] instanceof Element ? U.once(a[0], () => fn(...a)) : fn(...a)); } catch (err) { U.toast('처리하지 못했어요: ' + (window.Offline ? Offline.say(err) : err.message || err)); } };
    on('[data-view]', el => { this.view = el.dataset.view; if (this.view === 'calendar') { this.calOpen(); this.calScroll = 'head'; } this.render(); });
    // 캘린더: 날짜 고르기 · 오늘 · 달 넘기기 · 일정 누르면 그날 시간선에서 그 일정 펼침
    on('[data-cal-sel]', el => { this.calSel = el.dataset.calSel; this.calScroll = 'sel'; this.render(); });
    on('[data-cal-today]', () => { this.day = U.today(); this.calOpen(); this.calScroll = 'sel'; this.render(); });
    on('[data-cal-shift]', el => { this.calShift(Number(el.dataset.calShift)); this.calScroll = 'head'; this.render(); });
    on('[data-cal-open]', el => { this.day = el.dataset.date; this.openId = el.dataset.calOpen; this.view = 'timeline'; this.render(); });
    on('[data-today]', () => { this.day = U.today(); this.openId = null; this.render(); });
    on('[data-pick]', el => { this.day = el.dataset.pick; this.view = 'timeline'; this.openId = null; this.render(); });
    on('[data-open]', el => { this.openId = el.dataset.open; this.render(); });
    on('[data-fold]', () => { this.openId = null; this.render(); });
    on('[data-departed]', safe(async el => { await Store.setActual(el.dataset.departed, { departAt: new Date().toISOString() }); U.toast('출발을 기록했어요'); }));
    on('[data-arrived]', safe(async el => { await Store.setActual(el.dataset.arrived, { arriveAt: new Date().toISOString() }); U.toast('도착을 기록했어요'); }));
    on('[data-rate]', safe(async el => { await Store.setActual(el.dataset.rate, { rating: el.dataset.v, ratedAt: new Date().toISOString() }); if (el.dataset.v !== 'skip') U.toast('기억해 둘게요'); }));
    on('[data-briefview]', () => { const b = this.latestBrief(); if (b) this.modal(`<h3>${U.esc(this.profile().secretaryName || '팀장')} 브리핑</h3><p class="brief-text">${U.esc(b.m.body).replace(/\n/g, '<br>')}</p><div class="modal-foot"><button class="btn" data-close>닫기</button><button class="btn primary" data-close data-ackall="${b.ymd}">모두 확인</button></div>`).querySelector('[data-ackall]').addEventListener('click', () => this.ackAll(b.ymd)); });
    on('[data-ackall]', safe(async el => this.ackAll(el.dataset.ackall)));
    on('[data-latenote]', safe(async el => {
      const s = Store.get(el.dataset.latenote); if (!s) return;
      const e = Learn.eta(s, Store.messages(), Store.list());
      await this.lateTell(s, el.dataset.min, `'${s.title}'에 약 ${el.dataset.min}분 늦을 것 같아요 (출발 ${e ? U.hm(e.depart) : ''} · 도착 예상 ${e ? U.hm(e.at) : ''}).`);
    }));
    on('[data-ack]', safe(async el => { await Store.ack(el.dataset.ack); U.toast('확인했어요. 팀장에게 전달됐어요'); }));
    on('[data-brief]', el => this.briefing(el.dataset.brief));
    on('[data-navgo]', el => AutoNav.openFor(Store.get(el.dataset.navgo)));   // 정해 둔 내비로 (티맵만 열던 것 고침)
    on('[data-late]', safe(async el => { const s = Store.get(el.dataset.late); if (s) await this.lateTell(s, 10); }));
    on('[data-postpone]', safe(async el => { const s = Store.get(el.dataset.postpone); await Store.send(`'${s.title}' (${this.dateTitle(s.date)} ${s.start}) 일정 미뤄 주세요.`, { ref: s.id }); U.toast('팀장에게 요청했어요'); }));
    on('[data-adjust]', safe(async el => {
      const b = Store.get(el.dataset.adjust), a = Store.get(el.dataset.prev);
      await Store.send(`'${a.title}' 끝나고 '${b.title}'까지 이동 시간이 부족해요. 조정해 주세요.`, { ref: b.id });
      U.toast('팀장에게 조정을 요청했어요');
    }));
    on('[data-addprivate]', () => this.addPrivate());
    on('[data-meetmsg]', el => { const s = Store.get(el.dataset.meetmsg), c = s && this.custOf(s); if (c) this.meetSend([{ s, c }]); });
    on('[data-meetall]', el => this.meetSend(this.meetList(el.dataset.meetall).filter(x => !this.meetSent(x.s))));
    on('[data-meetskip]', el => { localStorage.setItem('sp_meet_skip', el.dataset.meetskip); this.render(); this.scheduleAlerts(); });
    on('[data-retime]', el => this.retime(el.dataset.retime));
    on('[data-cancelsch]', el => this.cancelSch(el.dataset.cancelsch));
    on('[data-dayplan]', el => DayPlanUI.open(el.dataset.dayplan || this.day));
    on('[data-visitnote]', el => { if (typeof Sales !== 'undefined') Sales._kit.noteSheet(el.dataset.visitnote, 0, { visit: true }); });
    on('[data-gotab]', b => this.go(b.dataset.gotab));
    on('[data-report]', () => this.openReport());
    on('[data-sendmsg]', () => { this.go('customers'); setTimeout(() => Sales.openSend('due'), 50); });
    on('[data-changeind]', () => { Sales.startPick(); this.go('customers'); });
    on('[data-opencust]', b => { this._openCust = b.dataset.opencust; this.go('customers'); });
    on('[data-ai]', () => this.openAI());
    on('[data-delprivate]', safe(async el => { if (confirm('이 개인 일정을 삭제할까요?')) { await Store.remove(el.dataset.delprivate); U.toast('삭제했어요'); } }));
    on('[data-quick]', safe(async el => { await Store.send(el.dataset.quick); }));
    on('[data-prepday]', el => this.prepDaySheet(el.dataset.prepday));
    on('[data-rec]', safe(async () => {
      const r = this.lastRecord(); if (!r) return;
      await Store.send(this.recText(r));
      try { localStorage.setItem('sp_rec_sent', r.a.id); } catch { /* */ }
      this.render();
    }));
    on('[data-goto]', el => { const s = Store.get(el.dataset.goto); if (!s) return; this.day = s.date; this.openId = s.id; this.view = 'timeline'; this.go('home'); });
    // 긴급은 한 번 누르면 바로 전송 (입력창 없이)
    on('[data-urgent]', safe(async () => { await Store.send('지금 바로 연락 주세요', { urgent: true }); U.toast('긴급 요청을 보냈어요'); }));
    on('[data-notif]', () => this.askNotif());
    on('[data-bell]', () => this.openNotices());
    on('[data-exitdemo]', () => Store.exitDemo());
    on('[data-tabgo]', el => this.go(el.dataset.tabgo));
    on('[data-autonav]', () => AutoNav.openGuide());
    on('[data-wake]', () => { const v = !Wake.enabled(); Wake.set(v); U.toast(v ? "이제 '세리야' 하고 부르면 바로 들어요" : "'세리야'로 부르기를 껐어요"); this.render(); });
    on('[data-edit]', el => { if (el.dataset.edit === 'notif') return U.toast('알림을 끄려면 브라우저 설정에서 바꿔 주세요'); this.editProfile(el.dataset.edit); });
    on('[data-off]', el => { CareUI.setOff(el.dataset.off, el.getAttribute('aria-pressed') !== 'true'); this.render(); this.scheduleAlerts(); });
    on('[data-size]', el => { localStorage.setItem('CEOP_FONT', el.dataset.size); this.applySize(); this.render(); });
    on('[data-reset]', () => { if (confirm('데모 데이터를 처음 상태로 되돌릴까요?')) Store.resetDemo(); });
    on('[data-logout]', () => Store.signOut());
    on('[data-withdraw]', () => U.withdraw());
    const cf = root.querySelector('#chatForm');
    if (cf) cf.addEventListener('submit', safe(async e => { e.preventDefault(); const v = cf.body.value.trim(); if (!v) return; cf.body.value = '';   // 먼저 비워서 두 번 안 감 · 못 보내면 글을 되돌려 둠
      try { await Store.send(v); } catch (err) { const i = document.querySelector('#chatForm [name=body]'); if (i && !i.value) i.value = v; throw err; } }));
  },

  // ───────── 알림 (앱이 열려 있을 때만 — 앱이 꺼져도 울리는 알람은 안드로이드 단계에서) ─────────
  /** 앱 안: 앞으로 이틀치 알림 목록을 폰에 통째로 넘겨요 (예전 예약은 폰이 지우고 다시 걸어요) */
  scheduleNative(now = Date.now()) {
    const list = [], until = now + 48 * 3600e3;
    const add = (id, at, title, body, next) => { const t = at.getTime(); if (t > now && t < until) list.push({ id, fireAt: at.toISOString(), title, body, next: !!next }); };
    [U.today(), U.addDays(U.today(), 1), U.addDays(U.today(), 2)].forEach(ymd => this.dayPlan(ymd).forEach(({ s, p }) => {
      p.items.filter(it => ['wake', 'driver', 'leave'].includes(it.kind)).forEach(it => {
        const nav = it.kind === 'leave' && !AutoNav.byDriver(s);
        add(`ceo-${s.id}-${it.kind}`, it.at, it.title, `${s.title} · ${s.start}${nav ? '\n눌러서 바로 길안내' : ''}`, nav);
        if (nav) add(`ceo-${s.id}-pre`, new Date(it.at.getTime() - 3600e3), `다음 일정 · ${U.hm(it.at)} 출발`, `${s.title}${AutoNav.dest(s) ? ' · ' + AutoNav.dest(s) : ''}\n차에 타면 눌러서 바로 길안내`, true);
      });
    }));
    // 다시 연락할 고객: 그날 아침 9시 · 하루 마감 보고서: 오늘 18시 (방문이나 기록이 있을 때)
    this.salesAlarms().forEach(x => add(x.id, x.at, x.title, x.body, false));
    const b = this.latestBrief();
    if (b && b.ymd === U.addDays(U.today(), 1) && b.pending.length) add('ceo-brief', U.at(U.today(), '21:00'), '내일 일정 확인', `확인 대기 ${b.pending.length}건 — 앱에서 '모두 확인'을 눌러 주세요`, false);
    list.sort((a, c) => a.fireAt.localeCompare(c.fireAt));
    const json = JSON.stringify(list.slice(0, 40));
    try {
      if (this.native() === 'ios') window.webkit.messageHandlers.ceoAlarms.postMessage(json);
      else window.CEOAndroid.setAlarms(json);
    } catch (e) { console.warn('알림 예약 실패', e); }
    if (window.CarAuto) CarAuto.push();   // 차에 타면 자동 길안내 구간도 함께
  },

  /** 영업 알림 목록 (폰 알람 · 브라우저 알림 공용) */
  salesAlarms() {
    if (typeof Sales === 'undefined' || !SalesStore.loaded || !SalesStore.data.templateId) return [];
    // 쉬는 날에 급하지 않은 일은 다음 일하는 날 아침에 울림 (2027-01-02)
    const on = f => (typeof CareUI !== 'undefined' && CareUI.alertDay ? CareUI.alertDay(f) : f.date);
    const out = Sales.due(2).filter(f => on(f) >= U.today()).map(f => ({ id: `sp-f-${f.customerId}-${f.ruleId}-${f.date}`, at: U.at(on(f), '09:00'), title: f.ruleId === 'vow' ? '오늘까지 지킬 약속' : '다시 연락할 고객', body: `${f.name} — ${f.task.replace(/^내가 한 약속 · /, '')}` }));
    const visits = Store.byDate(U.today()).filter(s => s.status !== 'cancelled' && s.category === 'external');
    const rep = Sales.dayReport(U.today(), visits, '');
    // 내일 약속 확인: 오늘 · 내일 오후 5시 (앱을 하루 안 열어도 울리게 이틀치)
    [0, 1].forEach(i => { const d = U.addDays(U.today(), i + 1), n = localStorage.getItem('sp_meet_skip') === d ? [] : this.meetList(d).filter(x => !this.meetSent(x.s)); if (n.length) out.push({ id: 'sp-meet-' + d, at: U.at(U.addDays(d, -1), '17:00'), title: `내일 약속 ${n.length}건 · 확인 문자`, body: `${n.slice(0, 3).map(x => `${x.s.start} ${x.c.name}`).join(' · ')}${n.length > 3 ? ' 외' : ''} — 눌러서 한 번에 보내기` }); });
    if (rep.counts.visits + rep.counts.calls + rep.counts.memos > 0) out.push({ id: 'sp-report-' + U.today(), at: U.at(U.today(), '18:00'), title: '오늘 보고서가 만들어졌어요', body: `방문 ${rep.counts.visits} · 통화 ${rep.counts.calls} · 메모 ${rep.counts.memos} — 눌러서 확인하${this.solo() ? '세요' : '고 보내기'}` });
    return out;
  },

  scheduleAlerts() {
    this._timers.forEach(clearTimeout);
    this._timers = [];
    if (this.notifState() !== 'granted') return;
    const now = Date.now();
    if (this.native()) return this.scheduleNative(now);
    [U.today(), U.addDays(U.today(), 1)].forEach(ymd => this.dayPlan(ymd).forEach(({ s, p }) => {
      p.items.filter(it => ['wake', 'driver', 'leave'].includes(it.kind)).forEach(it => {
        const ms = it.at.getTime() - now;
        const nav = it.kind === 'leave' && !AutoNav.byDriver(s);   // KTX·비행기도 역까지 기사 차량이면 길안내 안 붙임   // 직접 운전·택시 등 출발 알림 → 누르면 바로 길안내
        if (ms > 0 && ms < 12 * 3600e3) this._timers.push(setTimeout(() => this.notify(it.title, `${s.title} · ${s.start}${nav ? '\n눌러서 바로 길안내' : ''}`, nav, nav ? 'next-' + s.id : ''), ms));
        // 출발 1시간 전 '다음 일정' 알림: 알림 목록에 남겨 두면 차에 타서 눌러 바로 길안내
        const ms1 = ms - 3600e3;
        if (nav && ms1 > 0 && ms1 < 12 * 3600e3) this._timers.push(setTimeout(() => this.notify(`🚗 다음 일정 · ${U.hm(it.at)} 출발`, `${s.title}${s.location ? ' · ' + s.location : ''}\n차에 타면 눌러서 바로 길안내`, true, 'next-' + s.id), ms1));
      });
    }));
    this.salesAlarms().forEach(x => { const ms = x.at.getTime() - now; if (ms > 0 && ms < 12 * 3600e3) this._timers.push(setTimeout(() => this.notify(x.title, x.body, false, x.id), ms)); });
    // 밤 9시까지 내일 브리핑을 확인하지 않았으면 한 번 알려 줌 (하루 한 번)
    const nine = U.at(U.today(), '21:00').getTime() - now;
    if (nine > 0) this._timers.push(setTimeout(() => {
      const b = this.latestBrief(), key = 'CEOP_BRIEF_NOTIFIED';
      if (!b || b.ymd !== U.addDays(U.today(), 1) || !b.pending.length || localStorage.getItem(key) === b.ymd) return;
      localStorage.setItem(key, b.ymd);
      this.notify('내일 일정 확인', `확인 대기 ${b.pending.length}건 — 앱에서 '모두 확인'을 눌러 주세요`, false, 'brief');
    }, nine));
  },
};

App.start();
