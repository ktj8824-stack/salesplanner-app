/* =========================================
   세일즈플래너 — 인터넷이 끊겨도 쓰기 (영업사원 앱만 · 2026-12-25)
   1) 마지막으로 본 고객 · 일정을 이 기기에 저장해 두었다가, 연결이 안 되면 그걸 보여 줌
   2) 끊긴 동안 남긴 기록은 줄에 세워 두었다가, 연결되면 순서대로 서버에 올림
      · 고친 칸만 올림 (끊긴 사이 팀장이 고친 다른 칸을 덮지 않게)
      · 서버가 거절한 것은 버리지 않고 '올리지 못한 기록'으로 남겨 알려 줌
   저장하는 곳: IndexedDB 'sp_offline' (kv: 마지막 화면 · queue: 올릴 기록 · failed: 못 올린 기록)
   로그아웃 · 탈퇴하면 모두 지움. 화면 파일 저장은 sw-notify.js 가 맡음
   ========================================= */
(function (root) {
  const DAYS = 30, WAIT = 4000, EVERY = 20000;
  const isObj = v => !!v && typeof v === 'object' && !Array.isArray(v);
  const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

  // ---------- 계산만 하는 것 (tests/offline-test.cjs) ----------
  /** 인터넷 문제로 실패했나 (서버가 거절한 것과 구분) */
  function isNet(e) {
    if (!e) return false;
    if (e.offline || e.name === 'AuthRetryableFetchError' || e.name === 'AbortError' || e.name === 'TimeoutError') return true;
    if (e.code) return false;   // 서버가 준 오류 번호가 있으면 서버까지는 간 것
    return /failed to fetch|load failed|networkerror|network request failed|fetch failed|aborted|timed? ?out|connection (was )?lost|offline/i.test(String(e.message || e));
  }
  /** 이미 올라간 기록을 또 올렸나 (올린 뒤 대답만 못 받은 경우) → 성공으로 봄 */
  const isDup = e => !!e && e.code === '23505' && /_pkey/.test(String(e.message || '') + String(e.details || ''));
  /** 로그인 문제인가 → 줄을 그대로 두고 기다림 */
  const isAuth = (e, status) => status === 401 || (!!e && /^PGRST30[0-3]$/.test(e.code || '')) || /jwt/i.test((e && e.message) || '');
  /** 거절이 아니라 서버가 잠깐 바쁜가 */
  const busy = status => status >= 500 || status === 429 || status === 408;
  /** 바뀐 칸만: { set: { 칸: 값 }, merge: { 묶음칸: { set, del } } } · 바뀐 게 없으면 null */
  function diffRow(was, now, skip) {
    const out = { set: {}, merge: {} };
    for (const k of Object.keys(now)) {
      if ((skip || []).includes(k) || same(was[k], now[k])) continue;
      if (isObj(was[k]) && isObj(now[k])) {
        const m = { set: {}, del: [] };
        for (const f of Object.keys(now[k])) if (!same(was[k][f], now[k][f])) m.set[f] = now[k][f];
        for (const f of Object.keys(was[k])) if (!(f in now[k])) m.del.push(f);
        out.merge[k] = m;
      } else out.set[k] = now[k];
    }
    return Object.keys(out.set).length || Object.keys(out.merge).length ? out : null;
  }
  /** 서버에 지금 있는 값에 바뀐 칸만 얹기 */
  function mergeRow(server, d) {
    const row = Object.assign({}, d.set);
    for (const [k, m] of Object.entries(d.merge || {})) {
      const v = Object.assign({}, isObj(server[k]) ? server[k] : {}, m.set);
      (m.del || []).forEach(f => delete v[f]);
      row[k] = v;
    }
    // 마지막 연락한 날은 더 늦은 쪽
    if (row.last_activity_at && server.last_activity_at && server.last_activity_at > row.last_activity_at) row.last_activity_at = server.last_activity_at;
    return row;
  }

  // ---------- 기기 저장소 ----------
  let dbp = null;
  function open() {
    if (!dbp) dbp = new Promise((ok, no) => {
      const q = indexedDB.open('sp_offline', 1);
      q.onupgradeneeded = () => { const d = q.result; d.createObjectStore('kv'); d.createObjectStore('queue', { keyPath: 'n', autoIncrement: true }); d.createObjectStore('failed', { keyPath: 'n' }); };
      q.onsuccess = () => { q.result.onversionchange = () => { q.result.close(); dbp = null; }; ok(q.result); }; q.onerror = () => { dbp = null; no(q.error); };
    });
    return dbp;
  }
  /** 저장소 한 번 쓰기: fn(store) 의 결과를 돌려줌. 다 적힌 뒤에 끝남 */
  async function tx(name, mode, fn) {
    const d = await open();
    return new Promise((ok, no) => {
      const t = d.transaction(name, mode), r = fn(t.objectStore(name));
      t.oncomplete = () => ok(r && 'result' in r ? r.result : undefined); t.onerror = t.onabort = () => no(t.error || new Error('기기에 저장하지 못했어요'));
    });
  }

  const O = {
    off: false,          // 지금 끊겨서 저장해 둔 내용을 보고 있나
    at: null,            // 보고 있는 내용이 저장된 시각
    uid: null, pending: 0, failed: 0, relogin: false,
    _subs: [],
    on(fn) { this._subs.push(fn); },
    _emit() { this._subs.forEach(f => { try { f(); } catch (e) { console.error(e); } }); },

    /** 이 기기에 남은 로그인 (서버에 묻지 않고) */
    session() {
      try { const s = JSON.parse(localStorage.getItem(this._sessKey())); return s && s.user && s.user.id ? s : null; } catch { return null; }
    },
    _sessKey() { return `sb-${new URL((root.CEOP_CONFIG || {}).SUPABASE_URL || 'https://x.y').hostname.split('.')[0]}-auth-token`; },

    /** 너무 느린 요청은 끊어서 '끊김'으로 봄 (지하 · 엘리베이터에서 한없이 기다리지 않게). 사진 · AI 는 그대로 */
    fetch(url, opt = {}) {
      const u = String(url && url.url || url);
      if (!/\/(rest|auth)\/v1\//.test(u) || opt.signal) return fetch(url, opt);
      const c = new AbortController(), t = setTimeout(() => c.abort(), /^(GET|HEAD)$/i.test(opt.method || 'GET') ? 25000 : typeof opt.body === 'string' && opt.body.length > 20000 ? 90000 : 12000);   // 한꺼번에 넣기처럼 큰 것은 끊지 않고 기다림
      return fetch(url, Object.assign({}, opt, { signal: c.signal })).finally(() => clearTimeout(t));
    },

    // ---- 마지막 화면 ----
    async snap(uid) {
      try { const s = await tx('kv', 'readonly', o => o.get('snap:' + uid)); return s && s.store && Date.now() - s.at < DAYS * 864e5 ? s : null; } catch { return null; }
    },
    /** 이 사람 것으로 시작: 다른 사람의 저장 내용은 지움 (올릴 기록은 그 사람이 다시 로그인할 때까지 둠) */
    async use(uid) {
      this.uid = uid; this.relogin = false;
      try {
        const keys = await tx('kv', 'readonly', o => o.getAllKeys());
        for (const k of keys) if (k !== 'snap:' + uid) await tx('kv', 'readwrite', o => o.delete(k));
        await this._count();
      } catch { /* 저장소가 막힌 브라우저 → 예전처럼 인터넷이 있을 때만 */ }
    },
    async _count() {
      const mine = l => l.filter(x => x.uid === this.uid).length;
      this.pending = mine(await tx('queue', 'readonly', o => o.getAll())); this.failed = mine(await tx('failed', 'readonly', o => o.getAll()));
    },
    /** 지금 화면을 이 기기에 저장 */
    async save() {
      clearTimeout(this._t); this._t = null;
      if (!this.uid || typeof Store === 'undefined' || !Store.data || !Store.user) return;
      const s = typeof SalesStore !== 'undefined' && SalesStore.loaded && !SalesStore.error ? SalesStore.data : null;
      if (!s) return;
      await tx('kv', 'readwrite', o => o.put({ at: this.off && this.at || Date.now(), companyId: Store.companyId, myLogin: Store.myLogin, store: JSON.parse(JSON.stringify(Store.data)), sales: JSON.parse(JSON.stringify(s)) }, 'snap:' + this.uid));
    },
    /** 곧 저장 (여러 번 불러도 한 번) */
    touch(got) { if (got) this.got = Date.now(); if (this.uid && !this._t) this._t = setTimeout(() => this.save().catch(() => { }), 400); },
    /** 로그아웃 · 탈퇴: 이 기기에서 모두 지움 */
    async wipe() {
      clearTimeout(this._t); this._t = null; this.uid = null; this.pending = this.failed = 0;
      for (const n of ['kv', 'queue', 'failed']) try { await tx(n, 'readwrite', o => o.clear()); } catch { /* */ }
    },
    /** 로그인이 풀린 상태로 열렸을 때: 고객 내용은 지우고, 올리지 못한 기록은 다시 로그인할 때까지 둠 */
    async wipeSnaps() { try { await tx('kv', 'readwrite', o => o.clear()); } catch { /* */ } },

    // ---- 쓰기 ----
    /** 인터넷이 꼭 있어야 하는 일 앞에 */
    need(what) { if (this.uid && (this.off || this.pending)) { if (!this.off) this.back(); const w = what || '이 일', n = w.charCodeAt(w.length - 1) - 0xAC00; throw new Error(`${w}${n >= 0 && n % 28 ? '은' : '는'} 인터넷이 연결된 뒤에 할 수 있어요`); } },
    /**
     * 서버에 쓰기. 끊겼거나 앞에 밀린 기록이 있으면 줄에 세움.
     * ops: [{ t: 표, k: 'insert' | 'patch' | 'delete', id, row | d, label }]
     * run: 바로 올리는 함수 → { error, status }
     * → 'sent' | 'queued' · 서버가 거절하면 오류를 던짐
     */
    async write(ops, run) {
      ops = ops.filter(Boolean);
      if (!this.uid) { const r = await run(); if (r && r.error) throw r.error; return 'sent'; }
      if (!this.off && !this.pending) {
        let r; try { r = await run(); } catch (e) { r = { error: e }; }
        if (!r || !r.error) return 'sent';
        if (!isNet(r.error)) throw r.error;
        this.goOff();
      }
      try { for (const op of ops) { await tx('queue', 'readwrite', o => o.add(JSON.parse(JSON.stringify(Object.assign({ uid: this.uid, at: Date.now() }, op))))); this.pending++; } }
      catch { throw new Error('인터넷이 끊겼고 이 기기에도 저장하지 못했어요. 연결된 뒤에 다시 남겨 주세요'); }
      if (!this.off) setTimeout(() => this.back(), 0);
      this._emit();
      return 'queued';
    },
    async _exec(op) {
      const q = Store.client.from(op.t);
      if (op.k === 'insert') return q.insert(op.row);
      if (op.k === 'delete') return q.delete().eq('id', op.id);
      const cols = Object.keys(op.d.merge || {}); if ('last_activity_at' in (op.d.set || {})) cols.push('last_activity_at');
      let cur = {};
      if (cols.length) {
        const r = await q.select(cols.join(', ')).eq('id', op.id).maybeSingle();
        if (r.error) return r;
        if (!r.data) return { error: { code: 'GONE', message: '그 사이에 지워졌어요' } };
        cur = r.data;
      }
      return Store.client.from(op.t).update(mergeRow(cur, op.d)).eq('id', op.id);
    },
    /** 밀린 기록 올리기 → 다 올렸으면 true */
    flush() { return this._f || (this._f = this._flush().finally(() => { this._f = null; this._emit(); })); },
    async _flush() {
      if (!this.uid || !this.pending) return true;
      const { data, error } = await Store.client.auth.getSession();
      if (!data || !data.session || data.session.user.id !== this.uid) { if (!isNet(error)) this.relogin = true; return false; }
      this.relogin = false;
      for (const op of (await tx('queue', 'readonly', o => o.getAll())).filter(x => x.uid === this.uid)) {
        let r; try { r = await this._exec(op); } catch (e) { r = { error: e }; }
        const e = r && r.error;
        if (e && isNet(e)) return false;
        if (e && isAuth(e, r.status)) { this.relogin = true; return false; }
        if (e && busy(r.status)) { const k = this._try || (this._try = {}); k[op.n] = (k[op.n] || 0) + 1; if (k[op.n] < 6) return false; }   // 서버가 잠깐 바쁨 → 두었다가 다시 (여섯 번까지)
        if (e && !isDup(e)) { await tx('failed', 'readwrite', o => o.put(Object.assign({}, op, { err: String(e.message || e).slice(0, 200) }))); this.failed++; }
        else this._sent = (this._sent || 0) + 1;
        await tx('queue', 'readwrite', o => o.delete(op.n)); this.pending = Math.max(0, this.pending - 1);
      }
      return this.pending === 0;
    },
    failedList() { return tx('failed', 'readonly', o => o.getAll()).then(l => l.filter(x => x.uid === this.uid)); },
    async retryFailed() {
      for (const op of await this.failedList()) { const x = Object.assign({}, op); delete x.err; await tx('queue', 'readwrite', o => o.put(x)); await tx('failed', 'readwrite', o => o.delete(op.n)); }
      await this._count(); this._emit(); return this.back();
    },
    async dropFailed() { for (const op of await this.failedList()) await tx('failed', 'readwrite', o => o.delete(op.n)); await this._count(); this._emit(); },

    // ---- 끊김 · 다시 연결 ----
    goOff() {
      if (this.off) return;
      this.off = true; if (!this.at) this.at = this.got || Date.now();
      this._emit(); this._loop();
    },
    _loop() { clearTimeout(this._l); if (this.off || this.pending) this._l = setTimeout(() => { if (document.visibilityState === 'visible') this.back(); this._loop(); }, EVERY); },
    /** 다시 연결해 보기: 밀린 기록을 먼저 올리고, 새 내용을 받음 */
    back() { return this._b || (this._b = this._back().catch(() => false).finally(() => { this._b = null; this._emit(); this._loop(); })); },
    async _back() {
      if (!this.uid || (!this.off && !this.pending) || navigator.onLine === false) return false;
      this._sent = 0;
      if (!Store._linked) { await Store._connect(); if (Store.needsLogin) { Store.needsLogin = false; this.relogin = true; return false; } }
      for (let i = 0; i < 5; i++) {
        if (!(await this.flush())) return false;
        await Store._fetchAll(); await SalesStore.load(true);
        if (SalesStore.error) return false;
        if (!this.pending) break;   // 받는 사이에 또 남긴 기록이 있으면 한 번 더
      }
      if (this.pending) return false;
      this.off = false; this.at = null; this.touch(true);
      if (this._sent && typeof U !== 'undefined') U.toast(`인터넷이 연결돼서 기록 ${this._sent}개를 올렸어요`);
      Store._emit();
      return true;
    },
    /** 앱을 켤 때: 저장해 둔 내용으로 시작 */
    async startWith(snap, sess) {
      await this.use(sess.user.id);
      Store.user = sess.user; Store.ceoId = sess.user.id; Store.companyId = snap.companyId || null; Store.myLogin = snap.myLogin; Store.data = snap.store;
      Store._rebase(); this._sales = snap.sales; this.at = snap.at; this.off = true; this._loop();
    },
    /** 아래 화면에 보일 말 */
    say(e) { return isNet(e) ? '인터넷이 끊겨서 하지 못했어요. 연결되면 다시 해 주세요' : String((e && e.message) || e); },
    WAIT, isNet, isDup, isAuth, busy, diffRow, mergeRow,
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('offline', () => { if (O.uid || (typeof Store !== 'undefined' && Store.mode === 'demo')) O.goOff(); });
    window.addEventListener('online', () => {
      if (!O.uid) { O.off = false; O.at = null; O._emit(); return; }   // 체험 화면
      setTimeout(() => O.back(), 600);
    });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') O.save().catch(() => { }); else if (O.off || O.pending) O.back(); });
    root.Offline = O;
  }
  if (typeof module !== 'undefined' && module.exports) module.exports = O;
})(typeof window !== 'undefined' ? window : globalThis);
