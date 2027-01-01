/* =========================================
   세일즈플래너 — 업종 서랍 화면 (2026-12-10)
   업종을 고르면 그 업종 도구만 보여요. 계산은 js/shared/packs.js (시험 있음)
   · 고객 카드: 보장 빈칸 표 · 청구 서류 안내 · 설명 체크표 · 서류 진행판 · 출석 · 시승 · 견적 한 장 ·
                관리 방문 주기 · 공정 진행 · 청약 날짜 · 견적 버전 · 월 성과 보고 · 오픈 체크표 · 샘플 · 디테일링 · 매대 사진 · 행사
   · 고객 화면 보기: 교체 시기 · 청약 달력 · 관리 방문 · 샘플
   · 홈: '내 업종 도구' 카드 한 장 (지금 챙길 것만)
   · 주문 창: 지난 주문 다시 넣기 · 매물 창: 가격 내림 알림 · 한 장 공유
   누르기는 data-pk="…" (어디서든), 사진 고르기는 data-pk-file
   ========================================= */
const PackUI = (() => {
  const P = () => window.Packs;
  const K = () => Sales._kit;
  const T = window.Templates;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const md = d => String(d || '').slice(5).replace('-', '.');
  const won = n => Number(n || 0).toLocaleString('ko-KR');
  const S = () => SalesStore.data;
  const today = () => U.today();
  const tpl = () => (SalesStore.template ? SalesStore.template() : T.get(S().templateId, S().industryName));   // 내가 고른 도구까지
  const on = k => !!(P() && typeof Sales !== 'undefined' && SalesStore.loaded && S().templateId && P().has(tpl(), k));
  const list = () => S().customers.filter(c => c.templateId === S().templateId);
  const acts = () => S().activities;
  const byId = id => S().customers.find(x => x.id === id);
  const F = c => c.fields || {};
  const me = () => ((typeof Store !== 'undefined' && Store.profile && Store.profile().name) || '').trim();
  const setF = (c, patch) => { c.fields = Object.assign({}, c.fields, patch); };
  const btn = (a, id, label, cls, extra) => `<button type="button" class="sp-btn ${cls || ''}" data-pk="${a}"${id ? ` data-id="${esc(id)}"` : ''}${extra || ''}>${label}</button>`;
  const link = (a, id, label, extra) => `<button type="button" class="sp-link" data-pk="${a}"${id ? ` data-id="${esc(id)}"` : ''}${extra || ''}>${label}</button>`;
  const sec = (title, sub, body) => `<section class="sp-sec pk-sec"><h3>${title}${sub ? ` <span class="sp-muted">${sub}</span>` : ''}</h3>${body}</section>`;
  /** 저장 → 카드 다시 열기 */
  const save = (c, mut, msg) => K().act(async () => { await mut(); await SalesStore.updateCustomer(c); K().closeModal(); K().openCard(c.id); if (msg) K().toast(typeof msg === 'function' ? msg() : msg); });
  /** mark: 정말 보냈을 때만 고객 카드에 남길 값(또는 할 일) — 글만 열어 보고 닫으면 안 남음 (2026-12-30) */
  const send = (items, texts, mark) => K().reviewSend(items.map(c => ({ c, reason: null, sent: typeof mark === 'function' ? mark : mark ? x => setF(x, mark) : null })), 'care', '', texts);
  function formSheet(title, html, onSave, hint) {
    const m = K().modal(`<h2>${title}</h2>${hint ? `<p class="sp-muted">${hint}</p>` : ''}<form>${html}<div class="sp-err" aria-live="polite"></div>
      <div class="sp-actions"><button type="button" class="sp-btn" data-sp="close">닫기</button><button class="sp-btn sp-dark">저장</button></div></form>`);
    const f = m.querySelector('form');
    f.onsubmit = e => { e.preventDefault(); const err = onSave(f); if (typeof err === 'string') m.querySelector('.sp-err').textContent = err; };
    const first = f.querySelector('input,select,textarea'); if (first) first.focus();
    return m;
  }
  const field = (label, html) => `<label class="sp-field"><span>${label}</span>${html}</label>`;
  const photoRow = (c, key, max) => {
    const ph = F(c)[key] || [];
    return `<div class="li-photos">${ph.map((p, i) => `<button type="button" class="li-ph" data-pk="ph-view" data-id="${esc(c.id)}" data-k="${key}" data-i="${i}"><img src="${esc(p.u)}" alt=""></button>`).join('')}
      <label class="li-ph li-add">+ 사진<input type="file" accept="image/*" hidden data-pk-file="${esc(c.id)}" data-k="${key}"></label></div>`;   // 4장이 차도 더 넣을 수 있게 (오래된 것부터 빠짐) — 2027-01-01
  };

  // ───────── 고객 카드 ─────────
  function cardSecs(c) {
    if (!P() || !S().templateId) return '';
    const t = tpl(), td = today(), out = [];
    const st = t.stages.indexOf(c.stage), wi = t.stages.indexOf(T.winStage(t));
    try {
      if (on('cover')) {
        const kinds = P().coverKinds(t), g = P().coverGrid(t, c), gaps = P().coverGaps(t, c);
        out.push(sec('가족 보장 빈칸 표', '칸을 눌러 가입 · 빈칸 바꾸기', `
          <div class="pk-grid" style="--n:${kinds.length}"><span></span>${kinds.map(k => `<b>${esc(k)}</b>`).join('')}
          ${Object.entries(g).map(([who, row]) => `<span class="pk-who">${esc(who)}</span>${kinds.map(k => `<button type="button" class="pk-cell ${row[k] ? 'on' : ['실손', '암'].includes(k) ? 'gap' : ''}" data-pk="cover" data-id="${esc(c.id)}" data-who="${esc(who)}" data-k="${esc(k)}" aria-label="${esc(who)} ${esc(k)} ${row[k] ? '가입' : '빈칸'}">${row[k] ? '✓' : ''}</button>`).join('')}`).join('')}</div>
          ${gaps.length ? `<p class="sp-tipline">빈칸 · ${gaps.map(x => `${esc(x.who.split(' · ')[0])} ${esc(x.core.join('·'))}`).join(' / ')}</p>
            <div class="sp-actions">${c.phone ? btn('cover-msg', c.id, '빈칸 안내 글') : ''}${btn('cover-plan', c.id, '보장 점검 상담 잡기', 'sp-dark')}</div>` : '<p class="sp-muted small">실손 · 암 빈칸이 없어요</p>'}
          <p class="sp-muted small">가족은 아래 '가족 · 관계'에서 더해요. 금액 · 보장 한도는 적지 않아요 (증권으로 확인)</p>`));
      }
      if (on('claimmsg') && st >= wi) out.push(sec('청구 서류 안내 보내기', '고객이 "병원 다녀왔어요" 할 때', `
        <div class="sp-chips">${Object.keys(P().CLAIM_DOCS).map(k => `<button type="button" class="sp-chip" data-pk="claim" data-id="${esc(c.id)}" data-k="${k}">${k}</button>`).join('')}</div>
        <p class="sp-muted small">누르면 그 경우에 필요한 서류 목록을 글로 만들어 문자 · 카톡으로 보내요</p>`));
      if (on('explain') && st >= Math.max(0, wi - 1)) {
        const e = P().explainState(c, t);
        out.push(sec('상담 설명 체크표', `${e.done}/${e.total}`, `${e.items.map(x => `<label class="sp-chk"><input type="checkbox" data-pk="exp" data-id="${esc(c.id)}" data-i="${x.i}" ${x.date ? 'checked' : ''}><span>${esc(x.label)}${x.date ? ` <small>${md(x.date)}</small>` : ''}</span></label>`).join('')}
          ${e.done < e.total ? `<p class="sp-tipline">${esc(t.stages.includes(T.st(t, '청약')) ? T.st(t, '청약') : T.st(t, '계약'))} 전에 다 설명했는지 확인하고 날짜를 남겨 둬요. 나중에 "그런 말 못 들었다"는 다툼에 근거가 돼요</p>` : ''}`));
      }
      if (on('docs')) {
        const d = P().docState(t, c);
        out.push(sec('서류 진행판', `${d.done}/${d.items.length}`, `${d.items.map(x => `<label class="sp-chk"><input type="checkbox" data-pk="doc" data-id="${esc(c.id)}" data-k="${esc(x.label)}" ${x.date ? 'checked' : ''}><span>${esc(x.label)}${x.date ? ` <small>${md(x.date)} 받음</small>` : ''}</span></label>`).join('')}
          ${d.missing.length && c.phone ? `<div class="sp-actions">${btn('doc-msg', c.id, `빠진 서류 ${d.missing.length}개 요청 글`)}</div>` : d.missing.length ? '' : '<p class="sp-tipline">서류가 다 모였어요</p>'}`));
      }
      if (on('attend')) {
        const a = P().attendStats(c, acts(), td);
        out.push(sec('출석 · 이탈 신호', a.n ? `${a.n}번 왔어요` : '', `
          ${a.n ? `<p class="${a.risk ? 'sp-alert' : 'sp-muted small'}">${a.risk ? `<b>이탈 위험</b> · ` : ''}마지막 ${md(a.last)} (${a.days}일 전)${a.avgGap ? ` · 보통 ${a.avgGap}일마다 왔어요` : ''}</p>` : '<p class="sp-muted small">올 때마다 \'오늘 왔어요\'를 눌러 두면, 평소보다 오래 안 오는 분을 먼저 알려 드려요</p>'}
          <div class="sp-actions">${btn('att', c.id, '오늘 왔어요', 'sp-dark')}${a.risk && c.phone ? btn('att-msg', c.id, '안부 글') : ''}</div>`));
      }
      if (on('testdrive') && st < wi) {
        const d = F(c).__testDrive;
        out.push(sec('시승', d ? `${md(d.date)} ${esc(d.time)}` : '', d
          ? `<p class="sp-muted small">${esc([d.model, d.place].filter(Boolean).join(' · '))} · 다음 날 "타 보신 느낌" 연락이 자동으로 잡혀 있어요</p><div class="sp-actions">${c.phone ? btn('td-msg', c.id, '예약 안내 다시 보내기') : ''}${btn('td', c.id, '다시 잡기')}</div>`
          : `<p class="sp-muted small">시승을 잡으면 일정 · 고객 안내 글 · 다음 날 연락까지 한 번에 만들어요</p>${btn('td', c.id, '시승 잡기', 'sp-dark sp-wide')}`));
      }
      if (on('swap') && st >= wi) {
        const r = P().swapRadar(t, [c], td, 400)[0], f = F(c), SW = P().swapCopy(t);
        out.push(sec(SW.title, '', `<p class="sp-muted small">${esc(SW.bought.replace(/ \(.*\)$/, ''))} ${P().boughtAt(t, c, td) ? P().boughtAt(t, c, td).replace(/-/g, '.') : '모름'}${f.payment ? ' · ' + esc(f.payment) : ''}${f.__loanMonths ? ' ' + f.__loanMonths + '개월' : ''}</p>
          ${r ? `<p class="sp-tipline">${md(r.date)} · ${esc(r.why)}</p>` : ''}
          <div class="sp-actions">${link('swap-set', c.id, `${esc(SW.bought.replace(/ \(.*\)$/, ''))} · 할부 고치기`)}${r && c.phone ? btn('swap-msg', c.id, '안부 + 교체 안내 글') : ''}</div>`));
      }
      if (on('quote') && st < wi) {
        const q = F(c).__quoteOpts || [];
        out.push(sec('견적 한 장', q.length ? `${q.length}개 조건` : '', `${q.map(o => `<div class="sp-todo"><b>${esc(o.name)}</b><span>${o.price ? won(o.price) + '만 원' : ''}${o.monthly ? ' · 월 ' + won(o.monthly) + '원' : ''}${o.note ? ' · ' + esc(o.note) : ''}</span></div>`).join('')}
          <div class="sp-actions">${btn('q-edit', c.id, q.length ? '고치기' : '견적 조건 넣기')}${q.length && c.phone ? btn('q-msg', c.id, '한 장으로 보내기', 'sp-dark') : ''}</div>`));
      }
      if (on('carecycle') && st >= wi) {
        const n = P().careNext(c), f = F(c);
        out.push(sec('관리 방문', f.__careCycle ? `${f.__careCycle}개월마다` : '', `
          <div class="sp-chips">${P().CARE_CYCLE.map(m => `<button type="button" class="sp-chip ${Number(f.__careCycle) === m ? 'on' : ''}" data-pk="cc-set" data-id="${esc(c.id)}" data-v="${m}">${m}개월</button>`).join('')}</div>
          ${n && P()._d.diff(td, n) >= P().CARE_LATE ? `<p class="sp-alert"><b>관리가 ${P()._d.diff(td, n)}일 늦었어요</b>${P()._d.diff(td, n) >= P().CARE_RISK ? ' · 해지 위험' : ''} · 예정 ${md(n)}. 관리가 늦어지면 해지 사유가 돼요</p>${c.phone ? `<div class="sp-actions">${btn('cc-late-msg', c.id, '늦어서 죄송 · 날짜 잡는 글', 'sp-gold')}</div>` : ''}`
          : n ? `<p class="${n <= td ? 'sp-alert' : 'sp-muted small'}">다음 관리 ${md(n)}${n <= td ? ' · 지금 들를 때예요' : ''}${f.__careLast ? ` · 지난 관리 ${md(f.__careLast)}` : ''}</p>` : `<p class="sp-muted small">${t.base === 'door' || t.id === 'door' ? '화장품을 다 쓸 때쯤(리필) 주기를 고르면 들를 날을 알려 드려요. 리필 날이 새 제품 이야기를 꺼내기 가장 좋은 날이에요' : '필터 교체 · 점검 주기를 고르면 들를 날을 알려 드려요. 관리 방문 날이 재계약 · 추가 상품 이야기를 꺼내기 가장 좋은 날이에요'}</p>`}
          ${f.__careCycle ? btn('cc-done', c.id, '관리 다녀옴', 'sp-dark') : ''}`));
      }
      if (on('callnote')) {
        const notes = acts().filter(a => a.customerId === c.id && a.body && a.body.callNote).slice(0, 3);
        out.push(sec('통화 녹음 정리', notes.length ? `${notes.length}건` : '', `${notes.map(a => `<details class="pk-call"><summary><b>${md(a.date)}</b> ${a.body.minutes ? `<small>${a.body.minutes}분</small> ` : ''}<span class="pk-short">${esc(String(a.body.callNote.summary || a.body.text || '').slice(0, 40))}${String(a.body.callNote.summary || '').length > 40 ? '…' : ''}</span></summary>
            ${a.body.callNote.summary ? `<p>${esc(a.body.callNote.summary)}</p>` : ''}
            ${(a.body.callNote.said || []).length ? `<p class="sp-memlabel">고객이 한 말</p><ul class="sp-mem">${a.body.callNote.said.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
            ${(a.body.callNote.promised || []).length ? `<p class="sp-memlabel">내가 약속한 것</p><ul class="sp-mem">${a.body.callNote.promised.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}</details>`).join('')
          || '<p class="sp-muted small">휴대폰이 자동 녹음한 통화 파일을 올리면 요점 · 고객이 한 말 · 내가 약속한 것 · 다음 연락을 정리해 여기에 남겨요. 녹음 파일은 정리 뒤 바로 버려요</p>'}
          ${btn('call-up', c.id, '통화 녹음 올리기', 'sp-dark sp-wide')}`));
      }
      if (on('refask') && st >= wi) {
        const m = P().refMoment(t, c, acts(), td), f = F(c);
        const asked = P()._d.isYmd(f.__refAskAt) && P()._d.diff(td, f.__refAskAt) < P().REF_QUIET;
        out.push(sec('소개 부탁', asked ? `${md(f.__refAskAt)}에 부탁함` : '', m
          ? `<p class="sp-tipline"><b>지금이 소개 부탁하기 좋은 때예요</b> · ${esc(m.why)}</p><div class="sp-actions">${c.phone ? btn('ref-msg', c.id, '소개 부탁 글', 'sp-gold') : ''}${btn('ref-done', c.id, '말로 부탁했어요')}</div>`
          : asked ? `<p class="sp-muted small">부탁한 지 ${P()._d.diff(td, f.__refAskAt)}일 · ${P().REF_QUIET - P()._d.diff(td, f.__refAskAt)}일 뒤부터 다시 알려 드려요</p>`
          : `<p class="sp-muted small">청구를 도와드린 뒤 · 좋은 반응 직후 · 계약 한 달쯤 · 계약 1주년처럼 고객이 고마움을 느낄 때 알려 드려요</p>${btn('ref-done', c.id, '이미 부탁했어요')}`));
      }
      if (on('quiet')) {
        const g = P().orderGap(acts(), c, td);
        if (g) out.push(sec('주문 주기', `평소 ${g.usual}일마다`, g.quiet
          ? `<p class="sp-alert"><b>${g.since}일째 주문이 없어요</b> · 평소보다 ${g.over}일 길어요. 경쟁사로 옮기기 전에 먼저 연락해 보세요</p>${c.phone ? `<div class="sp-actions">${btn('quiet-msg', c.id, '안부 글', 'sp-gold')}</div>` : ''}`
          : `<p class="sp-muted small">마지막 주문 ${md(g.last)} (${g.since}일 전) · 주문 ${g.n}번</p>`));
      }
      if (on('progress') && st >= t.stages.indexOf(T.st(t, '계약'))) {
        const p = P().progressState(c);
        out.push(sec('공정 진행', `${p.pct}%`, `<ol class="sp-ship">${p.steps.map(s => `<li class="${s.date ? 'done' : p.now && p.now.i === s.i ? 'now' : 'later'}"><button type="button" data-pk="pg" data-id="${esc(c.id)}" data-i="${s.i}"><b>${esc(s.label)}</b><small>${s.date ? md(s.date) : p.now && p.now.i === s.i ? '진행 중 · 끝나면 누르기' : ''}</small></button></li>`).join('')}</ol>
          <p class="sp-memlabel">현장 사진 <span class="sp-muted">최근 4장</span></p>${photoRow(c, '__sitePh', 4)}
          ${c.phone ? `<div class="sp-actions">${btn('pg-msg', c.id, '고객에게 진행 상황 보내기', 'sp-gold sp-wide')}</div>` : ''}`));
      }
      if (on('presale')) {
        const p = F(c).__presale || {};
        out.push(sec('청약 · 계약 날짜', '', `${P().PRESALE.map(([k, l]) => `<div class="sp-todo"><b>${p[k] ? md(p[k]) : '—'}</b><span>${l}</span></div>`).join('')}${link('ps-set', c.id, '날짜 넣기 · 고치기')}`));
      }
      if (on('adreport') && st >= wi) {
        const r = P().reportDue(c, td);
        out.push(sec('월 성과 보고', `매달 ${Number(F(c).__reportDay) || 1}일`, `<p class="${r.late ? 'sp-alert' : 'sp-muted small'}">${r.sent ? `이번 달 보고 보냄 · 다음 ${md(r.date)}` : r.late ? `<b>이번 달 보고가 밀렸어요</b> (${md(r.date)})` : `다음 보고 ${md(r.date)}`}</p>
          <div class="sp-actions">${link('ar-day', c.id, '보고일 바꾸기')}${btn('ar-write', c.id, '숫자 넣고 보고 글 만들기', 'sp-dark')}</div>`));
      }
      if (on('opencheck') && F(c).openAt) {
        const o = P().openState(c, td);
        out.push(sec('오픈 준비', `D${o.dLeft >= 0 ? '-' + o.dLeft : '+' + (-o.dLeft)} · ${o.done}/${o.steps.length}`, `${o.late.length ? `<p class="sp-alert"><b>늦은 일 ${o.late.length}개</b> · ${o.late.map(s => esc(s.label)).join(', ')}</p>` : ''}
          ${o.steps.map(s => `<label class="sp-chk ${s.state}"><input type="checkbox" data-pk="op" data-id="${esc(c.id)}" data-i="${s.i}" ${s.date ? 'checked' : ''}><span>${esc(s.label)} <small>${s.date ? md(s.date) + ' 끝' : md(s.due) + '까지' + (s.state === 'late' ? ' · 늦음' : s.state === 'soon' ? ' · 곧' : '')}</small></span></label>`).join('')}`));
      }
      // 오픈하는 날이 없으면 여기서 바로 넣기 (2027-01-01 점검: 다른 업종에서 켜면 칸이 아예 안 보였음)
      if (on('opencheck') && !F(c).openAt && st >= Math.max(0, wi - 1)) out.push(sec('오픈 준비', '', `<p class="sp-muted small">오픈하는 날을 넣으면 두 달 전부터 할 일을 거꾸로 잡아 드려요</p>${btn('op-set', c.id, '오픈하는 날 넣기', 'sp-dark')}`));
      if (on('samples')) {
        const log = P().sampleLog(acts(), c).slice(0, 4);
        out.push(sec('샘플 전달', '', `${log.length ? log.map(a => `<div class="sp-todo"><b>${md(a.date)}</b><span>${esc(a.body.sample.item)} ${a.body.sample.qty}개${a.body.sample.to ? ' · ' + esc(a.body.sample.to) : ''}</span></div>`).join('') : '<p class="sp-muted small">어떤 샘플을 몇 개, 누구에게 줬는지 남겨요. 내 남은 샘플 수도 같이 줄어요</p>'}
          ${btn('smp-give', c.id, '샘플 줌', 'sp-dark')}`));
      }
      if (on('detail')) {
        const d = P().detailLog(acts(), c).slice(0, 3);
        out.push(sec('디테일링 기록', '지난번 무엇을 설명했나', `${d.length ? d.map(a => `<div class="sp-todo"><b>${md(a.date)}</b><span>${esc(a.body.detail.product)}${a.body.detail.point ? ' — ' + esc(a.body.detail.point) : ''} <small>(${{ good: '반응 좋음', hold: '고민', no: '관심 없음' }[a.body.detail.reaction] || ''})</small></span></div>`).join('') : '<p class="sp-muted small">방문 때 설명한 제품 · 핵심 · 반응을 남기면, 다음 방문 전에 "지난번 이것 설명함"으로 보여요</p>'}
          ${btn('det', c.id, '설명한 것 기록', 'sp-dark')}`));
      }
      if (on('shelf')) out.push(sec('매대 · 진열 사진', '방문마다 찍어 두고 비교', `${photoRow(c, '__shelfPh', 4)}<p class="sp-muted small">가장 왼쪽이 오래된 사진이에요. 4장이 차면 오래된 것부터 빠져요</p>`));
      if (on('promo')) {
        const p = F(c).__promo;
        out.push(sec('행사', p ? esc(p.name) : '', p ? `<p class="${P()._d.diff(p.until, td) <= 3 ? 'sp-alert' : 'sp-muted small'}">${md(p.until)}까지 · ${Math.max(0, P()._d.diff(p.until, td))}일 남음</p><div class="sp-actions">${link('pr-set', c.id, '고치기')}${link('pr-clear', c.id, '행사 끝')}</div>`
          : `<p class="sp-muted small">1+1 · 판촉물 · 냉장고 지원 같은 행사를 넣어 두면 끝나기 3일 전에 알려 드려요</p>${btn('pr-set', c.id, '행사 넣기')}`));
      }
    } catch (e) { console.error(e); out.push(`<p class="sp-muted">업종 도구를 그리지 못했어요: ${esc(e.message)}</p>`); }
    return out.length ? `<div class="pk-drawer"><p class="pk-label">${esc(T.get(S().templateId).name)} 전용</p>${out.join('')}</div>` : '';
  }

  // ───────── 고객 화면 보기 ─────────
  function views() {
    const v = [];
    if (on('swap')) v.push(['pk-swap', '교체 시기']);
    if (on('presale')) v.push(['pk-presale', '청약 달력']);
    if (on('carecycle')) v.push(['pk-care', '관리 방문']);
    if (on('refask')) v.push(['pk-ref', '소개 부탁']);
    if (on('quiet')) v.push(['pk-quiet', '주문 뜸한 곳']);
    if (on('attend')) v.push(['pk-attend', '출석']);
    if (on('samples')) v.push(['pk-samples', '샘플']);
    return v;
  }
  function view(name) {
    const t = tpl(), td = today();
    const row = (c, b, s, right) => `<div class="sp-stoprow"><span class="sp-rt"><button class="sp-namebtn" data-pk="open" data-id="${esc(c.id)}"><b>${esc(c.name)}</b></button><small>${b}${s ? ' · ' + s : ''}</small></span>${right || ''}</div>`;
    if (name === 'pk-swap') {
      const r = P().swapRadar(t, list(), td, 90), SW = P().swapCopy(t), todo = r.filter(x => x.c.phone && !P().swapAsked(x.c, td)).length;
      return `<section class="sp-card"><h2>${esc(SW.list)} <span class="sp-muted">${r.length}명 · 앞으로 3개월</span></h2>
        ${r.length ? r.map(x => { const a = P().swapAsked(x.c, td); return row(x.c, md(x.date), esc(x.why) + (a ? ` · ${md(a)} 보냄` : ''), x.c.phone ? btn('swap-msg', x.c.id, a ? '다시 보내기' : '안내 글') : ''); }).join('') : `<p class="sp-muted">아직 없어요. ${esc(SW.empty)}</p>`}
        ${todo > 1 ? btn('swap-all', '', `${todo}명에게 한 번에`, 'sp-gold sp-wide') : ''}
        <p class="sp-note">${esc(SW.note)} 이 목록은 매일 저절로 바뀌어요.</p></section>`;
    }
    if (name === 'pk-presale') {
      const r = P().presaleDates(list(), td, 90);
      return `<section class="sp-card"><h2>청약 달력 <span class="sp-muted">앞으로 3개월</span></h2>
        ${r.length ? r.map(x => row(x.c, `${md(x.date)} ${esc(x.label)}`, ['<b class="late">오늘</b>', '<b class="late">내일</b>'][P()._d.diff(x.date, td)] || (x.date < td ? '지남' : ''), x.c.phone && x.date >= td ? btn('ps-msg', x.c.id, '안내 글', '', ` data-k="${x.key}"`) : '')).join('') : '<p class="sp-muted">고객 카드의 \'청약 · 계약 날짜\'에 청약일 · 발표 · 계약일을 넣으면 여기에 모여요</p>'}</section>`;
    }
    if (name === 'pk-care') {
      const r = P().careDue(list(), td, 30);
      return `<section class="sp-card"><h2>관리 방문 <span class="sp-muted">30일 안 ${r.length}명</span></h2>
        ${r.length ? r.map(x => { const late = P()._d.diff(td, x.date); return row(x.c, md(x.date), late >= P().CARE_LATE ? `<b class="late">${late}일 늦음${late >= P().CARE_RISK ? ' · 해지 위험' : ''}</b>` : x.date <= td ? '<b class="late">지금</b>' : '', btn('cc-done', x.c.id, '다녀옴')); }).join('') : '<p class="sp-muted">계약한 고객 카드에서 관리 주기(1 · 2 · 3 · 4 · 6 · 12개월)를 고르면 들를 날이 모여요</p>'}</section>`;
    }
    if (name === 'pk-ref') {
      const r = P().refDue(t, list(), acts(), td);
      return `<section class="sp-card"><h2>소개 부탁하기 좋은 때 <span class="sp-muted">${r.length}명</span></h2>
        ${r.length ? r.map(x => row(x.c, esc(x.m.why), '', x.c.phone ? btn('ref-msg', x.c.id, '부탁 글') : btn('ref-done', x.c.id, '부탁함'))).join('') : '<p class="sp-muted">지금은 없어요. 청구를 도와드린 뒤 · \'좋았어요\' 기록 직후 · 계약 한 달쯤 · 계약 1주년에 여기에 모여요</p>'}
        <p class="sp-note">한 번 부탁한 고객은 ${P().REF_QUIET}일 동안 다시 나오지 않아요.</p></section>`;
    }
    if (name === 'pk-quiet') {
      const r = P().quietList(list(), acts(), td);
      return `<section class="sp-card"><h2>주문이 뜸한 곳 <span class="sp-muted">${r.length}곳</span></h2>
        ${r.length ? r.map(x => row(x.c, `평소 ${x.g.usual}일마다`, `<b class="late">${x.g.since}일째 조용</b>`, x.c.phone ? btn('quiet-msg', x.c.id, '안부 글') : '')).join('') : '<p class="sp-muted">지금은 없어요. 주문이 3번 이상 쌓인 곳부터, 평소 간격보다 오래 주문이 없으면 여기에 모여요</p>'}</section>`;
    }
    if (name === 'pk-attend') {
      const all = list().map(c => ({ c, s: P().attendStats(c, acts(), td) })).filter(x => x.s.n).sort((a, b) => b.s.days - a.s.days);
      return `<section class="sp-card"><h2>출석 <span class="sp-muted">오래 안 온 순서</span></h2>
        ${all.length ? all.map(x => row(x.c, `마지막 ${md(x.s.last)} · ${x.s.days}일 전`, x.s.risk ? '<b class="late">이탈 위험</b>' : x.s.level === 'watch' ? '살펴볼 때' : '', btn('att', x.c.id, '왔어요'))).join('') : '<p class="sp-muted">고객 카드에서 \'오늘 왔어요\'를 누르면 출석이 쌓여요</p>'}</section>`;
    }
    if (name === 'pk-samples') {
      const stock = P().sampleStock(stockOf(), acts()), log = P().sampleLog(acts().filter(a => list().some(c => c.id === a.customerId))).slice(0, 12);
      return `<section class="sp-card"><h2>내 샘플 <span class="sp-muted">받은 수 − 준 수</span></h2>
          ${stock.length ? stock.map(s => s.known ? `<div class="sp-todo ${s.left <= 2 ? 'late' : ''}"><b>${s.left}개</b><span>${esc(s.item)} <small>받음 ${s.got} · 줌 ${s.given}</small>${s.left <= 2 ? ' · 거의 없음' : ''}</span></div>` : `<div class="sp-todo"><b>?</b><span>${esc(s.item)} <small>준 것 ${s.given}개 · 받은 수를 넣으면 남은 수가 보여요</small></span></div>`).join('') : '<p class="sp-muted small">회사에서 받은 샘플을 넣어 두세요</p>'}
          ${btn('smp-stock', '', '받은 샘플 넣기')}</section>
        <section class="sp-card"><h2>최근 전달</h2>${log.length ? log.map(a => { const c = byId(a.customerId); return c ? row(c, md(a.date), `${esc(a.body.sample.item)} ${a.body.sample.qty}개`) : ''; }).join('') : '<p class="sp-muted small">아직 없어요</p>'}
          <p class="sp-note">누구에게 언제 몇 개 줬는지 남는 기록이에요. 회사 규정 · 법을 대신 지켜 주지는 않아요.</p></section>`;
    }
    return '';
  }
  const stockKey = () => 'sp_samples_' + (SalesStore.me ? SalesStore.me() : 'me');
  const stockOf = () => { try { return JSON.parse(localStorage.getItem(stockKey()) || '[]'); } catch { return []; } };

  // ───────── '오늘 연락할 사람'에 끼워 넣을 이유 (2026-12-11) ─────────
  // 켠 도구만: 관리 방문 늦음(1~2순위) · 주문 뜸함(3순위, 식는 중과 같은 급) · 소개 부탁 때(5순위, 날짜 다가옴과 같은 급)
  function pickReason() {
    if (!P() || typeof Sales === 'undefined' || !SalesStore.loaded || !S().templateId) return null;
    const t = tpl(), td = today(), A = acts(), cc = on('carecycle'), rq = on('quiet'), rf = on('refask');
    if (!cc && !rq && !rf) return null;
    return c => {
      if (cc) { const n = P().careNext(c), late = n ? P()._d.diff(td, n) : -1; if (late >= P().CARE_LATE) return { rank: late >= P().CARE_RISK ? 1 : 2, why: `관리 방문 ${late}일 늦음${late >= P().CARE_RISK ? ' · 해지 위험' : ''}`, kind: 'carelate' }; }
      if (rq) { const g = P().orderGap(A, c, td); if (g && g.quiet) return { rank: 3, why: `평소 ${g.usual}일마다 주문 · ${g.since}일째 조용`, kind: 'quiet' }; }
      if (rf) { const m = P().refMoment(t, c, A, td); if (m) return { rank: 5, why: `소개 부탁하기 좋은 때 · ${m.why}`, kind: 'refask' }; }
      return null;
    };
  }

  // ───────── 홈 '내 업종 도구' ─────────
  function home() {
    if (!P() || typeof Sales === 'undefined' || !SalesStore.loaded || !S().templateId) return '';
    const t = tpl(), td = today(), L = list(), rows = [];
    const r = (v, label, a, extra) => rows.push(`<button class="sp-due" data-pk="${a}"${extra || ''}><b>${v}</b><span>${label}</span></button>`);
    try {
      if (on('swap')) { const n = P().swapRadar(t, L, td, 60).filter(x => !P().swapAsked(x.c, td)).length; if (n) r(`${n}명`, esc(P().swapCopy(t).home), 'go', ' data-v="pk-swap"'); }
      if (on('cover')) { const n = L.filter(c => t.stages.indexOf(c.stage) >= t.stages.indexOf(T.winStage(t)) && P().coverGaps(t, c).length).length; if (n) r(`${n}명`, '가족 보장에 실손 · 암 빈칸이 있는 계약 고객', 'go', ' data-v="temp"'); }
      if (on('docs')) { const n = L.filter(c => { const d = P().docState(t, c); return d.done > 0 && d.missing.length; }).length; if (n) r(`${n}명`, '서류가 덜 모인 고객', 'go', ' data-v="temp"'); }
      if (on('attend')) { const x = P().attendRisk(L, acts(), td); if (x.length) r(`${x.length}명`, `평소보다 오래 안 온 분 · ${esc(x.slice(0, 2).map(y => y.c.name).join(', '))}`, 'go', ' data-v="pk-attend"'); }
      if (on('testdrive')) { const x = L.filter(c => F(c).__testDrive && F(c).__testDrive.date >= td && P()._d.diff(F(c).__testDrive.date, td) <= 2); if (x.length) r(`${x.length}건`, `시승 예정 · ${esc(x.map(c => `${c.name} ${md(F(c).__testDrive.date)}`).join(', '))}`, 'open', ` data-id="${esc(x[0].id)}"`); }
      if (on('carecycle')) {
        const late = P().careLate(L, td), n = P().careDue(L, td, 7).filter(x => P()._d.diff(td, x.date) < P().CARE_LATE).length;
        if (late.length) r(`${late.length}명`, `<em class="pk-warn">관리 방문이 늦었어요</em> · ${esc(late.slice(0, 2).map(x => `${x.c.name} ${x.late}일`).join(', '))} · 늦으면 해지로 이어져요`, 'go', ' data-v="pk-care"');
        if (n) r(`${n}명`, '관리 방문할 때 (7일 안)', 'go', ' data-v="pk-care"');
      }
      if (on('refask')) { const x = P().refDue(t, L, acts(), td); if (x.length) r(`${x.length}명`, `소개 부탁하기 좋은 때 · ${esc(x.slice(0, 2).map(y => `${y.c.name} (${y.m.why})`).join(', '))}`, 'go', ' data-v="pk-ref"'); }
      if (on('quiet')) { const x = P().quietList(L, acts(), td); if (x.length) r(`${x.length}곳`, `주문이 뜸한 거래처 · ${esc(x.slice(0, 2).map(y => `${y.c.name} ${y.g.since}일째`).join(', '))}`, 'go', ' data-v="pk-quiet"'); }
      if (on('presale')) { const x = P().presaleDates(L, td, 7); if (x.length) r(md(x[0].date), `${esc(x[0].c.name)} ${esc(x[0].label)}${x.length > 1 ? ` 외 ${x.length - 1}건` : ''}`, 'go', ' data-v="pk-presale"'); }
      if (on('adreport')) { const x = L.filter(c => { const q = P().reportDue(c, td); return t.stages.indexOf(c.stage) >= t.stages.indexOf(T.winStage(t)) && (q.late || q.soon); }); if (x.length) r(`${x.length}곳`, `월 성과 보고 보낼 때 · ${esc(x.slice(0, 2).map(c => c.name).join(', '))}`, 'open', ` data-id="${esc(x[0].id)}"`); }
      if (on('opencheck')) { const x = L.filter(c => F(c).openAt && P().openState(c, td).late.length); if (x.length) r(`${x.length}곳`, `오픈 준비가 늦은 곳 · ${esc(x[0].name)}`, 'open', ` data-id="${esc(x[0].id)}"`); }
      if (on('promo')) { const x = P().promoAlerts(L, td, 3); if (x.length) r(`${x.length}곳`, `행사 끝나기 3일 전 · ${esc(x.map(y => y.c.name).join(', '))}`, 'open', ` data-id="${esc(x[0].c.id)}"`); }
      if (on('samples')) { const low = P().sampleStock(stockOf(), acts()).filter(s => s.known && s.left <= 2); if (low.length) r(`${low.length}종`, `샘플이 거의 없어요 · ${esc(low.map(s => s.item).join(', '))}`, 'go', ' data-v="pk-samples"'); }
      if (on('reorder')) {
        const cut = cutOf(), left = P().cutLeft(cut, new Date());
        if (cut && left != null && left > 0 && left <= 180) r(`${Math.floor(left / 60) ? Math.floor(left / 60) + '시간 ' : ''}${left % 60}분`, `주문 마감 ${esc(cut)}까지`, 'cut');
      }
    } catch (e) { console.error(e); }
    const tools = [];
    if (on('soldout')) tools.push(btn('so', '', '품절 · 대체 안내'));
    if (on('reorder')) tools.push(btn('cut', '', cutOf() ? `주문 마감 ${esc(cutOf())}` : '주문 마감 시각 넣기'));
    if (on('samples')) tools.push(btn('go', '', '내 샘플', '', ' data-v="pk-samples"'));
    const n = P().features(t).length;
    if (!rows.length && !tools.length) return `<p class="pk-homeline">내 도구 ${n ? `${n}개 · 지금 챙길 것은 없어요` : '없음'} ${link('tools', '', n ? '도구 고르기' : '+ 도구 켜기')}</p>`;
    return `<section class="sp-card pk-home"><h2><span>내 도구 <small class="sp-muted">${n}개</small></span>${link('tools', '', '고르기')}</h2>
      ${rows.join('') || '<p class="sp-muted small">지금 챙길 것은 없어요</p>'}
      ${tools.length ? `<div class="sp-actions">${tools.join('')}</div>` : ''}</section>`;
  }

  /** 도구 고르기 창 맨 위 'AI 비서 · 유료' 줄 (2026-12-10: 유료는 AI 비서 하나). 켜고 끄는 게 아니라 요금제로 열려요 */
  function aiRow() {
    const PL = window.Plan;
    let st = 'AI 비서 요금제에서 쓸 수 있어요', cls = '';
    try {
      if (PL && PL.state) {
        const s = PL.state();
        if (s.plan === 'free') { st = `출시 기념으로 ${PL.FREE_TEXT}예요`; cls = 'on'; }
        else if (s.ai) { st = `사용 중 · ${PL.summary()}`; cls = 'on'; }
        else if (!(PL.payHidden && PL.payHidden()) && PL.payUrl) st += ` · <a href="${esc(PL.payUrl())}">요금제 보기</a>`;
      }
    } catch { /* 요금 정보를 못 읽으면 기본 안내 */ }
    const price = (PL && PL.PRICES && PL.PRICES.aiAddon) || 4900;   // plan.js 가 없는 화면(customers.html)도 같은 값
    return `<div class="pk-ai ${cls}"><b>AI 비서</b> <em class="pk-paid">유료</em> <span class="pk-price">월 ${won(price)}원 <small>부가세 포함</small></span>
      <small>명함 읽기 한 달 100장 (무료는 10장) · 고객별 AI 문자 초안 · 말 한마디 · 아침 브리핑은 누구나 무료</small>
      <small class="pk-aist">${st.includes('<a ') ? st : esc(st)}</small></div>`;
  }

  /** 유료 도구 한 줄 안내 — 출시 무료 기간에는 무료, 그 뒤 요금은 정해지면 안내 */
  function paidLine() {
    const PL = window.Plan, n = (PL && PL.PRICES && PL.PRICES.callMonth) || 60;
    try { if (PL && PL.state && PL.state().plan === 'free') return `출시 기념으로 ${esc(PL.FREE_TEXT)}예요 · 한 달 ${n}통 · 한 통 15분까지`; } catch { /* */ }
    return `한 달 ${n}통 · 한 통 15분까지 · 요금은 곧 안내해요`;
  }
  /** 도구 고르기 (2026-12-10) — 업종이 정해 주던 도구를 하는 일별로 보고 켜고 끔. 업종 추천은 '추천' 표시 */
  function toolsSheet() {
    const base = T.get(S().templateId, S().industryName), cur = Array.isArray(S().tools) ? S().tools : null;
    const cat = P().catalog(base, cur);
    const m = K().modal(`<h2>내 도구 고르기</h2>
      <p class="sp-muted">도구는 <b>유료</b> 표시가 있는 것 말고는 모두 <b>무료</b>예요. 업종과 상관없이 필요한 것만 켜세요. <b>추천</b>은 '${esc(base.name)}'에 처음 켜 둔 것이에요.</p>
      ${aiRow()}
      <form class="pk-tools">
        ${cat.map(g => `<fieldset class="pk-cat"><legend>${esc(g.name)} <small>${esc(g.desc)}</small></legend>
          ${g.tools.filter(x => x.ok).map(x => `<label class="sp-chk"><input type="checkbox" name="tool" value="${x.k}" ${x.on ? 'checked' : ''}>
            <span><b>${esc(x.name)}</b>${x.paid ? ' <em class="pk-paid">유료</em>' : ''}${x.rec ? ' <em class="pk-rec">추천</em>' : ''}${x.for && !x.rec ? ` <em class="pk-for">${esc(x.for)}용</em>` : ''}<small>${esc(x.tip)}</small>${x.paid ? `<small class="pk-aist">${paidLine()}</small>` : ''}</span></label>`).join('')}
        </fieldset>`).join('')}
        <div class="sp-actions"><button type="button" class="sp-link" data-pk="tools-rec">추천대로</button><button type="button" class="sp-btn" data-sp="close">닫기</button><button class="sp-btn sp-dark">저장</button></div>
      </form>`);
    const f = m.querySelector('form');
    f.onsubmit = e => {
      e.preventDefault();
      const list = [...f.querySelectorAll('input[name=tool]:checked')].map(x => x.value);
      K().act(async () => { await SalesStore.setTools(P().normalize(base, list)); K().closeModal(); K().toast(`도구 ${list.length}개를 켰어요`); K().rerender(); if (typeof App !== 'undefined' && App.render) App.render(); });
    };
  }
  const cutOf = () => { try { return localStorage.getItem('sp_ordercut_' + (SalesStore.me ? SalesStore.me() : 'me')) || ''; } catch { return ''; } };

  // ───────── 주문 창 · 매물 창에 붙는 것 ─────────
  function orderBtn(c) {
    if (!on('reorder')) return '';
    const o = P().lastOrder(acts(), c);
    return o ? `<button type="button" class="sp-btn sp-wide" data-reorder="${esc(P().reorderText(o))}">지난 주문 그대로 (${md(o.date)} · ${esc(o.items.slice(0, 24))}${o.items.length > 24 ? '…' : ''})</button>` : '';
  }
  /** 매물 가격을 내렸을 때 (listing-ui 가 부름) */
  function priceDropped(l, old) {
    if (!on('pricedrop') || !(old > 0) || !(l.price >= 0) || l.price >= old || l.status === 'sold') return;
    const buyers = Listing.buyersFor(l, K().mine(), tpl()).filter(c => c.phone);
    if (!buyers.length) return K().toast(`가격을 ${P().eok(old - l.price)} 내렸어요 · 찾던 고객 중 번호가 있는 분은 없어요`);
    const noun = (T.listing(tpl()) || {}).noun;
    if (!confirm(`${P().eok(old - l.price)} 내렸어요. 이 ${U.jo(noun || '매물', '을', '를')} 찾던 ${buyers.length}명에게 가격 내림 안내를 보낼까요? (한 명씩 확인하고 보내요)`)) return;
    send(buyers, Object.fromEntries(buyers.map(c => [c.id, P().dropText(c, l, old, noun, me())])));
  }
  function listingBtns(l) {
    return on('sheet') ? `<div class="sp-actions">${btn('sheet', l.id, '한 장으로 공유', 'sp-gold')}</div>` : '';
  }

  // ───────── 누르기 ─────────
  function click(e) {
    const el = e.target.closest('[data-pk]'); if (!el || !P()) return;
    const a = el.dataset.pk, c = el.dataset.id ? byId(el.dataset.id) : null, i = Number(el.dataset.i), td = today(), t = tpl();
    if (el.tagName !== 'INPUT') e.preventDefault();
    switch (a) {
      case 'open': if (c) { K().closeModal(); K().openCard(c.id); } break;
      case 'tools': toolsSheet(); break;
      case 'tools-rec': { const rec = new Set(P().recommended(T.get(S().templateId))); el.closest('form').querySelectorAll('input[name=tool]').forEach(x => { x.checked = rec.has(x.value); }); break; }
      case 'go': K().closeModal(); K().setView(el.dataset.v); App.go('customers'); K().rerender(); break;
      case 'cover': if (c) save(c, async () => { const g = P().coverGrid(t, c), w = el.dataset.who, k = el.dataset.k; g[w][k] = !g[w][k]; setF(c, { __cover: g }); }); break;
      case 'cover-msg': if (c) send([c], { [c.id]: P().coverText(c, P().coverGaps(t, c), me()) }); break;
      case 'cover-plan': if (c) save(c, async () => { const g = P().coverGaps(t, c)[0]; const n = c.nextContact, task = `보장 점검 상담${g ? ` (${g.who.split(' · ')[0]} ${g.core.join('·')})` : ''}`;
          // 잡아 둔 약속이 있으면 지우지 않고 거기에 덧붙임 (2026-12-29)
          if (n && n.date >= td) { if (!/보장 점검/.test(n.task || '')) c.nextContact = { ...n, task: `${(n.task || '연락').slice(0, 78 - task.length)} · ${task}` }; } else c.nextContact = { date: U.addDays(td, 3), task }; }, () => `${md(c.nextContact.date)} 할 일에 넣었어요`); break;
      case 'claim': if (c) send([c], { [c.id]: P().claimText(c, el.dataset.k, me()) }, { __claimAt: td }); break;   // 청구 도운 날 → 며칠 뒤 '소개 부탁 때'
      case 'call-up': if (c) K().callNote(c.id); break;
      case 'ref-msg': if (c) { const kids = list().filter(x => Care.plain(F(x).referrer || '') === Care.plain(c.name)).length; const m = P().refMoment(t, c, acts(), td); send([c], { [c.id]: P().refText(c, m, me(), t, kids) }, { __refAskAt: td }); } break;
      case 'ref-done': if (c) K().act(async () => { setF(c, { __refAskAt: td }); await SalesStore.addActivity(c, 'memo', { pk: 1, text: '소개 부탁함' }, 'user', td); await SalesStore.updateCustomer(c); K().toast(`${P().REF_QUIET}일 뒤부터 다시 알려 드려요`); if (document.querySelector('.sp-modal')) { K().closeModal(); K().openCard(c.id); } else K().rerender(); }); break;
      case 'quiet-msg': if (c) { const g = P().orderGap(acts(), c, td); send([c], { [c.id]: P().quietText(c, g, me(), T.word(t, 'honor')) }); } break;
      case 'cc-late-msg': if (c) send([c], { [c.id]: P().careLateText(c, P()._d.diff(td, P().careNext(c)), me()) }); break;
      case 'exp': if (c) save(c, async () => { const x = Object.assign({}, F(c).__explain); x[i] = el.checked ? td : null; setF(c, { __explain: x }); }); break;
      case 'doc': if (c) save(c, async () => { const x = Object.assign({}, F(c).__docs); x[el.dataset.k] = el.checked ? td : null; if (!el.checked) delete x[el.dataset.k]; setF(c, { __docs: x }); }); break;
      case 'doc-msg': if (c) send([c], { [c.id]: P().docText(c, P().docState(t, c).missing, me()) }); break;
      case 'att': if (c) K().act(async () => { if (acts().some(x => x.customerId === c.id && x.date === td && x.body && x.body.attend)) return K().toast('오늘은 이미 왔다고 기록했어요'); await SalesStore.addActivity(c, 'memo', { pk: 1, text: '출석', attend: 1 }, 'user', td); await SalesStore.updateCustomer(c); K().toast(`${c.name}님 출석 기록`); if (document.querySelector('.sp-modal')) { K().closeModal(); K().openCard(c.id); } else K().rerender(); }); break;
      case 'att-msg': if (c) K().reviewSend([{ c, reason: { kind: 'idle', task: '오랜만에 안부' } }], 'care', ''); break;
      case 'td': if (c) testDriveSheet(c); break;
      case 'td-msg': if (c && F(c).__testDrive) send([c], { [c.id]: P().testDriveText(c, F(c).__testDrive, me()) }); break;
      case 'swap-set': if (c) { const SW = P().swapCopy(t), hasEnd = t.fields.some(x => x.key === 'contractEnd');
        formSheet(`${esc(c.name)} · ${esc(SW.bought.replace(/ \(.*\)$/, ''))} · 할부`, field(esc(SW.bought), `<input name="b" type="date" value="${esc(P().boughtAt(t, c, td) || '')}">`) + field('할부 · 리스 개월 (해당 시)', `<input name="m" type="number" min="0" max="120" value="${esc(F(c).__loanMonths || '')}" placeholder="${SW.since === '개통' ? 24 : 36}">`)
          + (hasEnd ? field('약정 끝나는 날 (알면)', `<input name="end" type="date" value="${esc(F(c).contractEnd || '')}">`) : '')
          + (SW.ins ? field('보험 만기 (알면)', `<input name="ins" type="date" value="${esc(F(c).insurance || F(c).__insEnd || '')}">`) : ''), f => {
          save(c, async () => setF(c, Object.assign({ __boughtAt: f.b.value || null, __loanMonths: Number(f.m.value) || null },
            hasEnd ? { contractEnd: f.end.value || null } : {},
            !SW.ins ? {} : t.fields.some(x => x.key === 'insurance') ? { insurance: f.ins.value || null } : { __insEnd: f.ins.value || null })));
        }); } break;
      case 'swap-msg': if (c) { const r = P().swapRadar(t, [c], td, 400)[0]; send([c], { [c.id]: P().swapText(c, r || '', me(), t) }, { __swapAskAt: td }); } break;
      case 'swap-all': { const r = P().swapRadar(t, list(), td, 90).filter(x => x.c.phone && !P().swapAsked(x.c, td)); send(r.map(x => x.c), Object.fromEntries(r.map(x => [x.c.id, P().swapText(x.c, x, me(), t)])), { __swapAskAt: td }); break; }
      case 'q-edit': if (c) quoteSheet(c); break;
      case 'q-msg': if (c) send([c], { [c.id]: P().quoteText(c, F(c).__quoteOpts || [], me(), t) }, x => PropUI.fromOpts(x)); break;
      case 'cc-set': if (c) save(c, async () => setF(c, { __careCycle: Number(el.dataset.v), __careLast: F(c).__careLast || td }), `${el.dataset.v}개월마다 관리 방문을 알려 드려요`); break;
      case 'cc-done': if (c) K().act(async () => { setF(c, { __careLast: td }); await SalesStore.addActivity(c, 'visit', { tags: ['관리 방문'], text: '' }, 'user', td); await SalesStore.updateCustomer(c); K().toast(`관리 방문 기록 · 다음 ${md(P().careNext(c))}`); if (document.querySelector('.sp-modal')) { K().closeModal(); K().openCard(c.id); } else K().rerender(); }); break;
      case 'pg': if (c) save(c, async () => { const x = Object.assign({}, F(c).__progress); if (x[i]) delete x[i]; else x[i] = td; setF(c, { __progress: x }); }); break;
      case 'pg-msg': if (c) send([c], { [c.id]: P().progressText(c, P().progressState(c), me()) }); break;
      case 'ph-view': if (c) { const p = (F(c)[el.dataset.k] || [])[i]; if (!p) return; K().modal(`<div class="li-big"><img src="${esc(p.u)}" alt=""></div><p class="sp-muted small">${md(p.d)}</p><div class="sp-actions"><button type="button" class="sp-btn" data-pk="ph-del" data-id="${esc(c.id)}" data-k="${esc(el.dataset.k)}" data-i="${i}">이 사진 지우기</button><button type="button" class="sp-btn sp-dark" data-pk="open" data-id="${esc(c.id)}">돌아가기</button></div>`); } break;
      case 'ph-del': if (c && confirm('이 사진을 지울까요?')) save(c, async () => setF(c, { [el.dataset.k]: (F(c)[el.dataset.k] || []).filter((_, j) => j !== i) })); break;
      case 'ps-set': if (c) { const p = F(c).__presale || {}; formSheet(`${esc(c.name)} · 청약 · 계약 날짜`, P().PRESALE.map(([k, l]) => field(l, `<input name="${k}" type="date" value="${esc(p[k] || '')}">`)).join(''), f => {
          save(c, async () => { const x = {}; P().PRESALE.forEach(([k]) => { if (f[k].value) x[k] = f[k].value; }); setF(c, { __presale: x }); if (c.nextContact && /하루 전 안내$/.test(c.nextContact.task || '')) c.nextContact = null; });   // 하루 전 안내는 T.followups 가 날짜마다 저절로
        }, '날짜 하루 전에 안내 연락이 잡혀요'); } break;
      case 'ps-msg': if (c) { const k = el.dataset.k, p = F(c).__presale || {}, l = (P().PRESALE.find(x => x[0] === k) || [])[1]; send([c], { [c.id]: P().presaleText(c, l, p[k], me(), td) }); } break;
      case 'ar-day': if (c) formSheet(`${esc(c.name)} · 보고일`, field('매달 며칠에 보고하나요', `<input name="d" type="number" min="1" max="28" required value="${esc(F(c).__reportDay || 1)}">`), f => { save(c, async () => setF(c, { __reportDay: Math.min(28, Math.max(1, Number(f.d.value) || 1)) })); }); break;
      case 'ar-write': if (c) adSheet(c); break;
      case 'op-set': if (c) formSheet(`${esc(c.name)} · 오픈하는 날`, field('언제 여나요', `<input name="d" type="date" required value="${esc(F(c).openAt || U.addDays(td, 60))}">`), f => { if (!f.d.value) return '날짜를 넣어 주세요'; save(c, async () => setF(c, { openAt: f.d.value }), '할 일을 거꾸로 잡았어요'); }); break;
      case 'op': if (c) save(c, async () => { const x = Object.assign({}, F(c).__open); x[i] = el.checked ? td : null; if (!el.checked) delete x[i]; setF(c, { __open: x }); }); break;
      case 'smp-stock': formSheet('받은 샘플 넣기', field('품목', '<input name="it" maxlength="30" required placeholder="예: 소염진통 패치">') + field('개수', '<input name="q" type="number" min="1" required value="10">'), f => {
          const it = f.it.value.trim(), q = Number(f.q.value); if (!it || !(q > 0)) return '품목과 개수를 넣어 주세요';
          try { localStorage.setItem(stockKey(), JSON.stringify(stockOf().concat([{ item: it, qty: q, date: td }]).slice(-200))); } catch { /* */ }
          K().closeModal(); K().toast(`${it} ${q}개를 넣었어요`); K().rerender();
        }); break;
      case 'smp-give': if (c) { const items = P().sampleStock(stockOf(), acts()).map(s => s.item); formSheet(`${esc(c.name)} · 샘플 줌`, field('품목', items.length ? `<select name="it">${items.map(x => `<option>${esc(x)}</option>`).join('')}</select>` : '<input name="it" maxlength="30" required placeholder="예: 소염진통 패치">') + field('개수', '<input name="q" type="number" min="1" required value="2">') + field('받은 분', '<input name="to" maxlength="20" value="원장님">'), f => {
          const it = f.it.value.trim(), q = Number(f.q.value); if (!it || !(q > 0)) return '품목과 개수를 넣어 주세요';
          K().act(async () => { await SalesStore.addActivity(c, 'memo', { pk: 1, text: `샘플 ${it} ${q}개`, sample: { item: it, qty: q, to: f.to.value.trim() } }, 'user', td); await SalesStore.updateCustomer(c); K().closeModal(); K().openCard(c.id); const s = P().sampleStock(stockOf(), acts()).find(x => x.item === it); K().toast(`기록했어요${s && s.known ? ` · ${it} 남은 ${s.left}개` : ''}`); });
        }); } break;
      case 'det': if (c) formSheet(`${esc(c.name)} · 디테일링 기록`, field('설명한 제품', '<input name="p" maxlength="30" required>') + field('핵심 한 줄', '<input name="pt" maxlength="60" placeholder="예: 1일 1회 · 기존 약보다 졸림 적음">') + field('반응', '<select name="r"><option value="good">반응 좋음</option><option value="hold" selected>고민</option><option value="no">관심 없음</option></select>'), f => {
          if (!f.p.value.trim()) return '제품을 적어 주세요';
          K().act(async () => { await SalesStore.addActivity(c, 'memo', { pk: 1, text: `디테일링 · ${f.p.value.trim()}`, detail: { product: f.p.value.trim(), point: f.pt.value.trim(), reaction: f.r.value } }, 'user', td); await SalesStore.updateCustomer(c); K().closeModal(); K().openCard(c.id); });
        }); break;
      case 'pr-set': if (c) { const p = F(c).__promo || {}; formSheet(`${esc(c.name)} · 행사`, field('행사 이름', `<input name="n" maxlength="30" required value="${esc(p.name || '')}" placeholder="예: 신제품 1+1">`) + field('끝나는 날', `<input name="u" type="date" required value="${esc(p.until || U.addDays(td, 14))}">`), f => {
          if (!f.n.value.trim() || !f.u.value) return '이름과 날짜를 넣어 주세요';
          save(c, async () => setF(c, { __promo: { name: f.n.value.trim(), until: f.u.value } }));
        }); } break;
      case 'pr-clear': if (c) save(c, async () => setF(c, { __promo: null }), '행사를 끝냈어요'); break;
      case 'so': soldoutSheet(); break;
      case 'cut': formSheet('주문 마감 시각', field('매일 몇 시까지 주문을 넣어야 하나요', `<input name="t" type="time" value="${esc(cutOf() || '16:00')}">`), f => {
          try { localStorage.setItem('sp_ordercut_' + (SalesStore.me ? SalesStore.me() : 'me'), f.t.value || ''); } catch { /* */ }
          K().closeModal(); K().toast(f.t.value ? `마감 3시간 전부터 홈에 남은 시간을 보여 드려요` : '마감 시각을 지웠어요'); K().rerender();
        }, '홈에 남은 시간이 보여요. 비워 두고 저장하면 꺼져요'); break;
      case 'sheet': { const l = (S().listings || []).find(x => x.id === el.dataset.id); if (!l) return; const ph = ((l.fields || {}).__photos || []).find(p => p.p && /^https:/.test(p.u)); const text = P().sheetText(l, Listing.line(l), me(), ph && ph.u);
        if (navigator.share) navigator.share({ text }).catch(() => { }); else navigator.clipboard.writeText(text).then(() => K().toast('복사했어요 · 카톡 · 문자에 붙여넣으세요'), () => K().toast('복사하지 못했어요')); break; }
    }
  }

  function testDriveSheet(c) {
    const d = F(c).__testDrive || {}, t = tpl();
    formSheet(`${esc(c.name)} · 시승 잡기`, field('날짜', `<input name="d" type="date" required value="${esc(d.date || U.addDays(today(), 2))}">`) + field('시간', `<input name="t" type="time" required value="${esc(d.time || '11:00')}">`)
      + field('차종', `<input name="m" maxlength="30" value="${esc(d.model || F(c).model || '')}">`) + field('장소', `<input name="p" maxlength="60" value="${esc(d.place || '전시장')}">`), f => {
      const td = { date: f.d.value, time: f.t.value, model: f.m.value.trim(), place: f.p.value.trim() };
      if (!td.date || !td.time) return '날짜와 시간을 넣어 주세요';
      K().act(async () => {
        const [h, mi] = td.time.split(':').map(Number), e = Math.min(h * 60 + mi + 60, 23 * 60 + 59);
        await Store.upsert({ title: `${c.name} 시승`, category: 'external', date: td.date, start: td.time, end: `${String(Math.floor(e / 60)).padStart(2, '0')}:${String(e % 60).padStart(2, '0')}`,
          location: td.place, mode: 'none', travelMin: 0, bufferMin: 10, visibility: 'normal', status: 'scheduled', ackAt: new Date().toISOString(),
          briefing: { customerId: c.id, who: c.name, purpose: `시승${td.model ? ' · ' + td.model : ''}` } });
        setF(c, { __testDrive: td });
        if (c.nextContact && /^시승 다음 날/.test(c.nextContact.task || '')) c.nextContact = null;   // 다음 날 연락은 T.followups 가 저절로 (잡아 둔 약속은 그대로)
        const td2 = T.st(t, '시승');   // 이름을 바꿨으면 바꾼 이름
        if (t.stages.includes(td2) && t.stages.indexOf(c.stage) < t.stages.indexOf(td2)) {
          const r = T.moveStage(t, c, td2, today(), 'auto'); Object.assign(c, r.customer);
          await SalesStore.addActivity(c, 'stage', { from: r.activity.from, to: r.activity.to }, 'auto', today());
        }
        await SalesStore.updateCustomer(c); K().closeModal();
        if (c.phone && confirm('일정을 넣었어요. 고객에게 시승 안내 글을 보낼까요?')) send([c], { [c.id]: P().testDriveText(c, td, me()) });
        else { K().toast(`${md(td.date)} ${td.time} 시승 일정 · 다음 날 연락을 넣었어요`); K().openCard(c.id); }
      });
    }, '일정 · 다음 날 연락 · 고객 안내 글을 한 번에 만들어요');
  }
  function quoteSheet(c) {
    const q = (F(c).__quoteOpts || []).concat([{}, {}, {}]).slice(0, 3);
    formSheet(`${esc(c.name)} · 견적 한 장`, q.map((o, i) => `<fieldset class="pk-opt"><legend>${['①', '②', '③'][i]}${i ? ' (선택)' : ''}</legend>
      ${field('이름 · 트림', `<input name="n${i}" maxlength="30" value="${esc(o.name || '')}" ${i ? '' : 'required'}>`)}${field('금액 (만 원)', `<input name="p${i}" type="number" min="0" value="${esc(o.price || '')}">`)}
      ${field('월 납입 (원)', `<input name="m${i}" type="number" min="0" value="${esc(o.monthly || '')}">`)}${field('조건 한 줄', `<input name="t${i}" maxlength="50" value="${esc(o.note || '')}" placeholder="36개월 · 선수금 30%">`)}</fieldset>`).join(''), f => {
      const opts = [0, 1, 2].map(i => ({ name: f['n' + i].value.trim(), price: Number(f['p' + i].value) || null, monthly: Number(f['m' + i].value) || null, note: f['t' + i].value.trim() })).filter(o => o.name);
      if (!opts.length) return '①의 이름을 넣어 주세요';
      save(c, async () => setF(c, { __quoteOpts: opts }), '견적 조건을 저장했어요');
    }, '금액은 직접 넣어요. 앱이 지어내지 않아요');
  }
  function adSheet(c) {
    const td = today(), ym = P().reportMonth(td), mon = x => `${Number(String(x).slice(5, 7))}월`, prev = P()._d.addMonths(`${td.slice(0, 7)}-01`, -1).slice(0, 7);
    const m = formSheet(`${esc(c.name)} · 월 성과 보고`, field('몇 월 성과인가요', `<select name="ym">${[prev, td.slice(0, 7)].map(x => `<option value="${x}" ${x === ym ? 'selected' : ''}>${mon(x)}</option>`).join('')}</select>`) + field('노출 (회)', '<input name="imp" type="number" min="0">') + field('클릭 (회)', '<input name="click" type="number" min="0">') + field('전환 (건)', '<input name="conv" type="number" min="0">') + field('광고비 (원)', '<input name="cost" type="number" min="0">') + field('앞으로 할 일 (선택)', '<input name="note" maxlength="60">')
      + `<pre class="sp-report" data-prev></pre>`, f => {
      const n = { imp: f.imp.value, click: f.click.value, conv: f.conv.value, cost: f.cost.value, note: f.note.value.trim() };
      if (!n.imp && !n.click && !n.conv && !n.cost) return '숫자를 하나 이상 넣어 주세요';
      const month = mon(f.ym.value), text = P().adReportText(c, n, month);
      const mark = async x => { setF(x, { __reportAt: td }); await SalesStore.addActivity(x, 'memo', { pk: 1, text: `${month} 성과 보고` }, 'user', td); };
      if (c.phone) return void send([c], { [c.id]: text }, mark);
      K().act(async () => { try { await navigator.clipboard.writeText(text); } catch { return K().toast('복사하지 못했어요. 아래 글을 길게 눌러 복사해 주세요'); }
        await mark(c); await SalesStore.updateCustomer(c); K().closeModal(); K().openCard(c.id); K().toast('보고 글을 복사했어요'); });
    }, '클릭률 · 전환율 · 전환당 비용은 저절로 계산해요');
    const f = m.querySelector('form'), pv = m.querySelector('[data-prev]');
    const upd = () => { pv.textContent = P().adReportText(c, { imp: f.imp.value, click: f.click.value, conv: f.conv.value, cost: f.cost.value, note: f.note.value.trim() }, mon(f.ym.value)); };
    f.addEventListener('input', upd); upd();
  }
  function soldoutSheet() {
    const m = formSheet('품절 · 대체 안내', field('품절된 품목', '<input name="it" maxlength="30" required placeholder="예: 양파">') + field('대신 보낼 것 (선택)', '<input name="alt" maxlength="30" placeholder="예: 국내산 양파 15kg">') + field('언제까지 (선택)', '<input name="u" type="date">') + '<p class="sp-muted small" data-who></p>', f => {
      const it = f.it.value.trim(); if (!it) return '품목을 적어 주세요';
      const who = P().whoBuys(it, list(), acts()).filter(c => c.phone);
      if (!who.length) return `'${it}'을 받는 거래처를 못 찾았어요 (단가표 · 주요 품목 · 지난 주문에서 찾아요)`;
      send(who, Object.fromEntries(who.map(c => [c.id, P().soldoutText(c, it, f.alt.value.trim(), f.u.value, me())])));
    }, '이 품목을 받는 거래처를 찾아 사장님마다 안내 글을 만들어요');
    const f = m.querySelector('form'), out = m.querySelector('[data-who]');
    f.it.addEventListener('input', () => { const w = f.it.value.trim() ? P().whoBuys(f.it.value.trim(), list(), acts()) : []; out.textContent = w.length ? `받는 거래처 ${w.length}곳 · ${w.slice(0, 4).map(c => c.name).join(', ')}` : f.it.value.trim() ? '받는 거래처를 아직 못 찾았어요' : ''; });
  }

  // ───────── 사진 (고객 카드 · 작게 줄여 카드 안에 저장) ─────────
  async function addPhoto(c, key, file) {
    if (!/^image\//.test(file.type || '')) return K().toast('사진 파일만 넣을 수 있어요');
    try {
      const blob = await SalesStore._shrink(file, 420);
      const u = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); });
      setF(c, { [key]: (F(c)[key] || []).concat([{ u, d: today() }]).slice(-4) });
      await SalesStore.updateCustomer(c);
      await SalesStore.addActivity(c, 'memo', { pk: 1, text: key === '__shelfPh' ? '매대 사진' : '현장 사진' }, 'user', today());
      K().closeModal(); K().openCard(c.id); K().toast('사진을 넣었어요');
    } catch (e) { K().toast(e.message || '사진을 넣지 못했어요'); }
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('click', click);
    document.addEventListener('change', e => {
      const el = e.target.closest('[data-pk-file]'); if (!el || !el.files || !el.files[0]) return;
      const c = byId(el.dataset.pkFile); if (c) addPhoto(c, el.dataset.k, el.files[0]);
    });
  }

  return { cardSecs, views, view, home, orderBtn, priceDropped, listingBtns, click, toolsSheet, pickReason };
})();
if (typeof window !== 'undefined') window.PackUI = PackUI;
