/* 내가 한 약속 · 안 된 고객 다시 살리기 화면 (2026-12-30)
   · 약속: 고객 카드 · 홈 '지킬 약속' · 고객 탭 '내 약속' 보기 · 통화 한마디에서 저절로 (sales.js noteSheet)
   · 안 된 고객: 이유 남기기 창 · 고객 탭 '놓친 고객' 보기 · 고객 카드 맨 위 한 줄
   계산은 js/shared/vows.js · js/shared/lost.js */
const VowUI = (() => {
  const K = () => Sales._kit, V = Vows, esc = s => U.esc(s == null ? '' : String(s)), today = () => U.today();
  const byId = id => (SalesStore.data.customers || []).find(c => c.id === id);
  const plus = n => U.addDays(today(), n);
  const monday = () => { const d = new Date(today() + 'T00:00:00Z').getUTCDay(); return plus(((8 - d) % 7) || 7); };
  const late = x => x.due && x.due < today();
  const at = (c, x) => `data-id="${esc(c.id)}" data-x="${esc(x.id)}"`;

  /** 칸 하나 저장 (안 되면 되돌림) → 카드에서 했으면 카드를 다시 */
  const save = (el, c, patch, text, act, stay) => { const card = !stay && el && !!el.closest('.sp-modal'); return K().act(async () => {
    const old = c.fields; c.fields = Object.assign({}, c.fields, patch);
    try { if (act) await act(); await SalesStore.updateCustomer(c); } catch (x) { c.fields = old; throw x; }
    if (card || stay) K().closeModal(); if (card) K().openCard(c.id);
    if (text) K().toast(text);
  }); };

  function row(c, x, who) {
    return `<div class="vo-row ${late(x) ? 'vo-late' : ''}"><button type="button" class="vo-t" ${who ? `data-vo="card"` : 'data-vo="edit"'} ${at(c, x)}>${who ? `<b>${esc(c.name)}</b>` : ''}<span>${esc(x.t)}</span><small>${esc(V.when(x, today()))}</small></button>
      <button type="button" class="sp-btn sp-dark" data-vo="done" ${at(c, x)}>했어요</button>${who ? `<button type="button" class="sp-btn" data-vo="edit" ${at(c, x)}>미루기</button>` : ''}</div>`;
  }
  // ───────── 고객 카드 ─────────
  function cardSec(c) {
    const o = V.open(c), k = V.kept(c);
    return `<section class="sp-sec" data-vo-sec><h3>내가 한 약속 <span class="sp-muted">${o.length ? `${o.length}건` : ''}</span></h3>
      ${o.map(x => row(c, x)).join('') || '<p class="sp-muted small">"자료 보내 드릴게요" 같은 말을 남겨 두면 기한에 알려 드려요</p>'}
      ${k.length ? `<details class="vo-kept"><summary>지킨 약속 ${k.length}건</summary>${k.map(x => `<div class="vo-old"><span>${esc(x.t)}</span><small>${Number(x.done.slice(5, 7))}월 ${Number(x.done.slice(8))}일</small><button type="button" class="sp-link" data-vo="undo" ${at(c, x)}>되돌리기</button></div>`).join('')}</details>` : ''}
      <button type="button" class="sp-btn sp-wide" data-vo="add" data-id="${esc(c.id)}">약속 남기기</button></section>`;
  }
  // ───────── 홈 ─────────
  function home() {
    const l = K().mine(), all = V.gather(l, today()); if (!all.length) return '';
    const soon = V.gather(l, today(), 1), rest = all.length - Math.min(soon.length, 4);
    if (!soon.length) { const f = all[0]; return `<button type="button" class="sp-weekline" data-care="view" data-v="vows"><b>내가 한 약속 ${all.length}건</b><span>${f.x.due ? `가장 빠른 것 ${esc(V.when(f.x, today()))} · ${esc(f.c.name)}` : '날짜를 정하면 그날 알려 드려요'}</span><i>›</i></button>`; }
    return `<section class="sp-card" data-vo-home><h2>지킬 약속 <span class="sp-muted">${soon.length}건</span></h2>${soon.slice(0, 4).map(h => row(h.c, h.x, true)).join('')}
      ${rest > 0 ? `<button type="button" class="sp-link" data-care="view" data-v="vows">나머지 ${rest}건 보기</button>` : ''}</section>`;
  }
  // ───────── 고객 탭 '내 약속' ─────────
  function view() {
    const td = today(), all = V.gather(K().mine(), td), g = [['지난 약속', h => h.x.due && h.x.due < td], ['오늘 · 내일', h => h.x.due && h.x.due >= td && h.x.due <= plus(1)], ['그다음', h => h.x.due && h.x.due > plus(1)], ['날짜 없음', h => !h.x.due]];
    return `<section class="sp-card" data-vo-view><h2>내가 한 약속 <span class="sp-muted">${all.length}건</span></h2>
      <button type="button" class="sp-btn sp-gold sp-wide" data-vo="add">약속 남기기</button>
      ${g.map(([n, f]) => { const r = all.filter(f); return r.length ? `<h3 class="sp-grp">${n} ${r.length}</h3>${r.map(h => row(h.c, h.x, true)).join('')}` : ''; }).join('')
        || '<p class="sp-muted">지킬 약속이 없어요. 통화하고 "금요일까지 자료 보내 드리기로"처럼 한마디만 남겨도 여기에 들어와요.</p>'}</section>`;
  }
  // ───────── 남기기 · 고치기 창 ─────────
  /** stay: 홈 · 목록에서 열었으면 저장한 뒤 카드를 열지 않고 그 자리로 */
  function sheet(c, x, stay) {
    const v = x || { id: SalesStore.newId(), t: '', due: plus(1), made: today(), done: null }; let hand = !!x;
    const days = [['오늘', today()], ['내일', plus(1)], ['3일 뒤', plus(3)], ['다음 주 월요일', monday()], ['날짜 없음', '']].filter((d, i, a) => a.findIndex(y => y[1] === d[1]) === i);
    const m = K().modal(`<h2>${esc(c.name)} · ${x ? '약속 고치기' : '무엇을 해 주기로 했나요?'}</h2><form>
      <label class="sp-field"><span>약속</span><input name="t" maxlength="60" required value="${esc(v.t)}" placeholder="예: 금요일까지 비교 자료 보내기"></label>
      ${x ? '' : `<div class="sp-chips">${['자료 보내기', '견적 보내기', '알아보고 알려 드리기', '샘플 가져가기'].map(t => `<button type="button" class="sp-chip" data-t="${t}">${t}</button>`).join('')}</div>`}
      <label class="sp-field"><span>언제까지 (그날 홈에서 알려 드려요)</span><input name="due" type="date" value="${esc(v.due || '')}"></label>
      <div class="sp-chips">${days.map(([l, d]) => `<button type="button" class="sp-chip" data-d="${d}">${l}</button>`).join('')}</div>
      <div class="sp-err" aria-live="polite"></div>
      <div class="sp-actions">${x ? `<button type="button" class="sp-link" data-del>지우기</button>` : ''}<button type="button" class="sp-btn" data-sp="close">닫기</button><button class="sp-btn sp-dark">저장</button></div></form>`);
    const f = m.querySelector('form'), paint = () => f.querySelectorAll('[data-d]').forEach(b => { const on = b.dataset.d === f.due.value; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    f.querySelectorAll('[data-d]').forEach(b => { b.onclick = () => { hand = true; f.due.value = b.dataset.d; paint(); }; });
    f.querySelectorAll('[data-t]').forEach(b => { b.onclick = () => { f.t.value = b.dataset.t; }; });
    f.due.onchange = () => { hand = true; paint(); }; paint();
    f.t.oninput = () => { if (hand) return; const d = NoteParse.parse(f.t.value, today()).date; f.due.value = d || plus(1); paint(); };   // "금요일까지 …"라고 적으면 날짜도 따라감
    if (x) f.querySelector('[data-del]').onclick = e => { if (confirm(`'${x.t}' 약속을 지울까요?`)) save(e.target, c, V.drop(c, x.id), '지웠어요', null, stay); };
    f.onsubmit = e => {
      e.preventDefault(); if (!f.t.value.trim()) { f.querySelector('.sp-err').textContent = '무엇을 하기로 했는지 적어 주세요'; return; }
      const due = f.due.value || null;
      save(f, c, V.put(c, Object.assign({}, v, { t: f.t.value, due })), due ? `남겼어요 · ${V.when({ due }, today())} 챙겨 드려요` : '남겼어요', null, stay);
    };
    return m;
  }
  function click(e) {
    const el = e.target.closest('[data-vo]'); if (!el) return;
    const k = el.dataset.vo, c = el.dataset.id && byId(el.dataset.id), x = c && el.dataset.x && V.open(c).concat(V.kept(c)).find(y => y.id === el.dataset.x);
    if (k === 'add') return c ? sheet(c) : CallUI.whoSheet('누구에게 한 약속인가요?', 'data-vo="add"');
    if (k === 'card' && c) return K().openCard(c.id);
    if (k === 'edit' && x) return sheet(c, x, !el.closest('.sp-modal'));
    if (k === 'done' && x) return save(el, c, V.patch(c, x.id, { done: today() }), '약속을 지켰어요', () => SalesStore.addActivity(c, 'memo', { pk: 1, vow: x.id, text: `약속 지킴 · ${x.t}` }, 'user', today()));
    if (k === 'undo' && x) return save(el, c, V.patch(c, x.id, { done: null }), '다시 지킬 약속으로 돌렸어요', async () => {
      const a = SalesStore.data.activities.find(y => y.customerId === c.id && y.body && y.body.vow === x.id && y.date === x.done); if (a) await SalesStore.removeActivity(c, a);
    });
  }
  if (typeof document !== 'undefined') document.addEventListener('click', click);
  return { cardSec, home, view, sheet, _save: save };
})();

const LostUI = (() => {
  const K = () => Sales._kit, L = Lost, esc = s => U.esc(s == null ? '' : String(s)), today = () => U.today();
  const byId = id => (SalesStore.data.customers || []).find(c => c.id === id);
  const md = d => `${d.slice(0, 4) !== today().slice(0, 4) ? d.slice(0, 4) + '년 ' : ''}${Number(d.slice(5, 7))}월 ${Number(d.slice(8))}일`;
  const isWon = c => { const t = K().tpl(), i = t.stages.indexOf(c.stage); return i >= 0 && i >= t.stages.indexOf(Templates.winStage(t)); };
  /** 이유 단추 줄 (이 창과 통화 기록 창이 같이 씀) */
  const chips = why => `<div class="sp-chips lo-why" role="group" aria-label="안 하기로 한 이유">${L.WHY.map(([k, n]) => `<button type="button" class="sp-chip ${why === k ? 'on' : ''}" aria-pressed="${why === k}" data-why="${k}">${n}</button>`).join('')}</div>`;

  /** 고객 카드 맨 위 한 줄 */
  function line(c) {
    const x = L.of(c); if (!x) return '';
    return `<div class="lo-line"><p><b>안 하기로 한 고객</b> · ${esc(L.name(x.why))}${x.note ? ` (${esc(x.note)})` : ''}<br><small>${md(x.at)} · ${x.back ? `${md(x.back)}에 다시 연락` : '다시 연락할 날 없음'}</small></p>
      <button type="button" class="sp-btn sp-gold" data-lo="alive" data-id="${esc(c.id)}">다시 이야기 중</button><button type="button" class="sp-btn" data-lo="edit" data-id="${esc(c.id)}">고치기</button></div>`;
  }
  /** 고객 카드 아래 (성과 단계 앞에서만) */
  const cardLink = c => (L.of(c) || isWon(c) ? '' : `<p class="lo-link"><button type="button" class="sp-link" data-lo="edit" data-id="${esc(c.id)}">안 하기로 했대요</button></p>`);

  // ───────── 이유 남기기 창 ─────────
  function sheet(c) {
    const x = L.of(c), td = today(), nc = c.nextContact && c.nextContact.date >= td ? c.nextContact : null;
    let why = x ? x.why : '', hand = !!x;
    const m = K().modal(`<h2>${esc(c.name)} · 왜 안 하기로 했나요?</h2><p class="sp-muted">이유에 맞는 때에 다시 연락하라고 알려 드려요. 그전에는 재촉하지 않아요.</p><form>
      <div data-chips>${chips(why)}</div>
      <label class="sp-field"><span>한마디 (선택)</span><input name="note" maxlength="80" value="${esc(x ? x.note : '')}" placeholder="예: 다른 곳이 월 2만 원 싸다고 함"></label>
      <label class="sp-field"><span>다시 연락할 날</span><input name="back" type="date" min="${td}" value="${esc(x ? x.back || '' : '')}"></label>
      <p class="sp-muted small" data-tip></p>
      <div class="sp-chips">${[[30, '1달 뒤'], [90, '3달 뒤'], [180, '6달 뒤'], [330, '11달 뒤'], [0, '다시 연락 안 함']].map(([n, l]) => `<button type="button" class="sp-chip" data-in="${n}">${l}</button>`).join('')}</div>
      ${nc ? `<label class="sp-chk"><input type="checkbox" name="clear" checked> <span>잡아 둔 다음 연락(${md(nc.date)} ${esc(nc.task || '연락')})은 지우기</span></label>` : ''}
      <div class="sp-err" aria-live="polite"></div>
      <div class="sp-actions"><button type="button" class="sp-btn" data-sp="close">닫기</button><button class="sp-btn sp-dark">저장</button></div></form>`);
    const f = m.querySelector('form'), tip = f.querySelector('[data-tip]');
    const paint = () => {
      f.querySelectorAll('[data-why]').forEach(b => { const on = b.dataset.why === why; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
      f.querySelectorAll('[data-in]').forEach(b => { const n = Number(b.dataset.in); b.classList.toggle('on', n ? f.back.value === U.addDays(td, n) : hand && !f.back.value); });
      tip.textContent = why && !hand ? `${L.name(why)}: ${L.tip(why)}예요` : '';
    };
    f.querySelectorAll('[data-why]').forEach(b => { b.onclick = () => { why = b.dataset.why; f.querySelector('.sp-err').textContent = ''; if (!hand) f.back.value = L.backFor(why, td); paint(); }; });
    f.querySelectorAll('[data-in]').forEach(b => { b.onclick = () => { hand = true; const n = Number(b.dataset.in); f.back.value = n ? U.addDays(td, n) : ''; paint(); }; });
    f.back.onchange = () => { hand = true; paint(); }; paint();
    f.onsubmit = e => {
      e.preventDefault();
      if (!why) { f.querySelector('.sp-err').textContent = '이유를 하나 골라 주세요'; return; }
      const back = f.back.value || null, was = c.nextContact;
      K().act(async () => {
        const old = c.fields; c.fields = Object.assign({}, c.fields, L.mark(c, { why, note: f.note.value, at: x ? x.at : td, back })); if (f.clear && f.clear.checked) c.nextContact = null;
        try { if (!x) await SalesStore.addActivity(c, 'memo', { pk: 1, lost: why, text: `안 하기로 함 · ${L.name(why)}${f.note.value.trim() ? ' · ' + f.note.value.trim() : ''}` }, 'user', td); await SalesStore.updateCustomer(c); }
        catch (y) { c.fields = old; c.nextContact = was; throw y; }
        K().closeModal(); K().toast(back ? `남겼어요 · ${md(back)}에 다시 연락하라고 알려 드려요` : '남겼어요 · 다시 연락하라고 알리지 않아요');
      });
    };
    return m;
  }

  // ───────── 고객 탭 '놓친 고객' ─────────
  let pick = 'all';
  function item({ c, x }) {
    const td = today(), due = x.back && x.back <= td, p = typeof Props !== 'undefined' ? Props.list(c)[0] : null, tel = String(c.phone || '').replace(/[^0-9+]/g, '');
    return `<div class="lo-item"><button type="button" class="vo-t" data-lo="card" data-id="${esc(c.id)}"><b>${esc(c.name)}</b><span>${esc(L.name(x.why))}${x.note ? ` · ${esc(x.note)}` : ''}</span>
        <small class="${due ? 'late' : ''}">${md(x.at)} 놓침 · ${x.back ? (due ? '지금 다시 연락할 때' : `${md(x.back)}에 다시 연락`) : '다시 연락 안 함'}</small>${p ? `<small>마지막 제안: ${esc(Props.oneLine(p))}</small>` : ''}</button>
      <div class="lo-act">${tel ? `<a class="sp-btn" data-sp="call" data-id="${esc(c.id)}" href="tel:${esc(tel)}">전화</a><button type="button" class="sp-btn" data-lo="msg" data-id="${esc(c.id)}">문자</button>` : ''}<button type="button" class="sp-btn sp-gold" data-lo="alive" data-id="${esc(c.id)}">다시 이야기 중</button></div></div>`;
  }
  function view() {
    const b = L.board(K().mine(), today()), adv = L.advice(b), cnt = k => b.list.filter(h => h.x.why === k).length;
    if (pick !== 'all' && !cnt(pick)) pick = 'all';
    const l = b.list.filter(h => pick === 'all' || h.x.why === pick), now = l.filter(h => b.now.includes(h)), later = l.filter(h => !b.now.includes(h)), per = Templates.type(K().tpl()).id === 'personal' ? '명' : '곳';
    return `<section class="sp-card" data-lo-view><h2>놓친 고객 <span class="sp-muted">${b.list.length}${per}</span></h2>
      ${b.total ? `<div class="lo-bars">${b.why.map(w => `<div><span>${esc(w.name)}</span><i><u style="width:${Math.round(w.n * 100 / b.why[0].n)}%"></u></i><b>${w.n}${per}</b></div>`).join('')}</div><p class="sp-muted small">최근 1년 동안 놓친 이유${b.back ? ` · 다시 살린 고객 <b>${b.back}${per}</b>` : ''}</p>` : ''}
      ${adv ? `<p class="sp-tipline"><b>${esc(adv.why.name)}</b> 때문에 가장 많이 놓쳤어요. ${esc(adv.text)}</p>` : ''}
      ${b.list.length ? `<div class="sp-chips">${[['all', '전체', b.list.length], ...L.WHY.map(([k, n]) => [k, n, cnt(k)])].filter(x => x[2]).map(([k, n, x]) => `<button type="button" class="sp-chip ${pick === k ? 'on' : ''}" data-lo="pick" data-k="${k}">${n} <b>${x}</b></button>`).join('')}</div>
        ${now.length ? `<h3 class="sp-grp">다시 연락할 때 ${now.length}</h3>${now.map(item).join('')}` : ''}${later.length ? `<h3 class="sp-grp">쉬는 중 ${later.length}</h3>${later.map(item).join('')}` : ''}`
        : '<p class="sp-muted">지금은 놓친 고객이 없어요. 통화 결과에서 \'거절\'을 누르거나 고객 카드에서 \'안 하기로 했대요\'를 누르면 이유와 다시 연락할 날을 남길 수 있어요.</p>'}</section>`;
  }
  function click(e) {
    const el = e.target.closest('[data-lo]'); if (!el) return;
    const k = el.dataset.lo, c = el.dataset.id && byId(el.dataset.id);
    if (k === 'pick') { pick = el.dataset.k; return K().rerender(); }
    if (!c) return;
    if (k === 'card') return K().openCard(c.id);
    if (k === 'edit') return sheet(c);
    if (k === 'msg') { const x = L.of(c); return K().reviewSend([{ c, reason: { kind: 'lost', why: x && x.why, task: '다시 연락' } }], 'care', ''); }
    if (k === 'alive') return VowUI._save(el, c, Templates.alive(c.fields, today()), `${c.name}, 다시 챙길 ${Templates.type(K().tpl()).noun}으로 옮겼어요`);
  }
  if (typeof document !== 'undefined') document.addEventListener('click', click);
  return { line, cardLink, chips, sheet, view, isWon };
})();
if (typeof window !== 'undefined') { window.VowUI = VowUI; window.LostUI = LostUI; }
