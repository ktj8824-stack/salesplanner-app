/* =========================================
   세일즈플래너 — 고객 관리 화면 (시안 13개)
   공통   홈 '오늘 연락할 사람' · 고객 한 장 · 온도순 목록 · 이번 주 효율
   개인형 계약 후 관리 · 청구 도움 · 가족 · 소개 지도 · 출고 진행판(자동차)
   순회형 오늘 들를 순서(A·B·C) · 방문 10초 기록 · 카톡 주문 붙여넣기 · 미수금
   기업형 미팅 1분 기록 · 딜 한 장(사람 지도 · 멈춤 경고) · 이번 달 수주 · 주간 보고
   계산은 js/shared/care.js (테스트 있음), 저장 · 창은 Sales._kit 을 같이 씀
   ========================================= */
const CareUI = (() => {
  const T = window.Templates;
  const K = () => Sales._kit;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const md = d => String(d || '').slice(5).replace('-', '.');
  const won = n => Number(n || 0).toLocaleString('ko-KR');
  const man = n => (Math.round(Number(n || 0) * 10) / 10).toLocaleString('ko-KR');
  const S = () => SalesStore.data;
  const today = () => U.today();
  const tpl = () => T.get(S().templateId, S().industryName);
  const type = () => T.type(tpl()).id;
  const list = () => S().customers.filter(c => c.templateId === S().templateId);
  const acts = () => S().activities;
  const byId = id => S().customers.find(x => x.id === id);
  const F = c => c.fields || {};
  const D = Care._d;
  let tempFilter = 'all';
  /** 세는 말: 개인 고객은 '명', 거래처 · 고객사는 '곳' */
  const unit = () => (type() === 'personal' ? '명' : '곳');
  const toWhom = () => (type() === 'personal' ? '명에게' : '곳에');

  /** 오늘 연락할 사람 (미룬 사람은 빼고) */
  function picks() {
    const t = tpl(), td = today();
    const route = T.type(t).id === 'route';   // 순회형은 방문 주기를 '오늘 들를 곳'에서 따로 챙김
    // 2026-12-05 실사용 점검: 오늘 만날 고객(아직 안 끝난 약속)이 '상담 날짜 잡기'로 또 연락 목록에 나왔어요 → 만나서 이야기하면 되니 빼요
    const meet = new Set(typeof Store !== 'undefined' && Store.byDate ? Store.byDate(td).filter(s => s.status !== 'cancelled' && s.briefing && s.briefing.customerId && U.at(s.date, s.end || s.start) > new Date()).map(s => s.briefing.customerId) : []);
    return Care.picks(t, list().filter(c => !meet.has(c.id) && !(F(c).__snooze && F(c).__snooze > td)), acts(), td, c => T.followups(t, c, td).filter(f => f.ruleId !== 'vow' && !(route && f.ruleId === 'cycle')), window.PackUI && PackUI.pickReason ? PackUI.pickReason() : null, f => OffDays.urgent(f, t, td));
  }
  // ───────── 쉬는 날 (2027-01-02) — 급한 연락만 · 나머지는 다음 일하는 날 (계산은 js/shared/off-days.js) ─────────
  const OFF_KEY = 'sp_off_days_v1', WORK_KEY = 'sp_work_today';
  /** 내 쉬는 날 { sat, sun, hol } — 고른 적 없으면 업종에 맞춰 */
  function offSet() { let x = null; try { x = JSON.parse(localStorage.getItem(OFF_KEY) || 'null'); } catch { /* */ } return x && typeof x === 'object' ? { sat: !!x.sat, sun: !!x.sun, hol: !!x.hol } : OffDays.preset(tpl()); }
  function setOff(k, on) { const x = offSet(); x[k] = on; try { localStorage.setItem(OFF_KEY, JSON.stringify(x)); } catch { /* */ } }
  /** 오늘이 쉬는 날이고 '오늘은 일해요'를 누르지 않았으면 그 이름 */
  function resting() { let w = null; try { w = localStorage.getItem(WORK_KEY); } catch { /* */ } return w === today() ? null : OffDays.off(today(), offSet()); }
  /** 알림 날짜: 쉬는 날에 급하지 않은 일은 다음 일하는 날 아침으로 */
  const alertDay = f => (OffDays.off(f.date, offSet()) && !OffDays.urgent(f, tpl(), f.date) ? OffDays.nextWork(f.date, offSet()) : f.date);

  /** 미루기 (2026-12-24: 내일만 되던 것 → 3일 뒤 · 다음 주도). 그 사이에 약속 · 챙길 날이 있으면 그날 다시 보여 줌 */
  function laterSheet(c) {
    const td = today(), dow = new Date(td + 'T00:00:00Z').getUTCDay(), mon = U.addDays(td, ((8 - dow) % 7) || 7);
    const route = T.type(tpl()).id === 'route';
    const due = T.followups(tpl(), c, td).filter(f => f.ruleId !== 'vow' && !(route && f.ruleId === 'cycle') && f.date > td).sort((a, b) => (a.date < b.date ? -1 : 1))[0];
    const opts = [['내일', U.addDays(td, 1)], ['3일 뒤', U.addDays(td, 3)], ['다음 주 월요일', mon]].filter((o, i, all) => all.findIndex(x => x[1] === o[1]) === i);
    const m = K().modal(`<h2>${esc(c.name)} · 언제 다시 볼까요?</h2><p class="sp-muted">오늘 목록에서 빼고 그날 다시 보여 드려요.</p>
      <div class="sp-later">${opts.map(([l, d]) => `<button type="button" class="sp-btn" data-d="${d}"><b>${l}</b><small>${Care.dayLabel(d)}</small></button>`).join('')}</div>
      ${due && due.date < opts[opts.length - 1][1] ? `<p class="sp-tipline">${Care.dayLabel(due.date)}에 '${esc(due.task)}'이 있어요. 더 뒤로 미뤄도 그날은 보여 드릴게요.</p>` : ''}
      <div class="sp-actions"><button type="button" class="sp-btn" data-sp="close">닫기</button></div>`);
    m.querySelectorAll('[data-d]').forEach(b => { b.onclick = () => K().act(async () => {
      const d = due && due.date < b.dataset.d ? due.date : b.dataset.d, old = c.fields;
      c.fields = Object.assign({}, c.fields, { __snooze: d });
      try { await SalesStore.updateCustomer(c); } catch (x) { c.fields = old; throw x; }
      K().closeModal(); App.render(); K().toast(`${c.name}님은 ${d === U.addDays(td, 1) ? '내일' : Care.dayLabel(d)} 다시 보여 드릴게요`);
    }); });
  }
  const tempChip = tp => `<span class="sp-temp ${tp.level}">${tp.label}</span>`;
  const av = c => `<span class="sp-av">${esc(String(c.name)[0])}</span>`;

  // ───────── 보기 목록 ─────────
  function views(ty) {
    const v = [['temp', '온도순'], ['calls', '통화'], ['vows', '내 약속'], ['props', '제안 · 견적'], ['lost', '놓친 고객'], ['stage', '단계별']];
    if (ty === 'personal') { v.push(['ref', '소개 지도']); if ((tpl().base || tpl().id) === 'auto') v.push(['ship', '출고 진행']); }
    if (ty === 'route') v.push(['route', '오늘 순서'], ['ar', '미수금']);
    if (ty === 'b2b') v.push(['pipe', '이번 달 수주']);
    // 매물 중개 (중고차 · 부동산 · 분양): '매물' 보기를 두 번째에 (2026-12-08)
    const lc = T.listing && T.listing(tpl());
    if (lc && window.ListingUI) v.splice(1, 0, ['listing', lc.noun === '차' ? '매물 (차)' : lc.noun === '매물' ? '매물' : '매물 (' + lc.noun + ')']);
    if (window.PackUI) v.push(...PackUI.views());   // 업종 서랍 보기 (교체 시기 · 청약 달력 …)
    return v;
  }
  function view(name) {
    try {
      if (String(name).startsWith('pk-') && window.PackUI) return PackUI.view(name);
      return { temp: tempView, calls: () => CallUI.view(), props: () => PropUI.view(), vows: () => VowUI.view(), lost: () => LostUI.view(), ref: refView, ship: shipView, route: routeView, ar: arView, pipe: pipeView, listing: () => ListingUI.view() }[name]();
    } catch (e) { console.error(e); return `<p class="sp-muted">화면을 그리지 못했어요: ${esc(e.message)}</p>`; }
  }

  // ───────── 온도순 목록 ─────────
  function lineOf(t, c, why) {
    if (why) return why;
    const m = Care.memos(c, acts(), 1)[0];
    if (m) return m.text;
    const f = t.fields.map(x => F(c)[x.key]).filter(v => v !== undefined && v !== null && v !== '');
    return f.slice(0, 2).join(' · ') || '기록을 남기면 여기에 보여요';
  }
  function tempView() {
    const t = tpl(), td = today(), ty = type();
    const pk = new Map(picks().map(p => [p.c.id, p.why]));
    const rest = list().filter(Lost.of).length, rows = list().filter(c => !Lost.of(c)).map(c => ({ c, tp: Care.temp(t, c, acts(), td) })).sort((a, b) => b.tp.score - a.tp.score);
    const n = { hot: 0, warm: 0, cool: 0 }; rows.forEach(r => n[r.tp.level]++);
    const cooling = rows.filter(r => r.tp.cooling).sort((a, b) => b.tp.idle - a.tp.idle);
    const head = { hot: { personal: '이번 주 계약 가능성 높음', b2b: '수주 가능성 높음', route: '주문 · 방문 활발' }[ty], warm: '챙길 날이 다가옴', cool: '오래 연락 못 함' };
    const shown = rows.filter(r => tempFilter === 'all' || r.tp.level === tempFilter);
    const grp = ['hot', 'warm', 'cool'].map(l => {
      const g = shown.filter(r => r.tp.level === l); if (!g.length) return '';
      return `<h3 class="sp-grp ${l}">${{ hot: '뜨거움', warm: '따뜻함', cool: '식는 중' }[l]} — ${head[l]}</h3>` + g.map(({ c, tp }) => `
        <button class="sp-row" data-sp="open" data-id="${esc(c.id)}">${av(c)}<span class="sp-rt"><b>${esc(c.name)} <i class="sp-stg">${esc(c.stage)}</i></b><small>${esc(lineOf(t, c, pk.get(c.id)))}</small></span>
          <span class="sp-score ${tp.level}"><b>${tp.score}${tp.cooling ? '<i>↓</i>' : ''}</b><small>온도</small></span></button>`).join('');
    }).join('');
    return `
      ${cooling.length ? `<p class="sp-alert"><b>관심 있던 ${esc(T.type(t).noun)} ${cooling.length}${unit()}이 식고 있어요</b><br>${cooling.slice(0, 3).map(r => `${esc(r.c.name)} ${r.tp.idle}일`).join(' · ')}째 연락 없음</p>` : ''}
      <div class="sp-chips">${[['all', '전체', rows.length], ['hot', '뜨거움', n.hot], ['warm', '따뜻함', n.warm], ['cool', '식는 중', n.cool]].map(([k, l, x]) => `<button type="button" class="sp-chip ${tempFilter === k ? 'on' : ''}" data-sp="c-tf" data-v="${k}">${l} <b>${x}</b></button>`).join('')}</div>
      <div class="sp-list">${grp || `<p class="sp-muted" style="text-align:center;padding:24px 0">아직 ${esc(U.jo(T.type(t).noun, '이', '가'))} 없어요. 위의 등록 · 엑셀 가져오기로 시작하세요</p>`}</div>
      ${rest ? `<button type="button" class="sp-link" data-sp="view" data-v="lost">안 하기로 한 ${esc(T.type(t).noun)} ${rest}${unit()} 따로 보기</button>` : ''}
      <p class="sp-note">온도는 최근 연락 · 통화 반응(좋음/고민/안 받음) · 단계 · 남은 날짜로 매겨요. 직접 고칠 필요 없어요.</p>`;
  }

  // ───────── 소개 지도 ─────────
  function refView() {
    const t = tpl(), td = today(), g = Care.referrals(t, list());
    if (!g.length) return `<section class="sp-card"><h2>소개 지도</h2><p class="sp-muted">${esc(T.type(t).noun)} 카드의 '소개해 준 분' 칸에 이름을 넣으면, 누가 누구를 데려왔는지 여기에 모여요. 소개받은 분이 계약하면 소개해 준 분께 감사 연락 알림이 저절로 생겨요.</p></section>`;
    const lift = Care.referralLift(t, list());
    return `
      <section class="sp-card"><h2>누가 누구를 데려왔는지</h2>
        ${g.slice(0, 6).map(x => `<div class="sp-tree"><button class="sp-treeroot" ${x.customer ? `data-sp="open" data-id="${esc(x.customer.id)}"` : 'disabled'}><b>${esc(x.name)} 님</b><small>소개 ${x.kids.length}명 · 계약 ${x.wins}</small></button>
          ${x.kids.map(k => { const tp = Care.temp(t, k, acts(), td); return `<button class="sp-treekid" data-sp="open" data-id="${esc(k.id)}"><b>${esc(k.name)}</b><small>${esc(k.stage)}${tp.cooling ? ' · 식는 중' : ''}</small></button>`; }).join('')}</div>`).join('')}
      </section>
      <section class="sp-card"><h2>소개를 많이 해 준 ${esc(T.type(t).noun)}</h2>
        ${g.slice(0, 5).map((x, i) => `<div class="sp-rank"><b>${i + 1}</b><span><b>${esc(x.name)} 님</b><small>소개 ${x.kids.length} · 계약 ${x.wins}</small></span>
          ${x.customer && x.customer.phone ? `<button class="sp-btn" data-sp="c-thanks" data-id="${esc(x.customer.id)}">감사 연락</button>` : '<small class="sp-muted">목록에 없음</small>'}</div>`).join('')}
        ${lift && lift.times >= 1.2 ? `<p class="sp-tipline">소개로 온 ${esc(T.type(t).noun)} 계약률 <b>${lift.ref}%</b> · 그 밖 ${lift.other}% — <b>${lift.times}배</b>예요</p>` : ''}
      </section>
      <section class="sp-card"><h2>자동으로 챙겨요</h2><p class="sp-muted small">· 소개받은 분이 계약하면 → 소개해 준 분께 감사 연락 알림<br>· 계약 뒤 관리 연락을 잘 받은 분 → "주변에 소개해 주실 분" 부탁할 때 알림</p></section>`;
  }

  // ───────── 출고 진행 (자동차) ─────────
  function shipView() {
    const t = tpl(), i = t.stages.indexOf(T.st(t, '계약'));
    const rows = list().filter(c => t.stages.indexOf(c.stage) >= i && Care.ship(c).at < Care.SHIP.length);
    if (!rows.length) return '<section class="sp-card"><h2>출고 진행판</h2><p class="sp-muted">계약 단계로 넘어간 고객이 생기면 출고까지의 진행이 여기에 모여요.</p></section>';
    return rows.map(c => shipCard(c)).join('');
  }
  function shipCard(c) {
    const sh = Care.ship(c), f = F(c);
    return `<section class="sp-card"><h2>${esc(c.name)} <span class="sp-muted">${esc([f.model, f.payment].filter(Boolean).join(' · '))}</span></h2>
      <ol class="sp-ship">${sh.steps.map((s, i) => `<li class="${s.state}"><button data-sp="c-ship" data-id="${esc(c.id)}" data-i="${i}" ${s.state === 'later' ? 'disabled' : ''}><b>${esc(s.label)}</b><small>${s.date ? md(s.date) : s.state === 'now' ? '진행 중 · 끝나면 누르기' : '예정'}</small></button></li>`).join('')}</ol>
      ${c.phone ? `<button class="sp-btn sp-gold sp-wide" data-sp="c-shipmsg" data-id="${esc(c.id)}">고객에게 진행 상황 보내기</button>` : ''}
    </section>`;
  }

  // ───────── 거래처: 오늘 순서 ─────────
  function routeView() {
    const t = tpl(), td = today(), mix = Care.visitMix(list(), acts(), td), rt = Care.routeToday(t, list(), acts(), td);
    return `
      <section class="sp-card"><h2>이번 달 방문 비중 <span class="sp-muted">${mix.n}번</span></h2>
        <div class="sp-mix"><span class="a" style="flex:${mix.A || 0.01}">A ${mix.A}%</span><span class="b" style="flex:${mix.B || 0.01}">B ${mix.B}%</span><span class="c" style="flex:${mix.C || 0.01}">C ${mix.C}%</span></div>
        <p class="sp-muted small">A급 목표 50%${mix.cBias ? ' · <b class="late">가기 편한 C급에 시간이 많이 가고 있어요</b>' : ''}${mix.warn.length ? ` · A급 ${mix.warn.length}곳이 3주째 방문 없음` : ''}</p>
      </section>
      <section class="sp-card"><h2>오늘 들를 곳 <span class="sp-muted">${rt.length}곳 · 중요 거래처 먼저</span></h2>
        ${rt.length ? rt.map((x, i) => `<div class="sp-stoprow"><b class="sp-num">${i + 1}</b><span class="sp-rt"><button class="sp-namebtn" data-sp="open" data-id="${esc(x.c.id)}"><b>${esc(x.c.name)}</b> <i class="sp-grade ${x.grade}">${x.grade}</i></button><small>${esc(x.why.join(' · '))}${x.phone ? ' · 전화 주문으로 바꿔도 되는 곳' : ''}</small></span>
          ${x.phone && x.c.phone ? `<a class="sp-btn" href="tel:${esc(x.c.phone.replace(/[^0-9+]/g, ''))}" data-sp="call" data-id="${esc(x.c.id)}">전화로</a>` : `<button class="sp-btn" data-sp="order" data-id="${esc(x.c.id)}">주문</button>`}
          <button class="sp-btn sp-dark" data-sp="c-visit" data-id="${esc(x.c.id)}">다녀옴</button></div>`).join('')
          : '<p class="sp-muted">오늘 꼭 들를 곳은 없어요. 거래처 카드에 방문 주기와 등급(A·B·C)을 넣으면 순서를 짜 드려요.</p>'}
        <p class="sp-note">'다녀옴'을 누르면 10초 기록 — 무슨 일이 있었는지가 남아 다음 방문 브리핑과 마감 보고에 그대로 쓰여요.</p>
      </section>`;
  }

  // ───────── 미수금 ─────────
  /** 최근 입금 줄 — 잘못 적었으면 되돌리기 (2026-12-24) */
  const payRow = (a, name) => `<div class="sp-stoprow"><span class="sp-rt"><b>${name ? esc(name) + ' · ' : ''}${Care.wonText(a.body.paid)}</b><small>${md(a.date)} 입금${a.body.late ? ' · 늦게 받음' : ''}</small></span><button class="sp-btn" data-sp="c-payundo" data-id="${esc(a.customerId)}" data-a="${esc(a.id)}">되돌리기</button></div>`;
  function payRecent() {
    const by = new Map(list().map(c => [c.id, c])), p = Care.payments(acts(), today()).filter(a => by.has(a.customerId)).slice(0, 5);
    return p.length ? `<section class="sp-card"><h2>최근 입금</h2>${p.map(a => payRow(a, by.get(a.customerId).name)).join('')}<p class="sp-muted small">금액을 잘못 적었으면 되돌리고 다시 넣으세요. 지웠던 외상이 원래 날짜로 돌아와요.</p></section>` : '';
  }
  /** 외상 금액과 기록을 함께 저장 — 기록이 실패하면 금액도 원래대로 */
  async function saveMoney(c, fields, body) {
    const old = c.fields; c.fields = fields;
    try { await SalesStore.updateCustomer(c); } catch (x) { c.fields = old; throw x; }
    try { await SalesStore.addActivity(c, 'memo', body, 'user', today()); }
    catch (x) { c.fields = old; await SalesStore.updateCustomer(c).catch(() => { }); throw x; }
  }
  function paidSheet(c) {
    const due = Care.toWon(Care.arOpen(c).reduce((n, x) => n + Number(x.a), 0));
    const read = v => Number(String(v).replace(/[^0-9]/g, '')) || 0;
    const say = n => { const m = Math.floor(n / 10000), w = n % 10000; return n ? `${m ? won(m) + '만' : ''}${m && w ? ' ' : ''}${w || !m ? won(w) : ''}${w ? '원' : ' 원'}` : ''; };
    const m = formSheet(`${esc(c.name)} · 입금 확인`, `<label class="sp-field"><span>받은 금액 (원)</span><input name="a" type="text" inputmode="numeric" maxlength="15" autocomplete="off" required value="${won(due)}"></label>
        <p class="sp-muted small" data-say></p>
        <label class="sp-chk"><input type="checkbox" name="late"> <span>약속한 날보다 늦게 받음</span></label>`, f => {
        const n = read(f.a.value); if (!(n > 0)) return '금액을 넣어 주세요';
        // 금액이 이상하면 한 번 더 확인 — 잘못 적어도 외상이 조용히 다 지워졌음 (2026-12-24 점검)
        if (f.dataset.sure !== String(n)) {
          const ask = n > due ? `받을 돈은 ${won(due)}원인데 ${won(n)}원을 적었어요. 더 받은 게 맞으면` : n < 1000 && due >= 1000 ? `${won(n)}원이라고 적었어요. ${won(n)}만 원이면 ${won(n * 10000)}으로 고쳐 주세요. ${won(n)}원이 맞으면` : '';
          if (ask) { f.dataset.sure = String(n); return ask + ' 저장을 한 번 더 눌러 주세요.'; }
        }
        const late = f.late.checked;
        K().act(async () => {
          const took = [], fields = Care.arPay(c.fields, n / 10000, c, took);
          if (late) fields.__miss = (Number(fields.__miss) || 0) + 1;
          await saveMoney(c, fields, { text: `입금 ${won(n)}원`, paid: n / 10000, took, late });
          K().closeModal(); K().toast(`입금 ${won(n)}원 · 남은 돈 ${Care.wonText(F(c).unpaid)}`);
        });
      }, `받을 돈 ${won(due)}원 · 오래된 외상부터 지워요`);
    const i = m.querySelector('[name=a]'), out = m.querySelector('[data-say]');
    const show = () => { const n = read(i.value), end = i.value.length - i.selectionEnd; i.value = n ? won(n) : ''; const at = Math.max(0, i.value.length - end); if (document.activeElement === i) i.setSelectionRange(at, at); out.textContent = say(n); m.querySelector('.sp-err').textContent = ''; };
    i.addEventListener('input', show); show(); i.select();
  }
  function payUndo(c, id) {
    const a = Care.payments(acts(), today(), c.id).find(x => x.id === id); if (!a) return K().toast('이미 되돌린 입금이에요');
    const back = a.body.took.reduce((n, x) => n + Number(x.a), 0), w = Care.wonText(a.body.paid);
    if (!confirm(`${c.name} 입금 ${U.jo(w, '을', '를')} 취소할까요? 받을 돈이 ${Care.wonText(back)} 다시 늘어나요.`)) return;
    K().act(async () => {
      const fields = Care.arUndo(c.fields, a.body.took, c, today());
      if (a.body.late) fields.__miss = Math.max(0, (Number(fields.__miss) || 0) - 1);
      await saveMoney(c, fields, { text: `입금 취소 ${w}`, payUndo: a.id });
      if (document.querySelector('.sp-modal')) { K().closeModal(); K().openCard(c.id); }
      K().toast(`입금을 되돌렸어요 · 받을 돈 ${Care.wonText(F(c).unpaid)}`);
    });
  }
  function arView() {
    const r = Care.receivables(list(), acts(), today());
    if (!r.n) return '<section class="sp-card"><h2>받을 돈</h2><p class="sp-muted">외상 주문을 받으면 여기에 나이별로 모여요. 주문 받기에서 \'외상\'을 체크하세요.</p></section>' + payRecent();
    const m = today().slice(0, 7);
    const sales = acts().filter(a => a.kind === 'visit' && a.body && a.body.order && String(a.date).startsWith(m)).reduce((n, a) => n + (a.body.order.total ? a.body.order.total / 10000 : Number(a.body.order.amount) || 0), 0);
    const bar = (v, cls) => v <= 0 ? '' : `<span class="${cls}" style="flex:${v}">${man(v)}만</span>`;
    const risky = r.list.filter(x => x.risk.length);
    return `
      <section class="sp-card"><h2>받을 돈 <b class="sp-bigline">${Care.wonText(r.total)}</b></h2>
        <p class="sp-muted small">거래처 ${r.n}곳${sales && r.total <= sales ? ` · 이번 달 매출의 ${Math.round(r.total * 100 / sales)}%` : ''}</p>
        <div class="sp-mix ar">${bar(r.b30, 'a')}${bar(r.b60, 'b')}${bar(r.over, 'c')}</div>
        <p class="sp-muted small">30일 안 · 31~60일 · 60일 넘음</p>
      </section>
      ${risky.slice(0, 2).map(x => `<section class="sp-card sp-risk"><h2>위험 신호 · ${esc(x.c.name)}</h2>
        <ul>${x.risk.map(s => `<li>${esc(s)}</li>`).join('')}</ul>
        <p class="sp-muted small">폐업 전 흔한 모습이에요. 외상을 멈추고 현금 · 카드로 바꾸는 걸 검토해 보세요.</p>
        <div class="sp-actions"><button class="sp-btn" data-sp="c-stop" data-id="${esc(x.c.id)}">${F(x.c).__creditStop ? '외상 멈춤 풀기' : '외상 멈춤 표시'}</button>${x.c.phone ? `<button class="sp-btn sp-dark" data-sp="c-armsg" data-id="${esc(x.c.id)}">사장님께 연락</button>` : ''}</div></section>`).join('')}
      <section class="sp-card"><h2>거래처별</h2>
        ${r.list.map(x => `<div class="sp-stoprow"><span class="sp-rt"><button class="sp-namebtn" data-sp="open" data-id="${esc(x.c.id)}"><b>${esc(x.c.name)}</b>${F(x.c).__creditStop ? ' <i class="sp-grade C">외상 멈춤</i>' : ''}</button><small>${Care.wonText(x.total)} · ${x.days}일째${x.risk.length ? ' · 위험 ' + x.risk.length : ''}</small></span>
          <button class="sp-btn" data-sp="c-paid" data-id="${esc(x.c.id)}">입금 확인</button></div>`).join('')}
        <p class="sp-tipline">밀린 기간에 맞춰 말투가 달라져요 (첫 안내 → 정중한 재요청 → 결제일 약속 받기). 매일 독촉 문자를 직접 쓰지 않아도 돼요.</p>
        ${r.list.filter(x => x.c.phone).length > 1 ? `<button class="sp-btn sp-gold sp-wide" data-sp="c-arall">${r.list.filter(x => x.c.phone).length}곳에 한 번에 보내기</button>` : ''}
      </section>${payRecent()}`;
  }

  // ───────── 이번 달 수주 (기업형) ─────────
  const target = () => Number(localStorage.getItem('sp_target_' + (SalesStore.me && SalesStore.me())) || 0);
  function pipeView() {
    const t = tpl(), pl = Care.pipeline(t, list(), acts(), today(), target());
    return `
      <section class="sp-card"><h2>이번 달 예상 수주 <b class="sp-bigline">${won(pl.expected)}만 원</b></h2>
        ${pl.target ? `<div class="sp-mix"><span class="a" style="flex:${pl.expected || 0.01}">예상 ${won(pl.expected)}</span><span class="c" style="flex:${pl.gap || 0.01}">모자람 ${won(pl.gap)}</span></div>
        <p class="sp-muted small">목표 ${won(pl.target)}만 원 · 수주 가능성을 곱해서 계산 <button class="sp-link" data-sp="c-target">목표 바꾸기</button></p>`
        : '<p class="sp-muted small">수주 가능성을 곱해서 계산 · <button class="sp-link" data-sp="c-target">이번 달 목표 넣기</button></p>'}
      </section>
      <section class="sp-card"><h2>이번 주 밀어야 할 딜</h2>
        ${pl.push.length ? pl.push.map(x => `<button class="sp-row" data-sp="open" data-id="${esc(x.c.id)}"><span class="sp-rt"><b>${esc(x.c.name)} · ${won(x.amount)}만</b><small>${esc(x.why)}</small></span><span class="sp-score warm"><b>${x.chance}%</b></span></button>`).join('') : `<p class="sp-muted">진행 중인 딜이 없어요</p>`}
      </section>
      <section class="sp-card"><h2>주간 보고 <span class="sp-muted">자동 작성</span></h2>
        <pre class="sp-report">${esc(b2bReport())}</pre>
        <p class="sp-note">미팅 뒤 1분 기록이 모여서 써져요. 금요일 보고서를 따로 쓰지 않아도 돼요.</p>
        <div class="sp-actions"><button class="sp-btn" data-sp="c-copyrep">복사</button><button class="sp-btn sp-dark" data-sp="c-sendrep">${solo() ? '공유하기' : '팀장에게 보내기'}</button></div>
      </section>`;
  }
  function b2bReport() {
    const t = tpl(), td = today(), ws = Care.weekStart(td), ids = new Set(list().map(c => c.id));
    const wk = acts().filter(a => ids.has(a.customerId) && a.date >= ws && a.date <= td);
    const name = id => (byId(id) || {}).name || '';
    const meet = wk.filter(a => a.body && a.body.meeting).length + wk.filter(a => a.kind === 'visit').length;
    const moves = wk.filter(a => a.kind === 'stage' && a.body && a.body.from);
    const win = T.winStage(t), wonN = moves.filter(a => a.body.to === win).length;
    const prop = moves.filter(a => /제안|견적/.test(a.body.to)).length;
    const stuck = list().filter(c => c.stage !== win && D.isYmd(c.lastActivityAt) && D.diff(td, c.lastActivityAt) >= 14);
    const next = list().filter(c => c.nextContact && c.nextContact.date > td && D.diff(c.nextContact.date, td) <= 10).sort((a, b) => (a.nextContact.date < b.nextContact.date ? -1 : 1));
    const L = [`[주간 보고 · ${md(ws)}~${md(td)}] ${(Store.profile() || {}).name || ''}`.trim(),
      `■ 미팅 ${meet} · 제안 ${prop} · 수주 ${wonN}`];
    if (moves.length) L.push('■ 진전: ' + moves.slice(0, 4).map(a => { const mt = wk.find(x => x.customerId === a.customerId && x.body && x.body.meeting && x.body.meeting.budget); return `${name(a.customerId)} ${a.body.from} → ${a.body.to}${mt ? ` (예산 ${won(mt.body.meeting.budget)}만 이하 확인)` : ''}`; }).join(', '));
    if (stuck.length) L.push('■ 막힘: ' + stuck.slice(0, 3).map(c => `${c.name} ${Math.floor(D.diff(td, c.lastActivityAt) / 7)}주째 답 없음`).join(', '));
    if (next.length) L.push('■ 다음 주: ' + next.slice(0, 4).map(c => `${c.name} ${c.nextContact.task}`).join(' · '));
    const pl = Care.pipeline(t, list(), acts(), td, target());
    L.push(`■ 이번 달 예상 수주 ${won(pl.expected)}만 원${pl.target ? ` (목표 ${won(pl.target)}만 · 모자람 ${won(pl.gap)}만)` : ''}`);
    return L.join('\n');
  }

  // ───────── 고객 한 장 (카드 몸통) ─────────
  function refBadge(c) {
    const n = list().filter(x => Care.plain(F(x).referrer) === Care.plain(c.name)).length;
    return n ? `<span class="sp-temp ref">소개해 준 사람 ${n}명</span>` : '';
  }
  function cardBody(c) {
    const t = tpl(), td = today(), ty = type(), all = acts().filter(a => a.customerId === c.id);
    const mem = Care.memos(c, acts(), 4), talk = Care.talk(t, c, acts(), td);
    const facts = t.fields.filter(f => f.key !== 'referrer').map(f => [f.label, F(c)[f.key]]).filter(([, v]) => v !== undefined && v !== null && v !== '');
    const fu = T.followups(t, c, td).filter(f => f.ruleId !== 'vow' && D.diff(f.date, td) <= 60).slice(0, 3);
    const care = Care.careSteps(t, c, acts(), td);
    const parts = [];
    parts.push(`<section class="sp-sec"><h3>30초 브리핑 <span class="sp-muted">지난 기록 ${all.length}건에서 정리</span></h3>
      ${facts.length ? `<dl class="sp-facts">${facts.slice(0, 5).map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(D.isYmd(v) ? v.replace(/-/g, '.') : v)}</dd>`).join('')}</dl>` : ''}
      ${mem.length ? `<p class="sp-memlabel">기억할 것</p><ul class="sp-mem">${mem.map(m => `<li>${esc(m.text)} <small>(${md(m.date)})</small></li>`).join('')}</ul>` : '<p class="sp-muted small">통화 뒤 한마디만 남기면 고객이 한 말이 여기에 쌓여요</p>'}
      ${talk.length ? `<p class="sp-talk"><b>오늘 꺼낼 말</b> ${talk.map(esc).join(' → ')} <small>(기록 보고 고른 제안)</small></p>` : ''}
    </section>`);
    if (fu.length || care.some(s => s.state === 'due')) parts.push(`<section class="sp-sec"><h3>다음 할 일</h3>
      ${fu.map(f => `<div class="sp-todo ${f.overdue ? 'late' : ''}"><b>${f.date === td ? '오늘' : md(f.date)}</b><span>${esc(f.task)}${f.ruleId !== 'next' ? ' <small>(자동)</small>' : ''}</span></div>`).join('')}
    </section>`);
    if (window.VowUI) parts.push(VowUI.cardSec(c));
    if (ty === 'personal') parts.push(personalSecs(t, c, care));
    if (ty === 'route') parts.push(routeSecs(t, c));
    if (ty === 'b2b') parts.push(b2bSecs(t, c));
    if (window.PropUI) parts.push(PropUI.cardSec(c));
    if (window.LostUI) parts.push(LostUI.cardLink(c));
    if (window.CallUI) parts.push(CallUI.cardSec(c));
    if (window.PackUI) parts.push(PackUI.cardSecs(c));   // 업종 서랍
    const recent = all.filter(a => a.kind !== 'call').slice().sort((a, b) => (a.date < b.date ? 1 : -1)).slice(0, 6);
    // 기록이 하나도 없으면 칸을 통째로 숨김 — 빈 칸이 자리만 차지 (2026-12-19 점검)
    if (recent.length) parts.push(`<section class="sp-sec"><h3>지나온 기록 <span class="sp-muted">입력은 거의 자동</span></h3>
      ${recent.map(a => `<div class="sp-act"><b>${esc(md(a.date))}</b><span>${esc(K().actText(a))}</span><em class="${a.by}">${a.by === 'auto' ? '자동' : '직접'}</em></div>`).join('')}
      ${all.length > 6 && recent.length === 6 ? `<p class="sp-muted small">전체 ${all.length}건</p>` : ''}
    </section>`);
    // 팀 소속: 누가 보는 고객인지 (회사 고객은 팀장도 봄 · 개인 고객은 나만)
    if (K().teamId()) parts.push(c.owner === 'company'
      ? `<p class="sp-own"><span>🏢 회사 고객 · 팀장도 함께 봐요</span></p>`
      : `<p class="sp-own"><span>🔒 개인 고객 · 나만 봐요</span><button class="sp-link" data-sp="c-share" data-id="${esc(c.id)}">회사와 공유</button></p>`);
    return parts.join('');
  }

  function personalSecs(t, c, care) {
    const out = [], base = t.base || t.id, wi = t.stages.indexOf(T.winStage(t));
    if ((base === 'auto') && t.stages.indexOf(c.stage) >= t.stages.indexOf(T.st(t, '계약')) && Care.ship(c).at < Care.SHIP.length) out.push(`<section class="sp-sec">${shipCard(c).replace('<section class="sp-card">', '<div>').replace(/<\/section>$/, '</div>').replace('<h2>', '<h3>출고 진행판 · ').replace('</h2>', '</h3>')}</section>`);
    if (care.length) out.push(`<section class="sp-sec"><h3>계약 후 관리 일정 <span class="sp-muted">자동으로 깔려요</span></h3>
      <ol class="sp-care">${care.map(s => `<li class="${s.state}"><b>${s.days >= 365 ? Math.round(s.days / 365) + '년' : s.days >= 30 ? Math.round(s.days / 30) + '개월' : s.days + '일'}</b><span>${esc(s.label)}<small>${s.state === 'done' ? '연락함' : s.state === 'due' ? (s.date === today() ? '오늘' : md(s.date) + ' · 연락할 때') : md(s.date)}</small></span>
        ${s.state === 'due' && c.phone ? `<button class="sp-btn" data-sp="msg" data-id="${esc(c.id)}">문자</button>` : ''}</li>`).join('')}</ol>
      <p class="sp-muted small">매년 생일 · 명절 · 갱신 30일 전은 자동 반복돼요</p></section>`);
    if (base === 'insurance' && t.stages.indexOf(c.stage) >= wi) {
      const cl = F(c).__claim;
      out.push(`<section class="sp-sec"><h3>보험금 청구 도움 <span class="sp-muted">도운 횟수 ${Number(F(c).__claims) || 0}번</span></h3>
        ${cl ? `${[['receipt', '진료비 영수증 받음'], ['detail', '진료비 세부내역서 받음'], ['submit', '보험사 접수']].map(([k, l]) => `<label class="sp-chk"><input type="checkbox" data-sp="c-claim" data-id="${esc(c.id)}" data-k="${k}" ${cl[k] ? 'checked' : ''}><span>${l}${cl[k] && k === 'submit' ? ` · ${md(cl[k])} <small>3일 뒤 결과 확인 알림</small>` : ''}</span></label>`).join('')}
          <button class="sp-link" data-sp="c-claimdone" data-id="${esc(c.id)}">청구 끝 · 정리하기</button>`
        : `<p class="sp-muted small">고객이 "병원 다녀왔어요" 하면 받을 서류와 진행을 여기에 남겨요. 청구를 도와준 고객이 소개를 가장 많이 해 줘요.</p><button class="sp-btn" data-sp="c-claimstart" data-id="${esc(c.id)}">청구 도움 시작</button>`}
      </section>`);
    }
    const fam = F(c).__family || [];
    out.push(`<section class="sp-sec"><h3>가족 · 관계</h3>
      ${fam.map((x, i) => `<div class="sp-fam"><b>${esc(x.rel)}${x.name ? ' · ' + esc(x.name) : ''}</b><span>${x.has ? esc(x.has === true ? '가입 · 구매함' : x.has) : '<em>다음 기회</em>'}</span><button class="sp-link" data-sp="c-famdel" data-id="${esc(c.id)}" data-i="${i}">빼기</button></div>`).join('')}
      ${F(c).referrer ? `<div class="sp-fam"><b>소개해 준 분</b><span>${esc(F(c).referrer)}</span></div>` : ''}
      ${list().filter(x => Care.plain(F(x).referrer) === Care.plain(c.name)).map(x => `<div class="sp-fam"><b>소개 →</b><span>${esc(x.name)} · ${esc(x.stage)}</span></div>`).join('')}
      <button class="sp-link" data-sp="c-famadd" data-id="${esc(c.id)}">+ 가족 더하기</button>
      ${Care.familyChances(c).length ? `<p class="sp-tipline">다음 기회 · ${Care.familyChances(c).map(x => esc(x.rel)).join(' · ')}</p>` : ''}
    </section>`);
    return out.join('');
  }

  function routeSecs(t, c) {
    const g = Care.grade(c), ar = Care.arOpen(c), td = today();
    const prices = F(c).__prices || {};
    const lastV = Care.lastVisit(acts(), c);
    const tags = acts().filter(a => a.customerId === c.id && a.kind === 'visit' && a.body && a.body.tags && a.body.tags.length).slice(0, 3);
    return `<section class="sp-sec"><h3>거래처 등급 <span class="sp-muted">A 중요 · B 보통 · C 전화로도 됨</span></h3>
        <div class="sp-chips">${['A', 'B', 'C'].map(x => `<button type="button" class="sp-chip ${g === x ? 'on' : ''}" data-sp="c-grade" data-id="${esc(c.id)}" data-v="${x}">${x}급</button>`).join('')}</div>
        <p class="sp-muted small">마지막 방문 ${lastV ? md(lastV) + ` (${D.diff(td, lastV)}일 전)` : '기록 없음'}</p>
        ${tags.length ? `<p class="sp-memlabel">최근 방문에서</p><ul class="sp-mem">${tags.map(a => `<li>${md(a.date)} ${esc(a.body.tags.join(' · '))}${a.body.text ? ' — ' + esc(a.body.text) : ''}</li>`).join('')}</ul>` : ''}
        <button class="sp-btn sp-dark sp-wide" data-sp="c-visit" data-id="${esc(c.id)}">다녀옴 · 10초 기록</button></section>
      <section class="sp-sec"><h3>받을 돈 ${ar.length ? `<b class="late">${Care.wonText(ar.reduce((n, x) => n + x.a, 0))}</b>` : ''}</h3>
        ${ar.length ? ar.map(x => `<div class="sp-todo"><b>${md(x.d)}</b><span>${Care.wonText(x.a)} · ${D.diff(td, x.d)}일째</span></div>`).join('') : '<p class="sp-muted small">외상 없음</p>'}
        <div class="sp-actions">${ar.length ? `<button class="sp-btn" data-sp="c-paid" data-id="${esc(c.id)}">입금 확인</button>` : ''}<button class="sp-btn" data-sp="c-stop" data-id="${esc(c.id)}">${F(c).__creditStop ? '외상 멈춤 풀기' : '외상 멈춤 표시'}</button>${ar.length && c.phone ? `<button class="sp-btn" data-sp="c-armsg" data-id="${esc(c.id)}">입금 요청 글</button>` : ''}</div>
        ${Care.payments(acts(), td, c.id).slice(0, 3).map(a => payRow(a)).join('')}</section>
      <section class="sp-sec"><h3>단가표 <span class="sp-muted">주문서 금액에 써요</span></h3>
        ${Object.keys(prices).length ? `<div class="sp-prices">${Object.entries(prices).map(([k, v]) => `<span>${esc(k)} <b>${won(v)}원</b> <button class="sp-link" data-sp="c-pricedel" data-id="${esc(c.id)}" data-k="${esc(k)}">빼기</button></span>`).join('')}</div>` : '<p class="sp-muted small">품목별 단가를 넣어 두면 카톡 주문을 붙여넣을 때 금액까지 계산돼요</p>'}
        <button class="sp-link" data-sp="c-priceadd" data-id="${esc(c.id)}">+ 단가 넣기</button></section>`;
  }

  function b2bSecs(t, c) {
    const td = today(), warn = Care.dealWarn(t, c, acts(), td), people = F(c).__people || [];
    const meets = acts().filter(a => a.customerId === c.id && a.body && a.body.meeting).slice(0, 3);
    const concerns = [...new Set(meets.flatMap(a => a.body.meeting.concerns || []))];
    const si = t.stages.indexOf(c.stage);
    return `<section class="sp-sec"><div class="sp-dealtop"><div><b>${won(F(c).amount)}만 원</b><small>${esc(F(c).closeBy ? '결정 ' + md(F(c).closeBy) : '결정일 미정')}</small></div>${si >= t.stages.indexOf(Care.winOf ? Care.winOf(t) : t.stages[t.stages.length - 1]) && si >= 0 ? `<div class="sp-chance"><b>✓</b><small>${esc(c.stage)} 완료</small></div>` : `<div class="sp-chance"><b>${parseInt(F(c).chance, 10) || 0}%</b><small>수주 가능성</small></div>`}</div>
        <div class="sp-steps">${t.stages.map((s, i) => `<span class="${i <= si ? 'on' : ''}">${esc(s)}</span>`).join('')}</div></section>
      ${warn.map(w => `<section class="sp-sec sp-risk"><h3>이 딜이 멈출 수 있어요</h3><p>${esc(w.text)}</p><p class="sp-tipline">→ ${esc(w.act)}</p></section>`).join('')}
      <section class="sp-sec"><h3>사람 지도</h3>
        ${people.length ? people.map((p, i) => `<div class="sp-person ${p.role === '결정권자' ? 'boss' : ''}"><span><b>${esc(p.name)}</b><small>${esc(p.role)}${p.side === 'ours' ? ' · 우리 편' : p.side === 'against' ? ' · 다른 곳 편' : ''}</small></span>
          <button class="sp-chip ${p.met ? 'on' : ''}" data-sp="c-met" data-id="${esc(c.id)}" data-i="${i}">${p.met ? '만남' : '만난 적 없음'}</button><button class="sp-link" data-sp="c-pdel" data-id="${esc(c.id)}" data-i="${i}">빼기</button></div>`).join('')
          : `<p class="sp-muted small">${F(c).contacts ? esc(F(c).contacts) + ' — ' : ''}미팅 기록에서 이름 · 직함을 찾아 자동으로 채워요</p>`}
        <button class="sp-link" data-sp="c-padd" data-id="${esc(c.id)}">+ 사람 더하기</button></section>
      <section class="sp-sec"><h3>미팅 전 준비 <span class="sp-muted">자동</span></h3>
        ${meets.length ? `<ul class="sp-mem">${meets.map(a => `<li>${md(a.date)} ${esc(a.body.meeting.text.slice(0, 60))}</li>`).join('')}</ul>` : '<p class="sp-muted small">미팅이 끝나면 \'미팅 기록\'으로 1분만 말해 주세요. 예산 · 결정권자 · 다음 단계가 저절로 정리돼요.</p>'}
        ${concerns.length ? `<p class="sp-talk"><b>걸린 점</b> ${concerns.map(esc).join(' · ')}</p>` : ''}
        ${F(c).competitor ? `<p class="sp-muted small">경쟁: ${esc(F(c).competitor)}</p>` : ''}
      </section>`;
  }

  // ───────── 홈 ─────────
  function home() {
    if (typeof Sales === 'undefined' || !SalesStore.loaded || !S().templateId) return '';
    const t = tpl(), td = today(), ty = type(), noun = T.type(t).noun;
    const all = picks(), rest = resting(), pk = rest ? all.filter(p => p.must) : all, hid = all.length - pk.length, visits = Store.byDate(td).filter(s => s.status !== 'cancelled' && s.category === 'external').length;
    const cool = list().filter(c => Care.temp(t, c, acts(), td).cooling).length;
    const me = ((Store.profile() || {}).name || '').replace(/\s/g, '');
    const first = me ? me.slice(-2) : '';
    const wk = Care.week(t, list(), acts(), td);
    const rows = pk.slice(0, 5).map(p => {
      if (rest) p.why = p.must;
      const c = p.c, mem = Care.memos(c, acts(), 2);
      return `<div class="sp-pk"><button class="sp-pkhead" data-opencust="${esc(c.id)}">${av(c)}<span class="sp-rt"><b>${esc(c.name)} ${tempChip(p.temp)}</b><small>${esc(p.why)}</small></span></button>
        ${mem.length ? `<p class="sp-memline"><b>기억할 것</b> ${mem.map(m => esc(m.text)).join(' · ')}</p>` : ''}
        <div class="sp-pkbtns">${c.phone ? `<a class="sp-btn" href="tel:${esc(c.phone.replace(/[^0-9+]/g, ''))}" data-care="call" data-id="${esc(c.id)}">전화</a><button class="sp-btn" data-care="msg" data-id="${esc(c.id)}">메시지</button>` : ''}<button class="sp-btn" data-care="later" data-id="${esc(c.id)}">미루기</button></div></div>`;
    }).join('');
    const typeCard = ty === 'route' ? routeHome(t, td) : ty === 'b2b' ? b2bHome(t, td) : personalHome(t, td);
    let teamNote = false; try { teamNote = !!K().teamId() && localStorage.getItem('sp_team_note_v1') !== '1'; } catch { /* */ }
    return `${teamNote ? `<section class="sp-card sp-sample"><b>팀 안내</b><p class="sp-muted">내가 등록한 ${esc(U.jo(noun, '은', '는'))} 기본으로 <b>팀장도 함께 봐요</b>. 가족 · 지인처럼 나만 볼 분은 등록할 때 '개인 고객'에 체크해 주세요. 회사를 그만두면 회사 고객은 팀장에게 넘어가요.</p><button class="sp-btn sp-wide" data-care="teamok">알겠어요</button></section>` : ''}
      <section class="sp-card sp-today"><h2>오늘 — 연락할 사람</h2>
        ${rest ? `<p class="sp-hi">오늘은 쉬는 날이에요 (${esc(rest)})${pk.length ? `<br>급한 <b>${pk.length}${unit()}</b>만 챙기면 돼요` : '<br>급한 연락은 없어요. 푹 쉬세요'}</p>` : `<p class="sp-hi">${first ? esc(first) + '님, ' : ''}오늘은 <b>${pk.length}${unit()}</b>${pk.length ? (unit() === '명' ? '에게' : '에') + ' 연락하면 돼요' : ' — 급한 연락은 없어요'}</p>`}
        <div class="sp-tri"><div><b>${pk.length}</b><small>연락</small></div><div><b>${visits}</b><small>${esc(T.word(t, 'visit'))}</small></div><div class="${cool ? 'late' : ''}"><b>${cool}</b><small>식는 중</small></div></div>
        ${rest && !pk.length ? '' : pk.length ? `<p class="sp-muted small">${rest ? '오늘 하기로 한 연락 · 생일처럼 미루면 안 되는 것만 골랐어요' : '급한 순서대로 골랐어요'}</p>${rows}` : `<p class="sp-muted small">지난 약속 · 오늘 약속 · 식는 ${esc(noun)} · 관리 일정이 생기면 여기에 모여요</p>`}
        ${!list().length ? `<button class="sp-btn sp-gold sp-wide" data-care="sample">예시 ${esc(noun)} 넣고 모든 기능 둘러보기</button><p class="sp-muted small">가상 ${esc(noun)} · 기록 · 오늘 일정이 들어가요. 고객 탭에서 한 번에 지울 수 있어요.</p>` : ''}
        ${pk.length > 5 ? `<button class="sp-btn sp-wide" data-care="view" data-v="temp">${pk.length - 5}${unit()} 더 보기 · ${esc(pk.slice(5, 7).map(p => p.c.name).join(', '))}</button>` : ''}
        ${pk.filter(p => p.c.phone).length > 1 ? `<button class="sp-btn sp-gold sp-wide" data-care="sendall">${pk.filter(p => p.c.phone).length}${toWhom()} 메시지 한 번에</button>` : ''}
        ${rest ? `<div class="sp-rest">${hid ? `<p class="sp-muted small">나머지 ${hid}${unit()}은 ${esc(Care.dayLabel(OffDays.nextWork(td, offSet())))}에 다시 보여 드려요</p>` : ''}<button class="sp-btn sp-wide" data-care="workday">오늘은 일해요${hid ? ' · 모두 보기' : ''}</button><p class="sp-muted small">쉬는 날은 '내 정보'에서 바꿀 수 있어요</p></div>` : ''}
        ${window.CallUI && !rest ? CallUI.homeLine() : ''}
      </section>
      ${window.VowUI ? VowUI.home() : ''}
      ${typeCard}
      ${window.PackUI ? PackUI.home() : ''}
      <button class="sp-weekline" data-care="week"><b>이번 주 지금까지</b><span>연락 ${wk.contacts}명 · 놓친 약속 ${wk.missed} · 기록 하루 ${wk.recordMin}분</span><i>›</i></button>`;
  }
  function personalHome(t) {
    const g = Care.referrals(t, list()).filter(x => x.customer && x.customer.nextContact && /소개 감사/.test(x.customer.nextContact.task));
    const careDue = list().filter(c => Care.careSteps(t, c, acts(), today()).some(s => s.state === 'due')).length;
    const st = Sales.stats() || {}, ren = st.renewals || [];
    if (!careDue && !ren.length && !g.length) return '';
    return `<section class="sp-card"><h2>챙길 날 <span class="sp-muted">자동</span></h2>
      ${careDue ? `<button class="sp-due" data-care="view" data-v="temp"><b>${careDue}명</b><span>계약 후 관리 연락할 때</span></button>` : ''}
      ${ren.slice(0, 3).map(x => `<button class="sp-due" data-opencust="${esc(x.id)}"><b>${md(x.date)}</b><span>${esc(x.name)} — ${esc(x.label)}</span></button>`).join('')}
      ${g.length ? `<button class="sp-due" data-care="view" data-v="ref"><b>소개</b><span>${esc(g.map(x => x.name).join(', '))}님께 감사 연락</span></button>` : ''}
    </section>`;
  }
  function routeHome(t, td) {
    const rt = Care.routeToday(t, list(), acts(), td), r = Care.receivables(list(), acts(), td), mix = Care.visitMix(list(), acts(), td);
    const risky = r.list.filter(x => x.risk.length).length;
    return `<section class="sp-card"><h2>오늘 들를 곳 <span class="sp-muted">${rt.length}곳 · 중요 거래처 먼저</span></h2>
        ${rt.slice(0, 4).map((x, i) => `<button class="sp-due" data-opencust="${esc(x.c.id)}"><b>${i + 1} <i class="sp-grade ${x.grade}">${x.grade}</i></b><span>${esc(x.c.name)} <small class="sp-muted">${esc(x.why.join(' · '))}</small></span></button>`).join('') || '<p class="sp-muted small">오늘 꼭 들를 곳은 없어요</p>'}
        ${mix.cBias || mix.warn.length ? `<p class="sp-tipline">${mix.cBias ? '가기 편한 C급에 시간이 많이 가고 있어요. ' : ''}${mix.warn.length ? `A급 ${mix.warn.length}곳이 3주째 방문 없음` : ''}</p>` : ''}
        <button class="sp-btn sp-wide" data-care="view" data-v="route">순서 · 방문 비중 보기</button></section>
      <div class="sp-kpis"><button class="sp-card sp-kpi" data-care="view" data-v="ar"><h2>받을 돈</h2><p class="sp-big">${man(r.total)}<small>만 원</small></p><p class="sp-muted small">${r.n}곳${risky ? ` · <b class="late">위험 ${risky}</b>` : ''}</p></button>
        <section class="sp-card"><h2>납품 예정</h2><p class="sp-big">${((Sales.stats() || {}).deliveries || []).length}<small>건 · 3일 안</small></p></section></div>`;
  }
  function b2bHome(t, td) {
    const pl = Care.pipeline(t, list(), acts(), td, target());
    return `<button class="sp-card sp-kpi sp-wide" data-care="view" data-v="pipe"><h2>이번 달 예상 수주</h2><p class="sp-big">${won(pl.expected)}<small>만 원${pl.target ? ` · 목표 ${won(pl.target)}` : ''}</small></p>
        ${pl.push.slice(0, 2).map(x => `<p class="sp-muted small">· ${esc(x.c.name)} ${won(x.amount)}만 ${x.chance}% — ${esc(x.why)}</p>`).join('')}</button>`;
  }
  function bindHome(root) {
    if (root._careBound) return; root._careBound = true;
    root.addEventListener('click', e => {
      const el = e.target.closest('[data-care]'); if (!el) return;
      const k = el.dataset.care, c = el.dataset.id && byId(el.dataset.id);
      if (k === 'call' && c) K().markCall(c.id);   // 전화 앱은 그대로 열림
      else if (k === 'msg' && c) K().reviewSend([{ c, reason: K().reasonOf(c) }], 'care', '');
      else if (k === 'later' && c) laterSheet(c);
      else if (k === 'view') { K().setView(el.dataset.v); App.go('customers'); }
      else if (k === 'sample') K().act(async () => { const n = await K().insertSamples(K().S().templateId); K().toast(`예시 ${n}${unit()}을 넣었어요`); App.render(); });
      else if (k === 'teamok') { try { localStorage.setItem('sp_team_note_v1', '1'); } catch { /* */ } App.render(); }
      else if (k === 'week') weekSheet();
      else if (k === 'workday') { try { localStorage.setItem(WORK_KEY, today()); } catch { /* */ } K().rerender(); }
      else if (k === 'sendall') { const it = picks().filter(p => p.c.phone && (!resting() || p.must)).slice(0, 50).map(p => ({ c: p.c, reason: K().reasonOf(p.c) })); K().reviewSend(it, 'care', ''); }
    });
  }

  // ───────── 이번 주 효율 ─────────
  function weekSheet() {
    const t = tpl(), td = today(), w = Care.week(t, list(), acts(), td), lift = type() === 'personal' ? Care.referralLift(t, list()) : null;
    const h = Math.floor(w.saved / 60), mi = w.saved % 60;
    const st = t.stages, wi = st.indexOf(T.winStage(t)), pre = st[Math.max(0, wi - 1)];
    const month = acts().filter(a => a.kind === 'stage' && String(a.date).startsWith(td.slice(0, 7)) && a.body);
    const toPre = month.filter(a => a.body.to === pre).length, toWin = month.filter(a => a.body.to === st[wi]).length;
    const conv = toPre >= 3 ? Math.round(toWin * 100 / toPre) : null;
    const tip = lift && lift.times && lift.times >= 1.3 ? `소개로 온 ${esc(T.type(t).noun)} 계약률이 <b>${lift.times}배</b>예요. 소개해 준 분께 감사 연락을 먼저 해 보세요.`
      : w.missed ? `지난 약속 ${w.missed}건이 남아 있어요. 오늘 연락할 사람 맨 위부터 정리해 보세요.`
      : type() === 'route' ? 'A급 거래처 방문 비중을 50%에 맞춰 보세요. 순서는 \'오늘 순서\'에서 짜 드려요.'
      : type() === 'b2b' ? '결정권자를 아직 못 만난 딜부터 미팅을 잡아 보세요.'
      : '식는 고객에게 짧은 안부 한 통이 가장 효과가 좋아요.';
    const text = [`[이번 주 · ${md(w.from)}~${md(td)}] ${(Store.profile() || {}).name || ''}`.trim(),
      `■ 연락한 ${T.type(t).noun} ${w.contacts}명 (지난주 ${w.last}명)`, `■ 놓친 약속 ${w.missed}건 · 만기 · 날짜 챙김 ${w.kept}건`,
      `■ 통화 ${w.calls} · 메시지 ${w.msgs} · 방문 ${w.visits}`,
      Object.keys(w.moves).length ? '■ 단계 이동: ' + Object.entries(w.moves).map(([k, v]) => `${k} ${v}`).join(' · ') : ''].filter(Boolean).join('\n');
    const m = K().modal(`<h2>이번 주 — 효율이 숫자로</h2><p class="sp-muted">${md(w.from)}~${md(td)}</p>
      <p class="sp-saved">${w.saved ? `이번 주, 세일즈플래너가 <b>${h ? h + '시간 ' : ''}${mi}분</b>을 아껴 줬어요<br><small>기록 · 일정 계산 · 메시지 초안 시간 기준 (추정)</small>` : '이번 주는 이제 시작이에요<br><small>통화 · 방문을 기록하면 아낀 시간을 여기에 보여 드려요</small>'}</p>
      <div class="sp-kpis">
        <section class="sp-card"><h2>연락한 ${esc(T.type(t).noun)}</h2><p class="sp-big">${w.contacts}<small>${unit()}</small></p><p class="sp-muted small">지난주보다 ${w.contacts - w.last >= 0 ? '+' : ''}${w.contacts - w.last}</p></section>
        <section class="sp-card"><h2>놓친 약속</h2><p class="sp-big ${w.missed ? 'late' : ''}">${w.missed}<small>건</small></p></section>
        <section class="sp-card"><h2>챙긴 만기 · 날짜</h2><p class="sp-big">${w.kept}<small>건</small></p></section>
        <section class="sp-card"><h2>하루 기록 시간</h2><p class="sp-big">${w.recordMin}<small>분</small></p><p class="sp-muted small">통화 뒤 한 번 누르기</p></section>
      </div>
      ${Object.keys(w.moves).length ? `<h3>단계별 움직임</h3><div class="sp-movebar">${st.filter(s => w.moves[s]).map(s => `<span><b>${w.moves[s]}</b>${esc(s)}</span>`).join('')}</div>` : ''}
      ${conv != null ? `<p class="sp-muted small">${esc(pre)} → ${esc(st[wi])} 넘어가는 비율 ${conv}% (이번 달)</p>` : ''}
      <p class="sp-tipline"><b>다음 주 한 가지만</b><br>${tip}</p>
      <div class="sp-actions"><button class="sp-btn" data-sp="close">닫기</button><button class="sp-btn sp-dark" data-wsend>${solo() ? '공유하기' : '팀장에게 주간 보고 보내기'}</button></div>
      <p class="sp-muted small">이 숫자 그대로 · 따로 쓸 필요 없음</p>`);
    m.querySelector('[data-wsend]').onclick = e => U.once(e.currentTarget, () => sendReport(text));
  }
  const solo = () => typeof App !== 'undefined' && App.solo();   // 혼자 쓰면 보낼 팀장이 없음 → 카카오톡 · 문자로 공유
  async function sendReport(text) {
    if (solo()) return App.share(text);
    try { await Store.send(text.slice(0, 1000)); K().closeModal(); K().toast('세일즈톡으로 보냈어요'); }
    catch (e) { try { await navigator.clipboard.writeText(text); K().toast('보내지 못해서 복사해 뒀어요: ' + (e.message || e)); } catch { K().toast('보내지 못했어요'); } }
  }

  // ───────── 작은 입력창들 ─────────
  function formSheet(title, fieldsHtml, onSave, hint) {
    const m = K().modal(`<h2>${title}</h2>${hint ? `<p class="sp-muted">${hint}</p>` : ''}<form>${fieldsHtml}<div class="sp-err" aria-live="polite"></div>
      <div class="sp-actions"><button type="button" class="sp-btn" data-sp="close">닫기</button><button class="sp-btn sp-dark">저장</button></div></form>`);
    const f = m.querySelector('form');
    f.onsubmit = e => { e.preventDefault(); const err = onSave(f); if (typeof err === 'string') m.querySelector('.sp-err').textContent = err; };
    const first = f.querySelector('input,select,textarea'); if (first) first.focus();
    return m;
  }
  /** 가족 관계를 눌러서 고르기 (직접 써도 됨) */
  function relChips(m) {
    const i = m.querySelector('[name=rel]'); i.blur();   // 자판이 먼저 올라와 단추를 가리지 않게
    i.closest('label').insertAdjacentHTML('beforebegin', `<div class="sp-chips sp-rels">${['배우자', '아들', '딸', '아버지', '어머니', '형제자매'].map(x => `<button type="button" class="sp-chip" data-rel="${x}">${x}</button>`).join('')}</div>`);
    const sync = () => m.querySelectorAll('[data-rel]').forEach(b => { b.classList.toggle('on', b.dataset.rel === i.value.trim()); });
    m.querySelectorAll('[data-rel]').forEach(b => { b.onclick = () => { i.value = b.dataset.rel; sync(); }; });
    i.addEventListener('input', sync);
  }
  /** 고객 고치고 저장 → 카드 다시 열기 */
  function saveAndReopen(c, mut, msg) {
    K().act(async () => { await mut(); await SalesStore.updateCustomer(c); K().closeModal(); K().openCard(c.id); if (msg) K().toast(msg); });
  }
  const setF = (c, patch) => { c.fields = Object.assign({}, c.fields, patch); };

  // 방문 10초 기록 (순회형)
  function visitSheet(id) {
    const c = byId(id); if (!c) return;
    const m = K().modal(`<h2>${esc(c.name)} · 다녀왔어요</h2><p class="sp-muted">해당하는 것만 누르고 저장 — 10초면 끝나요</p>
      <div class="sp-chips">${Care.VISIT_TAGS.map(x => `<button type="button" class="sp-chip" data-tag="${esc(x)}">${esc(x)}</button>`).join('')}</div>
      <div class="sp-again" hidden><p class="sp-memlabel">언제 다시 갈까요?</p><div class="sp-chips">${Care.againDays(today()).map(([l, d]) => `<button type="button" class="sp-chip" data-again="${d}">${esc(l)}</button>`).join('')}<button type="button" class="sp-chip" data-again="">원래 주기대로</button></div></div>
      <label class="sp-field"><span>한마디 (선택)</span><input name="t" maxlength="80" placeholder="예: 경쟁사 신제품 샘플 두고 감"></label>
      <div class="sp-actions"><button class="sp-btn" data-sp="close">닫기</button>${type() === 'route' ? `<button class="sp-btn sp-gold" data-ord>주문도 받기</button>` : ''}<button class="sp-btn sp-dark" data-save>저장</button></div>`);
    const on = new Set(), days = Care.againDays(today()), box = m.querySelector('.sp-again');
    let to = (days.find(x => !/토/.test(x[0])) || days[0])[1];
    const paint = () => {
      m.querySelectorAll('[data-tag]').forEach(b => b.classList.toggle('on', on.has(b.dataset.tag)));
      m.querySelectorAll('[data-again]').forEach(b => b.classList.toggle('on', b.dataset.again === to));
      box.hidden = !on.has('못 만남');
    };
    m.querySelectorAll('[data-tag]').forEach(b => b.onclick = () => {
      const v = b.dataset.tag, not = { '만남': '못 만남', '못 만남': '만남' }[v];
      if (on.has(v)) on.delete(v); else { on.add(v); if (not) on.delete(not); }   // 둘은 함께 고를 수 없음
      paint();
    });
    m.querySelectorAll('[data-again]').forEach(b => b.onclick = () => { to = b.dataset.again; paint(); });
    const save = then => K().act(async () => {
      await SalesStore.addActivity(c, 'visit', { tags: [...on], text: m.querySelector('[name=t]').value.trim() }, 'user', today());
      const miss = on.has('못 만남') && to;
      setF(c, { __snooze: null, __again: miss ? { from: today(), to } : null }); await SalesStore.updateCustomer(c); K().closeModal();
      K().toast(miss ? `${Care.dayLabel(to)} '오늘 들를 곳'에 다시 넣어 드릴게요` : '방문을 기록했어요'); if (then) then();
    });
    m.querySelector('[data-save]').onclick = () => save();
    const o = m.querySelector('[data-ord]'); if (o) o.onclick = () => save(() => orderSheet(c.id));
  }

  // 카톡 주문 붙여넣기 (순회형)
  const ORDER_UNITS = ['박스', '개', 'kg', '단', '봉', '병', '캔', '포', '포대', '판', '통', '팩', '망', '묶음'];
  function orderSheet(id) {
    const c = byId(id); if (!c) return;
    const hist = acts().filter(a => a.customerId === c.id && a.kind === 'visit' && a.body && a.body.order && a.body.order.list).map(a => ({ items: a.body.order.list }));
    const m = K().modal(`<h2>${esc(c.name)} 주문</h2>
      <p class="sp-muted">카톡 · 문자로 온 주문을 그대로 붙여넣으세요. 품목 · 수량 · 날짜를 정리하고 확인 문자까지 만들어요.</p>
      ${F(c).__creditStop ? '<p class="sp-alert"><b>외상 멈춤 거래처</b> — 현금 · 카드로 받아 주세요</p>' : ''}
      ${window.PackUI ? PackUI.orderBtn(c) : ''}
      <textarea class="sp-paste" rows="3" placeholder="내일 양파 2박스랑 대파 한단 삼겹 10키로 주세요 오전에요"></textarea>
      <div class="sp-actions"><button type="button" class="sp-btn sp-dark" data-parse>주문서 만들기</button></div>
      <div data-out></div>`);
    const ta = m.querySelector('textarea'), out = m.querySelector('[data-out]');
    let cur = null, units = {};
    const nm = x => String(x || '').replace(/\s+/g, '').replace(/\(.*\)/, '');
    const unitOf = n => { const x = hist.flatMap(h => h.items || []).find(i => nm(i.name) === nm(n) && i.unit); return x ? x.unit : null; };   // 이 거래처가 늘 시키던 단위
    /** keep: 단위 · 단가를 고쳐 다시 그릴 때 이미 고른 배송일 · 외상 · 고친 문자는 그대로 */
    const draw = keep => {
      const o = Care.parseOrder(ta.value, today(), unitOf);
      o.items.forEach(x => { if (x.guess && units[x.name]) { x.unit = units[x.name]; x.guess = 'pick'; } });
      if (!o.items.length) { out.innerHTML = '<p class="sp-err">품목과 수량을 찾지 못했어요. "양파 2박스"처럼 품목 뒤에 수량을 적어 주세요.</p>'; cur = null; return; }
      const noDay = !o.date && !(keep && keep.d); if (keep && D.isYmd(keep.d) && keep.d !== o.date) { o.date = keep.d; o.dateText = ''; } if (noDay) o.date = U.addDays(today(), 1);   // 날짜가 안 적혔으면 내일로 (배송일 칸 · 문자와 같게)
      const pr = Care.priceOrder(o.items, F(c).__prices, hist);
      cur = { o, pr };
      out.innerHTML = `<h3>주문서 <span class="sp-muted">${pr.missing ? `단가 없는 품목 ${pr.missing}개` : '이 거래처 단가표'}</span></h3>
        <table class="sp-order"><tbody>${pr.rows.map((r, i) => `<tr class="${r.odd ? 'odd' : ''}"><td>${esc(r.label)}</td><td>${r.guess ? `${r.qty}<select class="sp-unit ${r.guess === 'ask' ? 'ask' : ''}" data-unit="${i}" aria-label="${esc(r.label)} 단위">${ORDER_UNITS.concat(ORDER_UNITS.includes(r.unit) ? [] : [r.unit]).map(u => `<option ${u === r.unit ? 'selected' : ''}>${esc(u)}</option>`).join('')}</select>` : r.qty + esc(r.unit)}</td><td>${r.total != null ? won(r.total) : r.noPrice ? `<button type="button" class="sp-link" data-price="${i}">단가 넣기</button>` : '—'}</td></tr>`).join('')}
          ${pr.total ? `<tr class="sum"><td>합계</td><td></td><td>${won(pr.total)}원</td></tr>` : ''}</tbody></table>
        ${pr.rows.some(r => r.guess === 'ask') ? '<p class="sp-alert">단위가 안 적힌 품목이 있어요. 맞는 <b>단위</b>를 골라 주세요. 저장하면 다음부터 기억해요.</p>' : pr.rows.some(r => r.guess === 'past') ? '<p class="sp-muted small">단위가 안 적힌 품목은 지난번 주문한 단위로 넣었어요</p>' : ''}
        <p class="sp-muted small">배송 <b data-when>${o.date ? `${Care.dayLabel(o.date)}${o.time ? ' ' + o.time : ''}` : '날짜 못 찾음'}</b><span data-from>${noDay ? ' · 날짜가 없어서 내일로' : o.dateText ? ` · "${esc(o.dateText)}"에서 읽음` : ''}</span></p>
        ${pr.rows.filter(r => r.many).map(r => `<p class="sp-alert"><b>${esc(r.label)}</b> 단가가 여러 개예요 (${esc(r.many.join(', '))}). 주문 글에 크기를 적고 다시 눌러 주세요.</p>`).join('')}
        ${pr.rows.filter(r => r.odd).map(r => `<p class="sp-alert">확인해 주세요 · 지난 ${r.odd.n}번은 ${esc(r.label)} <b>${r.odd.avg}${esc(r.unit)}</b>이었어요. 확인 문자에 함께 물어볼게요.</p>`).join('')}
        <label class="sp-field"><span>배송일</span><input type="date" name="d" value="${esc(o.date || U.addDays(today(), 1))}"></label>
        <label class="sp-chk"><input type="checkbox" name="credit" ${F(c).__creditStop ? 'disabled' : keep && keep.credit ? 'checked' : ''}> <span>외상 (받을 돈에 더하기)</span></label>
        <label class="sp-field"><span>사장님께 보낼 확인 문자</span><textarea class="sp-msgbox" rows="4" name="msg">${esc(Care.orderConfirm(c.name, o, pr))}</textarea></label>
        <div class="sp-actions"><button type="button" class="sp-btn" data-sp="close">닫기</button><a class="sp-btn sp-dark" href="#" data-save>${c.phone ? '주문 저장 + 문자' : '주문 저장'}</a></div>`;
      const a = out.querySelector('[data-save]'), msg = out.querySelector('[name=msg]');
      const sync = () => { a.href = c.phone ? MsgDraft.smsHref(c.phone, msg.value, /iPhone|iPad|iPod/.test(navigator.userAgent)) : '#'; };
      let edited = !!(keep && keep.msg);
      if (edited) msg.value = keep.msg;
      msg.addEventListener('input', () => { edited = true; sync(); }); sync();
      const again = () => draw({ d: out.querySelector('[name=d]').value, credit: out.querySelector('[name=credit]').checked, msg: edited ? msg.value : '' });
      out.querySelectorAll('[data-unit]').forEach(x => { x.onchange = () => { units[pr.rows[Number(x.dataset.unit)].name] = x.value; again(); }; });
      out.querySelectorAll('[data-price]').forEach(b => { b.onclick = () => {
        const r = pr.rows[Number(b.dataset.price)], cell = b.parentElement;
        cell.innerHTML = `<span class="sp-pricein"><input type="number" inputmode="numeric" min="0" aria-label="${esc(r.label)} 단가 (원)" placeholder="1${esc(r.unit)} 값"><button type="button" class="sp-btn sp-dark">넣기</button></span>`;
        const inp = cell.querySelector('input'), put = () => {
          const v = Number(inp.value); if (!(v > 0)) { K().toast(`${r.label} 1${r.unit} 값을 원으로 적어 주세요`); inp.focus(); return; }
          if (Object.keys(F(c).__prices || {}).length >= 40) { K().toast('단가는 40개까지 넣을 수 있어요'); return; }
          K().act(async () => { setF(c, { __prices: Object.assign({}, F(c).__prices, { [r.name]: v }) }); await SalesStore.updateCustomer(c); if (out.isConnected) again(); K().toast(`${r.label} 단가를 넣었어요 · 다음 주문부터 저절로 계산해요`); });
        };
        cell.querySelector('button').onclick = put; inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); put(); } }; inp.focus();
      }; });
      // 배송일을 바꾸면 위 안내와 확인 문자의 날짜도 같이 (문자를 직접 고쳤으면 그대로 둠)
      out.querySelector('[name=d]').addEventListener('change', e => {
        const d = e.target.value; if (!D.isYmd(d)) return;
        out.querySelector('[data-when]').textContent = `${Care.dayLabel(d)}${o.time ? ' ' + o.time : ''}`;
        out.querySelector('[data-from]').hidden = d !== o.date;
        if (!edited) { msg.value = Care.orderConfirm(c.name, Object.assign({}, o, { date: d, dateText: d === o.date ? o.dateText : '' }), pr); sync(); }
      });
      a.addEventListener('click', e => {
        if (!c.phone) e.preventDefault();
        const d = out.querySelector('[name=d]').value, credit = out.querySelector('[name=credit]').checked;
        const total = cur.pr.total, amount = total ? total / 10000 : null;
        K().act(async () => {
          const items = cur.pr.rows.map(r => `${r.label} ${r.qty}${r.unit}`).join(' · ');
          let f = Object.assign({}, c.fields, { items: items.slice(0, 60) });
          if (D.isYmd(d)) f.nextDelivery = d;
          if (credit && amount) f = Care.arAdd(f, today(), amount);
          c.fields = f;
          await SalesStore.addActivity(c, 'visit', { order: { items, list: cur.o.items, total: total || null, amount, delivery: d || null, credit } }, 'user', today());
          await SalesStore.updateCustomer(c);
          if (c.phone) await SalesStore.addActivity(c, 'memo', { text: '주문 확인 문자', message: { channel: 'sms', ad: false, text: msg.value.slice(0, 1000) } }, 'user', today());
          setTimeout(() => { K().closeModal(); K().toast(`주문을 저장했어요${credit && amount ? ` · 받을 돈 +${Care.wonText(amount)}` : ''}`); }, c.phone ? 400 : 0);
        });
      });
    };
    m.querySelector('[data-parse]').onclick = () => { units = {}; draw(); };
    const ro = m.querySelector('[data-reorder]');   // 지난 주문 그대로 (업종 서랍)
    if (ro) ro.onclick = () => { ta.value = ro.dataset.reorder; draw(); };
    ta.focus();
  }

  // 미팅 1분 기록 (기업형)
  function meetSheet(id) {
    const c = byId(id); if (!c) return;
    const t = tpl(), SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    const m = K().modal(`<h2>${esc(c.name)} · 미팅 기록</h2><p class="sp-muted">1분만 말로 남겨 주세요. 예산 · 결정권자 · 경쟁 · 다음 단계를 정리해 드려요.</p>
      <textarea class="sp-msgbox" rows="4" placeholder="박 상무가 예산은 3천 안쪽이면 된다고, 경쟁사 견적도 받아 놨대. 다음 주 목요일까지 수정 제안서 달라고"></textarea>
      <label class="sp-field"><span>미팅 시간(분)</span><input type="number" name="min" min="0" max="600" value="40"></label>
      <div class="sp-actions">${SR ? '<button type="button" class="sp-btn" data-mic>말하기</button>' : ''}<button type="button" class="sp-btn sp-dark" data-parse>정리하기</button></div>
      <div data-out></div>`);
    const ta = m.querySelector('textarea'), out = m.querySelector('[data-out]');
    let plan = null, parsed = null;
    const draw = () => {
      if (!ta.value.trim()) { out.innerHTML = '<p class="sp-err">한마디를 적거나 말해 주세요</p>'; return; }
      parsed = Care.parseMeeting(ta.value, today()); plan = Care.meetingPlan(t, c, parsed);
      // 미팅에서 한 약속 · 거절도 통화 기록과 똑같이 알아봄 (2026-12-31 점검)
      parsed.todos.filter(Vows.mine).forEach(x => plan.push({ k: 'vow', label: `내가 한 약속 · 내일까지 — ${x}`, task: x }));
      if (parsed.mood === 'no' && !Lost.of(c) && !LostUI.isWon(c)) plan = plan.filter(x => x.k !== 'stage').concat({ k: 'lost', label: '안 하기로 함 — 저장하면 이유를 물어봐요' });
      out.innerHTML = `<h3>정리했어요 · 맞는지만 보세요 <span class="sp-muted">틀린 건 체크 해제</span></h3>
        ${plan.length ? plan.map((it, i) => `<label class="sp-chk"><input type="checkbox" data-i="${i}" checked><span>${esc(it.label)}</span></label>`).join('') : '<p class="sp-muted small">찾은 정보가 없어요. 그대로 메모로 남길게요.</p>'}
        <div class="sp-actions"><button type="button" class="sp-btn" data-sp="close">닫기</button><button type="button" class="sp-btn sp-dark" data-save>맞아요, 저장</button></div>
        <p class="sp-muted small">딜 하나 기록에 30분 걸리던 일을 1분으로 · 주간 보고에도 그대로 들어가요</p>`;
      out.querySelector('[data-save]').onclick = save;
    };
    const save = () => {
      const on = [...out.querySelectorAll('input[data-i]')].filter(x => x.checked).map(x => plan[Number(x.dataset.i)]);
      K().act(async () => {
        const d = today(), f = Object.assign({}, c.fields), people = (f.__people || []).slice();
        for (const it of on) {
          if (it.k === 'budget') f.budget = it.value;
          if (it.k === 'competitor') f.competitor = it.value;
          if (it.k === 'person' && !people.some(p => p.name === it.person.name)) people.push({ name: it.person.name, role: it.person.role, met: it.person.role !== '결정권자', side: '' });
          if (it.k === 'next') c.nextContact = { date: it.date, task: it.task };
          if (it.k === 'vow') Object.assign(f, Vows.put({ fields: f }, { id: SalesStore.newId(), t: it.task, due: U.addDays(d, 1), made: d }));
        }
        f.__people = people; c.fields = ['good', 'hold'].includes(parsed.mood) ? T.alive(f, d) : f;
        await SalesStore.addActivity(c, 'memo', { text: ta.value.trim().slice(0, 500), meeting: { text: ta.value.trim().slice(0, 500), minutes: Number(m.querySelector('[name=min]').value) || null, budget: (parsed.budget || {}).max || null, concerns: parsed.concerns } }, 'user', d);
        const st = on.find(x => x.k === 'stage');
        if (st) {
          const r = T.moveStage(t, c, st.to, d, 'auto'); Object.assign(c, r.customer);
          c.fields = Object.assign({}, c.fields, { chance: [10, 30, 50, 70, 90].reduce((a, b) => (Math.abs(b - st.chance) < Math.abs(a - st.chance) ? b : a)) + '%' });
          await SalesStore.addActivity(c, 'stage', { from: r.activity.from, to: r.activity.to }, 'auto', d);
          await K().stageHook(t, c, st.to, d);
        }
        await SalesStore.updateCustomer(c);
        K().closeModal(); K().toast('미팅을 정리해서 딜에 반영했어요'); if (on.some(x => x.k === 'lost')) LostUI.sheet(c); else K().openCard(c.id);
      });
    };
    m.querySelector('[data-parse]').onclick = draw;
    const mic = m.querySelector('[data-mic]');
    if (mic) mic.onclick = () => {
      const r = new SR(); r.lang = 'ko-KR'; r.interimResults = false; mic.textContent = '듣는 중…'; mic.disabled = true;
      r.onresult = e => { ta.value = (ta.value ? ta.value + ' ' : '') + e.results[0][0].transcript; draw(); };
      r.onend = () => { mic.textContent = '말하기'; mic.disabled = false; };
      r.onerror = () => { mic.textContent = '말하기'; mic.disabled = false; K().toast('음성을 못 알아들었어요. 글로 적어 주세요'); };
      r.start();
    };
    ta.focus();
  }

  // ───────── 누르기 처리 (data-sp="c-…") ─────────
  function click(el) {
    const k = el.dataset.sp, c = el.dataset.id ? byId(el.dataset.id) : null, i = Number(el.dataset.i);
    switch (k) {
      case 'c-tf': tempFilter = el.dataset.v; K().rerender(); break;
      case 'c-thanks': if (c) K().reviewSend([{ c, reason: { kind: 'next', task: '소개 감사 연락' } }], 'care', '소개해 주셔서 감사하다는 인사', { [c.id]: `${Care.plain(c.name)}님, 안녕하세요. ${(Store.profile() || {}).name || ''}입니다.\n좋은 분을 소개해 주셔서 정말 감사드려요. 소개해 주신 분께도 정성껏 하고 있어요.\n늘 챙겨 주셔서 고맙습니다. 편하실 때 차 한잔 대접하고 싶어요.` }); break;
      case 'c-ship': if (c) saveAndReopen(c, async () => { const s = Object.assign({}, F(c).__ship); if (s[i]) delete s[i]; else s[i] = today(); setF(c, { __ship: s }); }); break;
      case 'c-shipmsg': if (c) K().reviewSend([{ c, reason: null }], 'care', '', { [c.id]: Care.shipText(c, (Store.profile() || {}).name || '', today()) }); break;
      case 'c-visit': if (c) visitSheet(c.id); break;
      case 'c-meet': if (c) meetSheet(c.id); break;
      case 'c-grade': if (c) saveAndReopen(c, async () => setF(c, { __grade: el.dataset.v }), `${el.dataset.v}급으로 정했어요`); break;
      case 'c-share': if (c && confirm(`${c.name} 님을 회사 고객으로 바꿀까요? 팀장도 볼 수 있게 되고, 다시 개인 고객으로 되돌리는 건 팀장만 할 수 있어요.`)) K().act(async () => { await SalesStore.shareWithCompany(c, K().teamId()); K().toast('회사 고객으로 바꿨어요 · 팀장도 볼 수 있어요'); K().closeModal(); K().openCard(c.id); }); break;
      case 'c-stop': if (c) K().act(async () => { setF(c, { __creditStop: F(c).__creditStop ? null : today() }); await SalesStore.updateCustomer(c); K().toast(F(c).__creditStop ? '외상 멈춤으로 표시했어요 · 주문 받을 때 알려 드려요' : '외상 멈춤을 풀었어요'); if (document.querySelector('.sp-modal')) { K().closeModal(); K().openCard(c.id); } }); break;
      case 'c-armsg': if (c) { const ar = Care.arOpen(c), tot = ar.reduce((n, x) => n + x.a, 0), days = ar.length ? Math.max(...ar.map(x => D.diff(today(), x.d))) : 0; K().reviewSend([{ c, reason: null }], 'care', '', { [c.id]: Care.arMessage(c, tot, days) }); } break;
      case 'c-arall': { const r = Care.receivables(list(), acts(), today()).list.filter(x => x.c.phone); K().reviewSend(r.map(x => ({ c: x.c, reason: null })), 'care', '', Object.fromEntries(r.map(x => [x.c.id, Care.arMessage(x.c, x.total, x.days)]))); break; }
      case 'c-paid': if (c) paidSheet(c); break;
      case 'c-payundo': if (c) payUndo(c, el.dataset.a); break;
      case 'c-priceadd': if (c) formSheet(`${esc(c.name)} · 단가 넣기`, `<label class="sp-field"><span>품목</span><input name="k" maxlength="30" required placeholder="예: 양파 (20kg)"></label><label class="sp-field"><span>단가 (원)</span><input name="v" type="number" min="0" required placeholder="24000"></label>`, f => {
          const key = f.k.value.trim(), v = Number(f.v.value); if (!key || !(v >= 0)) return '품목과 단가를 넣어 주세요';
          if (Object.keys(F(c).__prices || {}).length >= 40) return '단가는 40개까지 넣을 수 있어요';
          saveAndReopen(c, async () => setF(c, { __prices: Object.assign({}, F(c).__prices, { [key]: v }) }));
        }); break;
      case 'c-pricedel': if (c) saveAndReopen(c, async () => { const p = Object.assign({}, F(c).__prices); delete p[el.dataset.k]; setF(c, { __prices: p }); }); break;
      case 'c-famadd': if (c) relChips(formSheet(`${esc(c.name)} · 가족 더하기`, `<label class="sp-field"><span>관계</span><input name="rel" maxlength="10" required placeholder="배우자 · 딸 · 아버지"></label><label class="sp-field"><span>이름 (선택)</span><input name="name" maxlength="20"></label><label class="sp-field"><span>가입 · 구매 (선택)</span><input name="has" maxlength="30" placeholder="예: 실손 · 비워 두면 '다음 기회'"></label>`, f => {
          if (!f.rel.value.trim()) return '관계를 적어 주세요';
          saveAndReopen(c, async () => setF(c, { __family: (F(c).__family || []).concat([{ rel: f.rel.value.trim(), name: f.name.value.trim(), has: f.has.value.trim() || false }]).slice(0, 12) }));
        })); break;
      case 'c-famdel': if (c) saveAndReopen(c, async () => setF(c, { __family: (F(c).__family || []).filter((_, j) => j !== i) })); break;
      case 'c-claimstart': if (c) saveAndReopen(c, async () => setF(c, { __claim: { open: today() } }), '청구 도움을 시작했어요'); break;
      case 'c-claim': if (c) K().act(async () => {
          const cl = Object.assign({}, F(c).__claim), key = el.dataset.k; cl[key] = el.checked ? today() : null; setF(c, { __claim: cl });
          await SalesStore.updateCustomer(c); K().closeModal(); K().openCard(c.id);   // 접수하면 3일 뒤 '결과 확인'은 T.followups 가 저절로 알림 (잡아 둔 약속은 그대로)
        }); break;
      case 'c-claimdone': if (c) saveAndReopen(c, async () => { setF(c, { __claim: null, __claims: (Number(F(c).__claims) || 0) + 1, __claimAt: today() }); if (c.nextContact && c.nextContact.task === '보험금 청구 결과 확인') c.nextContact = null; await SalesStore.addActivity(c, 'memo', { text: '보험금 청구 도움 끝' }, 'user', today()); }, '청구 도움을 기록했어요'); break;
      case 'c-padd': if (c) formSheet(`${esc(c.name)} · 사람 더하기`, `<label class="sp-field"><span>이름 · 직함</span><input name="n" maxlength="20" required placeholder="박 상무"></label>
          <label class="sp-field"><span>역할</span><select name="r"><option>결정권자</option><option selected>실무</option><option>구매</option><option>기술 검토</option></select></label>
          <label class="sp-field"><span>우리 쪽인가요?</span><select name="s"><option value="">잘 모름</option><option value="ours">우리 편</option><option value="against">다른 곳 편</option></select></label>
          <label class="sp-chk"><input type="checkbox" name="met"> <span>직접 만나 봤어요</span></label>`, f => {
          if (!f.n.value.trim()) return '이름을 적어 주세요';
          saveAndReopen(c, async () => setF(c, { __people: (F(c).__people || []).concat([{ name: f.n.value.trim(), role: f.r.value, side: f.s.value, met: f.met.checked }]).slice(0, 12) }));
        }); break;
      case 'c-met': if (c) saveAndReopen(c, async () => setF(c, { __people: (F(c).__people || []).map((p, j) => (j === i ? Object.assign({}, p, { met: !p.met }) : p)) })); break;
      case 'c-pdel': if (c) saveAndReopen(c, async () => setF(c, { __people: (F(c).__people || []).filter((_, j) => j !== i) })); break;
      case 'c-target': formSheet('이번 달 수주 목표', `<label class="sp-field"><span>목표 (만 원)</span><input name="v" type="number" min="0" required value="${target() || ''}" placeholder="8000"></label>`, f => {
          const v = Number(f.v.value); if (!(v >= 0)) return '숫자를 넣어 주세요';
          try { localStorage.setItem('sp_target_' + SalesStore.me(), String(v)); } catch { /* */ }
          K().closeModal(); K().rerender();
        }); break;
      case 'c-copyrep': navigator.clipboard.writeText(b2bReport()).then(() => K().toast('복사했어요'), () => K().toast('복사하지 못했어요')); break;
      case 'c-sendrep': sendReport(b2bReport()); break;
    }
  }

  return { offSet, setOff, resting, alertDay, views, view, click, cardBody, refBadge, home, bindHome, weekSheet, orderSheet, meetSheet, visitSheet, picks, b2bReport };
})();
