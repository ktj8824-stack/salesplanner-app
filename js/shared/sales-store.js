/* =========================================
   세일즈플래너 — 고객 · 활동 저장소
   로그인했으면 서버(sp_customers · sp_activities), 아니면 이 기기에만 (데모)
   업종 템플릿 선택은 내 프로필 설정(settings.templateId)에 저장
   ========================================= */
const SalesStore = {
  KEY: 'sp_demo_sales_v1',
  data: { templateId: null, customers: [], activities: [], listings: [], seeded: {} },
  loaded: false,
  error: null,

  live() { return typeof Store !== 'undefined' && Store.mode === 'supabase' && !!Store.client && !!Store.user; },
  me() { return this.live() ? Store.user.id : 'demo'; },
  newId() { return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); },

  // ---- 서버 행 ↔ 앱 모양 ----
  fromRow(r) {
    return { id: r.id, templateId: r.template_id, name: r.name, phone: r.phone || '', stage: Templates.fromCanon(r.template_id, r.stage), stageAt: r.stage_at,
      lastActivityAt: r.last_activity_at, fields: r.fields || {}, birthday: r.birthday, owner: r.owner, source: r.source,
      nextContact: r.next_contact_at ? { date: r.next_contact_at, task: r.next_contact_task || '' } : null,
      org: r.org || '', title: r.title || '', email: r.email || '', address: r.address || '' };
  },
  toRow(c) {
    return { id: c.id, rep_id: this.me(), template_id: c.templateId, name: c.name, phone: c.phone || null, stage: Templates.toCanon(c.templateId, c.stage),
      stage_at: c.stageAt, last_activity_at: c.lastActivityAt, fields: c.fields || {}, birthday: c.birthday || null,
      owner: c.owner || 'personal', source: c.source || 'manual',
      next_contact_at: (c.nextContact && c.nextContact.date) || null, next_contact_task: (c.nextContact && c.nextContact.task ? String(c.nextContact.task).slice(0, 80) : null),
      org: c.org ? String(c.org).slice(0, 60) : null, title: c.title ? String(c.title).slice(0, 60) : null,
      email: c.email ? String(c.email).slice(0, 80) : null, address: c.address ? String(c.address).slice(0, 120) : null,
      ...(c.companyId ? { company_id: c.companyId } : {}) };
  },
  listFromRow(r) { return { id: r.id, templateId: r.template_id, title: r.title, price: r.price, fields: r.fields || {}, status: r.status, inAt: r.in_at, soldAt: r.sold_at, buyerId: r.buyer_id, sellerId: r.seller_id }; },
  listToRow(l) {
    return { id: l.id, rep_id: this.me(), template_id: l.templateId, title: String(l.title || '').slice(0, 80), price: Number.isFinite(+l.price) && l.price !== '' && l.price != null ? Math.round(+l.price) : null,
      fields: l.fields || {}, status: l.status || 'open', in_at: l.inAt, sold_at: l.soldAt || null, buyer_id: l.buyerId || null, seller_id: l.sellerId || null,
      ...(l.companyId ? { company_id: l.companyId } : {}) };
  },
  actFromRow(a) { return { id: a.id, customerId: a.customer_id, kind: a.kind, date: a.date, by: a.by, body: a.body || {} }; },
  /** 단계 기록(body.from · to)의 단계 이름 바꾸기. dir 'show' = 저장 이름 → 화면 이름, 'save' = 반대 */
  stageBody(templateId, body, dir) {
    if (!body || !(body.from || body.to)) return body;
    const f = dir === 'save' ? s => Templates.toCanon(templateId, s) : s => Templates.fromCanon(templateId, s);
    return Object.assign({}, body, body.from ? { from: f(body.from) } : {}, body.to ? { to: f(body.to) } : {});
  },
  /** 활동 목록의 단계 이름을 고객 업종에 맞춰 바꿈 (불러올 때 · 이름 바꾼 뒤) */
  mapActs(acts, customers, dir) {
    const tpl = new Map(customers.map(c => [c.id, c.templateId]));
    return acts.map(a => (a.kind === 'stage' && tpl.has(a.customerId) ? Object.assign({}, a, { body: this.stageBody(tpl.get(a.customerId), a.body, dir) }) : a));
  },

  // ---- 우리 말로 바꾸기 (2026-12-10) ----
  // 내가 바꾼 이름(data.tplEdit · 프로필 설정에 저장) + 본사가 정한 이름(data.coEdit · sp_templates). 같은 업종이면 본사 것이 먼저
  CO_KEY: 'sp_hq_tplEdit',   // 데모: 본사 데모 화면과 같은 기기 저장소를 같이 씀
  edits() { return Object.assign({}, this.data.tplEdit || {}, this.data.coEdit || {}); },
  _useEdits() { Templates.setEdits(this.edits()); },
  /** 본사가 이름을 정한 업종인가 (그러면 단계 이름은 본사 것만) */
  locked(id) { return !!(this.data.coEdit && this.data.coEdit[id]); },
  /** 화면에 있는 고객 · 활동을 저장 이름(원래 단계)으로 · 다시 화면 이름으로 */
  _toCanonAll() {
    this.data.customers.forEach(c => { c.stage = Templates.toCanon(c.templateId, c.stage); });
    this.data.activities = this.mapActs(this.data.activities, this.data.customers, 'save');
  },
  _toShowAll() {
    this.data.customers.forEach(c => { c.stage = Templates.fromCanon(c.templateId, c.stage); });
    this.data.activities = this.mapActs(this.data.activities, this.data.customers, 'show');
  },
  /** 내 업종 이름 바꾸기 저장. edit 는 Templates.cleanEdit 결과 (null = 처음 이름으로) */
  async setEdit(id, edit) {
    const next = Object.assign({}, this.data.tplEdit || {});
    if (edit) next[id] = edit; else delete next[id];
    if (this.live()) await Store.saveProfile({ tplEdit: next });
    this._toCanonAll();
    this.data.tplEdit = next;
    this._useEdits();
    this._toShowAll();
    this._saveLocal();
  },

  // ---- 인터넷이 끊겨도 쓰기 (js/shared/offline.js · 영업사원 앱만) ----
  _off() { return typeof window !== 'undefined' && window.Offline && window.Offline.uid && this.live() ? window.Offline : null; },
  _row(c) { return JSON.parse(JSON.stringify(this.toRow(c))); },
  /** 서버가 아는 고객 모양 (끊긴 동안 고친 칸만 골라 올리려고) */
  _rebase() { this._base = new Map(this.data.customers.concat((this.data.gone || []).map(g => g.c)).map(c => [c.id, this._row(c)])); },
  _patchOp(c, label) {
    const d = this._off().diffRow((this._base && this._base.get(c.id)) || {}, this._row(c), ['id', 'rep_id', 'owner']);
    return d && { t: 'sp_customers', k: 'patch', id: c.id, d, label: label || `${c.name} 고객 정보` };
  },
  /** 서버에 쓰고, 끊겼으면 이 기기에 적어 두었다가 나중에 올림 */
  async _write(ops, run, msg) {
    const off = this._off();
    try {
      if (!off) { const { error } = await run(); if (error) throw error; return; }
      const r = await off.write(ops, run);
      if (r === 'queued') await off.save(); else off.touch();
    } catch (e) { throw new Error((msg ? msg + ': ' : '') + (off ? off.say(e) : e.message)); }
  },
  /** 저장해 둔 내용으로 화면 채우기 */
  _restore(d) {
    this.data = Object.assign({ templateId: null, customers: [], activities: [], listings: [], gone: [], seeded: {} }, d);
    this._useEdits(); this._rebase(); this.loaded = true; this.error = null;
  },

  /** 불러오기 (동시에 여러 번 불러도 한 번만). fresh: 다시 연결된 뒤 서버에서 새로 */
  load(fresh) {
    if (this._p && fresh && !this._pf) return this._p.then(() => this.load(true));
    if (!this._p) this._pf = !!fresh;
    if (!this._p) this._p = this._load(fresh).finally(() => { this._p = null; });
    return this._p;
  },
  async _load(fresh) {
    this.error = null;
    if (!this.live()) {
      try { this.data = Object.assign({ templateId: null, customers: [], activities: [], listings: [], seeded: {} }, JSON.parse(localStorage.getItem(this.KEY)) || {}); } catch { /* 처음 */ }
      if (!Array.isArray(this.data.listings)) this.data.listings = [];
      try { this.data.coEdit = JSON.parse(localStorage.getItem(this.CO_KEY)) || {}; } catch { this.data.coEdit = {}; }
      if (!Array.isArray(this.data.gone)) this.data.gone = [];
      this._useEdits(); this._toShowAll();
      this.loaded = true; this._purgeOld(); return;
    }
    const off = this._off();
    if (off && !fresh) {
      if (off.off && off._sales) { this._restore(off._sales); off._sales = null; return; }
      if ((off.off || off.pending) && this.loaded) return;   // 아직 못 올린 기록이 화면에서 사라지지 않게
    }
    const c = Store.client;
    const [cu, ac, li, co, ca] = await Promise.all([
      c.from('sp_customers').select('*').eq('rep_id', this.me()).order('created_at'),
      c.from('sp_activities').select('*').eq('rep_id', this.me()).order('created_at', { ascending: false }).limit(300),
      // 매물 (중고차 · 부동산 · 분양) — 표가 아직 없는 서버면 빈 목록
      c.from('sp_listings').select('*').eq('rep_id', this.me()).order('in_at', { ascending: false }).limit(500).then(r => r, () => ({ data: [] })),
      // 본사가 정한 우리 회사 용어 (업종마다 한 줄)
      Store.companyId ? c.from('sp_templates').select('base, body').eq('company_id', Store.companyId).is('owner_id', null).then(r => r, () => ({ data: [] })) : Promise.resolve({ data: [] }),
      // 통화는 '마지막 통화'를 세야 해서 더 오래된 것까지 (2026-12-30)
      c.from('sp_activities').select('*').eq('rep_id', this.me()).eq('kind', 'call').order('created_at', { ascending: false }).limit(1000).then(r => r, () => ({ data: [] })),
    ]);
    if (ac.data && ca && !ca.error && ca.data) { const has = new Set(ac.data.map(a => a.id)); ac.data = ac.data.concat(ca.data.filter(a => !has.has(a.id))); }
    const cut = off && [cu, ac, li, co].find(r => r && r.error && off.isNet(r.error));
    if (cut) {   // 받다가 끊김 → 보던 화면 그대로, 처음이면 저장해 둔 내용
      if (fresh) { this.error = cut.error.message; return; }
      const s = this.loaded ? null : await off.snap(this.me());
      off.goOff();
      if (s) { off.at = s.at; this._restore(s.sales); return; }
      if (this.loaded) return;
    }
    if (cu.error || ac.error) { this.error = (cu.error || ac.error).message; this.loaded = true; return; }
    const prof = Store.profile() || {}, coEdit = {};
    ((co && !co.error && co.data) || []).forEach(r => { if (r.body && Templates.has(r.base)) coEdit[r.base] = r.body; });
    this.data = { tplEdit: prof.tplEdit && typeof prof.tplEdit === 'object' ? prof.tplEdit : {}, coEdit };
    this._useEdits();
    // 화면이 들고 있는 고객 묶음을 그대로 씀 (고객 창을 열어 둔 채 새로 받아도 어긋나지 않게)
    const had = new Map((this.data.customers || []).map(x => [x.id, x])), acts = ac.data.map(a => this.actFromRow(a));
    const isGone = r => !!(r.fields && r.fields.__gone), goneIds = new Set(cu.data.filter(isGone).map(r => r.id));
    // 회사 고객을 팀장이 지운 것은 팀장만 되살릴 수 있으니 여기 목록에는 안 나옴
    const gone = cu.data.filter(r => isGone(r) && (r.owner !== 'company' || !Store.companyId)).map(r => ({ c: Object.assign(this.fromRow(r), { stage: r.stage }), acts: acts.filter(a => a.customerId === r.id) }));   // 지운 고객 (30일)
    const customers = cu.data.filter(r => !isGone(r)).map(r => Object.assign(had.get(r.id) || {}, this.fromRow(r)));
    this.data = { tplEdit: this.data.tplEdit, coEdit, templateId: (Store.profile() || {}).templateId || null, industryName: (Store.profile() || {}).industryName || null, tools: Array.isArray((Store.profile() || {}).tools) ? Store.profile().tools : null, customers,
      activities: this.mapActs(acts.filter(a => !goneIds.has(a.customerId)), customers, 'show'), gone, listings: ((li && !li.error && li.data) || []).map(r => this.listFromRow(r)), seeded: {} };
    this._rebase();
    this.loaded = true;
    if (off) off.touch(true);
    this._purgeOld();
  },

  _saveLocal() {
    if (this.live()) return;
    try {
      // 이 기기에도 원래 단계 이름으로 저장 (이름을 또 바꿔도 안 꼬이게) · 본사 용어는 본사 데모 것이라 빼고
      const d = Object.assign({}, this.data, { coEdit: undefined });
      d.customers = this.data.customers.map(c => Object.assign({}, c, { stage: Templates.toCanon(c.templateId, c.stage) }));
      d.activities = this.mapActs(this.data.activities, this.data.customers, 'save');
      localStorage.setItem(this.KEY, JSON.stringify(d));
    } catch { /* 저장소 막힘 */ }
  },

  /** 업종 정하기. label: '직접 만들기'로 적은 업종 이름 (기본 업종이면 null) */
  async setTemplate(id, label) {
    if (this._off()) this._off().need('업종 바꾸기');
    this.data.templateId = id;
    this.data.industryName = label ? String(label).trim().slice(0, 20) : null;
    this.data.tools = null;   // 업종을 바꾸면 도구는 그 업종 추천으로
    if (this.live()) await Store.saveProfile({ templateId: id, industryName: this.data.industryName, tools: null });
    else this._saveLocal();
  },
  /** 고객을 다른 업종으로 옮김 — 업종을 바꿀 때 · 숨은 고객 옮기기 (2026-12-10). 단계는 새 업종에 맞춤 (Templates.mapStage) */
  async moveCustomers(list, toId) {
    if (this._off()) this._off().need('업종 바꾸기');
    const to = Templates.get(toId), now = new Date().toISOString();
    const plan = list.map(c => ({ c, stage: Templates.mapStage(Templates.has(c.templateId) ? Templates.get(c.templateId) : to, to, c.stage) }));
    if (this.live()) {
      // 단계가 바뀐 고객은 단계 시작일도 오늘로 (안 그러면 다시 열 때 예전 날짜로 알림이 엉뚱하게 떠요)
      const by = {}; plan.forEach(x => { const k = (x.stage !== x.c.stage ? '1' : '0') + x.stage; (by[k] = by[k] || []).push(x.c.id); });
      for (const [k, ids] of Object.entries(by)) {
        const stage = Templates.toCanon(toId, k.slice(1)), row = k[0] === '1' ? { template_id: toId, stage, stage_at: now } : { template_id: toId, stage };
        const { error } = await Store.client.from('sp_customers').update(row).in('id', ids);
        if (error) throw new Error('고객을 옮기지 못했어요: ' + error.message);
      }
    }
    plan.forEach(({ c, stage }) => { c.templateId = toId; if (c.stage !== stage) { c.stage = stage; c.stageAt = now; } });
    this._saveLocal();
    return plan.length;
  },
  /** 내 도구 (업종 서랍) 켜고 끄기. null = 업종 추천 그대로 */
  async setTools(list) {
    this.data.tools = Array.isArray(list) ? list.slice(0, 30) : null;
    if (this.live()) await Store.saveProfile({ tools: this.data.tools });
    else this._saveLocal();
  },
  /** 지금 업종 템플릿 + 내가 고른 도구 (화면은 이걸로) */
  template() {
    const t = Templates.get(this.data.templateId, this.data.industryName);
    if (Array.isArray(this.data.tools)) t.features = this.data.tools.slice();
    return t;
  },

  /** 고객 추가 (실패하면 화면에서 빼고 오류를 던짐) */
  async addCustomer(c) {
    c.id = c.id || this.newId();
    this.data.customers.push(c);
    if (this.live()) {
      const row = this._row(c);
      try { await this._write([{ t: 'sp_customers', k: 'insert', id: c.id, row, label: `${c.name} 새 고객` }], () => Store.client.from('sp_customers').insert(row), '고객을 저장하지 못했어요'); }
      catch (e) { this.data.customers = this.data.customers.filter(x => x.id !== c.id); throw e; }
      if (this._base) this._base.set(c.id, row);
    } else this._saveLocal();
    return c;
  },

  async updateCustomer(c) {
    if (this.live()) {
      const row = this.toRow(c); delete row.id; delete row.rep_id; delete row.owner;   // 주인 · 담당자는 서버 규칙대로
      await this._write(this._off() ? [this._patchOp(c)] : [], () => Store.client.from('sp_customers').update(row).eq('id', c.id), '저장하지 못했어요');
      if (this._base) this._base.set(c.id, this._row(c));
    } else this._saveLocal();
  },

  /** 한 번에 여러 고객 + 기록 넣기 (예시 넣기). acts: [{ customerId, kind, date, body }] */
  async addMany(customers, acts) {
    if (this._off()) this._off().need('한꺼번에 넣기');
    customers.forEach(c => { c.id = c.id || this.newId(); });
    const rows = acts.map(a => ({ id: this.newId(), customerId: a.customerId, kind: a.kind, date: a.date, by: 'user', body: a.body || {} }));
    if (this.live()) {
      const r1 = await Store.client.from('sp_customers').insert(customers.map(c => this.toRow(c)));
      if (r1.error) throw new Error('예시를 넣지 못했어요: ' + r1.error.message);
      if (rows.length) {
        const tplOf = new Map(customers.map(c => [c.id, c.templateId]));
        const r2 = await Store.client.from('sp_activities').insert(rows.map(a => ({ id: a.id, customer_id: a.customerId, rep_id: this.me(), kind: a.kind, date: a.date, by: a.by, body: a.kind === 'stage' ? this.stageBody(tplOf.get(a.customerId), a.body, 'save') : a.body })));
        if (r2.error) { await Store.client.from('sp_customers').delete().in('id', customers.map(c => c.id)); throw new Error('예시 기록을 넣지 못했어요: ' + r2.error.message); }
      }
    }
    this.data.customers.push(...customers);
    this.data.activities.unshift(...rows.sort((a, b) => (a.date < b.date ? 1 : -1)));
    this._saveLocal();
  },

  /** 고객 여러 명 지우기 (기록도 함께) */
  async removeMany(ids) {
    if (this._off()) this._off().need('지우기');
    const set = new Set(ids); if (!set.size) return;
    if (this.live()) {
      const { error } = await Store.client.from('sp_customers').delete().in('id', [...set]);
      if (error) throw new Error('지우지 못했어요: ' + error.message);
    }
    this.data.customers = this.data.customers.filter(c => !set.has(c.id));
    this.data.activities = this.data.activities.filter(a => !set.has(a.customerId));
    this._saveLocal();
  },

  // ---- 고객 한 명 지우기 (2026-12-25) ----
  // 지우면 fields.__gone(지운 날) 표시만 하고 목록 · 알림 · 보고에서 모두 뺌 → 30일 안에는 되살리기 → 지나면 앱을 열 때 완전히 지움
  GONE_DAYS: 30,
  /** 지운 고객 목록 (늦게 지운 것 먼저) · left: 완전히 지워지기까지 남은 날 */
  goneList(today) {
    const t = Date.parse((today || U.today()) + 'T00:00:00Z');
    return (this.data.gone || []).map(g => ({ id: g.c.id, c: g.c, date: g.c.fields.__gone, left: Math.max(0, this.GONE_DAYS - Math.round((t - Date.parse(g.c.fields.__gone + 'T00:00:00Z')) / 864e5)) }))
      .sort((a, b) => (a.date < b.date ? 1 : -1));
  },
  /** 지우기. schedules: 함께 빼는 앞으로의 일정 (되살릴 때 다시 넣으려고 고객 안에 적어 둠) */
  async trash(c, today, schedules) {
    const old = c.fields;
    c.fields = Object.assign({}, old, { __gone: today }, schedules && schedules.length ? { __goneSch: schedules.slice(0, 20) } : {});
    try { if (this.live()) await this.updateCustomer(c); } catch (e) { c.fields = old; throw e; }
    this.data.gone = (this.data.gone || []).concat([{ c: Object.assign({}, c, { stage: Templates.toCanon(c.templateId, c.stage) }), acts: this.mapActs(this.data.activities.filter(a => a.customerId === c.id), [c], 'save') }]);
    this.data.customers = this.data.customers.filter(x => x.id !== c.id);
    this.data.activities = this.data.activities.filter(a => a.customerId !== c.id);
    this._saveLocal(); if (this._off()) await this._off().save();
  },
  /** 되살리기 → { c, schedules: 다시 넣을 일정 } */
  async untrash(id) {
    const g = (this.data.gone || []).find(x => x.c.id === id); if (!g) return null;
    const f = Object.assign({}, g.c.fields), schedules = f.__goneSch || []; delete f.__gone; delete f.__goneSch;
    const c = Object.assign({}, g.c, { fields: f, stage: Templates.fromCanon(g.c.templateId, g.c.stage) });
    if (this.live()) await this.updateCustomer(c);
    this.data.gone = this.data.gone.filter(x => x !== g);
    this.data.customers.push(c);
    this.data.activities = this.data.activities.concat(this.mapActs(g.acts || [], [c], 'show')).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
    this._saveLocal(); if (this._off()) await this._off().save();
    return { c, schedules };
  },
  /** 완전히 지우기 (고객 · 기록 · 그 고객 일정까지). 되돌릴 수 없음 */
  async purge(ids) {
    if (!ids.length) return;
    if (this._off()) this._off().need('완전히 지우기');
    const set = new Set(ids);
    if (typeof Store !== 'undefined' && Store.data && Store.removeMany) {
      const sch = (Store.data.schedules || []).filter(s => s.briefing && set.has(s.briefing.customerId)).map(s => s.id);
      if (sch.length) await Store.removeMany(sch);
    }
    await this.removeMany(ids);
    this.data.gone = (this.data.gone || []).filter(g => !set.has(g.c.id));
    (this.data.listings || []).forEach(l => { if (set.has(l.buyerId)) l.buyerId = null; if (set.has(l.sellerId)) l.sellerId = null; });
    try { const k = 'sp_recent_customers', l = JSON.parse(localStorage.getItem(k) || '[]'); localStorage.setItem(k, JSON.stringify(l.filter(id => !set.has(id)))); } catch { /* 최근 본 고객 목록에서도 */ }
    this._saveLocal(); if (this._off()) await this._off().save();
  },
  /** 30일이 지난 지운 고객은 앱을 열 때 완전히 지움 */
  _purgeOld() {
    if (typeof U === 'undefined' || !U.today) return;
    const ids = this.goneList().filter(g => g.left <= 0).map(g => g.id);
    if (ids.length) setTimeout(() => this.purge(ids).catch(() => { }), 3000);
  },

  /** 개인 고객 → 회사 고객 (팀장도 봄). 되돌리기는 본사만 */
  async shareWithCompany(c, companyId) {
    if (this._off()) this._off().need('회사와 공유');
    if (!companyId) return;
    if (this.live()) {
      const { error } = await Store.client.from('sp_customers').update({ owner: 'company', company_id: companyId }).eq('id', c.id);
      if (error) throw new Error('바꾸지 못했어요: ' + error.message);
    }
    c.owner = 'company'; c.companyId = companyId; this._saveLocal();
  },

  // ---- 매물 (매물 중개 영업) ----
  async addListing(l) {
    if (this._off()) this._off().need('매물 저장');
    l.id = l.id || this.newId(); l.status = l.status || 'open';
    if (this.live()) {
      const { error } = await Store.client.from('sp_listings').insert(this.listToRow(l));
      if (error) throw new Error('매물을 저장하지 못했어요: ' + error.message);
    }
    this.data.listings.unshift(l); this._saveLocal(); return l;
  },
  async updateListing(l) {
    if (this._off()) this._off().need('매물 저장');
    if (this.live()) {
      const row = this.listToRow(l); delete row.id; delete row.rep_id;
      const { error } = await Store.client.from('sp_listings').update(row).eq('id', l.id);
      if (error) throw new Error('매물을 저장하지 못했어요: ' + error.message);
    }
    this._saveLocal();
  },
  async addListings(list) {
    if (this._off()) this._off().need('매물 저장');
    list.forEach(l => { l.id = l.id || this.newId(); l.status = l.status || 'open'; });
    if (this.live() && list.length) {
      const { error } = await Store.client.from('sp_listings').insert(list.map(l => this.listToRow(l)));
      if (error) throw new Error('예시 매물을 넣지 못했어요: ' + error.message);
    }
    this.data.listings.unshift(...list); this._saveLocal();
  },
  async removeListings(ids) {
    if (this._off()) this._off().need('매물 지우기');
    const set = new Set(ids); if (!set.size) return;
    const paths = this.data.listings.filter(l => set.has(l.id)).flatMap(l => ((l.fields && l.fields.__photos) || []).map(p => p.p).filter(Boolean));
    if (this.live()) {
      const { error } = await Store.client.from('sp_listings').delete().in('id', [...set]);
      if (error) throw new Error('매물을 지우지 못했어요: ' + error.message);
    }
    if (paths.length && this.live()) await Store.client.storage.from('sp-listing-photos').remove(paths).catch(() => { });
    this.data.listings = this.data.listings.filter(l => !set.has(l.id)); this._saveLocal();
  },

  // ---- 매물 사진 (2026-12-09) — 서버: 공개 저장소 sp-listing-photos/<내 id>/<매물 id>/… (고객 문자에 링크를 넣으려고)
  //      데모: 작게 줄인 사진을 이 기기에만 (3장까지)
  PHOTO_MAX: 6,
  /** 사진 줄이기 → JPEG Blob (긴 변 max px) */
  async _shrink(file, max) {
    const url = URL.createObjectURL(file);
    try {
      const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('사진을 열지 못했어요')); i.src = url; });
      const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
      const cv = document.createElement('canvas'); cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
      cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
      return await new Promise((ok, no) => cv.toBlob(b => (b ? ok(b) : no(new Error('사진을 줄이지 못했어요'))), 'image/jpeg', 0.82));
    } finally { URL.revokeObjectURL(url); }
  },
  async addPhoto(l, file) {
    if (this._off()) this._off().need('사진 올리기');
    l.fields = l.fields || {};
    const list = Array.isArray(l.fields.__photos) ? l.fields.__photos : [];
    const max = this.live() ? this.PHOTO_MAX : 3;
    if (list.length >= max) throw new Error(`사진은 ${max}장까지 넣을 수 있어요`);
    if (!/^image\//.test(file.type || '')) throw new Error('사진 파일만 넣을 수 있어요');
    let ph;
    if (this.live()) {
      const blob = await this._shrink(file, 1280);
      const path = `${this.me()}/${l.id}/${Date.now().toString(36)}.jpg`;
      const B = Store.client.storage.from('sp-listing-photos');
      const up = await B.upload(path, blob, { contentType: 'image/jpeg', upsert: false });
      if (up.error) throw new Error('사진을 올리지 못했어요: ' + up.error.message);
      ph = { p: path, u: B.getPublicUrl(path).data.publicUrl };
    } else {
      const blob = await this._shrink(file, 480);
      const u = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(blob); });
      ph = { p: '', u };
    }
    l.fields.__photos = list.concat([ph]);
    try { await this.updateListing(l); }
    catch (e) { l.fields.__photos = list; if (ph.p) await Store.client.storage.from('sp-listing-photos').remove([ph.p]).catch(() => { }); throw e; }
    return ph;
  },
  async removePhoto(l, i) {
    if (this._off()) this._off().need('사진 지우기');
    const list = (l.fields && l.fields.__photos) || [], ph = list[i]; if (!ph) return;
    l.fields.__photos = list.filter((_, k) => k !== i);
    await this.updateListing(l);
    if (ph.p && this.live()) await Store.client.storage.from('sp-listing-photos').remove([ph.p]).catch(() => { });
  },

  /** 활동 기록. by: 'user' | 'auto' */
  async addActivity(c, kind, body, by, date) {
    const a = { id: this.newId(), customerId: c.id, kind, date, by: by === 'auto' ? 'auto' : 'user', body: body || {} };
    this.data.activities.unshift(a);
    const C = typeof Care !== 'undefined' ? Care : null, talk = C && C.talked(a), was = [c.lastActivityAt, c.fields && c.fields.__call];
    if (!(C && C.callTry(a)) && !(c.lastActivityAt > date)) c.lastActivityAt = date;   // 안 받은 전화는 '연락한 날'이 아님 (2026-12-30)
    if (talk && !(((c.fields || {}).__call || '') > C.callAt(a))) c.fields = { ...c.fields, __call: C.callAt(a) };
    if (this.live()) {
      const row = { id: a.id, customer_id: c.id, rep_id: this.me(), kind, date, by: a.by, body: kind === 'stage' ? this.stageBody(c.templateId, a.body, 'save') : a.body };
      const what = { visit: '방문', call: '통화', stage: '단계 이동', checkin: '도착' }[kind] || '메모';
      try { await this._write([{ t: 'sp_activities', k: 'insert', id: a.id, row, label: `${c.name} ${what} 기록` }], () => Store.client.from('sp_activities').insert(row), '기록을 저장하지 못했어요'); }
      catch (e) { this.data.activities = this.data.activities.filter(x => x.id !== a.id); if (kind === 'call') { c.lastActivityAt = was[0]; if (c.fields) c.fields = { ...c.fields, __call: was[1] }; } throw e; }
    } else this._saveLocal();
    return a;
  },
  /** 내가 남긴 기록 하나 지우기 (통화). 고객 카드의 마지막 통화 · 연락한 날도 다시 셈 — 부르는 쪽에서 updateCustomer */
  async removeActivity(c, a) {
    if (this.live()) await this._write([{ t: 'sp_activities', k: 'delete', id: a.id, label: `${c.name} 기록 지우기` }], () => Store.client.from('sp_activities').delete().eq('id', a.id), '기록을 지우지 못했어요');
    this.data.activities = this.data.activities.filter(x => x.id !== a.id);
    const mine = this.data.activities.filter(x => x.customerId === c.id && !Care.callTry(x));
    if ((c.fields || {}).__call === Care.callAt(a)) c.fields = { ...c.fields, __call: mine.filter(Care.talked).map(Care.callAt).sort().pop() || null };
    if (c.lastActivityAt === a.date && !mine.some(x => x.date === a.date)) c.lastActivityAt = mine.map(x => x.date).concat(c.stageAt || []).filter(d => d <= a.date).sort().pop() || c.lastActivityAt;
    if (!this.live()) this._saveLocal();
  },
  /** 기록 고치기 = 새로 남기고 옛것 지우기 (서버에서 고치기는 막혀 있음). 날짜는 그대로 */
  async replaceActivity(c, a, body) { const n = await this.addActivity(c, a.kind, body, 'user', a.date); await this.removeActivity(c, a); return n; },
};
if (typeof module !== 'undefined') module.exports = SalesStore;
