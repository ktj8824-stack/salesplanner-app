/* =========================================================================
   세일즈플래너 하루 일정 한 번에 짜기 — 화면 (2026-12-13)
   갈 곳을 순서대로 고르고(고객 이름 · 장소 · 주소 검색), 약속 시간이나 머무는 시간을 넣으면
   집 출발 · 이동 · 도착 · 끝나는 시각을 자동으로 계산해 한 번에 등록해요.
   계산은 DayPlan(js/shared/dayplan.js), 좌표 · 길찾기는 DayRoute(js/app/day-route.js)
   ========================================================================= */
const DayPlanUI = {
  STAYS: [15, 30, 45, 60, 90, 120, 150, 180, 240],
  MAX: 6,

  open(date, pre) {
    const p = App.profile();
    const td = U.today();
    this._note = ''; this._firstSet = false;
    this.st = {
      date: date && date >= td ? date : td, mode: 'car', firstStart: this.firstDefault(date && date >= td ? date : td),
      home: p.homeAddr ? { name: p.homeName || '집', address: p.homeAddr, geo: Array.isArray(p.homeGeo) ? p.homeGeo : null } : null,
      homeChanged: false,
      stops: [{ place: null, fixed: '', stay: 60 }, { place: null, fixed: '', stay: 60 }],
      result: null,
    };
    this.m = App.modal(`<h3>하루 일정 한 번에 짜기</h3>
      <p class="muted small" style="margin:0">갈 곳을 순서대로 넣고 <b>약속 시간</b>이나 <b>머무는 시간</b>을 적으면, 출발 · 도착 시각을 자동으로 계산해요.</p>
      <div class="dp">
        <div class="dp-top"><label>날짜<input type="date" name="dpdate" value="${this.st.date}" min="${td}"></label>
          <label>이동<select name="dpmode"><option value="car">자가용</option><option value="taxi">택시</option></select></label></div>
        <div class="dp-home"><span class="dp-lab">${Icon.svg('home', 15)} 출발지 (집)</span><div class="dp-slot" data-slot="home"></div></div>
        <ol class="dp-stops"></ol>
        <button type="button" class="dp-add" data-dpadd>${Icon.svg('plus', 15)} 갈 곳 추가</button>
        <label class="dp-first" hidden>약속 시간이 하나도 없어요 · 첫 장소 도착<input type="time" name="dpfirst" value="${this.st.firstStart}"></label>
        <div class="dp-result" aria-live="polite"></div>
      </div>
      <div class="modal-foot"><button type="button" class="btn" data-close>취소</button><button type="button" class="btn primary" data-dpsave disabled>일정 등록</button></div>`);
    this.m.firstElementChild.classList.add('dp-modal');
    this.bind();
    this.loadBusy();
    if (pre && pre.stops && pre.stops.length) this.prefill(pre);
    this.paint();
  },

  /** 약속 시간이 없을 때 첫 장소 도착: 보통 10시, 오늘이면 지금부터 1시간 뒤 (30분 단위) */
  firstDefault(date) {
    if (date !== U.today()) return '10:00';
    const n = new Date(), m = Math.ceil((n.getHours() * 60 + n.getMinutes() + 60) / 30) * 30;
    return m <= 600 ? '10:00' : m >= 22 * 60 ? '10:00' : DayPlan.hm(m);
  },

  /** 세리가 알아들은 말로 채우기: 고객은 고객 카드 주소로, 장소는 검색 첫 결과로 (바꾸기 가능) */
  prefill(pre) {
    const s = this.st;
    let assumed = 0;
    s.stops = pre.stops.slice(0, this.MAX).map(x => {
      if (!x.fixed && !x.stay) assumed++;
      return { place: null, fixed: x.fixed || '', stay: x.stay || (x.fixed ? null : 60), q: x.q, custId: x.custId };
    });
    this._note = assumed ? `머무는 시간을 말씀 안 하신 ${assumed}곳은 1시간으로 넣었어요` : '';
    s.stops.forEach(async (x, i) => {
      const c = x.custId && typeof Sales !== 'undefined' ? Sales.customer(x.custId) : null;
      if (c) return this.pick(i, { kind: 'cust', custId: c.id, name: c.name, label: c.name + (c.org ? ' · ' + c.org : ''), address: c.address || '', geo: c.address ? DayRoute.cached(c.address) : null });
      const list = (await this.search(x.q)).filter(h => h.kind === 'place');
      if (list[0] && !s.stops[i].place) { this.pick(i, { ...list[0], guessed: x.q }); return; }
      const inp = this.m.querySelector(`[data-dpq="${i}"]`);   // 못 찾으면 검색칸에 말한 글자를 넣고 결과를 보여 줌
      if (inp) { inp.value = x.q; this.find(i); }
    });
  },

  /* ── 그리기 ── */
  slot(place, key) {
    if (place) return `<div class="dp-pick on"><span class="dp-pn"><b>${U.esc(place.label || place.name)}</b>${place.address && place.address !== (place.label || place.name) ? `<small>${U.esc(place.address)}</small>` : ''}${place.geo ? '' : '<small>위치 찾는 중…</small>'}${place.guessed ? `<small class="dp-guess">'${U.esc(place.guessed)}' 검색 첫 결과예요 · 맞는지 확인해 주세요</small>` : ''}</span><button type="button" class="dp-chg" data-dpclear="${key}">바꾸기</button></div>`;
    return `<div class="dp-pick"><div class="dp-q"><input type="search" data-dpq="${key}" placeholder="${key === 'home' ? '집 주소 검색 (예: 수원시 팔달구 …)' : '고객 이름 · 장소 · 주소 검색'}" autocomplete="off"><button type="button" class="dp-find" data-dpfind="${key}">검색</button></div><div class="dp-res" data-dpres="${key}"></div></div>`;
  },
  paint() {
    const s = this.st, m = this.m;
    m.querySelector('[data-slot=home]').innerHTML = this.slot(s.home, 'home') + (s.home ? '' : '<small class="dp-hint">집 주소가 없으면 첫 이동은 30분으로 어림해요</small>');
    m.querySelector('.dp-stops').innerHTML = s.stops.map((x, i) => `<li class="dp-stop" data-i="${i}">
        <div class="dp-sh"><span class="dp-n">${i + 1}</span><div class="dp-slot">${this.slot(x.place, i)}${x.place && x.place.kind !== 'cust' ? `<input class="dp-title" data-dptitle="${i}" maxlength="40" value="${U.esc(x.title || '')}" placeholder="일정 이름 (안 쓰면 장소 이름)">` : ''}</div></div>
        <div class="dp-tm"><label><span>약속 시간 <em>(선택)</em></span><input type="time" data-dpfixed="${i}" value="${U.esc(x.fixed)}"></label>
          <label><span>머무는 시간</span><select data-dpstay="${i}"><option value="">모름</option>${this.STAYS.map(v => `<option value="${v}" ${Number(x.stay) === v ? 'selected' : ''}>${U.durLabel(v)}</option>`).join('')}</select></label></div>
        <div class="dp-mv"><button type="button" data-dpup="${i}" ${i === 0 ? 'disabled' : ''} aria-label="위로">▲ 위로</button><button type="button" data-dpdown="${i}" ${i === s.stops.length - 1 ? 'disabled' : ''} aria-label="아래로">▼ 아래로</button>${s.stops.length > 1 ? `<button type="button" data-dpdel="${i}">빼기</button>` : ''}</div>
        <p class="dp-err" data-dperr="${i}"></p></li>`).join('');
    m.querySelector('[data-dpadd]').hidden = s.stops.length >= this.MAX;
    if (this._note && !m.querySelector('.dp-voice')) m.querySelector('.dp-stops').insertAdjacentHTML('beforebegin', `<p class="dp-voice">${U.esc(this._note)}</p>`);
    this.calc();
  },

  /* ── 장소 검색: 고객 → 서버(카카오 장소 · 주소) / 체험 모드는 예시 좌표 ── */
  customers() { try { return (typeof Sales !== 'undefined' && Sales._kit.S().customers) || []; } catch { return []; } },
  async search(q) {
    q = q.trim(); if (q.length < 2) return [];
    const out = [];
    this.customers().filter(c => (c.name || '').includes(q) || (c.org || '').includes(q)).slice(0, 4)
      .forEach(c => out.push({ kind: 'cust', custId: c.id, name: c.name, label: c.name + (c.org ? ' · ' + c.org : ''), address: c.address || '', geo: c.address ? DayRoute.cached(c.address) : null }));
    if (DayRoute.online()) {
      for (const service of ['kakao_local', 'kakao_address']) {
        try {
          const { data, error } = await Store.client.functions.invoke('sp-route', { body: { service, keyword: q } });
          const docs = !error && data && Array.isArray(data.documents) ? data.documents : [];
          docs.slice(0, 6).forEach(d => {
            const addr = d.road_address_name || (d.road_address && d.road_address.address_name) || d.address_name || '';
            out.push({ kind: 'place', name: d.place_name || addr, label: d.place_name || addr, address: addr, geo: d.x && d.y ? [Number(d.y), Number(d.x)] : null });
          });
          if (docs.length) break;
        } catch { /* 다음 방법 */ }
      }
    } else DayRoute.demoSearch(q).forEach(x => out.push({ kind: 'place', ...x, label: x.name }));
    return out.slice(0, 8);
  },
  async find(key) {
    const box = this.m.querySelector(`[data-dpres="${key}"]`), inp = this.m.querySelector(`[data-dpq="${key}"]`);
    if (!box || !inp) return;
    const q = inp.value;
    if (q.trim().length < 2) { box.innerHTML = '<p class="dp-none">두 글자 이상 넣어 주세요</p>'; return; }
    box.innerHTML = '<p class="dp-none">찾는 중…</p>';
    const seq = (this._fseq = (this._fseq || 0) + 1);
    const list = await this.search(q);
    if (seq !== this._fseq || !box.isConnected) return;
    this._found = this._found || {};
    this._found[key] = list;
    box.innerHTML = list.length ? list.map((x, j) => `<button type="button" class="dp-hit" data-dphit="${key}:${j}">${x.kind === 'cust' ? '<span class="dp-tag">고객</span>' : Icon.svg('pin', 14)}<span><b>${U.esc(x.label)}</b><small>${U.esc(x.address || (x.kind === 'cust' ? '고객 카드에 주소가 없어요 — 이름으로 위치를 찾아볼게요' : ''))}</small></span></button>`).join('')
      : '<p class="dp-none">찾지 못했어요. 도로명 주소나 건물 이름으로 다시 검색해 보세요</p>';
  },
  async pick(key, x) {
    const place = { ...x };
    if (key === 'home') { this.st.home = { ...place, name: '집', label: place.label || place.address }; this.st.homeChanged = true; }
    else this.st.stops[key].place = place;
    this.paint();
    if (!place.geo) {
      const geo = await DayRoute.geocode(place.address || place.name);
      if (geo) { place.geo = geo; if (key === 'home') this.st.home.geo = geo; this.paint(); }
    } else DayRoute.remember(place.address || place.name, place.geo);
  },

  /** 그날 이미 있는 일정 (계산할 때 피함 · 장소가 있으면 거기서 다음 곳까지 길찾기) */
  busy() {
    return Store.byDate(this.st.date).filter(x => x.status !== 'cancelled' && x.start)
      .map(x => { const q = (App.placeOf && App.placeOf(x)) || x.location || ''; return { id: x.id, title: x.title, start: x.start, end: x.end || x.start, q, geo: q ? DayRoute.cached(q) : null }; });
  },
  async loadBusy() {
    const qs = this.busy().filter(b => b.q && !b.geo).map(b => b.q);
    if (!qs.length) return;
    await Promise.all(qs.slice(0, 6).map(q => DayRoute.geocode(q).catch(() => null)));
    this.calc();
  },

  /* ── 계산 ── */
  stopsIn() { return this.st.stops.map(x => ({ fixed: x.fixed, stay: x.stay ? Number(x.stay) : null })); },
  async leg(i, departMin, row) {
    const s = this.st, b = s.stops[i].place;
    const a = row && row.after && row.after.geo ? { geo: row.after.geo } : i === 0 ? s.home : s.stops[i - 1].place;   // 사이에 기존 일정이 있으면 거기서 출발
    if (!a || !b || !a.geo || !b.geo) return null;
    const d = DayRoute.km(a.geo, b.geo);
    if (d < 0.3) return { min: 3, km: Math.round(d * 10) / 10, src: 'est' };
    const depart = new Date(`${s.date}T${DayPlan.hm(departMin)}:00`);
    const r = await DayRoute.drive(a.geo, b.geo, depart);
    if (r) return { min: r.min, km: r.km, src: r.live ? 'live' : 'future' };
    return { min: DayRoute.minutes(d, s.mode), km: Math.round(d * 1.35 * 10) / 10, src: 'est' };
  },
  guess() {
    const s = this.st;
    return s.stops.map((x, i) => {
      const a = i === 0 ? s.home : s.stops[i - 1].place, b = x.place;
      return a && b && a.geo && b.geo ? DayRoute.minutes(DayRoute.km(a.geo, b.geo), s.mode) : 30;
    });
  },
  calc() {
    clearTimeout(this._t);
    this._t = setTimeout(() => this._calc(), 250);
  },
  async _calc() {
    const s = this.st, m = this.m; if (!m || !m.isConnected) return;
    const stops = this.stopsIn(), anyFixed = stops.some(x => DayPlan.toMin(x.fixed) != null);
    m.querySelector('.dp-first').hidden = anyFixed;
    const opts = { mode: s.mode, category: 'external', prepMin: App.prepFor ? App.prepFor(s.date) : (App.profile().prepMin || 60), firstStart: s.firstStart, guess: this.guess(), busy: this.busy() };
    const seq = (this._cseq = (this._cseq || 0) + 1);
    const box = m.querySelector('.dp-result');
    box.classList.add('busy');
    const r = await DayPlan.build(stops, (i, d, row) => this.leg(i, d, row), opts);
    if (seq !== this._cseq || !m.isConnected) return;
    box.classList.remove('busy');
    s.result = r;
    m.querySelectorAll('[data-dperr]').forEach(el => { el.textContent = ''; });
    r.errors.forEach(e => { const el = m.querySelector(`[data-dperr="${e.i}"]`); if (el) el.textContent = e.msg; });
    const missing = s.stops.findIndex(x => !x.place);
    if (missing >= 0) { const el = m.querySelector(`[data-dperr="${missing}"]`); if (el && !el.textContent) el.textContent = '장소를 골라 주세요'; }
    box.innerHTML = r.ok ? this.resultHtml(r) : (r.errors.find(e => e.i < 0) ? `<p class="dp-none">${U.esc(r.errors[0].msg)}</p>` : '');
    m.querySelector('[data-dpsave]').disabled = !(r.ok && missing < 0);
    m.querySelector('[data-dpsave]').textContent = `일정 ${s.stops.length}개 등록`;
  },
  srcChip(l) {
    if (!l) return '<span class="tl-live est">어림</span>';
    return l.src === 'live' ? '<span class="tl-live">실시간 교통</span>' : l.src === 'future' ? '<span class="tl-live fut">출발 시각 교통 예상</span>' : '<span class="tl-live est">거리로 어림</span>';
  },
  resultHtml(r) {
    const s = this.st, H = DayPlan.hm, g = r.margins;
    const name = i => U.esc(this.titleOf(i) || `${i + 1}번 장소`);
    const move = i => { const l = r.legs[i], row = r.rows[i]; return `<li class="dp-mvl">${Icon.svg('car', 14)} 이동 <b>${U.durLabel(row.travel)}</b>${l && l.km ? ` · ${l.km}km` : ''} ${this.srcChip(l)}</li>`; };
    const shown = new Set();
    const exLi = b => { shown.add(b.j); return `<li class="dp-ex"><span class="t">${b.start}</span><div><b>${U.esc(b.title)}</b> <small>${b.start}–${b.end} · 이미 있는 일정</small></div></li>`; };
    const exBefore = t => r.busy.filter(b => !shown.has(b.j) && b.s < t).map(exLi).join('');
    // 여러 개가 어긋나면 앞의 것부터 하나씩 (뒤엣것을 먼저 옮기면 두 번 옮기게 됨)
    const first = r.rows.findIndex((_, i) => DayPlan.suggest(r, i)), ro = t => (/:00$/.test(t) ? '로' : '으로');
    const moveBtn = i => { const t = i === first && DayPlan.suggest(r, i); return t ? `<button type="button" class="dp-moveto" data-dpmoveto="${i}" data-t="${t}">${i + 1}번을 ${t}${ro(t)} 옮기기</button>` : ''; };
    let html = `<h4>이렇게 움직이면 돼요</h4>${r.busy.length ? `<p class="dp-note" style="margin:0 0 6px">이 날 이미 있는 일정 ${r.busy.length}개를 피해서 계산했어요 (회색)</p>` : ''}<ol class="dp-tl">`;
    if (!r.first) {
      html += `<li class="dp-ev"><span class="t">${H(r.wake)}</span><span>기상 <small>준비 ${U.durLabel(App.prepFor ? App.prepFor(s.date) : (App.profile().prepMin || 60))}</small></span></li>`;
      if (!r.rows[0].after) html += `<li class="dp-ev go"><span class="t">${H(r.leaveHome)}</span><span>${s.home ? '집에서 출발' : '출발 <small>집 주소를 넣으면 정확해져요</small>'}</span></li>`;
    }
    r.rows.forEach((row, i) => {
      html += exBefore(row.after ? row.after.s + 1 : row.leave);
      const from = row.after ? U.esc(row.after.title) : i > 0 ? name(i - 1) : '';
      if (row.late) html += `<li class="dp-warn">이동 시간이 <b>${U.durLabel(row.late)}</b> 모자라요 — ${i + 1}번 약속을 ${H(row.start + row.late)} 뒤로 옮기거나 ${row.after ? `'${from}' 일정을` : `${i}번 머무는 시간을`} 줄여 주세요${moveBtn(i)}</li>`;
      else if (from) html += `<li class="dp-ev go"><span class="t">${H(row.leave)}</span><span>${from}에서 출발${row.slack >= 10 ? ` <small>끝나고 ${U.durLabel(row.slack)} 여유</small>` : ''}</span></li>`;
      html += move(i);
      html += exBefore(row.start);
      html += `<li class="dp-stopl"><span class="t">${H(row.start)}</span><div><b>${i + 1}. ${name(i)}</b> <small>${H(row.start)}–${H(row.end)} · ${U.durLabel(row.stay)}${row.assumed ? '으로 잡음' : ''}${row.fixed ? ' · 약속' : ''}</small>
        ${row.clash ? `<small class="dp-clash">이미 있는 일정과 겹쳐요: ${row.clash.map(x => `${U.esc(x.title)} ${x.start}`).join(', ')}</small>${row.late ? '' : moveBtn(i)}` : ''}
        ${row.tight ? `<small class="dp-clash">끝나고 '${U.esc(row.tight.title)}'(${row.tight.start})까지 이동 시간이 빠듯해요</small>` : ''}</div></li>`;
      html += exBefore(row.end);   // 이 약속과 겹치는 기존 일정은 바로 아래에 (시간 순서대로)
    });
    html += exBefore(r.rows[r.rows.length - 1].end + 1);
    html += `<li class="dp-ev end"><span class="t">${H(r.rows[r.rows.length - 1].end)}</span><span>마지막으로 넣은 곳 끝</span></li>`;
    html += r.busy.filter(b => !shown.has(b.j)).map(exLi).join('') + '</ol>';
    if (r.warns.some(w => w.kind === 'early')) html += `<p class="dp-note warn">기상이 ${H(r.wake)}로 너무 일러요. 첫 약속을 늦추거나 장소를 빼 보세요</p>`;
    html += `<p class="dp-note">도착은 시작 ${g.early}분 전, ${s.mode === 'car' ? '주차' : '택시 호출'} ${g.extra}분 · 길 막힘 여유 ${g.buffer}분을 넣어 계산했어요</p>`;
    return html;
  },
  /** 일정 이름: 직접 쓴 이름 → 고객 이름 → 장소 이름 */
  titleOf(i) {
    const x = this.st.stops[i]; if (!x || !x.place) return '';
    return (x.title || '').trim() || x.place.label || x.place.name || '';
  },

  /* ── 등록 ── */
  async save() {
    const s = this.st, r = s.result;
    if (!r || !r.ok || s.stops.some(x => !x.place)) return;
    const btn = this.m.querySelector('[data-dpsave]'); btn.disabled = true;
    const t = typeof Sales !== 'undefined' && Sales._kit.tpl ? Sales._kit.tpl() : null;
    const visit = t && window.Templates ? Templates.word(t, 'visit') : '방문';
    const now = new Date().toISOString();
    const list = s.stops.map((x, i) => {
      const row = r.rows[i], c = x.place.custId ? Sales.customer(x.place.custId) : null;
      const loc = (x.place.address || x.place.name || '').slice(0, 80);
      if (x.place.geo) DayRoute.remember(loc, x.place.geo);
      return {
        title: ((x.title || '').trim() || (c ? `${c.name} ${visit}` : x.place.name || `장소 ${i + 1}`)).slice(0, 60), category: 'external', date: s.date,
        start: DayPlan.hm(row.start), end: DayPlan.hm(row.end), location: loc,
        origin: (row.after ? row.after.title : i === 0 ? (s.home ? '집' : '') : this.titleOf(i - 1)).slice(0, 60),
        mode: s.mode, travelMin: row.travel, bufferMin: 10, visibility: 'normal', status: 'scheduled', ackAt: now,
        briefing: c ? { customerId: c.id, who: c.name, purpose: '하루 일정 짜기' } : { purpose: '하루 일정 짜기' },
      };
    });
    try {
      if (s.homeChanged && s.home) await Store.saveProfile({ homeAddr: s.home.address, homeName: s.home.label || '', homeGeo: s.home.geo || null }).catch(() => {});
      await Store.upsertMany(list);
      this.m.remove();
      if (s.date !== App.day) App.day = s.date;
      App.render();
      U.toast(`${list.length}곳 일정을 넣었어요 · ${DayPlan.hm(r.leaveHome)} 출발`);
    } catch (e) { btn.disabled = false; U.toast('저장하지 못했어요: ' + (e.message || e)); }
  },

  /* ── 누르기 · 입력 ── */
  bind() {
    const m = this.m, s = this.st;
    const keyOf = v => (v === 'home' ? 'home' : Number(v));
    m.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      const d = b.dataset;
      if (d.dpfind != null) return this.find(keyOf(d.dpfind));
      if (d.dphit) { const [k, j] = d.dphit.split(':'); const x = (this._found || {})[keyOf(k)]; if (x && x[j]) this.pick(keyOf(k), x[j]); return; }
      if (d.dpclear != null) { const k = keyOf(d.dpclear); if (k === 'home') { s.home = null; s.homeChanged = true; } else s.stops[k].place = null; this.paint(); const inp = m.querySelector(`[data-dpq="${k}"]`); if (inp) inp.focus(); return; }
      if (d.dpadd != null) { s.stops.push({ place: null, fixed: '', stay: 60 }); this.paint(); return; }
      if (d.dpdel != null) { s.stops.splice(Number(d.dpdel), 1); this.paint(); return; }
      if (d.dpup != null || d.dpdown != null) { const i = Number(d.dpup ?? d.dpdown), j = d.dpup != null ? i - 1 : i + 1; [s.stops[i], s.stops[j]] = [s.stops[j], s.stops[i]]; this.paint(); return; }
      if (d.dpmoveto != null) {   // 겹치거나 늦는 약속을 바로 옮기기 (2026-12-24)
        const i = Number(d.dpmoveto); s.stops[i].fixed = d.t; this.paint();
        U.toast(`${i + 1}번 약속을 ${d.t}${/:00$/.test(d.t) ? '로' : '으로'} 옮겼어요 · 상대방에게도 알려 주세요`); return;
      }
      if (d.dpsave != null) return this.save();
    });
    m.addEventListener('input', e => {
      const el = e.target, d = el.dataset;
      if (d.dpq != null) { clearTimeout(this._qt); this._qt = setTimeout(() => this.find(keyOf(d.dpq)), 450); return; }
      if (d.dptitle != null) { s.stops[Number(d.dptitle)].title = el.value; return; }   // 다시 그리지 않음 (입력 중 커서 유지)
      if (d.dpfixed != null) { s.stops[Number(d.dpfixed)].fixed = el.value; return this.calc(); }
      if (d.dpstay != null) { s.stops[Number(d.dpstay)].stay = el.value ? Number(el.value) : null; return this.calc(); }
      if (el.name === 'dpdate') {
        s.date = el.value || U.today();
        const f = m.querySelector('[name=dpfirst]');
        if (f && !this._firstSet) { s.firstStart = this.firstDefault(s.date); f.value = s.firstStart; }   // 직접 고친 적 없으면 날짜에 맞춰
        this.loadBusy(); return this.calc();
      }
      if (el.name === 'dpmode') { s.mode = el.value; return this.calc(); }
      if (el.name === 'dpfirst') { this._firstSet = true; s.firstStart = el.value || '10:00'; return this.calc(); }
    });
    m.addEventListener('change', e => { if (e.target.matches('select,input[type=time],input[type=date]')) e.target.dispatchEvent(new Event('input', { bubbles: true })); });
    m.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.dataset.dpq != null) { e.preventDefault(); this.find(keyOf(e.target.dataset.dpq)); } });
  },
};
window.DayPlanUI = DayPlanUI;
