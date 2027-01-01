/* =========================================
   세일즈플래너 — 매물 화면 (매물 중개 영업: 중고차 · 부동산 · 분양) · 2026-12-08
   · 고객 화면 '매물' 보기: 판매 중 · 오래된 매물 · 이번 달 판매 · 매물마다 '찾던 고객 N명'
   · 매물 카드: 사진(서버에 올리면 문자에 사진 링크) · 고치기 · 상태(판매 중 / 계약 중 / 판매 완료 → 산 분) · 찾던 고객에게 문자 한 번에
   · 고객 카드: '맞는 매물 N대' → 문자로 보내기
   · 홈: 새로 들어온 매물을 찾던 고객 · 오래된 매물
   계산은 js/shared/listing.js (시험 있음). 저장은 SalesStore (sp_listings)
   ========================================= */
const ListingUI = (() => {
  const K = () => Sales._kit;
  const T = () => Templates;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const cfg = () => { try { return T().listing(K().tpl()); } catch { return null; } };
  const on = () => typeof Sales !== 'undefined' && SalesStore.loaded && SalesStore.data.templateId && !!cfg();
  const all = () => (SalesStore.data.listings || []).filter(l => l.templateId === SalesStore.data.templateId);
  const custs = () => K().mine();
  const today = () => K().today();
  const md = d => K().md(d);
  const ios = () => /iPhone|iPad/.test(navigator.userAgent);
  const me = () => ((typeof Store !== 'undefined' && Store.profile && Store.profile().name) || '').trim();
  /** 받침에 맞는 조사: j('차', '이', '가') → '차가' · j('매물', '이', '가') → '매물이' */
  const j = (w, a, b) => { const ch = String(w).charCodeAt(String(w).length - 1); const has = ch >= 0xAC00 && ch <= 0xD7A3 && (ch - 0xAC00) % 28 > 0; return w + (has ? a : b); };
  const photos = l => (l && l.fields && Array.isArray(l.fields.__photos) ? l.fields.__photos : []);
  const thumb = l => { const p = photos(l)[0]; return p ? `<img class="sp-av li-thumb" src="${esc(p.u)}" alt="" loading="lazy">` : `<span class="sp-av">${esc((l.title || '?')[0])}</span>`; };
  // 부동산은 전세 · 월세도 있어 '판매'가 아니라 '거래' (2027-01-01 점검)
  const W = () => cfg().deal || '판매', who = () => (cfg().deal ? '계약한 분' : '산 분');
  const STATUS = { get open() { return W() + ' 중'; }, hold: '계약 중', get sold() { return W() + ' 완료'; } };

  /** 찾던 고객에게 보낼 문자 */
  function textFor(c, l) {
    const n = String(c.name).replace(/\s*님$/, '');
    const ph = photos(l).find(p => p.p && /^https:/.test(p.u));   // 서버에 올린 사진이면 링크도 같이
    return `${n}님, ${me() ? me() + '입니다. ' : ''}찾으시던 조건에 맞는 ${j(cfg().noun, '이', '가')} 들어왔어요.\n${Listing.line(l)}${ph ? '\n사진: ' + ph.u : ''}\n편하실 때 보러 오실래요?`;
  }
  const smsBtn = (c, l, label) => c.phone ? `<a class="sp-btn" data-li="sent" data-c="${esc(c.id)}" data-l="${esc(l.id)}" href="${esc(MsgDraft.smsHref(c.phone, textFor(c, l), ios()))}">${esc(label || '문자')}</a>` : '<small class="sp-muted">번호 없음</small>';

  // ---------- 고객 화면 '매물' 보기 ----------
  function view() {
    const c = cfg(), L = all(), td = today(), sm = Listing.summary(L, td, c.staleDays);
    const open = L.filter(l => l.status !== 'sold').sort((a, b) => (a.status === 'hold') - (b.status === 'hold') || String(b.inAt).localeCompare(String(a.inAt)));
    const sold = L.filter(l => l.status === 'sold').slice(0, 5);
    const stale = Listing.stale(L, td, c.staleDays);
    const row = l => {
      const n = Listing.buyersFor(l, custs(), K().tpl()).length, age = Listing.age(l, td);
      return `<button class="sp-row li-row" data-li="open" data-id="${esc(l.id)}">${thumb(l)}
        <span class="sp-rt"><b>${esc(l.title)}</b><small>${esc(Listing.line(l).split(' · ').slice(1).join(' · '))}</small>
        <small>${l.status === 'hold' ? '<em class="li-hold">계약 중</em> · ' : ''}들어온 지 ${age}일${age >= c.staleDays && l.status !== 'sold' ? ' <em class="li-old">오래됨</em>' : ''}</small></span>
        ${n ? `<span class="li-match">찾던 고객<b>${n}</b></span>` : '<span></span>'}</button>`;
    };
    return `<section class="sp-card li-sum">
        <div class="li-stats"><div><b>${sm.open}</b><small>${W()} 중</small></div><div><b>${sm.stale}</b><small>${c.staleDays}일 넘음</small></div><div><b>${sm.soldMonth}</b><small>이번 달 ${W()}</small></div></div>
        <button class="sp-btn sp-dark sp-wide" data-li="add">+ ${esc(c.noun)} 등록</button>
      </section>
      ${stale.length ? `<section class="sp-card li-warn"><b>${esc(c.noun)} ${stale.length}${esc(j(c.unit, '이', '가'))} ${c.staleDays}일 넘게 안 나갔어요</b><p class="sp-muted">${stale.slice(0, 3).map(l => `${esc(l.title)} ${Listing.age(l, td)}일`).join(' · ')} — 가격을 다시 보거나 찾던 고객에게 다시 알려 보세요</p></section>` : ''}
      <div class="sp-list">${open.length ? open.map(row).join('') : `<p class="sp-muted" style="text-align:center;padding:20px 0">아직 등록한 ${esc(j(c.noun, '이', '가'))} 없어요</p>`}</div>
      ${sold.length ? `<h3 class="li-h">최근 ${W()}</h3><div class="sp-list li-sold">${sold.map(l => `<button class="sp-row" data-li="open" data-id="${esc(l.id)}"><span class="sp-av">✓</span><span class="sp-rt"><b>${esc(l.title)}</b><small>${l.soldAt ? md(l.soldAt) + ' ' + W() : W() + ' 완료'}${l.buyerId && Sales.customer(l.buyerId) ? ' · ' + esc(Sales.customer(l.buyerId).name) + '님' : ''}</small></span><span></span></button>`).join('')}</div>` : ''}
      <p class="sp-note">고객 카드에 '찾는 조건'을 한 줄로 적어 두면 (예: ${esc(c.noun === '차' ? '그랜저 2,000만 원 5만 km 이하' : '성수동 전세 3억 투룸')}) 맞는 ${esc(j(c.noun, '이', '가'))} 들어올 때 바로 알려 드려요</p>`;
  }

  // ---------- 매물 등록 · 고치기 ----------
  function form(l) {
    const c = cfg(); l = l || { fields: {} };
    const val = k => k === 'price' ? (l.price ?? '') : k === 'model' ? (l.title ?? '') : ((l.fields || {})[k] ?? '');
    const sellers = custs().filter(x => !Listing.isBuyer(x));
    return `${c.fields.map(f => `<label class="sp-field"><span>${esc(f.label)}</span><input name="${f.key}" ${f.type === 'number' ? 'type="number" inputmode="numeric" min="0"' : ''} value="${esc(val(f.key))}"${f.hint ? ` placeholder="${esc(f.hint)}"` : ''} ${f.key === 'model' ? 'required maxlength="80"' : 'maxlength="60"'}></label>`).join('')}
      <label class="sp-field"><span>들어온 날</span><input name="_in" type="date" value="${esc(l.inAt || today())}"></label>
      ${sellers.length ? `<label class="sp-field"><span>내놓은 분 (선택)</span><select name="_seller"><option value="">없음</option>${sellers.map(x => `<option value="${esc(x.id)}" ${l.sellerId === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>` : ''}`;
  }
  function read(f, l) {
    const c = cfg(), fields = Object.assign({}, l && l.fields);
    let title = '', price = null;
    for (const x of c.fields) {
      const v = String(f[x.key].value || '').trim();
      if (x.key === 'model') title = v;
      else if (x.key === 'price') price = v === '' ? null : Math.max(0, Math.round(Number(v)));
      else if (v === '') delete fields[x.key];
      else fields[x.key] = x.type === 'number' ? Number(v) : v;
    }
    return { title, price, fields, inAt: f._in.value || today(), sellerId: f._seller ? f._seller.value || null : (l && l.sellerId) || null };
  }
  function add() {
    const c = cfg();
    const m = K().modal(`<h2>${esc(c.noun)} 등록</h2><p class="sp-muted">등록하면 이 ${esc(j(c.noun, '을', '를'))} 찾던 고객을 바로 보여 드려요</p>
      <form>${form()}<div class="sp-err" aria-live="polite"></div>
      <div class="sp-actions"><button type="button" class="sp-btn" data-sp="close">닫기</button><button class="sp-btn sp-dark">등록</button></div></form>`);
    m.querySelector('form').onsubmit = e => {
      e.preventDefault();
      const v = read(e.target); if (!v.title) return;
      const team = K().teamId && K().teamId();
      K().act(async () => {
        const l = await SalesStore.addListing(Object.assign({ templateId: SalesStore.data.templateId, status: 'open', companyId: team || null }, v));
        open(l.id, true);
      });
    };
  }

  // ---------- 매물 카드 ----------
  function open(id, fresh) {
    const c = cfg(), l = all().find(x => x.id === id); if (!l) return;
    const buyers = Listing.buyersFor(l, custs(), K().tpl());
    const seller = l.sellerId && Sales.customer(l.sellerId), buyer = l.buyerId && Sales.customer(l.buyerId);
    const age = Listing.age(l, today());
    const m = K().modal(`
      <div class="li-head"><small>${esc(STATUS[l.status] || '')} · 들어온 지 ${age}일${age >= c.staleDays && l.status !== 'sold' ? ' · <em class="li-old">오래됨</em>' : ''}</small><h2>${esc(l.title)}</h2><p class="sp-muted">${esc(Listing.line(l).split(' · ').slice(1).join(' · ') || '자세한 내용은 고치기에서')}</p></div>
      <div class="li-photos">${photos(l).map((p, i) => `<button type="button" class="li-ph" data-li="photo" data-id="${esc(l.id)}" data-i="${i}" aria-label="사진 ${i + 1} 크게 보기"><img src="${esc(p.u)}" alt=""></button>`).join('')}
        ${photos(l).length < (SalesStore.live() ? SalesStore.PHOTO_MAX : 3) ? `<label class="li-ph li-add" aria-label="사진 넣기">+ 사진<input type="file" accept="image/*" multiple hidden data-li-file="${esc(l.id)}"></label>` : ''}</div>
      ${fresh ? `<p class="li-fresh">등록했어요${buyers.length ? ` — 이 ${esc(j(c.noun, '을', '를'))} 찾던 고객이 <b>${buyers.length}명</b> 있어요` : ''}</p>` : ''}
      <div class="li-status" role="group" aria-label="상태">${Object.entries(STATUS).map(([k, v]) => `<button type="button" class="sp-chip ${l.status === k ? 'on' : ''}" data-li="status" data-id="${esc(l.id)}" data-v="${k}">${v}</button>`).join('')}</div>
      ${l.status === 'sold' ? `<p class="sp-muted">${l.soldAt ? md(l.soldAt) + ' ' + W() : ''}${buyer ? ` · <button class="sp-link" data-li="cust" data-id="${esc(buyer.id)}">${esc(buyer.name)}님</button>` : ''}</p>` : ''}
      ${seller ? `<p class="sp-muted">내놓은 분 · <button class="sp-link" data-li="cust" data-id="${esc(seller.id)}">${esc(seller.name)}님</button></p>` : ''}
      ${window.PackUI && l.status !== 'sold' ? PackUI.listingBtns(l) : ''}
      <section class="sp-sec"><h3>찾던 고객 <span class="sp-muted">${buyers.length}명</span></h3>
        ${l.status === 'sold' ? `<p class="sp-muted small">${W()} 완료된 ${esc(j(c.noun, '이에요', '예요'))}</p>` : buyers.length ? buyers.map(b => `<div class="li-buyer"><button class="sp-link" data-li="cust" data-id="${esc(b.id)}"><b>${esc(b.name)}</b></button><small>${esc((b.fields || {}).want || '')}</small>${smsBtn(b, l)}</div>`).join('')
          : `<p class="sp-muted small">지금은 조건이 맞는 고객이 없어요. 고객 카드에 '찾는 조건'을 적어 두면 여기에 떠요</p>`}
      </section>
      <details class="sp-edit"><summary>${esc(c.noun)} 고치기</summary><form>${form(l)}
        <div class="sp-actions"><button type="button" class="sp-btn" data-li="del" data-id="${esc(l.id)}">지우기</button><button class="sp-btn sp-dark">저장</button></div></form></details>
      <div class="sp-actions"><button type="button" class="sp-btn" data-sp="close">닫기</button></div>`);
    m.querySelector('details form').onsubmit = e => {
      e.preventDefault();
      const v = read(e.target, l); if (!v.title) return;
      const old = l.price;
      Object.assign(l, v);
      K().act(async () => { await SalesStore.updateListing(l); open(l.id); if (window.PackUI && old != null && l.price != null && l.price < old) setTimeout(() => PackUI.priceDropped(l, old), 50); });
    };
  }

  /** 상태 바꾸기 — 판매 완료면 산 분 고르기 */
  function setStatus(id, v) {
    const l = all().find(x => x.id === id); if (!l || l.status === v) return;
    if (v !== 'sold') { l.status = v; l.soldAt = null; return K().act(async () => { await SalesStore.updateListing(l); open(id); }); }
    const cands = Listing.buyersFor(l, custs(), K().tpl()).concat(custs().filter(c => Listing.isBuyer(c))).filter((c, i, a) => a.indexOf(c) === i);
    const m = K().modal(`<h2>${esc(l.title)} · ${W()} 완료</h2><p class="sp-muted">${who()}을 고르면 그분 단계가 '${esc(K().tpl().win || '계약')}'으로 가고, 일주일 · 한 달 · 6개월 · 1년 뒤 안부가 자동으로 잡혀요</p>
      <form><label class="sp-field"><span>${who()}</span><select name="b"><option value="">고르지 않음</option>${cands.map(c => `<option value="${esc(c.id)}">${esc(c.name)}${(c.fields || {}).want ? ' — ' + esc(String(c.fields.want).slice(0, 24)) : ''}</option>`).join('')}</select></label>
      <label class="sp-field"><span>${W()}일</span><input name="d" type="date" value="${esc(today())}"></label>
      <div class="sp-actions"><button type="button" class="sp-btn" data-sp="close">닫기</button><button class="sp-btn sp-dark">${W()} 완료</button></div></form>`);
    m.querySelector('form').onsubmit = e => {
      e.preventDefault();
      const f = e.target, bid = f.b.value || null;
      K().act(async () => {
        l.status = 'sold'; l.soldAt = f.d.value || today(); l.buyerId = bid;
        await SalesStore.updateListing(l);
        const b = bid && Sales.customer(bid), t = K().tpl();
        if (b && t.win && t.stages.indexOf(b.stage) < t.stages.indexOf(t.win)) {
          const r = Templates.moveStage(t, b, t.win, l.soldAt, 'auto'); Object.assign(b, r.customer);
          await SalesStore.addActivity(b, 'stage', { from: r.activity.from, to: r.activity.to }, 'auto', l.soldAt);
          await K().stageHook(t, b, t.win, l.soldAt);
          await SalesStore.updateCustomer(b);
        }
        if (b) await SalesStore.addActivity(b, 'memo', { text: `${l.title} 계약 (${Listing.line(l).split(' · ').slice(1).join(' · ')})` }, 'auto', l.soldAt);
        K().closeModal(); K().toast(b ? `${b.name}님 계약으로 기록했어요 · 일주일 뒤 안부부터 알려 드려요` : `${W()} 완료로 바꿨어요`);
        K().rerender();
      });
    };
  }

  // ---------- 고객 카드: 맞는 매물 ----------
  function cardSection(c) {
    if (!cfg()) return '';
    const n = cfg().noun;
    if (!Listing.isBuyer(c)) {
      const mineL = all().filter(l => l.sellerId === c.id);
      return `<section class="sp-sec"><h3>내놓은 ${esc(n)}</h3>${mineL.length ? mineL.map(l => `<button class="li-pick" data-li="open" data-id="${esc(l.id)}"><b>${esc(l.title)}</b><small>${esc(STATUS[l.status])} · ${esc(Listing.line(l).split(' · ').slice(1).join(' · '))}</small></button>`).join('') : `<p class="sp-muted small">${esc(j(n, '을', '를'))} 등록할 때 '내놓은 분'으로 이 고객을 고르면 여기에 이어져요</p>`}
        <button class="sp-btn sp-wide" data-li="add">+ ${esc(n)} 등록</button></section>`;
    }
    const want = (c.fields || {}).want;
    if (!want && !(c.fields || {}).budget) return `<section class="sp-sec"><h3>맞는 ${esc(n)}</h3><p class="sp-muted small">'정보 고치기'에서 찾는 조건을 한 줄로 적어 주세요. 맞는 ${esc(j(n, '이', '가'))} 들어오면 알려 드려요</p></section>`;
    const hits = Listing.forCustomer(c, all());
    return `<section class="sp-sec"><h3>맞는 ${esc(n)} <span class="sp-muted">${hits.length}${esc(cfg().unit)}</span></h3>
      ${want ? `<p class="sp-muted small">찾는 조건 · ${esc(want)}</p>` : ''}
      ${hits.length ? hits.slice(0, 5).map(l => `<div class="li-buyer"><button class="sp-link" data-li="open" data-id="${esc(l.id)}"><b>${esc(l.title)}</b></button><small>${esc(Listing.line(l).split(' · ').slice(1).join(' · '))}</small>${smsBtn(c, l, '보내기')}</div>`).join('')
        : `<p class="sp-muted small">지금은 맞는 ${esc(j(n, '이', '가'))} 없어요. 들어오면 홈에 알려 드려요</p>`}</section>`;
  }

  // ---------- 홈 카드 ----------
  function home() {
    if (!on()) return '';
    const c = cfg(), td = today(), L = all();
    const fresh = L.filter(l => l.status !== 'sold' && Listing.age(l, td) <= 7)
      .map(l => ({ l, b: Listing.buyersFor(l, custs(), K().tpl()).filter(b => !(SalesStore.data.activities || []).some(a => a.customerId === b.id && a.body && a.body.listingSent === l.id)) }))
      .filter(x => x.b.length).slice(0, 3);
    const stale = Listing.stale(L, td, c.staleDays);
    if (!fresh.length && !stale.length) return '';
    return `<section class="sp-card li-home"><h2>${esc(c.noun)} 짝 맞추기 <span class="sp-muted">자동</span></h2>
      ${fresh.map(x => `<button class="li-pick" data-li="open" data-id="${esc(x.l.id)}"><b>${esc(x.l.title)}</b><small>새로 들어옴 · 찾던 고객 <b>${x.b.length}명</b> (${esc(x.b.slice(0, 2).map(b => b.name).join(', '))}${x.b.length > 2 ? ' 외' : ''})</small></button>`).join('')}
      ${stale.length ? `<p class="li-warnline">${c.staleDays}일 넘은 ${esc(c.noun)} ${stale.length}${esc(c.unit)} — ${esc(stale.slice(0, 2).map(l => l.title).join(', '))}${stale.length > 2 ? ' 외' : ''} · 가격 다시 보기</p>` : ''}
    </section>`;
  }

  // ---------- 사진 ----------
  function viewPhoto(id, i) {
    const l = all().find(x => x.id === id), p = l && photos(l)[i]; if (!p) return;
    const m = K().modal(`<div class="li-big"><img src="${esc(p.u)}" alt="${esc(l.title)} 사진 ${i + 1}"></div>
      <div class="sp-actions"><button type="button" class="sp-btn" data-li="phdel" data-id="${esc(id)}" data-i="${i}">이 사진 지우기</button><button type="button" class="sp-btn sp-dark" data-li="open" data-id="${esc(id)}">돌아가기</button></div>`);
    m.querySelector('.sp-modal').classList.add('li-bigwrap');
  }
  async function addFiles(id, files) {
    const l = all().find(x => x.id === id); if (!l || !files || !files.length) return;
    K().toast('사진 올리는 중…');
    let n = 0;
    for (const f of [...files]) {
      try { await SalesStore.addPhoto(l, f); n++; } catch (e) { K().toast(e.message); break; }
    }
    if (n) { K().toast(`사진 ${n}장 넣었어요`); open(id); }
  }
  if (typeof document !== 'undefined') document.addEventListener('change', e => { const el = e.target.closest('[data-li-file]'); if (el) addFiles(el.dataset.liFile, el.files); });

  // ---------- 누르기 (홈 · 고객 화면 · 창 어디서든) ----------
  function click(e) {
    const el = e.target.closest('[data-li]'); if (!el || !on()) return;
    const k = el.dataset.li;
    if (k === 'sent') {   // 문자 앱으로 넘어감 — 기록만 남기고 링크는 그대로
      const c = Sales.customer(el.dataset.c), l = all().find(x => x.id === el.dataset.l);
      if (c && l) SalesStore.addActivity(c, 'memo', { text: `${l.title} 안내 문자`, listingSent: l.id, message: { channel: 'sms', ad: false, text: textFor(c, l) } }, 'user', today()).catch(() => { });
      return;
    }
    e.preventDefault();
    if (k === 'open') open(el.dataset.id);
    else if (k === 'add') add();
    else if (k === 'photo') viewPhoto(el.dataset.id, +el.dataset.i);
    else if (k === 'phdel') {
      const l = all().find(x => x.id === el.dataset.id); if (!l || !confirm('이 사진을 지울까요?')) return;
      K().act(async () => { await SalesStore.removePhoto(l, +el.dataset.i); open(l.id); });
    }
    else if (k === 'status') setStatus(el.dataset.id, el.dataset.v);
    else if (k === 'cust') { K().closeModal(); Sales.openCustomer(el.dataset.id); }
    else if (k === 'view') { K().setView('listing'); if (typeof App !== 'undefined' && App.go) App.go('customers'); }
    else if (k === 'del') {
      const l = all().find(x => x.id === el.dataset.id); if (!l || !confirm(`'${l.title}' 매물을 지울까요?`)) return;
      K().act(async () => { await SalesStore.removeListings([l.id]); K().closeModal(); K().rerender(); });
    }
  }
  if (typeof document !== 'undefined') document.addEventListener('click', click);

  return { on, view, home, cardSection, open, add };
})();
if (typeof window !== 'undefined') window.ListingUI = ListingUI;
