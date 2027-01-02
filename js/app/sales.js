/* =========================================
   세일즈플래너 — 고객 · 진행 단계 화면 (영업사원 앱 '고객' 탭 · customers.html 공용)
   업종 템플릿(js/shared/templates.js)을 바꾸면 단계 · 항목 · 다시 연락 알림이 함께 바뀜
   저장은 SalesStore (로그인 → 서버, 데모 → 이 기기)
   ========================================= */
const Sales = (() => {
  const T = window.Templates;
  const DB = SalesStore;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const today = () => U.today();
  const md = d => String(d || '').slice(5).replace('-', '.');
  let box = null, tab = 0, busy = false, picking = false, view = 'temp', q = '';

  const S = () => DB.data;
  const tpl = () => T.get(S().templateId, S().industryName);
  const typeOf = () => T.type(S().templateId ? tpl() : 'gen-personal');
  const mine = () => S().customers.filter(c => c.templateId === S().templateId);
  const customerWord = t => T.type(t).noun;
  /** 받침에 맞는 토씨: jo('고객', '은', '는') → '고객은' */
  const jo = U.jo;

  /** 팀 소속이면 새 고객은 회사 고객 (팀장도 봄). personal=true 면 가족 · 지인처럼 나만 보는 개인 고객 */
  const teamId = () => (DB.live() && typeof Store !== 'undefined' && Store.companyId) || null;
  const ownerOf = personal => (teamId() && !personal ? { owner: 'company', companyId: teamId() } : { owner: 'personal', companyId: null });
  const privBox = () => teamId() ? `<label class="sp-chk sp-priv"><input type="checkbox" name="personal"> <span><b>개인 고객으로 (팀장에게 안 보임)</b><small>가족 · 지인처럼 나만 볼 고객. 등록한 고객은 기본으로 팀장도 함께 봐요</small></span></label>` : '';

  /** 업종별 예시 고객 · 기록 · 일정 넣기 (js/shared/samples.js). 팀 계정이면 본사도 볼 수 있게 회사 고객으로 */
  async function insertSamples(id) {
    const t = T.get(id, S().industryName);
    const { customers, activities, schedules, listings } = Samples.build(t, today(), new Date());
    const team = teamId();
    const byKey = {};
    const cs = customers.map(c => (byKey[c.key] = { id: DB.newId(), templateId: id, name: c.name, phone: c.phone, stage: c.stage, stageAt: c.stageAt, lastActivityAt: c.lastActivityAt,
      fields: c.fields, birthday: c.birthday, address: c.address || '', org: c.org || '', title: c.title || '', owner: team ? 'company' : 'personal', companyId: team ? Store.companyId : null,
      source: 'manual', nextContact: c.nextContact || null }));
    await DB.addMany(cs, activities.map(a => ({ customerId: byKey[a.key].id, kind: a.kind, date: a.date, body: a.body })));
    const ack = new Date().toISOString();
    if (hasPlanner()) await Store.upsertMany(schedules.map(x => { const b = Object.assign({}, x.briefing, { customerId: byKey[x.briefing.customerKey].id }); delete b.customerKey; return Object.assign({}, x, { briefing: b, ackAt: ack }); }));
    // 매물 예시 (중고차 · 부동산 · 분양) — 팔린 차는 예시 고객과 이어 줌
    if (listings && listings.length && DB.addListings) {
      const buyer = cs.find(c => c.stage === t.win) || cs[4];
      await DB.addListings(listings.map(l => Object.assign({ templateId: id, companyId: team ? Store.companyId : null }, l, l.status === 'sold' && buyer ? { buyerId: buyer.id } : {})));
    }
    return cs.length;
  }
  /** 예시 모두 지우기 (예시 고객 · 그 기록 · 예시 일정) */
  async function removeSamples() {
    const ids = S().customers.concat((S().gone || []).map(g => g.c)).filter(Samples.isSample).map(c => c.id), set = new Set(ids);
    const sch = !hasPlanner() ? [] : Store.list().filter(x => x.briefing && (x.briefing.sample || set.has(x.briefing.customerId))).map(x => x.id);
    if (sch.length) await Store.removeMany(sch);
    if (DB.removeListings) await DB.removeListings((S().listings || []).filter(l => l.fields && l.fields.__sample).map(l => l.id));
    await DB.removeMany(ids);
    if (S().gone) { S().gone = S().gone.filter(g => !set.has(g.c.id)); DB._saveLocal(); }
    return ids.length;
  }
  // 데모: 처음 고른 업종에 예시를 자동으로 넣어 줌 (실제 계정은 '예시 넣기' 버튼으로)
  async function seedDemo(id) {
    if (DB.live() || S().seeded[id] || S().customers.some(c => c.templateId === id)) return;
    await insertSamples(id);
    S().seeded[id] = true; DB._saveLocal();
  }

  async function act(fn) {
    if (busy) return; busy = true;
    try { await fn(); } catch (e) { toast(window.Offline ? Offline.say(e) : e.message || String(e)); } finally { busy = false; render(); }
  }
  function toast(msg) {
    const t = document.createElement('div'); t.className = 'sp-toast'; t.setAttribute('role', 'status'); t.textContent = msg;
    document.body.appendChild(t); setTimeout(() => t.remove(), 3500);
  }

  // ---------- 화면 ----------
  /** 고객이 없으면 '예시 넣기', 예시가 있으면 '예시 모두 지우기' */
  function sampleBar(t, list) {
    const n = list.filter(Samples.isSample).length, w = customerWord(t);
    if (!list.length) return `<section class="sp-card sp-sample"><b>아직 ${esc(jo(w, '이', '가'))} 없어요</b><p class="sp-muted">'${esc(t.name)}' 예시 ${esc(w)} 12${T.type(t).id === 'personal' ? '명' : '곳'}과 통화 · 방문 · 메시지 기록, 오늘 일정을 넣어 모든 기능을 바로 써 볼 수 있어요. 예시는 언제든 한 번에 지워져요.</p>
      <button class="sp-btn sp-gold sp-wide" data-sp="sample-add">예시 넣고 둘러보기</button></section>`;
    if (!n) return '';
    return `<p class="sp-samplebar"><span>예시 ${esc(w)} ${n}${T.type(t).id === 'personal' ? '명' : '곳'}이 들어 있어요 (가상 이름 · 번호)</span><button class="sp-link" data-sp="sample-del">예시 모두 지우기</button></p>`;
  }
  function render() {
    // 홈에서 기록했을 때(통화 뒤 · 만난 뒤) 홈 목록도 새로 그려요 (2026-12-05 실사용 점검: 기록해도 홈에 그대로 남았음)
    if (!box || !document.body.contains(box)) { if (DB.loaded && typeof App !== 'undefined' && App.tab === 'home' && !document.querySelector('.sp-modal, .modal-back')) App.render(); return; }
    if (!DB.loaded) { box.innerHTML = '<p class="sp-muted" style="padding:24px 0;text-align:center">고객을 불러오는 중…</p>'; return; }
    if (DB.error) { box.innerHTML = `<div class="sp-card"><b>고객을 불러오지 못했어요</b><p class="sp-muted">${esc(DB.error)}</p><button class="sp-btn" data-sp="reload">다시 시도</button></div>`; return; }
    if (!S().templateId || picking) return renderPick();
    const t = tpl(), list = mine();
    if (tab >= t.stages.length) tab = 0;
    if (!CareUI.views(T.type(t).id).some(([k]) => k === view)) view = 'temp';
    const stage = t.stages[tab];
    const rows = list.filter(c => c.stage === stage);
    const due = list.flatMap(c => T.followups(t, c, today()).map(f => Object.assign(f, { name: c.name })))
      .filter(f => f.date <= U.addDays(today(), 7))
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    // 2026-12-08 점검: 고객 화면을 열어도 고객이 안 보임(6줄 뒤) · 검색이 없음 → 머리를 줄이고 검색 칸을 맨 위에
    box.innerHTML = `
      <header class="sp-head">
        <div><div class="sp-sub">${esc(T.group(t).name)} · <b>${esc(t.name)}</b>${DB.live() ? '' : ' · 데모'} <button class="sp-link" data-sp="setup">설정</button></div><h1>${esc(customerWord(t))} 관리 <small class="sp-count">${list.length}</small></h1></div>
        <div class="sp-headbtns"><button class="sp-btn sp-gold" data-sp="send">메시지 보내기</button><button class="sp-btn" data-sp="import">엑셀 가져오기</button><button class="sp-btn sp-dark" data-sp="add">+ ${esc(customerWord(t))} 등록</button></div>
      </header>
      <div class="sp-search"><input type="search" data-search value="${esc(q)}" placeholder="이름 · 전화번호 · ${T.type(t).id === 'personal' ? '메모' : '회사 · 담당자'}로 찾기" aria-label="${esc(customerWord(t))} 찾기" enterkeyhint="search" autocomplete="off"></div>
      <div data-found>${found(t, list)}</div>
      <div data-main ${q ? 'hidden' : ''}>
        ${sampleBar(t, list)}${hiddenBar()}
      <div class="sp-chips sp-views" role="tablist" aria-label="보기">${CareUI.views(T.type(t).id).map(([k, l]) => `<button type="button" role="tab" class="sp-chip ${k === view ? 'on' : ''}" aria-selected="${k === view}" data-sp="view" data-v="${k}">${esc(l)}</button>`).join('')}</div>
      ${view !== 'stage' ? `<div data-careview>${CareUI.view(view)}</div>` : `<section class="sp-card">
        <h2>다시 연락할 일 <span class="sp-muted">${due.length}건 · 7일 안</span></h2>
        ${due.length ? due.map(f => `<button class="sp-due ${f.overdue ? 'late' : ''}" data-sp="open" data-id="${f.customerId}"><b>${esc(md(f.date))}</b><span>${esc(f.name)} — ${esc(f.task)}</span>${f.overdue ? '<em>지남</em>' : ''}</button>`).join('') : '<p class="sp-muted">가까운 할 일이 없어요</p>'}
        <p class="sp-note">입력하지 않아도 업종 규칙(단계 · 날짜 · 생일 · 연락 없음)으로 자동 계산돼요</p>
      </section>
      <div class="sp-tabs" role="tablist" aria-label="진행 단계" style="grid-template-columns:repeat(${t.stages.length},minmax(0,1fr))">
        ${t.stages.map((s, i) => `<button role="tab" aria-selected="${i === tab}" class="${i === tab ? 'on' : ''}" data-sp="tab" data-i="${i}"><b>${list.filter(c => c.stage === s).length}</b><span>${esc(s)}</span></button>`).join('')}
      </div>
      <div class="sp-list">
        ${rows.length ? rows.map(c => `<button class="sp-row" data-sp="open" data-id="${c.id}"><span class="sp-av">${esc(c.name[0])}</span><span class="sp-rt"><b>${esc(c.name)}${lostTag(c)}</b><small>${esc(summary(t, c))}</small></span><span class="sp-muted">${esc(md(c.stageAt))}~</span></button>`).join('')
          : `<p class="sp-muted" style="text-align:center;padding:24px 0">'${esc(stage)}' 단계 ${esc(jo(customerWord(t), '이', '가'))} 없어요</p>`}
      </div>`}
      </div>`;
  }

  // ---------- 찾기 · 최근 본 고객 ----------
  const RECENT = 'sp_recent_customers';
  function recentIds() { try { return JSON.parse(localStorage.getItem(RECENT) || '[]'); } catch { return []; } }
  function pushRecent(id) { try { localStorage.setItem(RECENT, JSON.stringify([id, ...recentIds().filter(x => x !== id)].slice(0, 8))); } catch { /* */ } }
  const norm = v => String(v || '').toLowerCase().replace(/[\s-]/g, '');
  /** 이름 · 번호(끝 4자리만 쳐도) · 회사 · 칸 값 · 메모 · 남긴 기록(말로 기록 · 방문 · 통화)에서 찾기 — 초성은 아직
   *  띄어 쓴 여러 단어는 모두 들어 있으면 찾음 ('설계안 비교' → '설계안 두 가지 비교 원함') (2026-12-22 점검) */
  function search(list, text) {
    const w = norm(text); if (!w) return [];
    const words = String(text).toLowerCase().split(/\s+/).map(norm).filter(Boolean);
    const notes = {};
    (S().activities || []).forEach(a => { const tx = a.body && !a.body.message && a.body.text; if (tx) notes[a.customerId] = (notes[a.customerId] || '') + ' ' + tx; });
    const score = c => {
      const name = norm(c.name), ph = norm(c.phone);
      if (name === w) return 100; if (name.startsWith(w)) return 80; if (name.includes(w)) return 60;
      if (/^\d{3,}$/.test(w) && ph.includes(w)) return 50;
      const rest = norm([c.org, c.title, c.address, c.memo, ...Object.values(c.fields || {}).filter(v => typeof v === 'string' || typeof v === 'number')].join(' '));
      if (rest.includes(w)) return 20;
      const all = name + ' ' + rest + ' ' + norm(notes[c.id]);
      if (words.every(x => all.includes(x))) return 10;
      return 0;
    };
    return list.map(c => [score(c), c]).filter(x => x[0]).sort((a, b) => b[0] - a[0]).slice(0, 30).map(x => x[1]);
  }
  /** 이름 · 번호가 아니라 메모 · 기록에서 찾은 고객: 걸린 글 한 줄 (2026-12-22) */
  function whyFound(t, c) {
    const words = q.toLowerCase().split(/\s+/).filter(x => norm(x)), all = words.map(norm);
    const nm = norm(c.name), ph = norm(c.phone), w = norm(q);
    if (nm.includes(w) || (/^\d{3,}$/.test(w) && ph.includes(w))) return '';
    const KIND = { memo: '메모', visit: '방문 기록', call: '통화 기록' };
    const src = [
      ...(S().activities || []).filter(a => a.customerId === c.id && a.body && !a.body.message && a.body.text).sort((a, b) => (a.date < b.date ? 1 : -1)).map(a => [`${KIND[a.kind] || '기록'} ${md(a.date)}`, a.body.text]),
      ['메모', c.memo], ['회사', [c.org, c.title].filter(Boolean).join(' ')], ['주소', c.address],
      ...t.fields.map(f => [f.label, (c.fields || {})[f.key]]),
    ].filter(x => typeof x[1] === 'string' || typeof x[1] === 'number').map(([k, v]) => [k, String(v).replace(/\s+/g, ' ').trim()]);
    const hit = src.find(([, v]) => norm(v).includes(w)) || src.find(([, v]) => all.every(x => norm(v).includes(x))) || src.find(([, v]) => all.some(x => norm(v).includes(x)));
    if (!hit) return '';
    let v = hit[1]; const at = Math.max(0, ...[words.map(x => v.toLowerCase().indexOf(x)).filter(i => i >= 0).sort((a, b) => a - b)[0] || 0]);
    if (at > 14) v = '…' + v.slice(at - 10);
    if (v.length > 60) v = v.slice(0, 60) + '…';
    const re = new RegExp(words.map(x => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'gi');
    let html = '', p = 0; for (const x of v.matchAll(re)) { html += esc(v.slice(p, x.index)) + `<mark>${esc(x[0])}</mark>`; p = x.index + x[0].length; }
    return `<small class="sp-why"><b>${esc(hit[0])}</b> ${html}${esc(v.slice(p))}</small>`;
  }
  const lostTag = c => (Lost.of(c) ? ' <span class="sp-temp cool">안 하기로 함</span>' : '');
  function found(t, list) {
    const row = c => `<button class="sp-row" data-sp="open" data-id="${c.id}"><span class="sp-av">${esc(c.name[0])}</span><span class="sp-rt"><b>${esc(c.name)}${lostTag(c)}</b><small>${esc([c.stage, c.phone, summary(t, c)].filter(Boolean).join(' · '))}</small>${q.trim() ? whyFound(t, c) : ''}</span></button>`;
    if (q.trim()) {
      const hits = search(list, q);
      return `<div class="sp-list sp-found">${hits.length ? `<p class="sp-muted">${hits.length}${T.type(t).id === 'personal' ? '명' : '곳'} 찾았어요</p>${hits.map(row).join('')}`
        : `<p class="sp-muted" style="text-align:center;padding:18px 0">'${esc(q)}'(으)로 찾은 ${esc(jo(customerWord(t), '이', '가'))} 없어요</p><button class="sp-btn sp-wide" data-sp="add">+ ${esc(customerWord(t))} 등록</button>`}</div>`;
    }
    const rec = recentIds().map(id => list.find(c => c.id === id)).filter(Boolean).slice(0, 5);
    return rec.length ? `<div class="sp-recent"><small>최근 본</small>${rec.map(c => `<button class="sp-chip" data-sp="open" data-id="${c.id}">${esc(c.name)}</button>`).join('')}</div>` : '';
  }
  function onSearch(e) {
    if (!e.target.matches('[data-search]')) return;
    q = e.target.value;
    const t = tpl(), list = mine();
    const f = box.querySelector('[data-found]'), m = box.querySelector('[data-main]');
    if (f) f.innerHTML = found(t, list);
    if (m) m.hidden = !!q.trim();
  }

  function summary(t, c) {
    const f = t.fields.map(x => (c.fields || {})[x.key]).filter(v => v !== undefined && v !== null && v !== '');
    return f.slice(0, 2).join(' · ') || '항목을 채우면 여기에 보여요';
  }

  /** 업종 고르기 (2026-12-10 다시 짬) — 펼치기 없이 한 화면에 전부, 한 번 누르면 끝.
   *  · 위 찾기칸: '정수기' · '아파트' · '약국'처럼 아무 말로 찾기 (Templates.search)
   *  · 못 찾으면 적은 말 그대로 '직접 만들기' (질문 2개)로 이어짐
   *  · 아래: 묶음 5개는 작은 머리글로만, 업종은 단추 하나씩 */
  let pickQ = '';
  const indBtn = x => `<button class="sp-ind2 ${x.rep ? 'rep' : ''}" data-sp="ind" data-id="${x.id}">${esc(x.name)}</button>`;
  function pickResults() {
    const q = pickQ.trim(); if (!q) return '';
    const hit = T.search(q).slice(0, 6);
    return `<div class="sp-pickhits">
      ${hit.map(x => `<button class="sp-ind" data-sp="ind" data-id="${x.id}"><b>${esc(x.name)}</b><small>${esc(T.group(x.id).name)} · ${esc(x.stages.join(' → '))}</small></button>`).join('')}
      <button class="sp-ind sp-indnew" data-sp="custom"><b>'${esc(q.slice(0, 20))}'(으)로 직접 시작</b><small>${hit.length ? '위에 딱 맞는 게 없으면' : '목록에 없어요'} · 질문 두 개면 돼요</small></button>
    </div>`;
  }
  function renderPick() {
    const TY = T.GROUPS;
    box.innerHTML = `
      <div class="sp-pick">
        <small class="sp-step">시작</small>
        <h1>어떤 영업을 하세요?</h1>
        <p class="sp-muted">하나만 누르면 바로 시작해요. 단계 · 기록 칸 · 알림 · 도구가 맞춰지고, 나중에 바꿀 수 있어요.</p>
        <label class="sp-picksearch"><input type="search" data-pickq value="${esc(pickQ)}" placeholder="찾기 — 예: 정수기, 아파트, 약국, 식당 납품" autocomplete="off" enterkeyhint="search"></label>
        <div data-pickhits>${pickResults()}</div>
        <div class="sp-pickall" ${pickQ.trim() ? 'hidden' : ''}>
          ${Object.values(TY).map(ty => `<section class="sp-grp"><h3>${esc(ty.name)} <small>${esc(ty.desc)}</small></h3>
            <div class="sp-indgrid">${T.listGroup(ty.id).sort((a, b) => (b.rep ? 1 : 0) - (a.rep ? 1 : 0)).map(indBtn).join('')}</div></section>`).join('')}
          <button class="sp-btn sp-wide" data-sp="custom">목록에 없어요 · 직접 만들기</button>
        </div>
        ${S().templateId ? '<button class="sp-link" data-sp="cancelpick" style="margin-top:8px">바꾸지 않고 돌아가기</button>' : ''}
      </div>`;
    const inp = box.querySelector('[data-pickq]');
    inp.addEventListener('input', () => {
      pickQ = inp.value;
      box.querySelector('[data-pickhits]').innerHTML = pickResults();
      box.querySelector('.sp-pickall').hidden = !!pickQ.trim();
    });
    inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); const f = box.querySelector('[data-pickhits] [data-sp]'); if (f) f.click(); } });
  }
  const picked = () => setTimeout(() => window.dispatchEvent(new Event('sp:industry')), 0);   // 앱: 홈으로 · 메뉴 이름 바꾸기
  const unitOf = t => (T.type(t).id === 'personal' ? '명' : '곳');
  /** 이 업종에 넣은 실제 고객 (예시 빼고) */
  const realOf = id => S().customers.filter(c => c.templateId === id && !Samples.isSample(c));
  /** 업종 바꾸기 — 고객 목록은 업종마다 따로라, 지금 고객이 숨기 전에 같이 옮길지 물어요 (2026-12-10) */
  function switchTo(id, label, done) {
    const cur = S().templateId, list = cur && cur !== id ? realOf(cur) : [];
    const go = move => act(async () => {
      const n = move ? await DB.moveCustomers(list, id) : 0;
      await DB.setTemplate(id, label); await seedDemo(id);
      tab = 0; pickQ = ''; picking = false; closeModal(); done(n); picked();
      setTimeout(() => flowCheck(id), 120);   // '이 흐름이 맞나요?' (업종마다 처음 한 번)
    });
    if (!list.length) return go(false);
    const from = tpl(), to = label || T.get(id).name, u = unitOf(from);
    const m = modal(`<h2>'${esc(from.name)}' ${esc(customerWord(from))} ${list.length}${u}은 어떻게 할까요?</h2>
      <p class="sp-muted">고객 목록은 업종마다 따로예요. 그대로 두면 '${esc(to)}'에서는 안 보이고, '${esc(from.name)}'(으)로 돌아오면 다시 보여요. 지우지는 않아요.</p>
      <div class="sp-actions sp-stack">
        <button type="button" class="sp-btn sp-dark sp-wide" data-mv="move">${list.length}${u}도 같이 옮기기 · 단계는 새 업종에 맞춰요</button>
        <button type="button" class="sp-btn sp-wide" data-mv="keep">고객은 두고 업종만 바꾸기</button>
        <button type="button" class="sp-btn sp-wide" data-sp="close">취소</button>
      </div>`);
    m.querySelector('[data-mv="move"]').onclick = () => go(true);
    m.querySelector('[data-mv="keep"]').onclick = () => go(false);
  }
  // ───────── 우리 말로 바꾸기 (2026-12-10) ─────────
  // 업종마다 부르는 말이 달라서 '우리는 이렇게 안 불러요' 하는 순간 앱을 떠나요.
  // 그래서 단계 · 칸 · 부르는 말을 내 말로 바꿀 수 있게 하고, 업종을 고르면 흐름을 먼저 보여 줘요.
  // 저장은 원래 이름으로 해서(SalesStore · Templates) 이름을 바꿔도 고객 기록은 그대로예요. 본사가 정한 업종이면 본사 이름 그대로.
  const FLOW_SEEN = 'sp_flow_seen';
  const refreshAll = () => { if (typeof App !== 'undefined' && App.render) App.render(); else render(); };
  function flowCheck(id) {
    let seen = {}; try { seen = JSON.parse(localStorage.getItem(FLOW_SEEN)) || {}; } catch { /* */ }
    if (seen[id] || S().templateId !== id) return;
    seen[id] = 1; try { localStorage.setItem(FLOW_SEEN, JSON.stringify(seen)); } catch { /* */ }
    const t = tpl(), lock = DB.locked(id), fields = (t.fields || []).filter(f => !String(f.key).startsWith('__')).slice(0, 6);
    const note = [...document.querySelectorAll('.sp-toast')].map(x => { const s = x.textContent; x.remove(); return s; }).join(' · ');   // 알림이 '네' 버튼을 가려서 창 안으로
    const m = modal(`${note ? `<p class="sp-flownote">${esc(note)}</p>` : ''}<h2>'${esc(t.name)}'은 이렇게 진행돼요</h2>
      <p class="sp-muted">${lock ? '본사가 정한 우리 회사 용어 · 순서예요.' : '부르는 말이나 순서가 우리 영업과 다르면 지금 바꿔 두세요. 나중에 고객 화면 위 \'설정\'에서도 바꿀 수 있어요.'}</p>
      <div class="sp-flow">${t.stages.map(s => `<span class="sp-flowstep">${esc(s)}</span>`).join('<span class="sp-flowarrow" aria-hidden="true">→</span>')}</div>
      <p class="sp-flowmeta">목록 <b>${esc(customerWord(t))}</b> · 부를 때 <b>${esc(T.word(t, 'customer'))}</b> · 만나는 일 <b>${esc(T.word(t, 'visit'))}</b>${fields.length ? `<br><span class="sp-muted">기록 칸: ${fields.map(f => esc(f.label)).join(' · ')}</span>` : ''}</p>
      <div class="sp-actions sp-stack">
        <button type="button" class="sp-btn sp-dark sp-wide" data-fc="ok">네, 이대로 시작</button>
        ${lock ? '' : '<button type="button" class="sp-btn sp-wide" data-fc="edit">우리 말로 바꾸기</button>'}
      </div>`);
    m.querySelector('[data-fc="ok"]').onclick = closeModal;
    const ed = m.querySelector('[data-fc="edit"]'); if (ed) ed.onclick = () => wordsSheet();
  }
  function wordsSheet() {
    const id = S().templateId; if (!id) return;
    const lock = DB.locked(id), o = { lock, row: 'sp-field sp-wordrow', noun: customerWord(tpl()), unit: unitOf(tpl()), count: k => S().customers.filter(c => c.templateId === id && T.toCanon(id, c.stage) === k).length };
    const m = modal(`<h2>우리 말로 바꾸기</h2>
      <p class="sp-muted">${lock ? '본사가 정한 우리 회사 용어 · 순서를 쓰고 있어요. 바꾸려면 본사에 말해 주세요.' : '내 영업에서 쓰는 말 · 순서 · 단계로 바꿔요. 비워 두면 기본 이름을 써요. 바꿔도 저장된 고객 · 기록은 그대로예요.'}</p>
      <form class="sp-words">
        ${WordsForm.html(id, o)}
        <div class="sp-err" aria-live="polite"></div>
        <div class="sp-actions">
          ${!lock && T.edit(id) ? '<button type="button" class="sp-btn" data-wd="reset">처음 이름으로</button>' : ''}
          <button type="button" class="sp-btn" data-sp="close">닫기</button>
          ${lock ? '' : '<button class="sp-btn sp-dark">저장</button>'}
        </div>
      </form>`);
    const f = m.querySelector('form'), err = m.querySelector('.sp-err'), wf = WordsForm.bind(f, id, o);
    const save = edit => act(async () => { await DB.setEdit(id, edit); closeModal(); refreshAll(); toast(edit ? '우리 말로 바꿨어요' : '처음 이름 · 순서로 돌렸어요'); });
    const rs = m.querySelector('[data-wd="reset"]'); if (rs) rs.onclick = () => { if (confirm('바꾼 이름 · 순서를 모두 지우고 처음대로 돌릴까요?')) save(null); };
    f.onsubmit = e => {
      e.preventDefault(); if (lock) return;
      let edit; try { edit = T.cleanEdit(id, wf.collect()); } catch (e2) { err.textContent = e2.message; return; }
      save(edit);
    };
  }

  /** 다른 업종에 들어 있어 안 보이는 고객 (예전 업종 · 본사가 다른 업종으로 배정한 고객) */
  function hiddenBar() {
    const other = S().customers.filter(c => c.templateId !== S().templateId && !Samples.isSample(c));
    if (!other.length) return '';
    const by = {}; other.forEach(c => { by[c.templateId] = (by[c.templateId] || 0) + 1; });
    const names = Object.entries(by).map(([id, n]) => `${T.has(id) ? T.get(id).name : '다른 업종'} ${n}`).join(' · ');
    return `<p class="sp-samplebar"><span>다른 업종에 들어 있는 고객 ${other.length}${unitOf(tpl())}은 여기 안 보여요 (${esc(names)})</span><button class="sp-link" data-sp="move-hidden">이 업종으로 옮기기</button></p>`;
  }
  /** 직접 만들기: 업종 이름 + 질문 2개 → 영업 방식 */
  function customSheet() {
    const m = modal(`<h2>직접 만들기</h2>
      <p class="sp-muted">업종 이름을 적고 두 가지만 골라 주세요. 그 영업 방식에 맞는 메뉴로 짜 드려요.</p>
      <form>
        <label class="sp-field"><span>업종 이름</span><input name="label" maxlength="20" required value="${esc(pickQ.trim().slice(0, 20))}" placeholder="예: 정수기 렌탈 · 사무용품 납품 · 광고 대행"></label>
        <fieldset class="sp-q"><legend>주로 누구에게 파세요?</legend>
          <label class="sp-chk"><input type="radio" name="who" value="person" required> <span><b>개인</b><small>일반 손님 · 가족 · 개인 고객</small></span></label>
          <label class="sp-chk"><input type="radio" name="who" value="company"> <span><b>사업자 · 회사</b><small>가게 · 병원 · 회사 담당자</small></span></label>
        </fieldset>
        <fieldset class="sp-q" data-how hidden><legend>거래는 어떻게 이어지나요?</legend>
          <label class="sp-chk"><input type="radio" name="how" value="once"> <span><b>한 번 크게</b><small>제안 · 견적 · 협상 끝에 수주</small></span></label>
          <label class="sp-chk"><input type="radio" name="how" value="repeat"> <span><b>계속 거래</b><small>정해진 거래처를 돌며 주문 · 납품</small></span></label>
        </fieldset>
        <p class="sp-tipline" data-result hidden></p>
        <div class="sp-err" aria-live="polite"></div>
        <div class="sp-actions"><button type="button" class="sp-btn" data-sp="close">닫기</button><button class="sp-btn sp-dark">이대로 시작</button></div>
      </form>`);
    const f = m.querySelector('form'), how = m.querySelector('[data-how]'), res = m.querySelector('[data-result]');
    const sync = () => {
      const who = f.who.value; how.hidden = who !== 'company';
      if (!who || (who === 'company' && !f.how.value)) { res.hidden = true; return; }
      const p = T.pickType(who, f.how.value), ty = T.TYPES[p.type];
      res.hidden = false; res.innerHTML = `<b>${esc(ty.name)}</b>으로 짜 드려요 — ${esc(ty.desc)}`;
    };
    f.addEventListener('change', sync);
    f.onsubmit = e => {
      e.preventDefault();
      const label = f.label.value.trim(), who = f.who.value, hw = f.how.value;
      if (!label) return void (m.querySelector('.sp-err').textContent = '업종 이름을 적어 주세요.');
      if (!who || (who === 'company' && !hw)) return void (m.querySelector('.sp-err').textContent = '질문에 답해 주세요.');
      const p = T.pickType(who, hw);
      switchTo(p.base, label, n => toast(`'${label}' 업종으로 시작해요${n ? ` · 고객 ${n}명도 옮겼어요` : ''}`));
    };
  }

  // ---------- 창 ----------
  function modal(html) { onClosed = null; closeModal(); const b = document.createElement('div'); b.className = 'sp-mback'; b.innerHTML = `<div class="sp-modal" role="dialog" aria-modal="true">${html}</div>`; b.addEventListener('click', onModalClick); lockScroll(b);
    // 안드로이드 '뒤로'로 창이 닫히게 기록 하나 남김 (앱 화면에서만 · 창이 이미 떠 있으면 새로 안 남김)
    if (typeof App !== 'undefined' && App.tab && !document.querySelector('.sp-mback')) try { history.pushState({ tab: App.tab, sheet: 1 }, ''); } catch { /* */ }
    document.body.appendChild(b);
    if (typeof App !== 'undefined' && App.zoomSheet) App.zoomSheet(b.firstElementChild, 'modal');   // 글자 크기 따라가기
    return b; }
  /** 아래에서 올라오는 창을 위아래로 밀 때 창과 뒤 화면이 같이 끌려 올라가 아래가 비치는 것 막기 (아이폰).
   *  창 안 내용이 넘칠 때만 창 안에서 스크롤, 아니면 끌림 자체를 막음 */
  function lockScroll(b) {
    let y0 = 0;
    b.addEventListener('touchstart', e => { y0 = e.touches[0].clientY; }, { passive: true });
    b.addEventListener('touchmove', e => {
      for (let el = e.target; el && el !== b; el = el.parentElement) {     // 가로로 넘기는 줄(칩 등)은 그대로 둠
        if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return;
      }
      const box = e.target.closest('textarea') || e.target.closest('.sp-modal');
      if (!box || box.scrollHeight <= box.clientHeight + 1) return e.preventDefault();
      const dy = e.touches[0].clientY - y0;
      if ((dy > 0 && box.scrollTop <= 0) || (dy < 0 && box.scrollTop + box.clientHeight >= box.scrollHeight - 1)) e.preventDefault();
    }, { passive: false });
  }
  let onClosed = null;   // 창이 닫히면 한 번 부를 일 (방문 기록 → 길안내 이어서)
  function closeModal() { document.querySelectorAll('.sp-mback').forEach(x => x.remove()); if (onClosed) { const f = onClosed; onClosed = null; try { f(); } catch { /* */ } } }
  function onModalClick(e) {
    if (e.target.classList.contains('sp-mback')) return closeModal();
    const el = e.target.closest('[data-sp]'); if (!el) return;
    if (el.dataset.sp === 'close') closeModal();
    if (el.dataset.sp === 'next') act(() => moveNext(el.dataset.id));
    if (el.dataset.sp === 'visit') planVisit(el.dataset.id);
    if (el.dataset.sp === 'call') markCall(el.dataset.id);          // 기본 동작(전화 앱 열기)은 그대로
    if (el.dataset.sp === 'note') noteSheet(el.dataset.id, null);
    if (el.dataset.sp === 'navgo') { const c = S().customers.find(x => x.id === el.dataset.id); if (c) { closeModal(); AutoNav.openFor({ id: 'c-' + c.id, title: c.name, location: c.address }); } }
    if (el.dataset.sp === 'order') orderSheet(el.dataset.id);
    if (el.dataset.sp === 'msg') { const c = S().customers.find(x => x.id === el.dataset.id); if (c) reviewSend([{ c, reason: reasonOf(c) }], 'care', ''); }
    if (el.dataset.sp === 'edit') { const d = el.closest('.sp-modal').querySelector('details.sp-edit'); if (d) { d.open = true; d.scrollIntoView({ behavior: 'smooth' }); } }
    if (el.dataset.sp.startsWith('c-')) CareUI.click(el);
  }

  const feat = k => !!(window.CEOP_CONFIG && CEOP_CONFIG.FEATURES && CEOP_CONFIG.FEATURES[k]);
  const adOk = c => !!(c.fields && c.fields.__ad && !c.fields.__optout);
  const RES = { good: '좋음', hold: '고민 중', later: '다시 연락', noans: '안 받음', no: '거절' };
  const actText = a => a.kind === 'memo' && a.body.message ? `메시지 (${a.body.message.channel === 'sms' ? '문자' : '카톡'}${a.body.message.ad ? ' · 광고' : ''}) — ${a.body.message.text.replace(/\s+/g, ' ').slice(0, 40)}…`
    : a.body.meeting ? `미팅${a.body.meeting.minutes ? ' ' + a.body.meeting.minutes + '분' : ''} — ${a.body.meeting.text.slice(0, 50)}`
    : a.body.paid ? `입금 ${Care.wonText(a.body.paid)}${S().activities.some(x => x.body && x.body.payUndo === a.id) ? ' (취소함)' : ''}`
    : a.kind === 'stage' ? `${a.body.from || '처음'} → ${a.body.to}` : a.kind === 'memo' ? a.body.text
    : a.kind === 'visit' && a.body.order ? `주문 ${a.body.order.items || ''}${a.body.order.total ? ' · ' + Number(a.body.order.total).toLocaleString('ko-KR') + '원' : a.body.order.amount ? ' · ' + Number(a.body.order.amount).toLocaleString('ko-KR') + '만 원' : ''}${a.body.order.credit ? ' · 외상' : ''}`
    : a.kind === 'visit' ? `방문${a.body.tags && a.body.tags.length ? ' · ' + a.body.tags.join(' · ') : ''}${a.body.text ? ' — ' + a.body.text : ''}`
    : a.kind === 'call' ? `${a.body.result === 'noans' ? '전화 · 안 받음' : a.body.dial && !a.body.result ? '전화 걸었음' : `통화${a.body.minutes ? ` ${a.body.minutes}분` : ''}${a.body.result ? ' · ' + (RES[a.body.result] || '') : ''}`}${a.body.text ? ' — ' + a.body.text : ''}` : a.kind;

  /** 업종 칸 하나 (고객 카드 고치기 · 등록 창 같이 씀) */
  function fieldInput(f, v) {
    const ctl = f.type === 'select'
      ? `<select name="${f.key}"><option value="">선택</option>${f.options.map(o => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>`
      : `<input name="${f.key}" type="${f.type === 'date' ? 'date' : f.type === 'number' ? 'number' : 'text'}"${f.type === 'number' ? ' step="any"' : ''} value="${esc(v)}"${f.hint ? ` placeholder="${esc(f.hint)}"` : ''}>`;
    return `<label class="sp-field"><span>${esc(f.label)}</span>${ctl}</label>`;
  }
  function openCard(id) {
    const t = tpl(), c = S().customers.find(x => x.id === id); if (!c) return;
    pushRecent(id);
    const next = T.nextStage(t, c.stage);
    const inputs = t.fields.map(f => fieldInput(f, (c.fields || {})[f.key] ?? '')).join('');
    const tp = Care.temp(t, c, S().activities, today());
    const m = modal(`
      <div class="sp-mhead"><span class="sp-av big">${esc(c.name[0])}</span><div><h2>${esc(c.name)}</h2>
        <p class="sp-muted">${esc([c.org, c.title, c.stage + ' 단계 · ' + Math.max(0, Care._d.diff(today(), c.stageAt || today())) + '일째'].filter(Boolean).join(' · '))}</p>
        <div class="sp-temps"><span class="sp-temp ${tp.level}">${tp.label} · ${tp.score}점</span>${CareUI.refBadge(c)}</div></div></div>
      ${window.CallUI ? CallUI.line(c) : ''}${window.PropUI ? PropUI.line(c) : ''}${window.LostUI ? LostUI.line(c) : ''}
      <div class="sp-quick">
        ${c.phone ? `<a class="sp-btn sp-call" data-sp="call" data-id="${c.id}" href="tel:${esc(c.phone.replace(/[^0-9+]/g, ''))}">전화</a>` : ''}
        ${c.phone ? `<button type="button" class="sp-btn" data-sp="msg" data-id="${c.id}">메시지</button>` : ''}
        ${T.type(t).id === 'route' ? `<button type="button" class="sp-btn sp-gold" data-sp="order" data-id="${c.id}">주문 받기</button>` : ''}
        ${T.type(t).id === 'b2b' ? `<button type="button" class="sp-btn sp-gold" data-sp="c-meet" data-id="${c.id}">미팅 기록</button>` : ''}
        ${hasPlanner() ? `<button type="button" class="sp-btn" data-sp="visit" data-id="${c.id}">${esc(T.word(t, 'visit'))} 잡기</button>` : ''}
        ${c.address && window.AutoNav ? `<button type="button" class="sp-btn" data-sp="navgo" data-id="${c.id}">길안내</button>` : ''}
        <button type="button" class="sp-btn sp-dark" data-sp="note" data-id="${c.id}">말로 기록</button>
        ${next ? `<button type="button" class="sp-btn sp-gold" data-sp="next" data-id="${c.id}">${esc(next)} 단계로 →</button>` : ''}
      </div>
      ${window.ListingUI && ListingUI.on() ? ListingUI.cardSection(c) : ''}
      ${visitsOf(c).length ? `<div class="sp-visits">${visitsOf(c).map(v => `<div><b>${esc(md(v.date))} ${esc(v.start)}</b><span>${esc(v.location || '장소 미정')}</span></div>`).join('')}</div>` : ''}
      ${CareUI.cardBody(c)}
      <details class="sp-edit"><summary>정보 고치기 · 단계 옮기기</summary>
      <div class="sp-steps">${t.stages.map(s => `<span class="${t.stages.indexOf(s) <= t.stages.indexOf(c.stage) ? 'on' : ''}">${esc(s)}</span>`).join('')}</div>
      <form>${inputs}
        <label class="sp-field"><span>주소</span><input name="_address" maxlength="120" placeholder="동선 짤 때 써요" value="${esc(c.address || '')}"></label>
        <label class="sp-field"><span>생일</span><input name="_birthday" placeholder="MM-DD" value="${esc(c.birthday ? String(c.birthday).slice(-5) : '')}"></label>
        ${feat('adMessage') ? `<label class="sp-field"><span>광고 문자 수신</span><select name="_ad">
          <option value="">동의 안 받음</option>
          <option value="yes" ${adOk(c) ? 'selected' : ''}>동의함${adOk(c) ? ' (' + esc(c.fields.__ad) + ')' : ' (오늘 날짜로 기록)'}</option>
          <option value="no" ${c.fields && c.fields.__optout ? 'selected' : ''}>수신 거부함</option></select></label>` : ''}
        <label class="sp-field"><span>메모 남기기</span><input name="_memo" placeholder="예: 설계안 두 가지 비교 원함"></label>
        <div class="sp-err" aria-live="polite"></div>
        <div class="sp-actions">
          <button type="button" class="sp-btn" data-sp="close">닫기</button>
          <button type="submit" class="sp-btn sp-dark">저장</button>
        </div>
      </form></details>
      <button type="button" class="sp-link sp-delc" data-del>이 ${esc(customerWord(t))} 지우기</button>`);
    m.querySelector('[data-del]').onclick = () => deleteSheet(c);
    m.querySelector('form').onsubmit = e => {
      e.preventDefault();
      const fd = new FormData(e.target), bad = [], fields = Object.assign({}, c.fields);
      for (const f of t.fields) {
        let v = fd.get(f.key); if (f.type === 'number' && v !== '') v = Number(v);
        if (!T.fieldOk(f, v)) bad.push(f.label); else if (v === '' || v == null) delete fields[f.key]; else fields[f.key] = v;
      }
      // 미수금 칸을 직접 고치면 날짜별 외상도 같이 맞춤 (예전엔 '받을 돈'이 그대로였음)
      if (!bad.length && t.fields.some(f => f.key === 'unpaid') && Number(fields.unpaid || 0) !== Number((c.fields || {}).unpaid || 0)) {
        const was = Object.assign({}, fields, { unpaid: (c.fields || {}).unpaid }), nx = Care.arSet(was, fields.unpaid || 0, c, today());
        fields.__ar = nx.__ar; if (nx.unpaid) fields.unpaid = nx.unpaid; else delete fields.unpaid;
      }
      const b = String(fd.get('_birthday') || '').trim();
      if (b && !/^\d{2}-\d{2}$/.test(b)) bad.push('생일(MM-DD)');
      if (bad.length) { m.querySelector('.sp-err').textContent = '다시 확인해 주세요: ' + bad.join(', '); return; }
      const memo = String(fd.get('_memo') || '').trim();
      act(async () => {
        const ad = fd.has('_ad') ? String(fd.get('_ad') || '') : 'keep';
        if (ad === 'keep') { /* 광고 칸이 꺼져 있으면 저장된 값 그대로 */ }
        else if (ad === 'yes') { if (!fields.__ad) fields.__ad = today(); delete fields.__optout; }
        else if (ad === 'no') { delete fields.__ad; fields.__optout = today(); }
        else { delete fields.__ad; delete fields.__optout; }
        c.fields = fields; c.birthday = b || null; c.address = String(fd.get('_address') || '').trim().slice(0, 120);
        if (memo) await DB.addActivity(c, 'memo', { text: memo }, 'user', today());
        await DB.updateCustomer(c);
        closeModal();
      });
    };
  }

  /** 단계가 바뀔 때: 들어간 날 기록(계약 후 관리 일정의 시작) · 계약하면 소개해 준 분께 감사 연락 알림 */
  async function stageHook(t, c, to, d) {
    c.fields = Object.assign({}, c.fields, { __care: Object.assign({}, (c.fields || {}).__care, { [T.toCanon(c.templateId, to)]: d }) });   // 원래 단계 이름으로 (이름을 바꿔도 그대로)
    if (to !== T.winStage(t)) return;
    const r = Care.plain((c.fields || {}).referrer); if (!r) return;
    const p = mine().find(x => x.id !== c.id && Care.plain(x.name) === r);
    if (p) {
      const n = p.nextContact, why = `${Care.plain(c.name)}님 ${to}`;
      if (n && /소개 감사/.test(n.task || '')) return;
      // 잡아 둔 약속은 지우지 않음 — 곧이면 그 약속에 덧붙이고, 먼 약속이면 감사 연락 뒤에 잊지 않게 적어 둠 (2026-12-25)
      p.nextContact = n && n.date && n.date <= U.addDays(d, 3) ? { ...n, task: `${n.task || '연락'} · 소개 감사도 함께 (${why})` }
        : { date: d, task: `소개 감사 연락 (${why})${n && n.date ? ` · 그다음 ${md(n.date)} ${n.task || '연락'}` : ''}` };
      await DB.updateCustomer(p);
    }
  }

  async function moveNext(id) {
    const t = tpl(), c = S().customers.find(x => x.id === id), next = c && T.nextStage(t, c.stage);
    if (!next) return;
    const r = T.moveStage(t, c, next, today(), 'user');
    Object.assign(c, r.customer);
    await DB.addActivity(c, 'stage', { from: r.activity.from, to: r.activity.to }, r.activity.by, r.activity.date);
    await stageHook(t, c, next, today());
    await DB.updateCustomer(c);
    tab = t.stages.indexOf(next);
    closeModal();
  }

  // ---------- 입력 제로: 통화 후 기록창 · 말 한마디 정리 ----------
  // 건 전화 줄 세우기 · 돌아왔을 때 기록 창은 js/app/call-ui.js (2026-12-30)
  function markCall(id) { if (window.CallUI) CallUI.mark(id); }

  const MOODS = [['good', '좋았어요'], ['hold', '고민 중'], ['noans', '안 받음'], ['no', '거절']];
  const DEFAULT_DAYS = { good: 7, hold: 5, later: 3, noans: 1, no: 90 };
  const DEFAULT_TASK = { good: '다음 단계 진행', hold: '결정했는지 확인', later: '다시 연락', noans: '다시 전화', no: '안부 연락' };

  /** 결과 버튼 + 말(글)에서 저장할 일 목록 만들기 */
  function planFrom(t, c, choice, parsed) {
    const mood = choice || (parsed && parsed.mood) || null;   // 직접 누른 버튼을 말보다 먼저 믿음 (일일 점검 제5호)
    const next = T.nextStage(t, c.stage);
    const items = [];
    if (mood === 'good' && next) items.push({ k: 'stage', on: true, label: `단계 이동: ${c.stage} → ${next}`, to: next });
    let date = parsed && parsed.date, why = parsed && parsed.dateText;
    const vows = [];   // 내가 해 주기로 한 말 → 기한이 있는 약속 (2026-12-30)
    if (date && parsed.dateSentence && !parsed.meet && Vows.dated(parsed.dateSentence)) { vows.push([parsed.dateSentence, date, why]); date = null; why = null; }   // '금요일까지 견적 보내기로'는 다음 연락이 아니라 약속의 기한
    const lose = mood === 'no' && !Lost.of(c) && !LostUI.isWon(c);
    if (!date && mood) { date = U.addDays(today(), DEFAULT_DAYS[mood]); why = `${DEFAULT_DAYS[mood]}일 뒤 (기본)`; }
    const todos = (parsed && parsed.todos) || [];
    const task = (!vows.length && parsed && parsed.dateSentence) || DEFAULT_TASK[mood] || '다시 연락';
    if (lose) items.push({ k: 'lost', on: true, date: parsed && parsed.date ? date : null, reason: Lost.guess(parsed && parsed.text) });
    else if (date) items.push({ k: 'next', on: true, label: `다음 연락: ${md(date)} — ${task}`, date, task, why });
    todos.forEach(td => { if (Vows.mine(td)) vows.push([td, U.addDays(today(), 1), '기한을 안 정해서 내일']); else items.push({ k: 'todo', on: true, label: `할 일: ${td}`, task: td }); });
    vows.forEach(([task, d, w]) => items.push({ k: 'vow', on: true, task, date: d, why: w }));
    return { mood, items };
  }

  /** callMin: 통화 뒤(분) · opts.visit: 만나고 난 뒤 (2026-12-05 실사용 점검: 상담 끝나고 바로 한 번 누르기) */
  /** 한마디에 '○요일 ○시 + 방문/상담…'이 있으면 일정 넣기 항목 (출발 알람 · 길안내까지) */
  function planFull(t, c, choice, parsed, word) {
    const p = planFrom(t, c, choice, parsed);
    if (parsed && parsed.meet && parsed.date && parsed.time && hasPlanner()) {
      const it = { k: 'visit', on: true, date: parsed.date, start: parsed.time };
      it.label = visitLabel(c, word, it);
      p.items.push(it);
      p.items.filter(x => x.k === 'next').forEach(x => { x.task = `${word} 약속 ${parsed.time}`; });
    }
    return p;
  }
  function visitLabel(c, word, it) {
    const d = new Date(it.date + 'T00:00'), W = '일월화수목금토';
    return `일정으로 넣기: ${md(it.date)} (${W[d.getDay()]}) ${it.start} ${c.name} ${word}${c.address ? ' · 출발 알람 · 길안내' : ' · 출발 알람 (주소를 넣으면 길안내까지)'}`;
  }
  function visitSchedule(c, word, date, start, location) {
    const [h, mi] = start.split(':').map(Number), endMin = Math.min(h * 60 + mi + 60, 23 * 60 + 59);
    const end = String(Math.floor(endMin / 60)).padStart(2, '0') + ':' + String(endMin % 60).padStart(2, '0');
    return { title: `${c.name} ${word}`, category: 'external', date, start, end,
      location: (location || '').slice(0, 80), mode: location ? 'car' : 'none', travelMin: location ? 30 : 0, bufferMin: 10,
      visibility: 'normal', status: 'scheduled', ackAt: new Date().toISOString(),
      briefing: { customerId: c.id, who: c.name, purpose: `${c.stage} 단계 ${word}` } };
  }
  function noteSheet(id, callMin, opts) {
    const t = tpl(), c = S().customers.find(x => x.id === id); if (!c) return;
    const visit = !!(opts && opts.visit), called = !!(opts && opts.call), pend = (opts && opts.pend) || null, redo = (opts && opts.redo) || null, byHand = called && !redo, moods = visit ? MOODS.filter(([k]) => k !== 'noans') : MOODS, word = T.word(t, 'visit');
    const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    let choice = null, parsed = null, plan = { items: [] }, fixedDate = null, lostWhy = null; const vowDate = {}, off = new Set(), keyOf = x => x.k + (x.task || x.to || '');
    const m = modal(`
      <h2>${visit ? `${esc(c.name)}님 ${esc(word)} 어땠어요?` : callMin || called ? `${esc(c.name)}님과 통화했어요` : `${esc(c.name)} · 말로 남기기`}</h2>
      ${opts && opts.callNote ? callBox(opts.callNote) : ''}
      <p class="sp-muted">${opts && opts.callNote ? '정리된 내용을 확인하고 틀린 곳은 고쳐서 저장하세요. 녹음 파일은 이미 버렸어요' : opts && opts.car ? '잊기 전에 한 번만 누르거나 한마디만 남겨요. 끝나면 바로 길안내로 넘어가요' : visit ? '한 번만 누르거나 한마디만 남기면 끝나요. 다음 연락까지 정리해 드려요' : callMin ? `약 ${callMin}분 · 한 번만 누르거나 한마디만 남기면 끝나요` : called ? (redo ? `${CallUI.day(redo.date)} ${CallUI.time(redo.body.at)}에 건 전화예요` : '한 번만 누르거나 한마디만 남기면 끝나요. 아까 한 통화면 시각을 고쳐 주세요') : '말하거나 적으면 기록 · 단계 · 다음 연락을 알아서 정리해요'}</p>
      ${callMin || visit || called ? `<div class="sp-moods" role="radiogroup" aria-label="${visit ? '만난 결과' : '통화 결과'}">${moods.map(([k, l]) => `<button type="button" role="radio" aria-checked="false" class="sp-mood" data-mood="${k}">${l}</button>`).join('')}</div>` : ''}
      ${byHand ? `<div class="cu-when"><div class="sp-chips" role="radiogroup" aria-label="누가 걸었나"><button type="button" role="radio" class="sp-chip on" aria-checked="true" data-dir="out">내가 걸었어요</button><button type="button" role="radio" class="sp-chip" aria-checked="false" data-dir="in">걸려 왔어요</button><button type="button" class="sp-chip cu-now" data-when aria-expanded="false">방금 통화 ▾</button></div>
        <div class="cu-dt" hidden><input type="date" data-cd aria-label="통화한 날" max="${today()}" value="${today()}"><input type="time" data-ct aria-label="통화한 시각" value="${CallUI.hm(Date.now())}"></div></div>` : ''}
      <label class="sp-field"><span>한마디 (선택)</span><textarea name="note" rows="3" placeholder="예: 샘플 반응 좋대. 다음 주 화요일에 다시 보재. 자료 메일로 보내 달래"></textarea></label>
      <div class="sp-actions">${SR ? '<button type="button" class="sp-btn" data-mic>말하기</button>' : ''}<button type="button" class="sp-btn" data-parse>정리하기</button></div>
      <div class="sp-plan" aria-live="polite"></div>
      <div class="sp-actions"><button type="button" class="sp-btn" ${pend ? 'data-nocall' : 'data-sp="close"'}>${pend ? '전화 안 했어요' : called ? '닫기' : opts && opts.car ? '건너뛰고 길안내' : callMin || visit || called ? '기록 안 함' : '닫기'}</button><button type="button" class="sp-btn sp-dark" data-save>저장</button></div>
      <button type="button" class="sp-btn sp-gold sp-wide" data-savemsg hidden>저장하고 문자 남기기</button>`);
    if (opts && opts.after) onClosed = opts.after;
    // 앱에서 건 전화: 창을 그냥 닫아도 '전화 걸었음'은 남김 · '전화 안 했어요'면 안 남김
    let settled = false, dir = 'out';
    if (pend) {
      onClosed = () => { if (!settled) CallUI.auto(pend).then(ok => { if (ok) toast("'전화 걸었음'만 남겼어요"); render(); }); };
      m.querySelector('[data-nocall]').onclick = () => { settled = true; CallUI.done(pend.key); closeModal(); };
    }
    m.querySelectorAll('[data-dir]').forEach(b => b.onclick = () => { dir = b.dataset.dir; m.querySelectorAll('[data-dir]').forEach(x => { x.classList.toggle('on', x === b); x.setAttribute('aria-checked', x === b); }); });
    // 날짜 · 시각은 접어 두고 '방금 통화'를 누를 때만 (2027-01-02)
    const wb = m.querySelector('[data-when]'), whenSay = () => {
      const d = m.querySelector('[data-cd]').value, h = m.querySelector('[data-ct]').value, mins = x => Number(x.slice(0, 2)) * 60 + Number(x.slice(3, 5));
      return d === today() && h && Math.abs(mins(h) - mins(CallUI.hm(Date.now()))) <= 5 ? '방금 통화 ▾' : `${!d || d === today() ? '오늘' : md(d)} ${h} ▾`;
    };
    if (wb) wb.onclick = () => { const dt = m.querySelector('.cu-dt'); dt.hidden = !dt.hidden; wb.setAttribute('aria-expanded', String(!dt.hidden)); wb.textContent = dt.hidden ? whenSay() : '시각 접기 ▴'; };
    const ta = m.querySelector('textarea'), box2 = m.querySelector('.sp-plan');
    /** 손으로 고친 날짜 · 고른 이유 · 해제한 체크를 다시 얹기 */
    const keepHand = () => plan.items.forEach(x => {
      if (off.has(keyOf(x))) { if (x.k === 'lost') x.noBack = true; else x.on = false; }
      if (x.k === 'vow' && vowDate[x.task]) { x.date = vowDate[x.task]; x.why = ''; }
      if (x.k === 'lost') { x.reason = lostWhy || x.reason || ''; x.date = fixedDate || x.date || Lost.backFor(x.reason || 'etc', today()); }
    });
    const draw = () => {
      plan = planFull(t, c, choice, parsed, word); keepHand();
      if (fixedDate) plan.items.filter(x => x.k === 'next' || x.k === 'visit').forEach(x => { x.date = fixedDate; x.why = '직접 고침'; if (x.k === 'visit') x.label = visitLabel(c, word, x); });
      box2.innerHTML = plan.items.length ? `<h3>이렇게 저장할게요 <span class="sp-muted">틀린 건 체크 해제 · 날짜는 눌러서 고치기</span></h3>${plan.items.map((it, i) => it.k === 'lost' ? `<div class="lo-plan"><p class="sp-memlabel">안 하기로 한 이유</p>${LostUI.chips(it.reason)}<label class="sp-chk"><input type="checkbox" data-back ${it.noBack ? '' : 'checked'}><span>다시 연락 <input type="date" class="sp-inlinedate" data-d="${i}" value="${esc(it.date)}">${it.reason ? ` <small>(${esc(Lost.tip(it.reason))})</small>` : ''}</span></label></div>` : `<label class="sp-chk"><input type="checkbox" data-i="${i}" ${it.on ? 'checked' : ''}><span>${it.k === 'next'
        ? `다음 연락 <input type="date" class="sp-inlinedate" data-d="${i}" value="${esc(it.date)}"> — ${esc(it.task)}` : it.k === 'vow' ? `내가 한 약속 <input type="date" class="sp-inlinedate" data-d="${i}" value="${esc(it.date)}">까지 — ${esc(it.task)}` : esc(it.label)}${it.why ? ` <small>(${esc(it.why)})</small>` : ''}</span></label>`).join('')}` : '';
      box2.querySelectorAll('[data-why]').forEach(b => { b.onclick = () => { lostWhy = b.dataset.why; draw(); }; });
      box2.querySelectorAll('input[data-i]').forEach(cb => cb.onchange = () => { const it = plan.items[Number(cb.dataset.i)]; it.on = cb.checked; off[cb.checked ? 'delete' : 'add'](keyOf(it)); });
      const bk = box2.querySelector('[data-back]'); if (bk) bk.onchange = () => off[bk.checked ? 'delete' : 'add']('lost');
      box2.querySelectorAll('input[data-d]').forEach(di => {
        di.onclick = e => e.stopPropagation();
        di.onchange = () => { const it = plan.items[Number(di.dataset.d)]; if (T._date.isYmd(di.value)) { it.date = di.value; it.why = '직접 고침'; if (it.k === 'vow') vowDate[it.task] = di.value; else fixedDate = di.value; } };
      });
    };
    m.querySelectorAll('[data-mood]').forEach(b => b.onclick = () => {
      choice = b.dataset.mood;
      m.querySelectorAll('[data-mood]').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-checked', on); });
      m.querySelector('[data-savemsg]').hidden = !(choice === 'noans' && c.phone);   // 안 받으면 바로 문자 (2026-12-25)
      draw();
    });
    m.querySelector('[data-parse]').onclick = () => { if (!ta.value.trim()) { toast('한마디를 먼저 적거나 말해 주세요'); ta.focus(); } parsed = ta.value.trim() ? NoteParse.parse(ta.value, today()) : null; draw(); };
    // AI 비서에서 넘어온 한마디 · 결과 (2026-12-10: "남궁진 통화했고 다음 주 화요일 다시 연락")
    if (opts && opts.text) { ta.value = opts.text; parsed = NoteParse.parse(opts.text, today()); }
    // 통화 녹음 정리 결과 (2026-12-11): 요점은 한마디 칸에, 다음 연락 · 할 일 · 반응은 AI 가 뽑은 값으로
    if (opts && opts.callNote) {
      const n = opts.callNote;
      ta.value = n.summary || '';
      parsed = { mood: n.mood || null, date: n.next && n.next.date || null, dateText: n.next && n.next.date ? '통화에서' : '', dateSentence: (n.next && n.next.task) || '', todos: (n.todos || []).slice(0, 3) };
      if (n.mood) { const mb = m.querySelector(`[data-mood="${n.mood === 'later' ? 'hold' : n.mood}"]`); if (mb) { choice = mb.dataset.mood; mb.classList.add('on'); mb.setAttribute('aria-checked', 'true'); } }
      draw();
    }
    if (opts && opts.mood) { const mb = m.querySelector(`[data-mood="${opts.mood}"]`); if (mb) { choice = opts.mood; mb.classList.add('on'); mb.setAttribute('aria-checked', 'true'); } }
    if (opts && (opts.text || opts.mood)) draw();
    const mic = m.querySelector('[data-mic]');
    if (mic) mic.onclick = () => {
      const r = new SR(); r.lang = 'ko-KR'; r.interimResults = false;
      mic.textContent = '듣는 중…'; mic.disabled = true;
      r.onresult = e => { ta.value = (ta.value ? ta.value + ' ' : '') + e.results[0][0].transcript; parsed = NoteParse.parse(ta.value, today()); draw(); };
      r.onend = () => { mic.textContent = '말하기'; mic.disabled = false; };
      r.onerror = () => { mic.textContent = '말하기'; mic.disabled = false; toast('음성을 못 알아들었어요. 글로 적어 주세요'); };
      r.start();
    };
    const save = then => {
      if (ta.value.trim() && !parsed) parsed = NoteParse.parse(ta.value, today());
      if (parsed) { const keep = plan.items.map(i => i.on); plan = planFull(t, c, choice, parsed, word); plan.items.forEach((it, i) => { if (keep[i] === false) it.on = false; }); }
      if (fixedDate) plan.items.filter(x => x.k === 'next' || x.k === 'visit').forEach(x => { x.date = fixedDate; });
      const back = m.querySelector('[data-back]'), noBack = back && !back.checked; keepHand();
      const text = ta.value.trim();
      if (!callMin && !called && !text && !(visit && choice)) { toast(visit ? '결과를 누르거나 한마디를 남겨 주세요' : '한마디를 적거나 말해 주세요'); return; }
      act(async () => {
        const d = today();
        if (visit) await DB.addActivity(c, 'visit', { result: plan.mood, text }, 'user', d);
        else if (redo) await DB.replaceActivity(c, redo, { at: redo.body.at, minutes: plan.mood === 'noans' ? 0 : redo.body.minutes || null, result: plan.mood, text });
        else if (called) {
          const cd = m.querySelector('[data-cd]').value, ct = m.querySelector('[data-ct]').value;
          await DB.addActivity(c, 'call', Object.assign({ at: ct || null, result: plan.mood, text }, dir === 'in' ? { dir } : {}), 'user', T._date.isYmd(cd) && cd <= d ? cd : d);
        } else if (callMin) await DB.addActivity(c, 'call', Object.assign({ at: CallUI.hm(pend ? pend.at : Date.now()), minutes: plan.mood === 'noans' ? 0 : callMin, result: plan.mood, text }, opts && opts.callNote ? { callNote: { summary: text, said: opts.callNote.said || [], promised: opts.callNote.promised || [] } } : {}), 'user', pend ? CallUI.ymd(pend.at) : d);
        else await DB.addActivity(c, 'memo', { text }, 'user', d);
        if (pend) { settled = true; CallUI.done(pend.key); }
        if (Lost.of(c) && ['good', 'hold', 'later'].includes(plan.mood)) c.fields = T.alive(c.fields, d);   // 다시 이야기가 되면 '안 하기로 함'이 풀림
        for (const it of plan.items.filter(x => x.on)) {
          if (it.k === 'vow') c.fields = Object.assign({}, c.fields, Vows.put(c, { id: SalesStore.newId(), t: it.task, due: it.date, made: d }));
          if (it.k === 'lost') { c.fields = Object.assign({}, c.fields, Lost.mark(c, { why: it.reason || 'etc', note: '', at: d, back: noBack ? null : it.date })); c.nextContact = null; }
          if (it.k === 'stage') { const r = T.moveStage(t, c, it.to, d, 'auto'); Object.assign(c, r.customer); await DB.addActivity(c, 'stage', { from: r.activity.from, to: r.activity.to }, 'auto', d); await stageHook(t, c, it.to, d); }
          if (it.k === 'next') c.nextContact = { date: it.date, task: it.task };
          if (it.k === 'todo') await DB.addActivity(c, 'memo', { text: '할 일: ' + it.task, todo: true }, 'auto', d);
          if (it.k === 'visit' && hasPlanner()) await Store.upsert(visitSchedule(c, word, it.date, it.start, c.address || ''));
        }
        await DB.updateCustomer(c);
        closeModal();
        if (then) return then();   // 이어서 문자 창 — 알림 말이 보내기 단추를 가리지 않게
        toast(plan.items.some(x => x.k === 'lost') ? `기록했어요 · ${noBack ? '다시 연락하라고 알리지 않아요' : `${md(plan.items.find(x => x.k === 'lost').date)}에 다시 연락하라고 알려 드려요`}` : plan.items.some(x => x.on && x.k === 'visit') ? `기록하고 ${md(plan.items.find(x => x.k === 'visit').date)} ${plan.items.find(x => x.k === 'visit').start} ${word} 일정 · 출발 알람까지 넣었어요` : plan.items.some(x => x.on) ? '기록하고 다음 할 일까지 정리했어요' : '기록했어요');
      });
    };
    m.querySelector('[data-save]').onclick = () => save();
    m.querySelector('[data-savemsg]').onclick = () => save(() => reviewSend([{ c, reason: null }], 'care', '', { [c.id]: MsgDraft.missed(c.name, T.word(t, 'honor'), (Store.profile() || {}).name || '') }));
    if (!callMin && !visit && !called) ta.focus();
    return m;
  }

  // ---------- 통화 녹음 정리 (2026-12-11 · 유료 도구) ----------
  // 휴대폰이 자동 녹음한 통화를 올리면 → 서버가 글로 바꾸고 요점을 정리 → 기록창에서 확인 · 고친 뒤 저장
  function callBox(n) {
    const li = a => a.map(x => `<li>${esc(x)}</li>`).join('');
    return `<div class="sp-callbox"><p class="sp-memlabel">통화에서 나온 것${n.health ? ' <small>건강 이야기는 짧게만 남겼어요</small>' : ''}</p>
      ${(n.said || []).length ? `<p class="sp-memlabel">고객이 한 말</p><ul class="sp-mem">${li(n.said)}</ul>` : ''}
      ${(n.promised || []).length ? `<p class="sp-memlabel">내가 약속한 것</p><ul class="sp-mem">${li(n.promised)}</ul>` : ''}</div>`;
  }
  const CALL_OK = 'sp_call_consent_v1';
  /** 처음 한 번: 어디로 무엇이 가는지 알리고 동의 받기 (개인정보 처리방침 · 고객에게 알리기) */
  function callConsent() {
    try { if (localStorage.getItem(CALL_OK)) return Promise.resolve(true); } catch { /* */ }
    return new Promise(res => {
      const m = modal(`<h2>통화 녹음 정리를 쓸까요?</h2>
        <ul class="sp-mem">
          <li>녹음 파일은 <b>네이버 클로바(한국 서버)</b>로 보내 글로 바꿔요.</li>
          <li>바꾼 글은 요점을 정리하려고 <b>Anthropic(미국)의 AI</b>로 보내요.</li>
          <li>녹음 파일과 전체 대화 글은 정리가 끝나면 바로 버려요. 어디에도 저장하지 않아요.</li>
          <li>고객 기록에는 내가 확인하고 '저장'한 요점만 남아요.</li>
          <li>건강 · 질병 이야기는 '건강 관련 상담'처럼 짧게만 정리하고, 주민번호 · 계좌번호 같은 번호는 가려요.</li>
        </ul>
        <p class="sp-alert">통화 상대인 고객의 목소리와 이야기도 개인정보예요. 고객에게 <b>통화 내용을 기록 · 정리한다는 것</b>을 꼭 알려 주세요.</p>
        <label class="sp-chk"><input type="checkbox" data-ok> <span>위 내용을 확인했고, 고객에게 알릴게요</span></label>
        <div class="sp-actions"><button type="button" class="sp-btn" data-no>안 쓸래요</button><button type="button" class="sp-btn sp-dark" data-yes disabled>동의하고 쓰기</button></div>`);
      const ok = m.querySelector('[data-ok]'), yes = m.querySelector('[data-yes]');
      ok.onchange = () => { yes.disabled = !ok.checked; };
      yes.onclick = () => { try { localStorage.setItem(CALL_OK, today()); } catch { /* */ } closeModal(); res(true); };
      m.querySelector('[data-no]').onclick = () => { closeModal(); res(false); };
    });
  }
  async function callNote(id) {
    const t = tpl(), c = S().customers.find(x => x.id === id); if (!c || !window.CallNote) return;
    if (!(await callConsent())) return;
    // 동의 창을 닫은 바로 뒤에는 아이폰이 파일 창을 막을 수 있어 버튼을 한 번 더 누르게 함
    const m = modal(`<h2>${esc(c.name)} · 통화 녹음 올리기</h2>
      <p class="sp-muted">휴대폰에 자동 녹음된 통화 파일을 골라 주세요. 한 통에 ${CallNote.MAX_MIN}분 · ${CallNote.MAX_MB}MB까지예요.</p>
      <ul class="sp-mem"><li>갤럭시: 내 파일 → Recordings → Call 폴더</li><li>아이폰: 메모 앱의 통화 녹음 → 공유 → '파일에 저장' 한 뒤 고르기</li></ul>
      <div class="sp-err" aria-live="polite"></div>
      <div class="sp-actions"><button type="button" class="sp-btn" data-sp="close">닫기</button><button type="button" class="sp-btn sp-dark" data-pick>녹음 파일 고르기</button></div>`);
    const pick = m.querySelector('[data-pick]'), err = m.querySelector('.sp-err');
    pick.onclick = async () => {
      err.textContent = '';
      try {
        const p = Store.profile ? (Store.profile() || {}) : {};
        const r = await CallNote.run({ customer: c.name, industry: t.name, rep: p.name || '', visit: T.word(t, 'visit'), today: today(), live: DB.live(), client: typeof Store !== 'undefined' && Store.client },
          busy => { pick.disabled = busy; pick.textContent = busy ? '정리하는 중… (1분쯤)' : '녹음 파일 고르기'; });
        if (!r) return;
        noteSheet(c.id, r.minutes, { call: true, callNote: r.note });
      } catch (e) { err.textContent = e.message || '통화 내용을 정리하지 못했어요'; pick.disabled = false; pick.textContent = '다른 파일 고르기'; }
    };
  }

  // ---------- 방문 끝나면 바로 기록 묻기 (2026-12-11 · 다음 기능 ①) ----------
  // 영업사원 불편 1위가 '기록 입력'이에요. 만나고 나서 차에 타는 순간(자동 길안내)이나 앱을 다시 열 때,
  // 방금 끝난 방문을 아직 기록하지 않았으면 그 자리에서 한 번만 물어요. 가장 최근 방문 하나만 묻고, 그 전 것들은 다시 안 물음
  // (지난 방문은 오늘 시간선의 '어땠어요? 기록' 버튼으로 남길 수 있어요).
  const ASKED_KEY = 'sp_visit_asked', ASK_WITHIN = 180;   // 끝나고 3시간 안
  function askedList() { try { const a = JSON.parse(localStorage.getItem(ASKED_KEY)); return Array.isArray(a) ? a : []; } catch { return []; } }
  const visitedOn = (id, date) => (S().activities || []).some(a => a.customerId === id && a.kind === 'visit' && a.date === date);
  /** 방금 끝난(차에 탈 때는 시작한) 고객 방문 중 아직 기록 안 한 것 · 가장 최근 하나 */
  function justVisited(now = new Date(), car = false) {
    if (!hasPlanner() || !DB.loaded) return null;
    const td = today(), asked = askedList(), t = now.getTime();
    let best = null; const seen = [];
    for (const s of Store.list()) {
      const id = s.briefing && s.briefing.customerId;
      if (!id || s.date !== td || s.status === 'cancelled' || !s.start || !s.end || asked.includes(s.id)) continue;
      const start = new Date(`${s.date}T${s.start}`).getTime(), end = new Date(`${s.date}T${s.end}`).getTime();
      if (!(end >= t - ASK_WITHIN * 60000)) continue;                 // 너무 오래 전
      if (car ? start > t : end > t + 10 * 60000) continue;            // 차에 탐 = 일찍 끝났을 수 있음 · 앱 열기 = 거의 끝났을 때만
      const c = S().customers.find(x => x.id === id);
      if (!c || visitedOn(c.id, td)) continue;
      seen.push(s.id);
      if (!best || end > best.end) best = { s, c, end };
    }
    return best && Object.assign(best, { seen });
  }
  /** 물을 게 있으면 기록창을 열고 true. o.car: 차에 탐 · o.after: 창이 닫히면 (저장 · 건너뛰기 모두) */
  function askVisit(o = {}) {
    if (document.querySelector('.sp-mback')) return false;           // 다른 창이 떠 있으면 방해 안 함
    const v = justVisited(new Date(), !!o.car); if (!v) return false;
    try { localStorage.setItem(ASKED_KEY, JSON.stringify([...askedList(), ...v.seen].slice(-30))); } catch { /* */ }
    noteSheet(v.c.id, 0, { visit: true, car: !!o.car, after: o.after });
    return true;
  }
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') setTimeout(() => { if (!document.querySelector('.sp-mback, #an-bg')) askVisit(); }, 1200);
  });

  // ---------- 방문 일정 (플래너 일정 = 역산 알람 · 오늘 시간선에 그대로 들어감) ----------
  const hasPlanner = () => typeof Store !== 'undefined' && Store.data && typeof Store.upsert === 'function';
  function visitsOf(c) {
    if (!hasPlanner()) return [];
    return Store.list().filter(v => v.briefing && v.briefing.customerId === c.id && v.status !== 'cancelled' && v.date >= today())
      .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start)).slice(0, 3);
  }
  /** 2026-12-14 점검: 이동 시간을 손으로 30분 넣고, 날짜도 늘 '내일 10시'였음
      → 그날 빈 시간을 골라 주고, 이동 시간은 앞 일정(없으면 집)에서 길찾기로 자동 계산 (직접 고치면 그 값 그대로) */
  function planVisit(id) {
    const t = tpl(), c = S().customers.find(x => x.id === id); if (!c) return;
    const word = T.word(t, 'visit');
    const P = typeof DayPlan !== 'undefined' ? DayPlan : null, R = typeof window !== 'undefined' ? window.DayRoute : null;
    const A = typeof App !== 'undefined' ? App : null;
    const now = new Date(), nowMin = now.getHours() * 60 + now.getMinutes();
    const busyOf = d => Store.byDate(d).filter(x => x.status !== 'cancelled' && x.start).map(x => ({ id: x.id, title: x.title, start: x.start, end: x.end || x.start, place: (A && A.placeOf && A.placeOf(x)) || x.location || '' }));
    const slotsOf = d => P ? P.freeSlots(busyOf(d), { dur: 60, need: 40, after: d === today() ? nowMin : null, count: 4 }) : [];
    let date = today(), slots = slotsOf(date);
    if (!slots.length) { date = U.addDays(today(), 1); slots = slotsOf(date); }
    const m = modal(`<h2>${esc(c.name)} · ${esc(word)} 일정</h2>
      <p class="sp-muted">저장하면 출발 시간을 거꾸로 계산해서 알람을 걸어 드려요</p>
      <form>
        <label class="sp-field"><span>날짜</span><input name="date" type="date" required min="${today()}" value="${date}"></label>
        <label class="sp-field"><span>시간</span><input name="start" type="time" required value="${slots[0] || '10:00'}"></label>
        <div class="sp-slots" aria-live="polite"></div>
        <label class="sp-field"><span>장소</span><input name="location" placeholder="예: 성수동 ○○빌딩 3층" maxlength="80" value="${esc((c.address || '').slice(0, 80))}"></label>
        <label class="sp-field"><span>이동</span><select name="mode"><option value="car">자가용</option><option value="taxi">택시</option><option value="walk">도보</option><option value="none">이동 없음</option></select></label>
        <label class="sp-field"><span>이동 시간(분) <em class="sp-auto">자동 계산</em></span><input name="travel" type="number" min="0" max="600" value="30"></label>
        <p class="sp-travel" aria-live="polite"></p>
        <div class="sp-err" aria-live="polite"></div>
        <div class="sp-actions"><button type="button" class="sp-btn" data-sp="close">닫기</button><button class="sp-btn sp-dark">일정 저장</button></div>
      </form>`);
    const f = m.querySelector('form'), info = m.querySelector('.sp-travel'), slotBox = m.querySelector('.sp-slots');
    let manual = false, seq = 0, timer = null;
    const say = txt => { info.textContent = txt; };
    function paintSlots() {
      const d = f.date.value, list = slotsOf(d), ex = busyOf(d);
      const st = P ? P.toMin(f.start.value) : null;
      const clash = st == null ? [] : ex.filter(b => P.toMin(b.start) < st + 60 && P.toMin(b.end) > st);
      slotBox.innerHTML = (list.length ? `<span>빈 시간</span>${list.map(x => `<button type="button" class="${x === f.start.value ? 'on' : ''}" data-slot="${x}">${x}</button>`).join('')}` : ex.length ? '<span>이 날은 9시~6시에 1시간 비는 곳이 없어요</span>' : '')
        + (clash.length ? `<b>이 시간엔 '${esc(clash[0].title)}'(${clash[0].start}) 일정이 있어요</b>` : '');
    }
    async function auto() {
      const my = ++seq;
      if (manual) return;
      const mode = f.mode.value, loc = f.location.value.trim();
      if (mode === 'none') { f.travel.value = 0; return say(''); }
      if (!R || !P) return say('');
      if (!loc) return say('장소를 넣으면 이동 시간을 계산해요');
      say('이동 시간 계산 중…');
      const dest = await R.geocode(loc).catch(() => null);
      if (my !== seq) return;
      if (!dest) { f.travel.value = 30; return say('주소 위치를 못 찾아 30분으로 잡았어요 · 맞으면 그대로 두세요'); }
      const d = f.date.value, st = f.start.value;
      const prev = busyOf(d).filter(b => b.place && b.end <= st).sort((x, y) => x.end.localeCompare(y.end)).pop();
      let from = null, fromName = '';
      if (prev) { from = await R.geocode(prev.place).catch(() => null); fromName = `'${prev.title}'`; }
      const pf = A ? A.profile() : {};
      if (!from && Array.isArray(pf.homeGeo)) { from = pf.homeGeo; fromName = '집'; }
      else if (!from && pf.homeAddr) { from = await R.geocode(pf.homeAddr).catch(() => null); fromName = '집'; }
      if (my !== seq) return;
      if (!from) { f.travel.value = 30; return say('출발지(집 주소)를 몰라 30분으로 잡았어요 · 집 주소는 \'하루 일정 한 번에 짜기\'에서 넣을 수 있어요'); }
      const km = R.km(from, dest), g = P.margins(mode, 'external');
      let min = R.minutes(km, mode), src = '거리로 어림';
      if ((mode === 'car' || mode === 'taxi') && km >= 0.3) {
        const depart = new Date(`${d}T${st}:00`); depart.setMinutes(depart.getMinutes() - min - g.extra - g.buffer - g.early);
        const r = await R.drive(from, dest, depart).catch(() => null);
        if (my !== seq) return;
        if (r) { min = r.min; src = r.live ? '실시간 교통' : '출발 시각 교통 예상'; }
      }
      if (manual) return;
      f.travel.value = min;
      const leave = P.toMin(st) - g.early - min - g.extra - g.buffer;
      say(`${fromName}에서 약 ${min}분 (${src}) · ${P.hm(leave)}쯤 출발`);
    }
    const later = () => { clearTimeout(timer); timer = setTimeout(auto, 350); };
    f.addEventListener('input', e => {
      if (e.target.name === 'travel') { manual = true; m.querySelector('.sp-auto').textContent = '직접 넣음'; return say(''); }
      if (e.target.name === 'date' || e.target.name === 'start') paintSlots();
      later();
    });
    f.addEventListener('change', e => { if (e.target.name === 'mode' || e.target.name === 'date') { paintSlots(); later(); } });
    slotBox.addEventListener('click', e => { const b = e.target.closest('[data-slot]'); if (!b) return; f.start.value = b.dataset.slot; paintSlots(); later(); });
    paintSlots(); auto();
    f.onsubmit = e => {
      e.preventDefault();
      const travel = Math.max(0, Math.min(600, Number(f.travel.value) || 0));
      const [h, mi] = f.start.value.split(':').map(Number), endMin = Math.min(h * 60 + mi + 60, 23 * 60 + 59);
      const end = String(Math.floor(endMin / 60)).padStart(2, '0') + ':' + String(endMin % 60).padStart(2, '0');
      act(async () => {
        await Store.upsert({ title: `${c.name} ${word}`, category: 'external', date: f.date.value, start: f.start.value, end,
          location: f.location.value.trim(), mode: f.mode.value, travelMin: f.mode.value === 'none' ? 0 : travel, bufferMin: 10,
          visibility: 'normal', status: 'scheduled', ackAt: new Date().toISOString(),
          briefing: { customerId: c.id, who: c.name, purpose: `${c.stage} 단계 ${word}` } });
        closeModal(); toast(`${md(f.date.value)} ${f.start.value} ${word} 일정을 넣었어요`);
      });
    };
  }

  const CARD_KEYS = [['name', '이름', 40], ['phone', '연락처', 20], ['org', '회사', 60], ['title', '직함', 60], ['address', '주소', 120], ['email', '이메일', 80]];
  function custForm(v, unsure) {
    v = v || {}; unsure = unsure || [];
    return CARD_KEYS.map(([k, label, n]) => `<label class="sp-field ${unsure.includes(k) ? 'sp-unsure' : ''}"><span>${label}${unsure.includes(k) ? ' <em>확인해 주세요</em>' : ''}</span>
      <input name="${k}" maxlength="${n}" value="${esc(v[k] || '')}" ${k === 'name' ? 'required' : ''} ${k === 'phone' ? 'inputmode="tel"' : k === 'email' ? 'type="email"' : ''}
        ${k === 'address' ? 'placeholder="동선 짤 때 써요 (예: 성수이로 113)"' : ''}></label>`).join('');
  }
  async function saveNew(v, source, personal, ex) {
    const t = tpl(); ex = ex || {};
    const stage = ex.stage && t.stages.includes(ex.stage) ? ex.stage : t.stages[0];
    const c = await DB.addCustomer({ templateId: S().templateId, name: v.name, phone: v.phone || '', stage,
      stageAt: today(), lastActivityAt: today(), fields: ex.fields || {}, birthday: ex.birthday || null, ...ownerOf(personal), source,
      org: v.org || '', title: v.title || '', email: v.email || '', address: v.address || '',
      nextContact: source === 'card' ? { date: U.addDays(today(), 1), task: '명함 받은 분께 인사 문자' } : null });
    await DB.addActivity(c, 'stage', { from: null, to: stage, source }, source === 'card' ? 'auto' : 'user', today());
    if (ex.memo) await DB.addActivity(c, 'memo', { text: ex.memo }, 'user', today());
    return c;
  }
  /** 등록 창의 업종 칸 · 단계 · 생일 · 기억할 것 읽기 */
  function extraOf(form, t) {
    const fd = new FormData(form), fields = {}, bad = [];
    for (const f of t.fields) {
      if (!fd.has(f.key)) continue;
      let val = fd.get(f.key); if (val === '' || val == null) continue;
      if (f.type === 'number') val = Number(val);
      if (!T.fieldOk(f, val)) bad.push(f.label); else fields[f.key] = val;
    }
    let b = String(fd.get('_birthday') || '').trim().replace(/[./\s]/g, '-');
    if (/^\d{4}$/.test(b)) b = b.slice(0, 2) + '-' + b.slice(2);
    if (b && /^\d{1,2}-\d{1,2}$/.test(b)) b = b.split('-').map(x => x.padStart(2, '0')).join('-');
    if (b && !/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(b)) bad.push('생일(월-일)');
    return { fields, birthday: b || null, stage: String(fd.get('_stage') || ''), memo: String(fd.get('_memo') || '').trim(), bad };
  }
  const digits = v => String(v || '').replace(/\D/g, '');
  /** 같은 번호로 이미 등록된 고객 */
  function dupOf(v) { const d = digits(v.phone); return d.length >= 9 ? S().customers.find(c => digits(c.phone) === d) : null; }
  function readOf(form) { const o = {}; CARD_KEYS.forEach(([k]) => { o[k] = String(form[k].value || '').trim(); }); return o; }

  /** 2026-12-08 점검: 보험인데 등록 칸이 회사 · 직함 · 이메일뿐, 생일 · 소개자 · 단계는 등록 뒤 '고치기'로 다시 → 업종에 맞는 칸을 등록 창에서 바로
      개인 고객: 이름 · 연락처 · 단계 · 생일 · 업종 칸(소개자 · 가족 …) · 주소 / 기업: 회사 · 담당자 · 직함 · 연락처 · 단계 · 금액 …
      거래처: 거래처 이름 · 연락처 · 주소 · 단계 · 방문 주기 … / 나머지는 '더 적기'에 접어 둠 */
  function addFields(t, v, unsure) {
    v = v || {}; unsure = unsure || [];
    const ty = T.type(t).id;
    const base = { personal: ['name', 'phone', 'address'], b2b: ['org', 'name', 'title', 'phone'], route: ['name', 'phone', 'address'] }[ty] || ['name', 'phone'];
    const label = { personal: {}, b2b: { name: '담당자 이름', org: '회사' }, route: { name: '거래처 이름', title: '담당자 · 사장님' } }[ty] || {};
    const one = ([k, l, n]) => `<label class="sp-field ${unsure.includes(k) ? 'sp-unsure' : ''}"><span>${esc(label[k] || l)}${unsure.includes(k) ? ' <em>확인해 주세요</em>' : ''}</span>
      <input name="${k}" maxlength="${n}" value="${esc(v[k] || '')}" ${k === 'name' ? 'required' : ''} ${k === 'phone' ? 'inputmode="tel"' : k === 'email' ? 'type="email"' : ''}
        ${k === 'address' ? 'placeholder="동선 짤 때 써요 (예: 성수이로 113)"' : ''}></label>`;
    const key = k => CARD_KEYS.find(x => x[0] === k);
    const main = base.map(k => one(key(k))).join('');
    const rest = CARD_KEYS.filter(x => !base.includes(x[0])).map(one).join('');
    const stageSel = `<label class="sp-field"><span>지금 단계</span><select name="_stage">${t.stages.map((st, i) => `<option ${i === 0 ? 'selected' : ''}>${esc(st)}</option>`).join('')}</select></label>`;
    const PRI = ['side', 'want', 'referrer', 'amount', 'closeBy', 'cycle', 'interest', 'family', 'product', 'items'];   // 먼저 보일 칸 (소개자 · 금액 · 결정일 · 방문 주기 …)
    const fs = t.fields.filter(f => !/^__/.test(f.key)).map((f, i) => [PRI.includes(f.key) ? PRI.indexOf(f.key) : 50 + i, f]).sort((a, b) => a[0] - b[0]).map(x => x[1]);
    const top = fs.slice(0, 3), more = fs.slice(3);
    const bday = ty === 'personal' ? `<label class="sp-field"><span>생일</span><input name="_birthday" placeholder="MM-DD (예: 03-15)" inputmode="numeric" maxlength="5"></label>` : '';
    // 2026-12-18 점검: 명함에서 읽은 회사 · 직함 · 이메일이 '더 적기' 맨 아래라 확인하려면 한참 내려야 했음 → 읽은 값이 있으면 맨 앞에
    // 2026-12-14 점검: 등록 창에 칸이 9개라 현장에서 길었음 → 처음엔 이름 · 연락처 · 주소 · 단계만, 나머지는 '더 적기' (명함에서 읽은 값이 있으면 펼침)
    const folded = CARD_KEYS.filter(x => !base.includes(x[0]));
    const open = folded.some(x => (v[x[0]] || '').trim() || unsure.includes(x[0]));
    const names = [ty === 'personal' ? '생일' : '', ...top.map(f => f.label), '기억할 것', ...folded.map(x => label[x[0]] || x[1])].filter(Boolean);
    return `${main}${stageSel}
      <details class="sp-more-fields" ${open ? 'open' : ''}><summary>더 적기 (${esc(names.slice(0, 4).join(' · '))}…)</summary>${open ? rest : ''}${bday}${top.map(f => fieldInput(f, '')).join('')}
      <label class="sp-field"><span>기억할 것 (선택)</span><input name="_memo" maxlength="200" placeholder="${ty === 'personal' ? '예: 아이 둘 · 보험료 부담 · 점심시간 통화 편함' : ty === 'b2b' ? '예: 예산 3월 확정 · 결정권자는 상무님' : '예: 사장님 오후 3시 이후 · 화요일 휴무'}"></label>${open ? '' : rest}${more.map(f => fieldInput(f, '')).join('')}</details>`;
  }
  function addCustomer(prefill, unsure) {
    const t = tpl();
    const m = modal(`<h2>${esc(customerWord(t))} 등록</h2>
      <button type="button" class="sp-btn sp-gold sp-wide" data-card>📇 명함 사진으로 채우기</button>
      <p class="sp-muted">${prefill ? '읽은 내용을 확인하고 등록을 눌러 주세요. 사진은 저장하지 않아요.' : '명함을 찍으면 이름 · 번호 · 회사 · 주소가 자동으로 채워져요'}</p>
      <form>${addFields(t, prefill, unsure)}${privBox()}
      <div class="sp-err" aria-live="polite"></div>
      <div class="sp-actions"><button type="button" class="sp-btn" data-sp="close">닫기</button><button class="sp-btn sp-dark">등록</button></div></form>`);
    const err = m.querySelector('.sp-err'), cardBtn = m.querySelector('[data-card]');
    cardBtn.onclick = async () => {
      err.textContent = '';
      if (DB.live() && localStorage.getItem('sp_ai_consent_v1') !== 'yes') {   // 처음 한 번: 동의 → 사진 고르기는 다시 눌러야 (아이폰은 사진 창을 버튼 누를 때만 열어 줌)
        const v = readOf(m.querySelector('form')), ok = await aiConsent('명함 읽기');
        addCustomer(v); if (ok) toast('이제 명함 사진 버튼을 눌러 주세요'); return;
      }
      try {
        const cards = await CardRead.run(b => { cardBtn.disabled = b; cardBtn.textContent = b ? '명함 읽는 중…' : '📇 명함 사진으로 채우기'; });
        if (cards == null) return;
        if (!cards.length) { err.textContent = '명함을 찾지 못했어요. 밝은 곳에서 명함만 크게 찍어 주세요.'; return; }
        if (cards.length === 1) addCustomer(cards[0], cards[0].unsure);
        else manyCards(cards);
      } catch (e2) {
        err.textContent = e2.message;
        if (e2.code === 'ai_paid' && typeof Plan !== 'undefined' && !Plan.payHidden()) err.insertAdjacentHTML('beforeend', ` <a href="${esc(Plan.payUrl())}">AI 비서 보기</a>`);
      }
    };
    m.querySelector('form').onsubmit = e => {
      e.preventDefault();
      const v = readOf(e.target); if (!v.name) return;
      const ex = extraOf(e.target, t); if (ex.bad.length) { err.textContent = '다시 확인해 주세요: ' + ex.bad.join(', '); return; }
      const dup = dupOf(v);
      if (dup && !e.target.dataset.dupOk) { e.target.dataset.dupOk = '1'; err.textContent = `같은 번호로 ${dup.name} 님이 이미 있어요. 그래도 등록하려면 한 번 더 눌러 주세요.`; return; }
      act(async () => {
        const c = await saveNew(v, prefill ? 'card' : 'manual', !!(e.target.personal && e.target.personal.checked), extraOf(e.target, t));
        tab = 0; closeModal();
        if (prefill && c.phone) metAsk(c); else toast(`${c.name} 님을 등록했어요`);
      });
    };
  }

  /** 명함 등록 직후 — 기억이 생생할 때 바로 인사 문자 (안 보내면 내일 알림 그대로) */
  function metAsk(c) {
    const m = modal(`<h2>${esc(c.name)} 님을 등록했어요</h2>
      <p class="sp-muted">헤어진 직후에 보내는 인사가 가장 기억에 남아요. 지금 보내지 않으면 내일 '인사 문자' 알림을 드려요.</p>
      <div class="sp-actions"><button type="button" class="sp-btn" data-met="later">내일 할게요</button>
        <button type="button" class="sp-btn sp-gold" data-met="now">지금 인사 문자 보내기</button></div>`);
    m.querySelector('[data-met=later]').onclick = () => { closeModal(); toast('내일 인사 문자 알림을 넣었어요'); };
    m.querySelector('[data-met=now]').onclick = () => { closeModal(); reviewSend([{ c, reason: null }], 'met', ''); };
  }

  // ---------- 고객에게 보내기 (1단계: AI 1:1 초안 → 내 폰 문자 · 카톡으로) ----------
  /** 지금 이 고객에게 연락하는 이유 (가장 가까운 다시 연락 규칙) */
  function reasonOf(c, upto, kinds) {
    const t = tpl(), td = today();
    const kindOf = f => f.ruleId === 'next' ? 'next' : ((t.rules.find(x => x.id === f.ruleId) || {}).on || 'other');
    const f = T.followups(t, c, td).filter(x => x.ruleId !== 'vow' && (!upto || x.date <= upto) && (!kinds || kinds.includes(kindOf(x))))[0];
    if (!f) return null;
    if (f.ruleId === 'lost') return { kind: 'lost', why: (c.fields.__lost || {}).why, task: f.task, date: f.date };
    if (f.ruleId === 'next' || /^(claim|drive|prop|ps-)/.test(f.ruleId)) return { kind: 'next', task: f.task, date: f.date };
    const r = t.rules.find(x => x.id === f.ruleId) || {};
    const fl = r.field && t.fields.find(x => x.key === r.field);
    return { kind: r.on || 'other', task: f.task, date: r.on === 'field' ? c.fields[r.field] : f.date, label: fl ? fl.label : '' };
  }
  function lastNote(c) {
    const a = S().activities.find(x => x.customerId === c.id && ((x.kind === 'memo' && !x.body.message && !x.body.paid && !x.body.payUndo && x.body.text) || (x.kind === 'call' && x.body.text)));
    return a ? a.body.text : '';
  }
  /** 보낼 대상 묶음 */
  function sendGroups() {
    const t = tpl(), td = today(), list = mine();
    const withReason = (arr, upto, kinds) => arr.map(c => ({ c, reason: reasonOf(c, upto, kinds) })).filter(x => x.reason);
    const g = [
      { id: 'due', label: '다시 연락할 때', hint: '3일 안', items: withReason(list, U.addDays(td, 3)) },
      { id: 'bday', label: '생일', hint: '7일 안', items: withReason(list, U.addDays(td, 7), ['birthday']) },
      { id: 'date', label: '만기 · 날짜 다가옴', hint: '45일 안', items: withReason(list, U.addDays(td, 45), ['field']) },
      { id: 'idle', label: '오래 연락 없음', hint: '45일 넘음', items: list.filter(c => !Lost.of(c) && c.lastActivityAt && c.lastActivityAt <= U.addDays(td, -45)).map(c => ({ c, reason: { kind: 'idle' } })) },
    ];
    t.stages.forEach(st => g.push({ id: 'st:' + st, label: st + ' 단계', hint: '', items: list.filter(c => c.stage === st && !Lost.of(c)).map(c => ({ c, reason: reasonOf(c) })) }));
    g.push({ id: 'all', label: '전체', hint: '', items: list.map(c => ({ c, reason: reasonOf(c) })) });
    return g;
  }
  function sendSheet(pre) {
    const groups = sendGroups(), noun = customerWord(tpl());
    let gi = Math.max(0, groups.findIndex(x => x.id === (pre || 'due')));
    if (!pre && !groups[gi].items.length) gi = Math.max(0, groups.findIndex(x => x.items.length));
    // 보낼 글: 평소 연락(사람마다 다른 이유) 또는 철 인사(모두 같은 흐름). 지금 철 인사를 평소 연락 바로 옆에 (2026-12-15)
    const now = MsgDraft.seasonNow ? MsgDraft.seasonNow(today()) : '';
    const kinds = [['', '평소 연락'], ...Object.keys(MsgDraft.SEASON || {}).sort((a, b) => (b === now) - (a === now)).map(k => [k, MsgDraft.SEASON[k].label])];
    let season = '';
    const allIdx = groups.findIndex(x => x.id === 'all');
    const m = modal(`<h2>${esc(noun)}에게 메시지 보내기</h2>
      <p class="sp-muted">누구에게 보낼지 고르면 사람마다 기록에 맞춰 다른 글을 써 드려요. 한 명씩 확인하고 내 폰 문자 · 카톡으로 보내요.</p>
      <div class="sp-kinds" data-kinds><span>보낼 글</span>${kinds.map(([k, l]) => `<button type="button" class="sp-chip ${k === '' ? 'on' : ''}" data-kind="${k}" ${k && k !== now ? 'data-fold' : ''}>${esc(l)}${k && k === now ? ' <em>지금</em>' : ''}</button>`).join('')}<button type="button" class="sp-chip sp-morechip" data-more>더 보기</button></div>
      <p class="sp-muted small sp-kindnote" hidden></p>
      <div class="sp-chips" data-groups>${groups.map((x, i) => `<button type="button" class="sp-chip ${i === gi ? 'on' : ''}" data-g="${i}" ${x.items.length ? '' : 'disabled'} ${i !== gi && (/^st:/.test(x.id) || !x.items.length) ? 'data-fold' : ''}>${esc(x.label)} <b>${x.items.length}</b></button>`).join('')}<button type="button" class="sp-chip sp-morechip" data-more>단계별 더 보기</button></div>
      <fieldset class="sp-q" ${feat('adMessage') ? '' : 'hidden'}><legend>어떤 메시지인가요?</legend>
        <label class="sp-chk"><input type="radio" name="purpose" value="care" checked> <span><b>안부 · 일정 · 만기 안내</b><small>관계를 이어 가는 연락 — 누구에게나</small></span></label>
        <label class="sp-chk"><input type="radio" name="purpose" value="ad"> <span><b>상품 · 혜택 권유 (광고)</b><small>수신 동의한 ${esc(noun)}에게만 · (광고) 표시 자동 · 밤 9시~아침 8시 금지</small></span></label>
      </fieldset>
      <label class="sp-field"><span>덧붙일 말 <span class="sp-muted">(선택)</span></span><input name="req" maxlength="120" placeholder="예: 12월 말까지 방문 상담하시면 자료 드려요"></label>
      <p class="sp-tipline" data-count></p>
      <div class="sp-actions"><button type="button" class="sp-btn" data-sp="close">닫기</button><button type="button" class="sp-btn sp-dark" data-go>글 만들기</button></div>`);
    const cnt = m.querySelector('[data-count]');
    m.querySelectorAll('[data-more]').forEach(b => { const box = b.parentElement; if (!box.querySelector('[data-fold]')) return b.remove(); b.onclick = () => { box.querySelectorAll('[data-fold]').forEach(x => x.removeAttribute('data-fold')); b.remove(); }; });   // 자주 쓰는 것만 먼저 (2026-12-25)
    const pick = () => {
      const ad = !season && m.querySelector('[name=purpose]:checked').value === 'ad';
      const all = groups[gi].items, noPhone = all.filter(x => !x.c.phone).length, noOk = ad ? all.filter(x => x.c.phone && !adOk(x.c)).length : 0;
      const ok = all.filter(x => x.c.phone && (!ad || adOk(x.c)));
      cnt.innerHTML = `<b>${ok.length}명</b>에게 보내요${noPhone ? ` · 번호 없음 ${noPhone}명 제외` : ''}${noOk ? ` · 광고 동의 없음 ${noOk}명 제외` : ''}${ad && !MsgDraft.adTimeOk() ? '<br><b>지금은 광고를 보낼 수 없는 시간이에요</b> (밤 9시~아침 8시). 글은 만들어 두고 아침에 보내세요.' : ''}`;
      return ok;
    };
    m.querySelectorAll('[data-g]').forEach(b => b.addEventListener('click', () => { gi = Number(b.dataset.g); m.querySelectorAll('[data-g]').forEach(x => x.classList.toggle('on', x === b)); pick(); }));
    m.querySelectorAll('[name=purpose]').forEach(r => r.addEventListener('change', pick));
    const fs = m.querySelector('fieldset.sp-q'), note = m.querySelector('.sp-kindnote'), req = m.querySelector('[name=req]');
    m.querySelectorAll('[data-kind]').forEach(b => b.addEventListener('click', () => {
      season = b.dataset.kind;
      m.querySelectorAll('[data-kind]').forEach(x => x.classList.toggle('on', x === b));
      fs.hidden = !!season || !feat('adMessage');   // 철 인사는 광고가 아님
      note.hidden = !season;
      note.textContent = season ? `${MsgDraft.SEASON[season].label}는 생일 · 만기 같은 개인 사정 글 없이 모두에게 같은 흐름으로 써요. 받는 사람은 '전체'로 골라 뒀어요.` : '';
      req.placeholder = season ? '예: 내년에도 필요하실 때 편하게 연락 주세요' : '예: 12월 말까지 방문 상담하시면 자료 드려요';
      if (season && allIdx >= 0 && groups[allIdx].items.length) { gi = allIdx; m.querySelectorAll('[data-g]').forEach(x => x.classList.toggle('on', Number(x.dataset.g) === gi)); }
      pick();
    }));
    pick();
    m.querySelector('[data-go]').onclick = () => {
      const ok = pick(); if (!ok.length) return toast('보낼 사람이 없어요');
      reviewSend(ok.slice(0, 50), season ? 'season:' + season : m.querySelector('[name=purpose]:checked').value, req.value.trim());
    };
  }
  /** 외부 AI(Anthropic)로 보내기 전 한 번 동의 받기 — 앱스토어 5.1.2 · 개인정보 처리방침 6번. 거절하면 AI 없이 동작 */
  const AI_OK = 'sp_ai_consent_v1';
  function aiConsent(what) {
    try { const v = localStorage.getItem(AI_OK); if (v === 'yes') return Promise.resolve(true); } catch { /* */ }
    return new Promise(res => {
      const m = modal(`<h2>AI 기능을 쓸까요?</h2>
        <p>${esc(what)}를 위해 다음 내용이 <b>Anthropic(미국)의 AI</b>로 전송돼요. 처리가 끝나면 바로 버리고 저장하지 않으며, AI 학습에 쓰이지 않아요.</p>
        <ul class="sp-mem"><li>명함 읽기: 찍은 명함 사진</li><li>메시지 초안: 고객 이름 · 단계 · 연락 이유 · 최근 메모 한 줄</li></ul>
        <p class="sp-muted small">동의하지 않아도 직접 입력 · 기본 초안으로 똑같이 쓸 수 있어요. 내 정보 → 개인정보 처리방침에서 자세히 볼 수 있어요.</p>
        <div class="sp-actions"><button type="button" class="sp-btn" data-no>AI 없이 쓰기</button><button type="button" class="sp-btn sp-dark" data-yes>동의하고 쓰기</button></div>`);
      m.querySelector('[data-yes]').onclick = () => { try { localStorage.setItem(AI_OK, 'yes'); } catch { /* */ } closeModal(); res(true); };
      m.querySelector('[data-no]').onclick = () => { closeModal(); res(false); };
    });
  }

  /** 서버 AI 초안 (켜져 있을 때만). 실패하면 null → 폰 안 기본 글 */
  async function aiDrafts(items, purpose, request) {
    if (!feat('aiDraft') || !(DB.live() && Store.client)) return null;
    try {
      const t = tpl(), p = Store.profile() || {};
      const { data, error } = await Store.client.functions.invoke('sp-message-draft', { body: {
        industry: t.name, honor: T.word(t, 'honor'), visit: T.word(t, 'visit'), purpose, request, rep: { name: p.name || '' },
        customers: items.map(x => ({ id: x.c.id, name: x.c.name, stage: x.c.stage, reason: x.reason, note: lastNote(x.c).slice(0, 120),
          fields: Object.fromEntries(Object.entries(x.c.fields || {}).filter(([k, v]) => !k.startsWith('__') && v !== '' && v != null).slice(0, 8)) })),
      } });
      if (error || !data || !Array.isArray(data.drafts)) return null;
      return Object.fromEntries(data.drafts.map(d => [d.id, d.text]));
    } catch { return null; }
  }
  async function reviewSend(items, purpose, request, preset) {
    const t = tpl(), p = Store.profile() || {}, rep = { name: p.name || '', phone: p.ceoPhone || '' };
    const ad = purpose === 'ad', ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
    const local = x => MsgDraft.draft({ today: today(), name: x.c.name, honor: T.word(t, 'honor'), visit: T.word(t, 'visit'), reason: x.reason, lastNote: lastNote(x.c), purpose, request, rep });
    // AI 초안은 AI 비서(결제 · 체험 · 출시 무료 기간)만 — 아니면 폰 안 기본 초안 (2026-12-10). 서버도 같은 규칙으로 막음
    const aiOk = typeof Plan === 'undefined' || Plan.can('ai');
    const seasonal = /^season:/.test(purpose || '');   // 철 인사는 모두 같은 흐름 → AI 없이 폰 안에서 바로
    const useAi = !preset && !seasonal && purpose !== 'met' && aiOk && feat('aiDraft') && DB.live() ? await aiConsent('메시지 초안') : false;
    let m = modal('<h2>글 만드는 중…</h2><p class="sp-muted">기록을 읽고 사람마다 다른 글을 쓰고 있어요</p>');
    const ai = useAi ? await aiDrafts(items, purpose, request) : null;
    const texts = items.map(x => { if (preset && preset[x.c.id]) return preset[x.c.id]; const a = ai && ai[x.c.id]; return a ? (ad ? MsgDraft.adWrap(a, rep) : a) : local(x); });
    let i = 0, sent = 0;
    const show = () => {
      if (i >= items.length) { closeModal(); render(); return toast(sent ? `${sent}명에게 보냈어요 · 고객 카드에 기록했어요` : '보낸 메시지가 없어요'); }
      const x = items[i], why = seasonal ? MsgDraft.SEASON[purpose.slice(7)].label : purpose === 'met' ? '명함 받은 분께 인사' : x.why ? x.why : x.reason ? (x.reason.kind === 'birthday' ? '생일' : x.reason.task || '') : '';
      m = modal(`<div class="sp-sendhead"><b>${i + 1} / ${items.length}</b><span>${preset ? '준비된 글' : ai ? 'AI 초안' : !aiOk && feat('aiDraft') ? '기본 초안 · AI 초안은 AI 비서' : '초안'}${ad ? ' · 광고' : ''}</span></div>
        <h2>${esc(x.c.name)} <small class="sp-muted">${esc(x.c.stage)}${why ? ' · ' + esc(why) : ''}</small></h2>
        <textarea class="sp-msgbox" rows="9">${esc(texts[i])}</textarea>
        <p class="sp-muted small">고쳐서 보내도 돼요. 금액 · 조건 같은 숫자는 직접 확인해 넣어 주세요.</p>
        <div class="sp-actions sp-sendbtns">
          <a class="sp-btn sp-dark" data-ch="sms" href="#">문자 보내기</a>
          <button type="button" class="sp-btn sp-gold" data-ch="kakao">카톡 · 복사</button>
          <button type="button" class="sp-btn" data-skip>건너뛰기</button>
        </div>
        <button type="button" class="sp-link" data-sp="close">그만하기</button>`);
      if (sent) onClosed = render;   // 몇 명 보내고 '그만하기'를 눌러도 홈 · 목록이 새로 그려지게
      const box = m.querySelector('textarea'), smsA = m.querySelector('[data-ch=sms]');
      const sync = () => { texts[i] = box.value; smsA.href = MsgDraft.smsHref(x.c.phone, ad ? MsgDraft.adWrap(box.value, rep) : box.value, ios); };
      box.addEventListener('input', sync); sync();
      const done = async ch => {
        let text = box.value.trim(); if (ad) text = MsgDraft.adWrap(text, rep);
        if (ad && !MsgDraft.adTimeOk()) { toast('밤 9시~아침 8시에는 광고를 보낼 수 없어요'); return false; }
        if (ch === 'kakao') {
          try { if (navigator.share) await navigator.share({ text }); else { await navigator.clipboard.writeText(text); toast('복사했어요. 카카오톡 대화방에 붙여넣어 주세요'); } }
          catch (e) { if (e && e.name === 'AbortError') return false; try { await navigator.clipboard.writeText(text); toast('복사했어요. 카카오톡에 붙여넣어 주세요'); } catch { toast('복사하지 못했어요. 글을 길게 눌러 복사해 주세요'); return false; } }
        }
        const c = x.c;
        await DB.addActivity(c, 'memo', { text: seasonal ? `${MsgDraft.SEASON[purpose.slice(7)].label} 보냄` : purpose === 'met' ? '명함 인사 문자 보냄' : x.meet ? '약속 확인 문자 보냄' : '메시지 보냄', message: { channel: ch, ad, text: text.slice(0, 1000) }, ...(x.meet ? { meet: x.meet } : {}) }, 'user', today());
        c.lastActivityAt = today();
        if (x.sent) await x.sent(c);   // 정말 보냈을 때만 남길 것 (보고 보냄 · 소개 부탁함 등)
        if (!seasonal && !x.meet && c.nextContact && (c.nextContact.date <= today() || (purpose === 'met' && /인사 문자/.test(c.nextContact.task || '')))) c.nextContact = null;   // 철 인사 · 약속 확인은 '다시 연락할 일'을 끝낸 게 아님
        await DB.updateCustomer(c);
        if (x.meet && typeof App !== 'undefined' && App.scheduleAlerts) App.scheduleAlerts();   // 다 보냈으면 오후 5시 알림은 울리지 않게
        sent++; return true;
      };
      smsA.addEventListener('click', e => {
        if (ad && !MsgDraft.adTimeOk()) { e.preventDefault(); return toast('밤 9시~아침 8시에는 광고를 보낼 수 없어요'); }
        done('sms').then(ok => { if (ok) setTimeout(() => { i++; show(); }, 400); });   // 문자 앱이 열리는 건 그대로
      });
      m.querySelector('[data-ch=kakao]').addEventListener('click', () => done('kakao').then(ok => { if (ok) { i++; show(); } }));
      m.querySelector('[data-skip]').addEventListener('click', () => { i++; show(); });
    };
    show();
  }

  /** 엑셀로 내보내기 (2026-12-10) — 지금 업종 고객 전부(예시 빼고). 내보낸 파일은 '엑셀 가져오기'로 다시 넣을 수 있어요 */
  function exportList() {
    const t = tpl(), all = mine(), list = all.filter(c => !Samples.isSample(c)), u = unitOf(t);
    if (!list.length) return toast(`내보낼 ${jo(customerWord(t), '이', '가')} 없어요${all.length ? ' · 예시는 빼고 내보내요' : ''}`);
    // 2026-12-22: 진짜 엑셀 파일(.xlsx)로 (예전엔 CSV)
    const label = S().industryName || t.name, name = ImportParse.fileName(label, today(), 'xlsx');
    ImportParse.download(name, XlsxRead.write(ImportParse.toRows(t, list, { acts: S().activities }), customerWord(t)))
      .then(r => { if (r === 'download') toast(`${list.length}${u}을 엑셀 파일로 내려받았어요`); })
      .catch(e => toast('내보내지 못했어요: ' + (e && e.message || e)));
  }
  /** 엑셀 · CSV 가져오기: 붙여넣기 또는 파일 → 칸 자동 맞춤 → 미리보기 → 등록 */
  function importSheet() {
    const t = tpl();
    document.querySelectorAll('.sp-toast').forEach(x => x.remove());   // 방금 뜬 안내 글이 미리보기 표를 가리지 않게
    const m = modal(`<h2>엑셀로 ${esc(customerWord(t))} 가져오기</h2>
      <p class="sp-muted">엑셀에서 고객 목록 칸을 <b>복사</b>해 아래에 <b>붙여넣기</b> 하세요. 첫 줄에 '이름 · 전화 · 회사 · 주소' 같은 제목이 있으면 칸을 자동으로 맞춰요.</p>
      <textarea class="sp-paste" rows="6" placeholder="이름&#9;전화&#9;회사&#10;김민수&#9;010-1234-5678&#9;한빛물산"></textarea>
      <div class="sp-actions"><label class="sp-btn sp-file">엑셀 · CSV 파일 고르기<input type="file" accept=".xlsx,.csv,.tsv,.txt,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden></label><button type="button" class="sp-btn sp-dark" data-go>미리보기</button></div>
      <p class="sp-muted small">엑셀 파일(.xlsx)이나 CSV 파일을 그대로 골라도 돼요 (첫 번째 시트를 읽어요). 아주 오래된 .xls 파일은 엑셀에서 '다른 이름으로 저장 → .xlsx'로 바꿔 주세요. 한 번에 ${ImportParse.MAX}명까지.</p>
      <div class="sp-err" aria-live="polite"></div>`);
    const ta = m.querySelector('textarea'), err = m.querySelector('.sp-err');
    const go = text => {
      const ex = new Set(S().customers.map(c => digits(c.phone)).filter(d => d.length >= 9));
      const r = ImportParse.parse(text, { stages: t.stages, existingPhones: ex });
      if (!r.items.length) { err.textContent = '읽을 줄이 없어요. 이름이나 전화번호가 있는 칸을 붙여넣어 주세요.'; return; }
      if (!('name' in r.map)) { err.textContent = "이름 칸을 찾지 못했어요. 첫 줄에 '이름' 제목을 넣고 다시 해 주세요."; return; }
      importPreview(r);
    };
    m.querySelector('[data-go]').onclick = () => go(ta.value);
    m.querySelector('input[type=file]').onchange = async e => {
      const f = e.target.files && e.target.files[0]; if (!f) return;
      if (f.size > 5e6) { err.textContent = '파일이 너무 커요 (5MB까지).'; return; }
      const buf = await f.arrayBuffer();
      // 2026-12-15 점검: 엑셀 파일을 그대로 (예전엔 CSV로 다시 저장해야 했음)
      if (typeof XlsxRead !== 'undefined' && XlsxRead.isXlsx(f.name, buf) || /\.xls$/i.test(f.name)) {
        err.textContent = '엑셀 파일 읽는 중…';
        try { const text = await XlsxRead.toText(buf); err.textContent = ''; return go(text); }
        catch (x) {
          err.textContent = /old_xls/.test(x && x.message) || /\.xls$/i.test(f.name) ? "오래된 엑셀 형식(.xls)이에요. 엑셀에서 '다른 이름으로 저장 → Excel 통합 문서(.xlsx)'로 저장한 뒤 다시 골라 주세요."
            : '엑셀 파일을 읽지 못했어요. 엑셀에서 칸을 복사해 위에 붙여넣어 주세요.';
          return;
        }
      }
      let text = new TextDecoder('utf-8').decode(buf);
      if (text.includes('\uFFFD')) { try { text = new TextDecoder('euc-kr').decode(buf); } catch { /* 그대로 */ } }   // 옛 엑셀 CSV (한글 깨짐)
      go(text);
    };
  }
  function importPreview(r) {
    const t = tpl(), LAB = { name: '이름', phone: '전화', org: '회사', title: '직함', address: '주소', email: '이메일', memo: '메모', stage: '단계', birthday: '생일' };
    const ok = r.items.filter(x => !x.problem && !x.dup), dup = r.items.filter(x => x.dup).length, bad = r.items.filter(x => x.problem).length;
    const fill = ImportParse.blanks(r.items, mine()), fillOf = new Map(fill.map(f => [digits(f.c.phone), f]));   // 이미 있는 고객의 빈 칸 (2026-12-22)
    const bd = r.items.some(x => x.birthday);   // 2026-12-15 점검: 생일이 하나도 없으면 칸을 빼서 주소가 네 줄로 꺾이지 않게
    // 채울 고객 줄에는 실제로 들어갈 칸만 보여 줌 (이미 적혀 있어 안 바뀌는 칸은 빼고)
    const shown = x => { const f = !x.problem && x.dup && fillOf.get(digits(x.phone)); return f ? Object.assign({ name: x.name, phone: x.phone, fills: true }, f.patch) : x; };
    const m = modal(`<h2>${r.items.length}줄을 읽었어요</h2>
      <p class="sp-muted">맞춘 칸: ${Object.keys(r.map).map(k => `<b>${LAB[k]}</b>`).join(' · ')}${r.hasHead ? '' : ' (제목이 없어 내용으로 짐작했어요)'}</p>
      <div class="sp-impsum"><span class="ok">등록 ${ok.length}명</span>${dup ? `<span>같은 번호 ${dup}명 ${fill.length ? '이미 있음' : '건너뜀'}</span>` : ''}${bad ? `<span class="bad">확인 필요 ${bad}줄 건너뜀</span>` : ''}${r.cut ? `<span class="bad">${ImportParse.MAX}명 넘는 ${r.total - ImportParse.MAX}줄은 다음에</span>` : ''}</div>
      ${fill.length ? `<label class="sp-chk sp-impfill"><input type="checkbox" data-fill checked><span><b>이미 있는 ${fill.length}명의 빈 칸 채우기</b><small>주소 · 생일처럼 비어 있던 칸만 넣어요. 적혀 있는 내용은 안 바뀌어요.</small></span></label>` : ''}
      <div class="sp-imptable"><table><thead><tr><th>이름</th><th>전화</th><th>회사 · 주소</th>${bd ? '<th>생일</th>' : ''}<th>단계</th></tr></thead><tbody>
      ${r.items.slice(0, 30).map(shown).map(x => `<tr class="${x.problem ? 'bad' : x.fills ? 'fill' : x.dup ? 'dup' : ''}"><td>${esc(x.name || '—')}</td><td>${esc(x.phone || '—')}</td><td>${esc([x.org, x.title && x.fills ? x.title : '', x.address].filter(Boolean).join(' · ') || '—')}</td>${bd ? `<td>${esc(x.birthday || '—')}</td>` : ''}<td>${esc(x.problem || (x.fills ? '채움' : x.dup ? '이미 있음' : x.stage || t.stages[0]))}</td></tr>`).join('')}
      </tbody></table>${r.items.length > 30 ? `<p class="sp-muted small">… 외 ${r.items.length - 30}줄</p>` : ''}</div>
      <div class="sp-actions"><button type="button" class="sp-btn" data-sp="close">닫기</button><button type="button" class="sp-btn sp-dark" data-save></button></div>`);
    const sv = m.querySelector('[data-save]'), fc = m.querySelector('[data-fill]');
    const label = () => {
      const f = fc && fc.checked ? fill.length : 0;
      sv.disabled = !ok.length && !f;
      sv.textContent = [ok.length || !f ? `${ok.length}명 등록` : '', f ? `${f}명 빈 칸 채우기` : ''].filter(Boolean).join(' · ');
    };
    if (fc) fc.onchange = () => { label(); m.querySelectorAll('tr.fill, tr.fill-off').forEach(tr => { tr.className = fc.checked ? 'fill' : 'fill-off'; tr.lastElementChild.textContent = fc.checked ? '채움' : '이미 있음'; }); };
    label();
    sv.onclick = e => {
      const todo = fc && fc.checked ? fill : [];
      e.target.disabled = true;
      act(async () => {
        let n = 0, k = 0;
        for (const { c, patch } of todo) {
          const old = {}; Object.keys(patch).forEach(x => { old[x] = c[x]; });
          Object.assign(c, patch);
          try { await DB.updateCustomer(c); } catch (x) { Object.assign(c, old); throw x; }   // 저장 못 하면 화면도 되돌림
          k++; e.target.textContent = `빈 칸 채우는 중… ${k}/${todo.length}`;
        }
        for (const x of ok) {
          const c = await DB.addCustomer({ templateId: S().templateId, name: x.name, phone: x.phone, stage: x.stage || t.stages[0],
            stageAt: today(), lastActivityAt: today(), fields: {}, birthday: x.birthday, ...ownerOf(false), source: 'excel',
            org: x.org, title: x.title, email: x.email, address: x.address, nextContact: null });
          if (x.memo) await DB.addActivity(c, 'memo', { text: x.memo }, 'auto', today());
          n++; e.target.textContent = `등록 중… ${n}/${ok.length}`;
        }
        tab = 0; closeModal(); toast([n ? `${n}명을 가져왔어요` : '', k ? `${k}명의 빈 칸을 채웠어요` : ''].filter(Boolean).join(' · '));
      });
    };
  }

  /** 한 사진에 명함이 여러 장 — 고른 것만 한 번에 등록 */
  function manyCards(cards) {
    const m = modal(`<h2>명함 ${cards.length}장을 읽었어요</h2>
      <p class="sp-muted">등록할 분만 남기고 등록을 눌러 주세요. 자세한 칸은 나중에 고칠 수 있어요.</p>
      <div class="sp-cards">${cards.map((c, i) => `<label class="sp-chk"><input type="checkbox" data-i="${i}" ${c.name && !dupOf(c) ? 'checked' : ''}>
        <span><b>${esc(c.name || '이름 없음')}</b> ${esc([c.org, c.title].filter(Boolean).join(' · '))}<br><small>${esc(c.phone || '번호 없음')}${dupOf(c) ? ' · 이미 등록됨' : ''}${c.unsure.length ? ' · 흐린 칸 있음' : ''}</small></span></label>`).join('')}</div>
      <div class="sp-actions"><button type="button" class="sp-btn" data-sp="close">닫기</button><button type="button" class="sp-btn sp-dark" data-save>등록</button></div>`);
    m.querySelector('[data-save]').onclick = () => {
      const pick = [...m.querySelectorAll('input[data-i]:checked')].map(x => cards[Number(x.dataset.i)]).filter(c => c.name);
      if (!pick.length) return;
      act(async () => { for (const c of pick) await saveNew(c, 'card'); tab = 0; closeModal(); toast(`${pick.length}명을 등록했어요 · 내일 인사 문자 알림을 넣었어요`); });
    };
  }

  /** 설정 (2026-12-24) — 매일 쓰지 않는 메뉴 네 개를 한 곳에 (두 줄을 차지하던 것) */
  /** 앞으로 잡힌 이 고객 일정 */
  const nextSchedules = c => !hasPlanner() ? [] : (Store.data.schedules || []).filter(s => s.briefing && s.briefing.customerId === c.id && s.date >= today() && s.status !== 'cancelled');
  /** 고객 한 명 지우기 (2026-12-25) — 30일 안에는 되살리기. 회사 고객은 팀장만 */
  function deleteSheet(c) {
    const w = customerWord(tpl()), sch = nextSchedules(c), acts = S().activities.filter(a => a.customerId === c.id).length;
    if (c.owner === 'company' && teamId()) {
      const m = modal(`<h2>${esc(c.name)} · 회사 ${esc(jo(w, '이에요', '예요'))}</h2><p>회사 ${esc(jo(w, '은', '는'))} 팀장만 지울 수 있어요. 팀장에게 지워 달라고 세일즈톡을 보낼까요?</p>
        <div class="sp-actions"><button type="button" class="sp-btn" data-sp="close">닫기</button><button type="button" class="sp-btn sp-dark" data-ask>팀장에게 보내기</button></div>`);
      m.querySelector('[data-ask]').onclick = () => act(async () => { await Store.send(`${c.name} ${jo(w, '을', '를')} 지워 주세요. (본사 웹에서 이름을 누르면 아래에 지우기가 있어요)`); closeModal(); toast('팀장에게 보냈어요'); });
      return;
    }
    const with_ = [acts ? `기록 ${acts}건` : '', sch.length ? `앞으로 잡힌 일정 ${sch.length}개` : ''].filter(Boolean).join(' · ');
    const m = modal(`<h2>${esc(c.name)} · 지울까요?</h2>
      <p>목록 · 알림 · 보고서에서 바로 사라져요.${with_ ? ` <b>${with_}</b>도 함께 빠져요.` : ''}</p>
      <p class="sp-tipline">${DB.GONE_DAYS}일 안에는 '설정 → 지운 ${esc(w)}'에서 되살릴 수 있어요. 그 뒤에는 완전히 지워져요.</p>
      <div class="sp-actions"><button type="button" class="sp-btn" data-sp="close">닫기</button><button type="button" class="sp-btn sp-dark" data-ok>지우기</button></div>
      <button type="button" class="sp-link sp-delc" data-now>본인이 지워 달라고 했어요 → 바로 완전히 지우기</button>`);
    m.querySelector('[data-ok]').onclick = () => act(async () => {
      await DB.trash(c, today(), sch);
      if (sch.length) await Store.removeMany(sch.map(s => s.id));
      closeModal(); toast(`${c.name} 지웠어요 · ${DB.GONE_DAYS}일 안에는 '설정'에서 되살릴 수 있어요`);
    });
    m.querySelector('[data-now]').onclick = () => purgeSheet(c);
  }
  /** 완전히 지우기 확인 — 되돌릴 수 없으니 남는 것까지 알려 줌 */
  function purgeSheet(c, after) {
    const w = customerWord(tpl()), who = S().customers.filter(x => x.id !== c.id && Care.plain((x.fields || {}).referrer) === Care.plain(c.name)).map(x => x.name);
    const m = modal(`<h2>${esc(c.name)} · 완전히 지울까요?</h2>
      <p class="sp-alert"><b>되돌릴 수 없어요.</b> 이름 · 번호 · 주소 · 모든 기록과 지난 일정까지 서버에서 바로 지워요.</p>
      <p class="sp-muted small">남는 것: 세일즈톡에 직접 적은 말 · 내 휴대폰의 연락처와 문자${who.length ? ` · ${esc(who.slice(0, 3).join(', '))}${who.length > 3 ? ` 외 ${who.length - 3}명` : ''} 카드의 '소개해 준 분' 칸` : ''}. 필요하면 직접 지워 주세요.</p>
      <div class="sp-actions"><button type="button" class="sp-btn" data-sp="close">닫기</button><button type="button" class="sp-btn sp-danger" data-ok>완전히 지우기</button></div>`);
    m.querySelector('[data-ok]').onclick = () => act(async () => { await DB.purge([c.id]); closeModal(); toast(`${c.name} ${w} 정보를 완전히 지웠어요`); if (after) after(); });
  }
  /** 지운 고객: 되살리기 · 완전히 지우기 */
  function goneSheet() {
    const w = customerWord(tpl()), list = DB.goneList();
    const m = modal(`<h2>지운 ${esc(w)} <span class="sp-muted">${list.length}</span></h2>
      ${list.length ? list.map(g => `<div class="sp-stoprow sp-gonerow"><span class="sp-rt"><b>${esc(g.c.name)}</b><small>${md(g.date)} 지움 · ${g.left}일 뒤 완전히 지워져요</small></span><button type="button" class="sp-btn sp-dark" data-back="${esc(g.id)}">되살리기</button><button type="button" class="sp-btn" data-purge="${esc(g.id)}">완전히 지우기</button></div>`).join('') : `<p class="sp-muted">지운 ${esc(jo(w, '이', '가'))} 없어요.</p>`}
      <div class="sp-actions"><button type="button" class="sp-btn" data-sp="close">닫기</button></div>`);
    m.querySelectorAll('[data-back]').forEach(b => { b.onclick = () => act(async () => {
      const r = await DB.untrash(b.dataset.back); if (!r) return;
      const sch = r.schedules.filter(s => s.date >= today()); if (sch.length && hasPlanner()) await Store.upsertMany(sch);
      closeModal(); toast(`${r.c.name} 되살렸어요${sch.length ? ` · 일정 ${sch.length}개도 다시 넣었어요` : ''}`);
    }); });
    m.querySelectorAll('[data-purge]').forEach(b => { b.onclick = () => purgeSheet(list.find(g => g.id === b.dataset.purge).c, () => { if (DB.goneList().length) goneSheet(); }); });
  }

  function setupSheet() {
    const t = tpl(), w = customerWord(t);
    const rows = [
      window.PackUI && ['tools', '내 도구', '보장 표 · 서류 · 견적처럼 필요한 도구만 켜기'],
      ['words', '우리 말로', '단계 이름 · 부르는 말을 우리 회사 말로'],
      ['export', '엑셀로 내보내기', `내 ${w} 목록을 엑셀 파일로 저장`],
      ['change', '업종 바꾸기', `지금은 '${t.name}'`],
      DB.goneList().length && ['gone', `지운 ${w}`, `${DB.goneList().length}${unitOf(t)} · ${DB.GONE_DAYS}일 안에 되살리기`],
    ].filter(Boolean);
    const m = modal(`<h2>${esc(w)} 화면 설정</h2><div class="sp-setup">${rows.map(([k, l, d]) => `<button type="button" ${k === 'tools' ? 'data-pk="tools"' : `data-set="${k}"`}><b>${esc(l)}</b><small>${esc(d)}</small></button>`).join('')}</div>
      <div class="sp-actions"><button type="button" class="sp-btn" data-sp="close">닫기</button></div>`);
    m.querySelectorAll('[data-set]').forEach(b => { b.onclick = () => {
      const k = b.dataset.set; closeModal();
      if (k === 'words') wordsSheet(); else if (k === 'export') exportList(); else if (k === 'gone') goneSheet(); else { picking = true; render(); window.scrollTo(0, 0); }
    }; });
  }

  function onClick(e) {
    const el = e.target.closest('[data-sp]'); if (!el || !box.contains(el)) return;
    const k = el.dataset.sp;
    if (k === 'ind') switchTo(el.dataset.id, null, n => toast(`'${T.get(el.dataset.id).name}'(으)로 시작해요${n ? ` · 고객 ${n}명도 옮겼어요` : " · 도구는 고객 화면 위 '설정'에서 바꿔요"}`));
    else if (k === 'move-hidden') {
      const other = S().customers.filter(c => c.templateId !== S().templateId && !Samples.isSample(c));
      if (other.length && confirm(`다른 업종 고객 ${other.length}${unitOf(tpl())}을 '${tpl().name}'(으)로 옮길까요? 단계는 이 업종에 맞춰 바뀌어요.`)) act(async () => { const n = await DB.moveCustomers(other, S().templateId); toast(`${n}${unitOf(tpl())}을 옮겼어요`); });
    }
    else if (k === 'custom') customSheet();
    else if (k === 'setup') setupSheet();
    else if (k === 'cancelpick') { picking = false; render(); }
    else if (k === 'order') orderSheet(el.dataset.id);
    else if (k === 'tab') { tab = Number(el.dataset.i); render(); }
    else if (k === 'open') openCard(el.dataset.id);
    else if (k === 'add') addCustomer();
    else if (k === 'import') importSheet();
    else if (k === 'send') sendSheet();
    else if (k === 'sample-add') act(async () => { const n = await insertSamples(S().templateId); tab = 0; view = 'temp'; toast(`예시 ${n}${typeOf().id === 'personal' ? '명' : '곳'}을 넣었어요 · 홈에서 오늘 할 일도 보여요`); });
    else if (k === 'sample-del') { if (confirm('예시 고객과 그 기록 · 예시 일정을 모두 지울까요? 직접 넣은 고객은 그대로예요.')) act(async () => { const n = await removeSamples(); toast(`예시 ${n}개를 지웠어요`); }); }
    else if (k === 'reload') { DB.loaded = false; render(); DB.load().then(render); }
    else if (k === 'view') { view = el.dataset.v; render(); }
    else if (k.startsWith('c-')) CareUI.click(el);
  }

  /** 홈 화면용: 며칠 안의 다시 연락할 일 (날짜순) */
  function due(days) {
    if (!DB.loaded || !S().templateId) return [];
    const t = tpl();
    return mine().flatMap(c => T.followups(t, c, today()).map(f => Object.assign(f, { name: c.name })))
      .filter(f => f.date <= U.addDays(today(), days)).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  }

  /** 하루 마감 보고서 (글) — 방문은 플래너 일정에서, 통화 · 메모 · 단계 이동은 활동 기록에서 */
  function dayReport(ymd, visits, who) {
    const name = id => { const c = S().customers.find(x => x.id === id); return c ? c.name : '고객'; };
    const acts = S().activities.filter(a => a.date === ymd).slice().reverse();
    const calls = acts.filter(a => a.kind === 'call'), moves = acts.filter(a => a.kind === 'stage' && a.body.from), memos = acts.filter(a => a.kind === 'memo' && !a.body.message), msgs = acts.filter(a => a.kind === 'memo' && a.body.message);
    const tomorrow = U.addDays(ymd, 1);
    const dueA = due(1).filter(f => f.date === tomorrow), dueT = dueA.filter(f => f.ruleId !== 'vow'), vowT = dueA.filter(f => f.ruleId === 'vow');
    const d = U.at(ymd, '00:00');
    const L = [`[${d.getMonth() + 1}월 ${d.getDate()}일 영업 일지] ${who || ''}`.trim()];
    // 방문 = 끝난 방문 일정 + '다녀옴' 기록(일정 없이 들른 곳). 아직 안 간 일정은 '계획'으로만
    const now = new Date(), done = visits.filter(v => U.at(v.date, v.end || v.start) <= now);
    const doneIds = new Set(done.map(v => v.briefing && v.briefing.customerId).filter(Boolean));
    const walkIns = acts.filter(a => a.kind === 'visit' && !(a.body && a.body.order) && !doneIds.has(a.customerId));
    const visitN = done.length + new Set(walkIns.map(a => a.customerId)).size;
    L.push(`■ 방문 ${visitN}곳${visits.length > done.length ? ` (오늘 계획 ${visits.length}곳)` : ''}${visitN ? ': ' + done.map(v => `${v.start} ${v.title}`).concat([...new Set(walkIns.map(a => name(a.customerId)))]).join(' / ') : ''}`);
    L.push(`■ 통화 ${calls.length}건${calls.length ? ': ' + calls.map(a => `${name(a.customerId)}(${a.body.result === 'noans' ? '안 받음' : a.body.dial && !a.body.result ? '걸었음' : [a.body.minutes ? a.body.minutes + '분' : '', RES[a.body.result] || ''].filter(Boolean).join(', ') || '기록함'})`).join(', ') : ''}`);
    if (moves.length) L.push('■ 단계 이동: ' + moves.map(a => `${name(a.customerId)} ${a.body.from}→${a.body.to}`).join(', '));
    if (msgs.length) L.push(`■ 메시지 ${msgs.length}명: ` + msgs.map(a => name(a.customerId)).join(', '));
    if (memos.length) L.push('■ 메모: ' + memos.slice(0, 6).map(a => `${name(a.customerId)} — ${a.body.text}`).join(' / '));
    L.push(`■ 내일: 다시 연락 ${dueT.length}명${dueT.length ? ' (' + dueT.map(f => f.name).join(', ') + ')' : ''}`);
    if (vowT.length) L.push('■ 내일까지 지킬 약속: ' + vowT.slice(0, 5).map(f => `${f.name} ${f.task.replace(/^내가 한 약속 · /, '')}`).join(' / ') + (vowT.length > 5 ? ` 외 ${vowT.length - 5}건` : ''));
    return { text: L.join('\n'), counts: { visits: visitN, calls: calls.length, moves: moves.length, memos: memos.length, msgs: msgs.length } };
  }

  /** 주문 받기 (거래처 순회형): 품목 · 금액 · 다음 납품일 → 방문 기록 + 다음 납품 알림 */
  function orderSheet(id) { CareUI.orderSheet(id); }
  /** 홈 화면 · 마감 보고용 숫자 (영업 방식별) */
  function stats() {
    if (!DB.loaded || !S().templateId) return null;
    const t = tpl(), ty = T.type(t), list = mine(), td = today(), win = T.winStage(t);
    const out = { type: ty.id, noun: ty.noun, name: t.name };
    if (ty.id === 'route') {
      const dueVisit = list.flatMap(c => T.followups(t, c, td).filter(f => f.ruleId === 'cycle' && f.date <= U.addDays(td, 6)).map(f => ({ id: c.id, name: c.name, date: f.date, overdue: f.overdue })));
      out.visits = dueVisit.sort((a, b) => (a.date < b.date ? -1 : 1));
      out.deliveries = list.filter(c => c.fields && T._date.isYmd(c.fields.nextDelivery) && c.fields.nextDelivery >= td && c.fields.nextDelivery <= U.addDays(td, 2))
        .map(c => ({ id: c.id, name: c.name, date: c.fields.nextDelivery, items: c.fields.items || '' })).sort((a, b) => (a.date < b.date ? -1 : 1));
      out.unpaid = list.reduce((n, c) => n + (Number(c.fields && c.fields.unpaid) || 0), 0);
      out.unpaidN = list.filter(c => Number(c.fields && c.fields.unpaid) > 0).length;
    } else if (ty.id === 'b2b') {
      const open = list.filter(c => c.stage !== win && !Lost.of(c));
      const pct = c => parseInt((c.fields || {}).chance, 10) || 0, amt = c => Number((c.fields || {}).amount) || 0;
      out.pipeline = open.reduce((n, c) => n + amt(c), 0);
      out.weighted = Math.round(open.reduce((n, c) => n + amt(c) * pct(c) / 100, 0));
      out.closing = open.filter(c => T._date.isYmd((c.fields || {}).closeBy) && c.fields.closeBy <= U.addDays(td, 14))
        .map(c => ({ id: c.id, name: c.name, date: c.fields.closeBy, amount: amt(c), chance: pct(c) })).sort((a, b) => (a.date < b.date ? -1 : 1));
    } else {
      const dateFields = t.fields.filter(f => f.type === 'date').map(f => f.key);
      out.renewals = list.flatMap(c => dateFields.filter(k => T._date.isYmd((c.fields || {})[k]) && c.fields[k] >= td && c.fields[k] <= U.addDays(td, 45))
        .map(k => ({ id: c.id, name: c.name, date: c.fields[k], label: t.fields.find(f => f.key === k).label }))).sort((a, b) => (a.date < b.date ? -1 : 1));
      out.referrals = list.filter(c => c.fields && c.fields.referrer).length;
      out.wins = list.filter(c => c.stage === win).length;
    }
    return out;
  }

  return {
    _kit: { teamId, insertSamples, removeSamples, actText, visitsOf, hasPlanner, modal, closeModal, toast, act, tpl, mine, DB, S, today, md, esc, reviewSend, reasonOf, search, openCard, noteSheet, callNote, markCall, planVisit, stageHook, feat, rerender: () => render(), setView: v => { view = v; } },
    dayReport, stats, typeOf, openSend: g => sendSheet(g), startPick: () => { picking = true; pickQ = ''; }, noun: () => typeOf().noun,
    due, openCustomer: id => openCard(id), _checkReturn: () => checkReturn(),
    customer: id => S().customers.find(x => x.id === id) || null,
    /** 그날 이 고객을 만나고 기록했는지 */
    visited: visitedOn,
    askVisit, _justVisited: justVisited,
    templateName: () => (S().templateId ? tpl().name : ''),
    ready: () => (DB.loaded ? Promise.resolve() : DB.load()),
    /** 화면 붙이기. 처음 한 번 불러오고, 그다음부터는 그리기만 */
    mount(el, opts = {}) {
      if (box !== el) { box = el; box.addEventListener('click', onClick); box.addEventListener('input', onSearch); }
      if (!DB.loaded) {
        render();
        DB.load().then(async () => {
          if (opts.template && !S().templateId && T.has(opts.template)) await DB.setTemplate(opts.template, null);
          if (S().templateId) await seedDemo(S().templateId);
          render();
        });
      } else render();
    },
  };
})();
