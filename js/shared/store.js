/* =========================================
   세일즈플래너 — 데이터 저장소 (비서 웹 · CEO 앱 공용)
   - 데모 모드: 이 브라우저 localStorage 에 저장.
     같은 브라우저의 다른 탭(비서 웹 ↔ CEO 앱)에도 바로 반영됩니다.
   - Supabase 모드: config.js 에 주소·키가 있으면 서버에 저장하고 실시간 동기화.
   화면 코드는 모드와 상관없이 Store.* 만 사용합니다.
   ========================================= */
const Store = {
  KEY: 'SP_DATA_V2',   // 2026-12-08: 데모에서 기사 차량 일정 뺌 → 새로 만듦
  role: 'ceo',          // 'ceo' | 'secretary' | 'driver'
  mode: 'demo',         // 'demo' | 'supabase'
  data: null,
  client: null,
  user: null,
  ceoId: null,
  companyId: null,
  needsLogin: false,
  loginError: null,
  _subs: [],

  /** 인터넷이 끊겨도 쓰기 (영업사원 앱에서만 · js/shared/offline.js) */
  _off() { return (typeof window !== 'undefined' && window.Offline && this.role === 'ceo' ? window.Offline : null); },

  async init(role) {
    this.role = role;
    const cfg = window.CEOP_CONFIG || {};
    let forced = false; try { forced = localStorage.getItem('SP_DEMO') === '1'; } catch { /* 저장소 막힘 */ }
    this.forcedDemo = forced;
    // 서버 주소가 있는데 연결 프로그램을 못 받았으면(인터넷이 약함) 데모로 빠지지 말고 멈춰서 알려요
    // (그대로 두면 '김대표님' 데모 일정이 진짜처럼 보여요)
    if (!forced && cfg.SUPABASE_URL && cfg.SUPABASE_KEY && !window.supabase) {
      const err = new Error('인터넷 연결이 약해서 서버에 연결하지 못했어요. 연결을 확인하고 다시 열어 주세요.'); err.offline = true; throw err;
    }
    if (!forced && cfg.SUPABASE_URL && cfg.SUPABASE_KEY && window.supabase) {
      this.mode = 'supabase';
      const off = this._off(), sess = off && off.session(), snap = sess && await off.snap(sess.user.id);
      this.client = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_KEY, off ? { global: { fetch: off.fetch.bind(off) } } : undefined);
      if (snap) {
        // 저장해 둔 내용이 있으면: 끊겼거나 4초 안에 대답이 없을 때 그걸로 먼저 열고, 연결되면 새 내용으로 바꿈
        const go = navigator.onLine === false ? Promise.reject(Object.assign(new Error('offline'), { offline: true })) : this._connect();
        const r = await Promise.race([go.then(() => 'ok', e => e), new Promise(ok => setTimeout(() => ok('slow'), off.WAIT))]);
        if (r === 'ok') return;
        if (r !== 'slow' && !off.isNet(r)) throw r;
        await off.startWith(snap, sess);
        go.then(() => off.back(), () => { });   // 늦게라도 연결되면 바로 새 내용으로
        return;
      }
      await this._connect();
    } else {
      this.mode = 'demo';
      this._loadDemo();
      window.addEventListener('storage', e => { if (e.key === this.KEY) { this._loadDemo(); this._emit(); } });
    }
  },

  /** 로그인 확인 + 불러오기. 인터넷 문제면 오류를 던지고, 로그인이 없거나 막힌 계정이면 needsLogin */
  _connect() { return this._c || (this._c = this._connect1().finally(() => { this._c = null; })); },
  async _connect1() {
    const off = this._off(), { data, error } = await this.client.auth.getSession();
    if (!data.session) {
      if (off && error && off.isNet(error)) throw Object.assign(new Error('인터넷 연결이 약해서 서버에 연결하지 못했어요. 연결을 확인하고 다시 열어 주세요.'), { offline: true });
      if (off && !off.off) { await off.wipeSnaps(); }
      this.needsLogin = true; if (!off || !off.off) this.data = this._empty(); return;
    }
    try { await this._afterLogin(data.session.user); }
    catch (err) {
      if (off && !err.deny && !off.isAuth(err)) throw Object.assign(new Error('인터넷 연결이 약해서 서버에 연결하지 못했어요. 연결을 확인하고 다시 열어 주세요.'), { offline: true });   // 끊기거나 서버가 잠깐 바쁘다고 로그아웃시키지 않음
      await this.client.auth.signOut(); this.loginError = err.message; this.needsLogin = true; if (!off || !off.off) this.data = this._empty();
    }
  },

  _empty() { return { profile: {}, schedules: [], messages: [], members: [], company: null, payments: [] }; },

  // ───────── 구독 (데이터가 바뀌면 화면 다시 그리기) ─────────
  on(fn) { this._subs.push(fn); },
  _emit() { this._subs.forEach(fn => { try { fn(); } catch (e) { console.error(e); } }); },

  // ───────── 읽기 ─────────
  profile() { return this.data.profile || {}; },
  /** 비서에게는 CEO 개인 일정을 '바쁨'으로 가려서 돌려줍니다. */
  _view(s) {
    if (this.role === 'secretary' && s.visibility === 'private') {
      return { id: s.id, date: s.date, start: s.start, end: s.end, title: '바쁨', category: 'personal', mode: 'none', visibility: 'private', masked: true, briefing: {} };
    }
    return s;
  },
  list() { return this.data.schedules.map(s => this._view(s)); },
  byDate(ymd) { return this.list().filter(s => s.date === ymd).sort((a, b) => a.start.localeCompare(b.start)); },
  get(id) { const s = this.data.schedules.find(x => x.id === id); return s ? this._view(s) : null; },
  messages() { return [...this.data.messages].sort((a, b) => a.at.localeCompare(b.at)); },
  /** 회사 구독 정보 { plan, trialUntil, paidUntil, extraExecs } · 결제 내역 */
  company() {
    if (!this.data.company && this.mode === 'demo') { this.data.company = Demo.company(); this._persistDemo(); }   // 한 번 정하면 저장 (열 때마다 다시 계산 X)
    return this.data.company;
  },
  payments() { return this.data.payments || []; },
  /** 내 AI 비서 기간 { paidUntil } (2026-12-10: AI 비서는 사람마다 결제) */
  aiSub() { return this.data.aiSub || {}; },
  /** 공지사항 (새 글 먼저, 고정 글은 맨 위) */
  notices() {
    if (!this.data.notices && this.mode === 'demo') { this.data.notices = Demo.notices(); this._persistDemo(); }
    const list = this.data.notices || [];
    return [...list].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.at.localeCompare(a.at));
  },
  /** 데모 전용: 회사 구독 정보 바꾸기 */
  demoSetCompany(patch) { this.data.company = { ...this.company(), ...patch }; this._saveDemo(); },

  /** 결제 (AI 비서 1명당 월 4,900원): action 'pay_quote' | 'pay_prepare' | 'pay_confirm'. 데모에서는 서버 없이 바로 반영 (계산은 Plan.quote — 서버와 같은 규칙) */
  async billing(action, payload = {}) {
    if (this.mode === 'supabase') {
      const r = await this._account({ action, ...payload });
      if (action === 'pay_confirm') { await this._reload(); this._emit(); }
      return r;
    }
    const now = new Date();
    if (payload.plan && payload.plan !== 'ai') throw new Error('팀 요금은 아직 정하지 않았어요. 정해지면 열려요.');
    if (action === 'pay_quote' || action === 'pay_prepare') {
      const q = Plan.quote(this.aiSub(), now);
      if (action === 'pay_quote') return q;
      const k = new Date(now.getTime() + 9 * 3600000).toISOString().slice(0, 10).replace(/-/g, '');
      return { orderId: `SP-${k}-DEMO${String(Date.now()).slice(-2)}`, ...q, mode: 'demo' };
    }
    if (action === 'pay_confirm') {
      const q = Plan.quote(this.aiSub(), now);
      this.data.aiSub = { paidUntil: q.periodEnd };
      this.data.payments = [{ orderId: payload.orderId, kind: 'month', plan: 'ai', amount: q.amount, vat: q.vat, status: 'DONE', method: '데모 결제', approvedAt: now.toISOString(), periodEnd: q.periodEnd, mode: 'demo' }, ...this.payments()].slice(0, 12);
      this._saveDemo(); this._emit();
      return { status: 'DONE', orderId: payload.orderId, kind: 'month', plan: 'ai', amount: q.amount, vat: q.vat, method: '데모 결제', periodEnd: q.periodEnd, mode: 'demo' };
    }
    throw new Error('알 수 없는 결제 요청이에요.');
  },

  /** 우리 회사 계정 목록 (대표 · 비서 화면의 '계정 관리') */
  members() {
    const order = { ceo: 0, secretary: 1, driver: 2 };
    const list = this.data.members || Demo.members(this.data.profile);
    return [...list].sort((a, b) => order[a.role] - order[b.role] || a.name.localeCompare(b.name));
  },

  // ───────── 쓰기 ─────────
  /** 일정 쓰기 (서버). list: 다 쓴 뒤의 일정 모양 · run: 바로 올리는 함수. 끊겼으면 화면에 먼저 반영하고 나중에 올림 */
  async _write(list, run) {
    const off = this._off();
    if (!off) { const { error } = await run(); if (error) throw error; await this._reload(); return; }
    const was = this._base || new Map();
    const ops = list.map(s => {
      const row = this._toRow(s), label = `${s.date} ${s.title} 일정`;
      if (!was.has(s.id)) return { t: 'sp_schedules', k: 'insert', id: s.id, row, label };
      const d = off.diffRow(was.get(s.id), row, ['id', 'ceo_id', 'created_role']);
      return d && { t: 'sp_schedules', k: 'patch', id: s.id, d, label };
    });
    const r = await off.write(ops, run);
    if (r === 'sent' && await this._reload()) return;
    for (const s of list) { was.set(s.id, JSON.parse(JSON.stringify(this._toRow(s)))); const i = this.data.schedules.findIndex(x => x.id === s.id); if (i >= 0) this.data.schedules[i] = { ...this.data.schedules[i], ...s }; else this.data.schedules.push({ ...s }); }
    await off.save(); this._emit();
  },
  /** 서버가 아는 일정 모양 (끊긴 동안 고친 칸만 골라 올리려고) */
  _rebase() { this._base = new Map(((this.data && this.data.schedules) || []).map(s => [s.id, JSON.parse(JSON.stringify(this._toRow(s)))])); },
  async _writeDel(ids, run) {
    const off = this._off();
    if (!off) { const { error } = await run(); if (error) throw error; await this._reload(); return; }
    const name = id => { const s = this.data.schedules.find(x => x.id === id); return s ? `${s.date} ${s.title} 일정 지우기` : '일정 지우기'; };
    const r = await off.write(ids.map(id => ({ t: 'sp_schedules', k: 'delete', id, label: name(id) })), run);
    if (r === 'sent' && await this._reload()) return;
    this.data.schedules = this.data.schedules.filter(s => !ids.includes(s.id));
    await off.save(); this._emit();
  },
  /** 내가 넣은 일정은 내가 확인할 필요 없음 ('확인 대기'가 뜨지 않게) */
  _ownAck(s) { if (this.role === 'ceo' && s.createdBy === 'ceo' && !s.ackAt) s.ackAt = new Date().toISOString(); },
  async upsert(s) {
    if (!s.id) s.id = U.uid();
    if (!s.createdBy) s.createdBy = this.role;
    // 비서가 수정하면 CEO 확인을 다시 받음
    if (this.role === 'secretary') s.ackAt = null; else this._ownAck(s);
    if (this.mode === 'supabase') {
      await this._write([s], () => this.client.from('sp_schedules').upsert(this._toRow(s)));
    } else {
      const i = this.data.schedules.findIndex(x => x.id === s.id);
      if (i >= 0) this.data.schedules[i] = { ...this.data.schedules[i], ...s }; else this.data.schedules.push(s);
      this._saveDemo();
    }
    return s;
  },

  async remove(id) {
    if (this.mode === 'supabase') {
      await this._writeDel([id], () => this.client.from('sp_schedules').delete().eq('id', id));
    } else {
      this.data.schedules = this.data.schedules.filter(s => s.id !== id);
      this._saveDemo();
    }
  },

  /** 여러 일정을 한 번에 저장 (반복 일정 등록 · 이후 반복 일정 함께 바꾸기) */
  async upsertMany(list) {
    if (!list.length) return [];
    for (const s of list) { if (!s.id) s.id = U.uid(); if (!s.createdBy) s.createdBy = this.role; if (this.role === 'secretary') s.ackAt = null; else this._ownAck(s); }
    if (this.mode === 'supabase') {
      await this._write(list, () => this.client.from('sp_schedules').upsert(list.map(s => this._toRow(s))));
    } else {
      for (const s of list) {
        const i = this.data.schedules.findIndex(x => x.id === s.id);
        if (i >= 0) this.data.schedules[i] = { ...this.data.schedules[i], ...s }; else this.data.schedules.push(s);
      }
      this._saveDemo();
    }
    return list;
  },

  async removeMany(ids) {
    if (!ids.length) return;
    if (this.mode === 'supabase') {
      await this._writeDel(ids, () => this.client.from('sp_schedules').delete().in('id', ids));
    } else {
      this.data.schedules = this.data.schedules.filter(s => !ids.includes(s.id));
      this._saveDemo();
    }
  },

  /** 실제 기록 더하기 — { departAt, arriveAt, rating } (대표 앱에서. 확인 상태는 그대로) */
  async setActual(id, fields) {
    const s = this.data.schedules.find(x => x.id === id); if (!s) return;
    const actual = { ...(s.actual || {}), ...fields };
    if (this.mode === 'supabase') {
      await this._write([{ ...s, actual }], () => this.client.from('sp_schedules').update({ actual }).eq('id', id));
    } else { s.actual = actual; this._saveDemo(); }
  },

  /** 대표가 여러 일정을 한 번에 확인 (브리핑 '모두 확인') */
  async ackMany(ids) {
    if (!ids.length) return;
    const at = new Date().toISOString();
    if (this.mode === 'supabase') {
      await this._write(this.data.schedules.filter(s => ids.includes(s.id)).map(s => ({ ...s, ackAt: at })), () => this.client.from('sp_schedules').update({ ack_at: at }).in('id', ids));
    } else {
      this.data.schedules.forEach(s => { if (ids.includes(s.id)) s.ackAt = at; });
      this._saveDemo();
    }
  },

  /** 확인 상태는 건드리지 않고 일부 값만 바꿈 (예: 다시 알린 시각) */
  async patch(id, fields) {
    if (this.mode === 'supabase') {
      const map = { nudgedAt: 'nudged_at' };
      const row = Object.fromEntries(Object.entries(fields).map(([k, v]) => [map[k] || k, v]));
      const { error } = await this.client.from('sp_schedules').update(row).eq('id', id);
      if (error) throw error;
      await this._reload();
    } else {
      const s = this.data.schedules.find(x => x.id === id);
      if (s) { Object.assign(s, fields); this._saveDemo(); }
    }
  },

  /** CEO가 일정을 확인함 */
  async ack(id) {
    const at = new Date().toISOString();
    if (this.mode === 'supabase') {
      await this._write(this.data.schedules.filter(s => s.id === id).map(s => ({ ...s, ackAt: at })), () => this.client.from('sp_schedules').update({ ack_at: at }).eq('id', id));
    } else {
      const s = this.data.schedules.find(x => x.id === id);
      if (s) { s.ackAt = at; this._saveDemo(); }
    }
  },

  /** 대표 개인 일정 제목이 문장에 들어 있으면 '개인 일정'으로 바꿈 (비서톡으로 새지 않게 — 모든 메시지가 여길 지남) */
  maskPrivate(body) {
    if (this.role !== 'ceo') return body;   // 비서·기사는 개인 일정 이름을 모름 ('바쁨'만 보임)
    const titles = this.data.schedules.filter(s => s.visibility === 'private' && s.title && s.title.length >= 2).map(s => s.title).sort((a, b) => b.length - a.length);
    return titles.reduce((t, title) => t.split(title).join('개인 일정'), body);
  },

  /** ref: 관련 일정 id (비서 웹에서 '일정 열기'로 바로 이동) */
  async send(body, { urgent = false, ref = null } = {}) {
    if (this.mode === 'supabase' && this._off() && this._off().off) throw new Error('인터넷이 끊겨서 세일즈톡을 보낼 수 없어요. 급하면 전화나 문자로 알려 주세요');
    const msg = { id: U.uid(), from: this.role, body: this.maskPrivate(String(body)).slice(0, 1000), urgent, ref, at: new Date().toISOString() };
    if (this.mode === 'supabase') {
      const { error } = await this.client.from('sp_messages').insert({ ceo_id: this.ceoId, sender_id: this.user.id, sender_role: this.role, body: msg.body, urgent, ref_id: ref });
      if (error && this._off() && this._off().isNet(error)) { this._off().goOff(); throw new Error('인터넷이 끊겨서 보내지 못했어요. 급하면 전화나 문자로 알려 주세요'); }
      if (error) throw error;
      await this._reload();
    } else {
      this.data.messages.push(msg);
      this._saveDemo();
    }
  },

  async saveProfile(patch) {
    this.data.profile = { ...this.data.profile, ...patch };
    if (this.mode === 'supabase') {
      if (this.role !== 'ceo') return; // 대표 설정은 대표만 바꿈
      const off = this._off(), run = () => this.client.from('sp_profiles').update({ ...(patch.name ? { name: String(patch.name).trim().slice(0, 40) } : {}), settings: Object.fromEntries(Object.entries(this.data.profile).filter(([k]) => k !== 'name')) }).eq('id', this.ceoId);
      if (!off) { const { error } = await run(); if (error) throw error; return; }
      const set = {}, del = []; Object.entries(patch).forEach(([k, v]) => { if (k === 'name') return; if (v === undefined) del.push(k); else set[k] = v; });
      await off.write([{ t: 'sp_profiles', k: 'patch', id: this.user.id, label: '내 설정', d: { set: patch.name ? { name: String(patch.name).trim().slice(0, 40) } : {}, merge: { settings: { set, del } } } }], run);
      off.touch();
    } else this._saveDemo();
  },

  // ───────── 회사 등록 (가입) · 계정 관리 ─────────
  /** 서버 함수 sp-account 호출. 실패하면 쉬운 말 오류를 던짐 */
  async _account(body) {
    const { data, error } = await this.client.functions.invoke('sp-account', { body });
    if (error) {
      let msg = '';
      try { msg = (await error.context.json()).error; } catch { /* 응답이 JSON 아님 */ }
      throw new Error(msg || '서버에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.');
    }
    if (data && data.error) throw new Error(data.error);
    return data;
  },
  async signUp(form) { return this._account({ action: 'signup', ...form }); },
  /** 회사 코드로 영업사원 가입 · 혼자 쓰는 영업사원 가입 (로그인 전) */
  async joinWithCode(form) { return this._account({ action: 'join', ...form }); },
  async signUpPersonal(form) { return this._account({ action: 'signup_personal', ...form }); },
  /** 본사 · 팀장의 회사 코드 (renew: 새로 받기). 데모는 이 브라우저 안에서만 */
  async joinCode(renew) {
    if (this.mode === 'supabase') return (await this._account({ action: 'join_code', renew: !!renew })).code;
    const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
    let c = null; try { c = localStorage.getItem('sp_demo_code'); } catch { /* */ }
    if (!c || renew) { c = Array.from({ length: 8 }, () => ABC[Math.floor(Math.random() * ABC.length)]).join(''); c = c.slice(0, 4) + '-' + c.slice(4); try { localStorage.setItem('sp_demo_code', c); } catch { /* */ } }
    return c;
  },
  /** 회원 탈퇴 — 영업사원은 내 계정(회사 고객은 팀장에게 남김), 마지막 팀장은 회사 전체 (서버 sp-account delete_self) */
  async deleteMe() {
    if (this.mode !== 'supabase') throw new Error('데모에서는 지울 계정이 없어요. 실제 계정에서는 여기서 바로 탈퇴할 수 있어요.');
    const r = await this._account({ action: 'delete_self', confirm: '탈퇴' });
    if (this._off()) await this._off().wipe();
    try { await this.client.auth.signOut(); } catch { /* 계정이 이미 없음 */ }
    try { Object.keys(localStorage).filter(k => /^(ceo|CEOP|sp)_/i.test(k)).forEach(k => localStorage.removeItem(k)); } catch { /* */ }
    return r;
  },

  /** action: 'add_member' | 'reset_password' | 'remove_member' */
  async account(action, payload) {
    if (this.mode === 'supabase') {
      const r = await this._account({ action, ...payload });
      await this._reload(); this._emit();
      return r;
    }
    // 데모: 이 브라우저 안에서만 흉내 (비밀번호는 저장하지 않음)
    const list = this.data.members = this.members();
    const id = String(payload.loginId || '').trim().toLowerCase();
    const t = list.find(m => m.loginId === id);
    if (action === 'add_member') {
      if (!/^[a-z0-9][a-z0-9._-]{2,29}$/.test(id)) throw new Error(`아이디 '${id}'는 쓸 수 없어요. 영어 소문자·숫자로 3~30자 (기호는 . _ - 만)`);
      if (t) throw new Error(`아이디 '${id}'는 이미 있어요. 다른 아이디로 정해 주세요.`);
      if (String(payload.password || '').length < 8) throw new Error('비밀번호는 8자 이상으로 정해 주세요.');
      if (!String(payload.name || '').trim()) throw new Error('이름을 넣어 주세요.');
      list.push({ loginId: id, name: payload.name.trim(), role: payload.role, phone: payload.phone || '' });
    } else if (!t) throw new Error('우리 회사 계정에서 찾지 못했어요.');
    else if (action === 'reset_password') { if (String(payload.password || '').length < 8) throw new Error('비밀번호는 8자 이상으로 정해 주세요.'); }
    else if (action === 'remove_member') {
      if (t.role === 'ceo') throw new Error('대표 계정은 지울 수 없어요. 해지는 고객센터로 문의해 주세요.');
      if (t.role === this.role && t.role === 'secretary' && list.filter(m => m.role === 'secretary').length === 1) throw new Error('내 계정은 여기서 지울 수 없어요.');
      this.data.members = list.filter(m => m !== t);
    }
    this._saveDemo();
    return { ok: true };
  },

  /** 로그인 화면의 '데모 둘러보기' — 서버가 연결돼 있어도 이 기기에서만 데모로 */
  enterDemo() { try { localStorage.setItem('SP_DEMO', '1'); } catch { /* */ } location.reload(); },
  exitDemo() { try { localStorage.removeItem('SP_DEMO'); } catch { /* */ } location.reload(); },

  resetDemo() { localStorage.removeItem(this.KEY); this._loadDemo(); this._emit(); },

  // ───────── 데모 모드 ─────────
  _loadDemo() {
    try { this.data = JSON.parse(localStorage.getItem(this.KEY)); } catch { this.data = null; }
    if (!this.data || !Array.isArray(this.data.schedules)) {
      this.data = Demo.build();
      localStorage.setItem(this.KEY, JSON.stringify(this.data));
    }
  },
  _saveDemo() { this._persistDemo(); this._emit(); },
  _persistDemo() { try { localStorage.setItem(this.KEY, JSON.stringify(this.data)); } catch { /* 저장소 막힘 */ } },

  // ───────── Supabase 모드 ─────────
  /** 발급받은 아이디 → 내부 로그인 주소 (예: kim → kim@salesplanner.invalid) */
  loginEmail(id) {
    const v = String(id || '').trim().toLowerCase();
    return v.includes('@') ? v : v + '@' + ((window.CEOP_CONFIG || {}).LOGIN_DOMAIN || 'salesplanner.invalid');
  },
  async signIn(id, password) {
    const { data, error } = await this.client.auth.signInWithPassword({ email: this.loginEmail(id), password });
    if (error) throw new Error(/invalid/i.test(error.message) ? '아이디 또는 비밀번호가 맞지 않아요.' : error.message);
    try { await this._afterLogin(data.user); }
    catch (err) { if (!(this._off() && this._off().isNet(err))) await this.client.auth.signOut(); throw this._off() ? new Error(this._off().say(err)) : err; }
    this.needsLogin = false; this.loginError = null;
    this._emit();
  },
  async signOut() {
    const off = this._off();
    if (off && this.mode === 'supabase') {
      if (off.pending && !confirm(`아직 올리지 못한 기록이 ${off.pending}개 있어요. 지금 로그아웃하면 사라져요.\n그래도 로그아웃할까요?`)) return;
      await off.wipe();
    }
    if (this.client) await this.client.auth.signOut().catch(() => { });
    if (off) try { localStorage.removeItem(off._sessKey()); } catch { /* */ }   // 끊긴 채 로그아웃해도 이 기기에서는 확실히
    location.reload();
  },

  async _afterLogin(user) {
    this.user = user;
    // 세일즈플래너에 등록된 계정인지, 이 화면에 맞는 역할인지 확인 (같은 서버의 다른 앱 계정은 막힘)
    const me = await this.client.from('sp_profiles').select('role, company_id, login_id').eq('id', user.id).maybeSingle();
    if (me.error) throw me.error;
    const deny = m => Object.assign(new Error(m), { deny: true });   // 이 앱을 쓸 수 없는 계정
    if (!me.data) throw deny('세일즈플래너 계정이 아니에요. 가입한 아이디로 로그인해 주세요.');
    if (me.data.role !== this.role) {
      const where = { ceo: '영업사원 앱', secretary: '본사 웹', driver: '기사님 배차표' }[me.data.role];
      throw deny(`이 아이디는 ${where}용이에요.`);
    }
    if (this._off()) await this._off().use(user.id);
    this.companyId = me.data.company_id; this.myLogin = me.data.login_id;
    if (this.role === 'ceo') this.ceoId = user.id;
    else {
      const { data, error } = await this.client.from('sp_links').select('ceo_id').eq('member_id', user.id).eq('role', this.role);
      if (error) throw error;
      // 본사 · 팀장은 팀원 여러 명과 연결 → 고른 팀원(이 기기에 기억) · 없으면 첫 팀원 (2026-12-08: 1명만 보이던 것)
      const ids = [...new Set((data || []).map(r => r.ceo_id))];
      let want = null; try { want = localStorage.getItem('sp_sec_rep'); } catch { /* */ }
      this.ceoId = ids.includes(want) ? want : ids[0] || null;
      this.reps = [];
      if (ids.length > 1) {
        const { data: ps } = await this.client.from('sp_profiles').select('id, name').in('id', ids);
        this.reps = ids.map(id => ({ id, name: ((ps || []).find(p => p.id === id) || {}).name || '팀원' })).sort((a, b) => a.name.localeCompare(b.name, 'ko'));
      }
      // 본사 · 팀장은 팀원이 아직 없어도 들어올 수 있어요 (회사 코드로 팀원을 받음)
      if (!this.ceoId && this.role !== 'secretary') throw deny('연결된 팀장이 없어요. 본사에 연결을 요청해 주세요.');
    }
    const off = this._off();
    if (off) {
      // 밀린 기록이 있으면 먼저 올리고 새로 받음. 못 올렸으면 서버 내용으로 덮지 않음 (남긴 기록이 화면에서 사라져 보이지 않게)
      if (!off.pending || await off.flush()) { await this._fetchAll(); off.touch(true); }
      else if (!off.off) throw Object.assign(new Error('offline'), { offline: true });
    }
    else await this._reload();
    this._linked = true;
    if (this.ceoId) this.client.channel('ceop-' + this.ceoId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sp_schedules', filter: `ceo_id=eq.${this.ceoId}` }, () => this._reload().then(() => this._emit()))
      .on('postgres_changes', { event: '*', schema: 'public', table: 'sp_messages', filter: `ceo_id=eq.${this.ceoId}` }, () => this._reload().then(() => this._emit()))
      .subscribe();
  },

  /** 새로 받기 → 받았으면 true. 영업사원 앱: 밀린 기록이 있으면 먼저 올리고, 못 올리면 지금 화면을 그대로 둠 */
  async _reload() {
    const off = this._off();
    if (!off || !off.uid) { await this._fetchAll(); return true; }
    if (off.off || off.pending) { off.back(); return false; }
    try { await this._fetchAll(); off.touch(true); return true; }
    catch (e) { if (!off.isNet(e) || !this.data) throw e; off.goOff(); return false; }
  },
  async _fetchAll() {
    if (!this.ceoId) { this.data = this._empty(); return; }
    if (this.role === 'driver') return this._reloadDriver();
    // schedule_feed 뷰: 비서에게는 개인 일정을 서버에서 '바쁨'으로 가려서 내려줌
    const [sch, msg, prof, mem, co, ntc, pay, ai] = await Promise.all([
      this.client.from('sp_schedule_feed').select('*').eq('ceo_id', this.ceoId),
      // 최신 300개 (오래된 300개가 아니라) — 아래에서 다시 시간 순으로 뒤집어요
      this.client.from('sp_messages').select('*').eq('ceo_id', this.ceoId).order('created_at', { ascending: false }).limit(300),
      this.client.from('sp_profiles').select('name, settings').eq('id', this.ceoId).single(),
      this.companyId ? this.client.from('sp_profiles').select('login_id, name, role, phone').eq('company_id', this.companyId) : Promise.resolve({ data: [] }),
      this.companyId ? this.client.from('sp_companies').select('plan, trial_until, paid_until, extra_execs, next_plan, next_extra_execs').eq('id', this.companyId).maybeSingle() : Promise.resolve({ data: null }),
      this.client.from('sp_notices').select('id, title, body, pinned, created_at').order('created_at', { ascending: false }).limit(30).then(r => r, () => ({ data: [] })),
      // 결제 내역: 내 AI 비서 결제 (회사 없는 개인도) + 회사 결제(예전 팀 요금제). 보이는 범위는 서버 규칙(RLS)이 정함
      this.client.from('sp_payments').select('order_id, plan, kind, extra_execs, amount, vat_amount, status, method, approved_at, period_end, mode, created_at').or(this.companyId ? `user_id.eq.${this.user.id},company_id.eq.${this.companyId}` : `user_id.eq.${this.user.id}`).neq('status', 'READY').order('created_at', { ascending: false }).limit(12).then(r => r, () => ({ data: [] })),
      this.client.from('sp_ai_subs').select('paid_until').eq('user_id', this.user.id).maybeSingle().then(r => r, () => ({ data: null })),
    ]);
    if (sch.error) throw sch.error;
    if (msg.error) throw msg.error;
    const cut = this._off() && [prof, mem, co].find(r => r && r.error && this._off().isNet(r.error)); if (cut) throw cut.error;   // 일부만 받은 채 빈 이름 · 팀으로 보이지 않게
    this.data = {
      profile: { name: prof.data?.name, ...(prof.data?.settings || {}) },
      schedules: (sch.data || []).map(r => this._fromRow(r)),
      company: co && co.data ? { plan: co.data.plan, trialUntil: co.data.trial_until, paidUntil: co.data.paid_until, extraExecs: co.data.extra_execs || 0, nextPlan: co.data.next_plan || null, nextExtraExecs: co.data.next_extra_execs ?? null } : null,
      aiSub: ai && !ai.error && ai.data ? { paidUntil: ai.data.paid_until } : {},
      payments: ((pay && !pay.error && pay.data) || []).map(r => ({ orderId: r.order_id, kind: r.kind || 'month', plan: r.plan, extraExecs: r.extra_execs, amount: r.amount, vat: r.vat_amount, status: r.status, method: r.method, approvedAt: r.approved_at, periodEnd: r.period_end, mode: r.mode })),
      notices: ((ntc && ntc.data) || []).map(r => ({ id: r.id, title: r.title, body: r.body || '', pinned: !!r.pinned, at: r.created_at })),
      members: (mem.data || []).map(r => ({ loginId: r.login_id, name: r.name, role: r.role, phone: r.phone || '' })),
      messages: (msg.data || []).slice().reverse().map(r => ({ id: r.id, from: r.sender_role, body: r.body, urgent: r.urgent, ref: r.ref_id, at: r.created_at })),
    };
    if (this._off()) this._rebase();
  },

  /** 기사님: 기사 차량 일정만 (브리핑·개인 일정 없음) + 연락처. 메시지는 보내기만 */
  async _reloadDriver() {
    const [sch, prof] = await Promise.all([
      this.client.from('sp_driver_feed').select('*').eq('ceo_id', this.ceoId),
      this.client.from('sp_profiles').select('name, settings').eq('id', this.ceoId).single(),
    ]);
    if (sch.error) throw sch.error;
    const st = (prof.data && prof.data.settings) || {};
    this.data = { ...this._empty(), schedules: (sch.data || []).map(r => this._fromRow({ visibility: 'normal', briefing: {}, ...r })),
      profile: { name: prof.data?.name, secretaryName: st.secretaryName, secretaryPhone: st.secretaryPhone, driverName: st.driverName, prepMin: st.prepMin } };
  },

  _toRow(s) {
    return {
      id: s.id, ceo_id: this.ceoId, title: s.title, category: s.category, date: s.date,
      start_time: s.start, end_time: s.end || s.start, location: s.location || null,
      mode: s.mode || 'none', travel_min: s.travelMin || 0, buffer_min: s.bufferMin ?? 10,
      visibility: s.visibility || 'normal', trip: s.trip || null, briefing: s.briefing || {},
      status: s.status || 'scheduled', ack_at: s.ackAt || null, created_role: s.createdBy || this.role,
      origin: s.origin || null, nudged_at: s.nudgedAt || null, actual: s.actual || {}, series: s.series || null,
    };
  },
  _fromRow(r) {
    return {
      id: r.id, title: r.title, category: r.category, date: r.date,
      start: String(r.start_time).slice(0, 5), end: String(r.end_time).slice(0, 5),
      location: r.location || '', mode: r.mode, travelMin: r.travel_min, bufferMin: r.buffer_min,
      visibility: r.visibility, trip: r.trip, briefing: r.briefing || {}, status: r.status,
      ackAt: r.ack_at, createdBy: r.created_role, masked: !!r.masked, origin: r.origin || '', nudgedAt: r.nudged_at || null,
      actual: r.actual || {}, series: r.series || null,
    };
  },
};
