/* 통화 관리 (2026-12-30)
   · 앱에서 '전화'를 누르면 누구에게 몇 시에 걸었는지 저절로 남김 (창을 닫거나 앱이 꺼져도 다음에 켤 때 남김)
   · 고객 카드: 마지막 통화 · 며칠 지남 · 안 받은 횟수 · 통화 내역 / 고객 탭 '통화' 보기: 통화한 지 오래된 순서
   · 휴대폰 전화 앱에서 바로 건 전화 · 걸려 온 전화는 앱이 알 수 없음 → '방금 통화했어요'
   계산은 js/shared/care.js (callInfo · callGroups), 기록 창은 js/app/sales.js (noteSheet) */
const CallUI = (() => {
  const K = () => Sales._kit, S = () => SalesStore.data, esc = s => U.esc(s == null ? '' : String(s));
  const KEY = 'sp_calls', OLD = 'sp_pending_call', HOUR = 3600e3;
  const p2 = n => String(n).padStart(2, '0');
  const ymd = ms => { const d = new Date(ms); return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; };
  const hm = ms => { const d = new Date(ms); return `${p2(d.getHours())}:${p2(d.getMinutes())}`; };
  const byId = id => (S().customers || []).find(c => c.id === id);
  const acts = () => S().activities || [];
  const today = () => U.today();
  const unit = () => (Templates.type(K().tpl()).id === 'personal' ? '명' : '곳');
  const noun = () => Templates.type(K().tpl()).noun;

  // ───────── 건 전화 줄 세우기 (이 기기) ─────────
  function read() { try { const l = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(l) ? l : []; } catch { return []; } }
  function write(l) { try { localStorage.setItem(KEY, JSON.stringify(l.slice(-30))); } catch { /* 저장소 막힘 */ } }
  function done(key) { write(read().filter(x => x.key !== key)); }
  /** '전화'를 누른 순간 */
  function mark(id) {
    const now = Date.now(), l = read().filter(x => !(x.id === id && now - x.at < 10000));   // 두 번 눌러도 한 번
    l.push({ key: now + '-' + id, id, at: now }); write(l);
  }
  /** 앱을 떠남: 방금 누른 전화면 통화 시작으로 봄. 1분 넘게 앱에 머물렀으면 전화를 안 건 것 */
  function leave() {
    const now = Date.now();
    write(read().filter(x => x.left || now - x.at <= 60000).map(x => (x.left ? x : Object.assign(x, { left: now }))));
  }
  let open = null;   // 지금 떠 있는 기록 창 { key, el }
  /** 돌아옴 (또는 앱을 새로 켬): 가장 최근 전화는 기록 창으로, 나머지는 '전화 걸었음'으로 저절로 */
  async function settle(cold) {
    try { const o = JSON.parse(localStorage.getItem(OLD)); localStorage.removeItem(OLD); if (o && o.id) write(read().concat([{ key: o.at + '-' + o.id, id: o.id, at: o.at, left: o.at }])); } catch { /* */ }
    let l = read(); if (!l.length || typeof SalesStore === 'undefined' || !SalesStore.loaded || !S().templateId) return;
    const now = Date.now(), ready = [], keep = [];
    for (const x of l) {
      const sec = (now - (x.left || x.at)) / 1000;
      if (open && open.key === x.key && open.el.isConnected) keep.push(x);
      else if (now - x.at > 72 * HOUR) continue;
      else if (sec < 5) { delete x.left; keep.push(x); }                       // 아직 전화 앱으로 넘어가는 중
      else if (cold && !x.left) continue;                                      // 누르기만 하고 앱을 떠난 적이 없음
      else { keep.push(x); if (byId(x.id)) ready.push(Object.assign({ sec }, x)); }   // 고객이 아직 안 보이면(로그인 전) 그대로 둠
    }
    write(keep);
    if (!ready.length) return;
    const last = ready[ready.length - 1], ask = last.sec <= 3 * 3600 && !(cold && document.querySelector('.sp-mback, .modal-back')) && !(open && open.el.isConnected);
    for (const x of ready) if (!(ask && x === last)) await auto(x);
    if (ask) { const m = K().noteSheet(last.id, Math.max(1, Math.min(120, Math.round(last.sec / 60))), { pend: last }); if (m) open = { key: last.key, el: m }; }
    else K().rerender();
  }
  /** 결과를 안 남긴 전화 — 걸었다는 것 · 날짜 · 시각만. 한 시간 넘게 떠나 있었으면 길이는 모름 */
  async function auto(x) {
    const c = byId(x.id); if (!c) return;
    const min = Math.floor((x.sec || 0) / 60);
    try {
      done(x.key);
      await SalesStore.addActivity(c, 'call', Object.assign({ at: hm(x.at), dial: 1 }, min <= 60 ? { minutes: min } : {}), 'user', ymd(x.at));
      await SalesStore.updateCustomer(c); return true;
    } catch (e) { console.error(e); write(read().filter(y => y.key !== x.key).concat([{ key: x.key, id: x.id, at: x.at, left: x.left || x.at }])); K().toast(window.Offline ? Offline.say(e) : e.message); }
  }

  // ───────── 글 ─────────
  const time = at => { if (!/^\d\d:\d\d$/.test(at || '')) return ''; const [h, m] = at.split(':').map(Number); return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${p2(m)}`; };
  const day = d => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`;
  const ago = n => (n <= 0 ? '오늘' : n === 1 ? '어제' : `${n}일 지남`);
  const when = l => [day(l.date), time(l.at)].filter(Boolean).join(' ');
  const RES = { good: '좋았어요', hold: '고민 중', later: '다시 연락', no: '거절', noans: '안 받음' };
  const missText = i => (i.miss ? `${i.last ? '그 뒤 ' : ''}안 받음 ${i.miss}번` : '');
  /** 고객 카드 맨 위 한 줄 */
  function line(c) {
    const i = Care.callInfo(c, acts(), today());
    const old = i.days != null && i.days >= 30 ? ' old' : '';
    return `<p class="cu-line${old}">${i.last ? `<b>마지막 통화</b> ${esc(when(i.last))} · <b>${ago(i.days)}</b>` : '<b>통화 기록 없음</b>'}${i.miss ? ` · <span class="late">${missText(i)}</span>` : ''}</p>`;
  }
  function what(a) {
    const b = a.body || {};
    if (b.result === 'noans') return '안 받음';
    if (b.dial && !b.result) return `전화 걸었음${b.minutes ? ` · 약 ${b.minutes}분` : ''}`;
    return [b.dir === 'in' ? '걸려 온 전화' : '통화', b.minutes ? `약 ${b.minutes}분` : '', RES[b.result] || ''].filter(Boolean).join(' · ');
  }
  /** 고객 카드 '통화 내역' */
  function cardSec(c, all) {
    const i = Care.callInfo(c, acts(), today()), n = all ? 100 : 5;
    return `<section class="sp-sec" data-cu-sec><h3>통화 내역 <span class="sp-muted">${i.calls.length ? `${i.calls.length}번` : ''}</span></h3>
      ${i.calls.slice(0, n).map(a => `<div class="cu-act"><b>${esc(day(a.date))}<small>${esc(time((a.body || {}).at))}</small></b><span>${esc(what(a))}${a.body && a.body.text ? `<small>${esc(a.body.text)}</small>` : ''}</span>
        ${a.body && a.body.dial && !a.body.result ? `<button type="button" class="sp-link" data-cu="redo" data-id="${esc(c.id)}" data-a="${esc(a.id)}">결과 남기기</button>` : ''}<button type="button" class="sp-link cu-del" data-cu="del" data-id="${esc(c.id)}" data-a="${esc(a.id)}" aria-label="이 통화 기록 지우기">지우기</button></div>`).join('') || `<p class="sp-muted small">위 '전화'로 걸면 날짜와 시각이 저절로 남아요</p>`}
      ${i.calls.length > n ? `<button type="button" class="sp-link" data-cu="more" data-id="${esc(c.id)}">${i.calls.length - n}번 더 보기</button>` : ''}
      <button type="button" class="sp-btn sp-wide" data-cu="called" data-id="${esc(c.id)}">방금 통화했어요</button>
      <p class="sp-muted small">휴대폰 전화 앱에서 걸었거나 걸려 온 전화는 이 단추로 남겨요</p></section>`;
  }

  // ───────── 고객 탭 '통화' 보기 ─────────
  const G = [['d30', '30일 넘음'], ['d14', '14일 넘음'], ['d7', '7일 넘음'], ['recent', '7일 안'], ['never', '통화 기록 없음']];
  let pick = 'all';
  function row(x) {
    const c = x.c, i = x.i;
    return `<div class="sp-stoprow"><span class="sp-rt"><button type="button" class="sp-namebtn" data-cu="open" data-id="${esc(c.id)}"><b>${esc(c.name)}</b></button><small>${i.last ? `${esc(when(i.last))} · <b class="${i.days >= 30 ? 'late' : ''}">${ago(i.days)}</b>` : esc(c.stage || '')}${i.miss ? ` · ${missText(i)}` : ''}</small></span>
      ${c.phone ? `<a class="sp-btn" href="${U.telLink(c.phone)}" data-id="${esc(c.id)}">전화</a>` : ''}</div>`;
  }
  function view() {
    const g = Care.callGroups(K().mine(), acts(), today()), u = unit(), total = G.reduce((n, [k]) => n + g[k].length, 0);
    const ask = K().mine().map(c => ({ c, a: Care.callInfo(c, acts(), today()).open })).filter(x => x.a);
    if (pick !== 'all' && !g[pick].length) pick = 'all';
    const chip = (k, l, n) => `<button type="button" class="sp-chip ${pick === k ? 'on' : ''}" data-cu="pick" data-k="${k}">${l} <b>${n}</b></button>`;
    return `${ask.length ? `<section class="sp-card cu-ask"><h2>결과를 안 남긴 전화 <span class="sp-muted">${ask.length}건</span></h2>
        ${ask.slice(0, 5).map(x => `<div class="sp-stoprow"><span class="sp-rt"><b>${esc(x.c.name)}</b><small>${esc(when({ date: x.a.date, at: x.a.body.at }))}</small></span><button type="button" class="sp-btn" data-cu="noans" data-id="${esc(x.c.id)}" data-a="${esc(x.a.id)}">안 받음</button><button type="button" class="sp-btn sp-dark" data-cu="redo" data-id="${esc(x.c.id)}" data-a="${esc(x.a.id)}">통화함</button></div>`).join('')}</section>` : ''}
      <section class="sp-card"><h2>통화한 지 오래된 순서 <span class="sp-muted">${total}${u}</span></h2>
        <button type="button" class="sp-btn sp-gold sp-wide" data-cu="called">방금 통화했어요</button>
        <div class="sp-chips">${chip('all', '전체', total)}${G.filter(([k]) => g[k].length).map(([k, l]) => chip(k, l, g[k].length)).join('')}</div>
        ${G.filter(([k]) => g[k].length && (pick === 'all' || pick === k)).map(([k, l]) => `<h3 class="cu-h">${l} <span class="sp-muted">${g[k].length}${u}</span></h3>${g[k].slice(0, 100).map(row).join('')}${g[k].length > 100 ? `<p class="sp-muted small">외 ${g[k].length - 100}${u}</p>` : ''}`).join('') || `<p class="sp-muted">${esc(U.jo(noun(), '을', '를'))} 등록하면 여기에 모여요</p>`}
        <p class="sp-note">안 받은 전화는 통화한 것으로 치지 않아요. 문자 · 메모를 남겨도 통화 날짜는 그대로예요.</p></section>`;
  }
  /** 홈: 오래 통화 못 한 고객 한 줄 + 방금 통화했어요 */
  function homeLine() {
    const g = Care.callGroups(K().mine(), acts(), today()), n = g.d30.length;
    if (!K().mine().length) return '';
    return `<div class="cu-home">${n ? `<button type="button" class="sp-due" data-cu="view" data-k="d30"><b>${n}${unit()}</b><span>통화한 지 30일 넘은 ${esc(noun())}</span></button>` : ''}
      <button type="button" class="sp-btn sp-wide" data-cu="called">방금 통화했어요</button></div>`;
  }

  // ───────── 방금 통화했어요 (누구와) ─────────
  function whoSheet(title, attr) {
    const list = K().mine(), rec = [...new Set(acts().map(a => a.customerId))].map(id => list.find(c => c.id === id)).filter(Boolean);
    const first = rec.concat(list.filter(c => !rec.includes(c))).slice(0, 8);
    const m = K().modal(`<h2>${title || '누구와 통화했어요?'}</h2>
      <div class="sp-search"><input type="search" data-cu-q placeholder="이름 · 전화번호 끝 네 자리" aria-label="${esc(noun())} 찾기" autocomplete="off" enterkeyhint="search"></div>
      <div class="sp-list" data-cu-hits></div>
      <div class="sp-actions"><button type="button" class="sp-btn" data-sp="close">닫기</button></div>`);
    const inp = m.querySelector('[data-cu-q]'), out = m.querySelector('[data-cu-hits]');
    const draw = () => {
      const q = inp.value.trim(), hit = q ? K().search(list, q).slice(0, 12) : first;
      out.innerHTML = hit.map(c => `<button type="button" class="sp-row" ${attr || 'data-cu="called"'} data-id="${esc(c.id)}"><span class="sp-av">${esc(c.name[0])}</span><span class="sp-rt"><b>${esc(c.name)}</b><small>${esc([c.stage, c.phone].filter(Boolean).join(' · '))}</small></span></button>`).join('')
        || `<p class="sp-muted" style="text-align:center;padding:14px 0">'${esc(q)}'(으)로 찾은 ${esc(U.jo(noun(), '이', '가'))} 없어요. 먼저 고객 탭에서 등록해 주세요</p>`;
    };
    inp.addEventListener('input', draw); draw();
  }

  function click(e) {
    const tel = e.target.closest('a[href^="tel:"][data-id]'); if (tel) return mark(tel.dataset.id);
    const el = e.target.closest('[data-cu]'); if (!el) return;
    const k = el.dataset.cu, c = el.dataset.id && byId(el.dataset.id), a = el.dataset.a && acts().find(x => x.id === el.dataset.a);
    if (k === 'called') return c ? void K().noteSheet(c.id, null, { call: true }) : whoSheet();
    if (k === 'open' && c) return K().openCard(c.id);
    if (k === 'pick') { pick = el.dataset.k; return K().rerender(); }
    if (k === 'view') { pick = el.dataset.k || 'all'; K().setView('calls'); return App.go('customers'); }
    if (k === 'more' && c) { const s = el.closest('[data-cu-sec]'); s.outerHTML = cardSec(c, true); return; }
    if (k === 'redo' && c && a) return void K().noteSheet(c.id, null, { call: true, redo: a });
    if (k === 'noans' && c && a) return K().act(async () => {
      await SalesStore.replaceActivity(c, a, { at: a.body.at, minutes: 0, result: 'noans' });
      if (!c.nextContact || c.nextContact.date <= today()) c.nextContact = { date: U.addDays(today(), 1), task: '다시 전화' };
      await SalesStore.updateCustomer(c); K().toast(`안 받음으로 남겼어요${c.nextContact.task === '다시 전화' ? ' · 내일 다시 알려 드려요' : ''}`);
    });
    if (k === 'del' && c && a && confirm('이 통화 기록을 지울까요?')) return K().act(async () => {
      await SalesStore.removeActivity(c, a); await SalesStore.updateCustomer(c); K().closeModal(); K().openCard(c.id); K().toast('통화 기록을 지웠어요');
    });
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('click', click);
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') setTimeout(() => settle(), 400); else leave(); });
    window.addEventListener('pagehide', leave);
  }
  return { whoSheet, mark, settle, done, auto, line, cardSec, view, homeLine, hm, ymd, time, day };
})();
if (typeof window !== 'undefined') window.CallUI = CallUI;
