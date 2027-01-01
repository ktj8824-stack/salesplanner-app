/* 제안 · 견적 관리 (2026-12-30)
   · 고객 카드: 언제 무엇을 얼마에 제안했는지 요약 · 답 (기다림 · 하기로 · 안 하기로) · 몇 번째로 고친 것인지
   · 고객 탭 '제안 · 견적' 보기: 모든 고객에게 준 것을 모아 찾기
   · 파일(엑셀 · PDF · 한글 · 워드 · 파워포인트)을 고르면 이 기기 안에서 읽어 요점을 뽑음. 파일은 남기지 않고 요약만 저장
   · 사진 · 스캔한 PDF · 더 좋은 요약은 AI(sp-doc-sum) — 기능 스위치 docSum 이 켜져 있을 때만, 처음 한 번 동의를 받고
   계산은 js/shared/props.js, 파일 읽기는 js/hq/doc-read.js (본사 웹과 같은 것 · 처음 쓸 때만 불러옴) */
const PropUI = (() => {
  const K = () => Sales._kit, S = () => SalesStore.data, P = Props, esc = s => U.esc(s == null ? '' : String(s));
  const byId = id => (S().customers || []).find(c => c.id === id), today = () => U.today();
  const isWon = c => { const t = K().tpl(), i = t.stages.indexOf(c.stage); return i >= 0 && i >= t.stages.indexOf(Templates.winStage(t)); };
  const list = c => P.list(c, isWon(c));
  const day = d => (d && d.slice(0, 4) !== today().slice(0, 4) ? `${d.slice(0, 4)}년 ` : '') + (d ? `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일` : '');
  const aiOn = () => K().feat('docSum') && K().DB.live() && !!Store.client;
  const versions = () => typeof Packs !== 'undefined' && Packs.has(K().tpl(), 'quotehist');

  // ───────── 고객 카드 ─────────
  /** 카드 맨 위 한 줄: 가장 최근 제안 */
  function line(c) {
    const x = list(c)[0]; if (!x) return '';
    return `<p class="cu-line pu-line"><b>마지막 ${x.kind === 'prop' ? '제안' : x.kind === 'quote' ? '견적' : '서류'}</b> ${esc(day(x.date))} · ${esc(P.oneLine(x))} · <b class="pu-${x.st}">${P.ST[x.st]}</b></p>`;
  }
  function item(c, x, l, who) {
    const ch = P.chain(l, x), lf = P.left(x, today()), id = `data-id="${esc(c.id)}" data-x="${esc(x.id)}"`;
    const st = (k, t) => `<button type="button" class="sp-chip ${x.st === k ? 'on' : ''}" data-pu="st" data-k="${k}" aria-pressed="${x.st === k}" ${id}>${t}</button>`;
    return `<details class="pu-item"><summary><span class="pu-top"><b>${who ? esc(c.name) + ' · ' : ''}${esc(day(x.date))}</b><em class="pu-${x.st}">${P.ST[x.st]}</em></span>
        <span class="pu-t">${esc(x.title)}${x.won ? ` · <b>${P.money(x.won)}</b>` : ''}</span>
        ${x.lines && x.lines.length ? `<small class="pu-s">${esc(x.lines.slice(0, 2).join(' / '))}</small>` : ''}</summary>
      <div class="pu-body">${x.lines && x.lines.length ? `<ul class="sp-mem">${x.lines.map(s => `<li>${esc(s)}</li>`).join('')}</ul>` : '<p class="sp-muted small">요점을 아직 안 적었어요. 고치기에서 넣을 수 있어요</p>'}
        <p class="sp-muted small">${[P.kindName(x.kind), ch.n > 1 ? `${ch.n}번째로 고친 것` : '', x.until ? `유효기간 ${day(x.until)}까지${lf != null ? (lf < 0 ? ' (지남)' : lf <= 7 ? ` (${lf ? lf + '일 남음' : '오늘까지'})` : '') : ''}` : '', x.check ? `${day(x.check)}에 답 확인` : '', x.file].filter(Boolean).map(esc).join(' · ')}</p>
        ${ch.cut > 0 ? `<p class="sp-tipline">처음보다 <b>${P.money(ch.cut)} (${ch.cutPct}%)</b> 내려 줬어요${ch.cutPct >= 10 ? '. 더 내리기 전에 조건(기간 · 범위)을 바꿔 보세요' : ''}</p>` : ''}
        <div class="sp-chips pu-st">${st('wait', '답 기다림')}${st('yes', '하기로 함')}${st('no', '안 하기로 함')}</div>
        <div class="pu-act">${who ? `<button type="button" class="sp-link" data-pu="card" ${id}>고객 카드</button>` : ''}<button type="button" class="sp-link" data-pu="again" ${id}>고쳐서 다시 줌</button><button type="button" class="sp-link" data-pu="edit" ${id}>고치기</button><button type="button" class="sp-link cu-del" data-pu="del" ${id}>지우기</button></div></div></details>`;
  }
  function cardSec(c, all) {
    const l = list(c), n = all ? 99 : 3;
    return `<section class="sp-sec" data-pu-sec><h3>제안 · 견적 <span class="sp-muted">${l.length ? `${l.length}건` : ''}</span></h3>
      ${l.slice(0, n).map(x => item(c, x, l)).join('') || '<p class="sp-muted small">견적서나 제안서를 주면 여기에 남겨요. 파일을 고르면 금액과 요점을 뽑아 드려요</p>'}
      ${l.length > n ? `<button type="button" class="sp-link" data-pu="more" data-id="${esc(c.id)}">${l.length - n}건 더 보기</button>` : ''}
      <button type="button" class="sp-btn sp-wide" data-pu="add" data-id="${esc(c.id)}">제안 · 견적 남기기</button></section>`;
  }

  // ───────── 고객 탭 '제안 · 견적' 보기 ─────────
  let pick = 'all', q = '';
  function rows() {
    const hit = P.search(K().mine(), q, pick, isWon);
    return hit.slice(0, 60).map(h => item(h.c, h.x, list(h.c), true)).join('') + (hit.length > 60 ? `<p class="sp-muted small">외 ${hit.length - 60}건 · 이름이나 내용으로 찾아 보세요</p>` : '')
      || `<p class="sp-muted">${q ? `'${esc(q)}'(으)로 찾은 것이 없어요` : '여기에 해당하는 것이 없어요'}</p>`;
  }
  function view() {
    const all = P.search(K().mine(), '', 'all', isWon), cnt = k => all.filter(h => h.x.st === k).length, wait = all.filter(h => h.x.st === 'wait'), sum = wait.reduce((n, h) => n + (h.x.won || 0), 0);
    if (pick !== 'all' && !cnt(pick)) pick = 'all';
    const chip = (k, l, n) => `<button type="button" class="sp-chip ${pick === k ? 'on' : ''}" data-pu="pick" data-k="${k}">${l} <b>${n}</b></button>`;
    return `<section class="sp-card" data-pu-view><h2>준 제안 · 견적 <span class="sp-muted">${all.length}건</span></h2>
      ${sum ? `<p class="sp-muted">답을 기다리는 금액 <b>${P.money(sum)}</b></p>` : ''}
      <button type="button" class="sp-btn sp-gold sp-wide" data-pu="add">제안 · 견적 남기기</button>
      ${all.length ? `<div class="sp-search"><input type="search" data-pu-q value="${esc(q)}" placeholder="이름 · 제목 · 내용으로 찾기" aria-label="제안 · 견적 찾기" autocomplete="off" enterkeyhint="search"></div>
      <div class="sp-chips">${chip('all', '전체', all.length)}${['wait', 'yes', 'no', 'old'].filter(cnt).map(k => chip(k, P.ST[k], cnt(k))).join('')}</div>
      <div data-pu-rows>${rows()}</div>` : '<p class="sp-muted">아직 남긴 것이 없어요. 견적서나 제안서 파일을 고르면 금액과 요점을 뽑아 드려요.</p>'}</section>`;
  }

  // ───────── 파일 읽기 ─────────
  const tag = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { s.remove(); no(new Error('인터넷이 연결되면 파일을 읽을 수 있어요. 요점은 직접 적을 수 있어요')); }; document.head.appendChild(s); });
  const need = async () => {
    if (typeof DocKit === 'undefined') await tag('./js/shared/doc-kit.js');
    if (typeof JSZip === 'undefined') await tag('./js/vendor/jszip.min.js');
    if (typeof DocRead === 'undefined') await tag('./js/hq/doc-read.js');
  };
  const isImg = f => /^image\//.test(f.type) || /\.(jpe?g|png|webp|heic)$/i.test(f.name);
  function shrink(file) {
    return new Promise((ok, no) => {
      const url = URL.createObjectURL(file), img = new Image();
      img.onload = () => { const k = Math.min(1, 1600 / Math.max(img.width, img.height)), c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k); c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', 0.85).split(',')[1]); };
      img.onerror = () => { URL.revokeObjectURL(url); no(new Error('사진을 열지 못했어요')); };
      img.src = url;
    });
  }
  /** 글자가 없는(스캔한) PDF → 앞 3쪽을 그림으로 */
  async function pdfShots(file) {
    const lib = await DocRead.pdfLib(), doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise, out = [];
    for (let i = 1; i <= Math.min(3, doc.numPages); i++) {
      const pg = await doc.getPage(i), v1 = pg.getViewport({ scale: 1 }), v = pg.getViewport({ scale: Math.min(3, 1600 / Math.max(v1.width, v1.height)) }), c = document.createElement('canvas');
      c.width = Math.round(v.width); c.height = Math.round(v.height);
      await pg.render({ canvasContext: c.getContext('2d'), viewport: v }).promise; out.push(c.toDataURL('image/jpeg', 0.85).split(',')[1]);
    }
    if (doc.destroy) doc.destroy();
    return out;
  }
  const AI_ERR = { ai_paid: '무료로 읽을 수 있는 횟수를 다 썼어요. 요점을 직접 적어 주세요', month_limit: '이번 달 읽기 횟수를 다 썼어요. 요점을 직접 적어 주세요', daily_limit: '오늘 읽기 횟수를 다 썼어요. 요점을 직접 적어 주세요', bad_image: '사진이 너무 크거나 열 수 없어요', not_readable: '견적서나 제안서로 읽지 못했어요. 밝은 곳에서 다시 찍거나 직접 적어 주세요', login_required: '로그인한 뒤에 쓸 수 있어요', not_configured: 'AI 요약이 아직 켜지지 않았어요' };
  async function askAi(body) {
    const { data, error } = await Store.client.functions.invoke('sp-doc-sum', { body });
    if (error || !data || !data.doc) { let code = ''; try { code = (await error.context.json()).error; } catch { /* */ } throw new Error(AI_ERR[code] || 'AI로 요약하지 못했어요. 잠시 뒤 다시 하거나 직접 적어 주세요'); }
    return data.doc;
  }
  const AI_OK = 'sp_doc_consent_v1', agreed = () => { try { return localStorage.getItem(AI_OK) === 'yes'; } catch { return false; } };

  // ───────── 남기기 · 고치기 창 ─────────
  function sheet(c, x, mode) {
    const td = today(), won = isWon(c), l = list(c), again = mode === 'again', edit = mode === 'edit';
    const v = x ? Object.assign({}, x) : { kind: 'quote', title: '', won: null, date: td, until: null, lines: [], st: 'wait', check: null, file: '' };
    if (!edit) Object.assign(v, { id: SalesStore.newId(), date: td, st: 'wait', until: null, file: '', prev: again ? x.id : null, check: won ? null : U.addDays(td, 7) });
    const waiting = k => (!edit && !again && l.find(y => y.st === 'wait' && y.kind === k)) || null;   // 답을 기다리는 같은 종류
    const m = K().modal(`<h2>${esc(c.name)} · ${edit ? '고치기' : again ? '고쳐서 다시 줌' : '제안 · 견적 남기기'}</h2>
      <label class="sp-btn sp-gold sp-wide pu-file">파일에서 요점 뽑기<input type="file" ${aiOn() ? 'multiple' : ''} hidden data-pu-file></label>
      <p class="sp-muted small" data-msg aria-live="polite">엑셀 · PDF · 한글 · 워드 · 파워포인트${aiOn() ? ' · 사진' : ''}. 파일은 저장하지 않고 요약만 남겨요</p>
      <div data-ai></div>
      <form>
        <div class="sp-chips" role="group" aria-label="서류 종류">${P.KINDS.map(([k, n]) => `<button type="button" class="sp-chip ${v.kind === k ? 'on' : ''}" data-kind="${k}">${n}</button>`).join('')}</div>
        <label class="sp-field"><span>무엇을 제안했나요</span><input name="title" maxlength="60" required value="${esc(v.title)}" placeholder="예: 포장 라인 자동화 설비"></label>
        <label class="sp-field"><span>금액 (만 원 · 없으면 비워 두기)</span><input name="won" type="number" min="0" step="any" inputmode="decimal" value="${v.won ? v.won / 10000 : ''}"></label>
        <label class="sp-field"><span>요점 (한 줄에 하나씩)</span><textarea name="lines" rows="5" maxlength="900" placeholder="예: 포장기 2대 3,000만 원&#10;납기 45일 · 무상 보증 1년">${esc((v.lines || []).join('\n'))}</textarea></label>
        <div class="pu-two"><label class="sp-field"><span>준 날</span><input name="date" type="date" required max="${td}" value="${esc(v.date || td)}"></label>
        <label class="sp-field"><span>유효기간 (선택)</span><input name="until" type="date" value="${esc(v.until || '')}"></label></div>
        <div data-prev></div>
        ${v.st === 'wait' ? `<label class="sp-field"><span>답을 확인할 날 (그날 홈에서 알려 드려요)</span><input name="check" type="date" value="${esc(v.check || '')}"></label>
        <div class="sp-chips">${[[3, '3일 뒤'], [7, '7일 뒤'], [14, '2주 뒤'], [0, '안 알림']].map(([n, t]) => `<button type="button" class="sp-chip" data-in="${n}">${t}</button>`).join('')}</div>` : ''}
        <div class="sp-err" aria-live="polite"></div>
        <div class="sp-actions"><button type="button" class="sp-btn" data-sp="close">닫기</button><button class="sp-btn sp-dark">저장</button></div></form>`);
    const f = m.querySelector('form'), msg = m.querySelector('[data-msg]'), aiBox = m.querySelector('[data-ai]'), err = m.querySelector('.sp-err');
    let kind = v.kind, auto = f.won.value, last = null;   // 마지막으로 읽은 파일 { name, text, images }
    const paintPrev = () => {
      const w = waiting(kind), box = f.querySelector('[data-prev]'); if (box.dataset.for === (w ? w.id : '')) return; box.dataset.for = w ? w.id : '';
      box.innerHTML = w ? `<label class="sp-chk"><input type="checkbox" name="prev" ${versions() ? 'checked' : ''}> <span>지난번에 준 '${esc(P.tidy(w.title, 24))}'${w.won ? ` (${P.money(w.won)})` : ''}, 이번에 고쳐서 다시 준 거예요</span></label>` : '';
    };
    const paint = () => { paintPrev(); f.querySelectorAll('[data-kind]').forEach(b => { b.classList.toggle('on', b.dataset.kind === kind); b.setAttribute('aria-pressed', b.dataset.kind === kind); }); const n = f.check && f.check.value; f.querySelectorAll('[data-in]').forEach(b => b.classList.toggle('on', Number(b.dataset.in) ? n === U.addDays(td, Number(b.dataset.in)) : !n)); };
    f.querySelectorAll('[data-kind]').forEach(b => { b.onclick = () => { kind = b.dataset.kind; paint(); }; });
    f.querySelectorAll('[data-in]').forEach(b => { b.onclick = () => { f.check.value = Number(b.dataset.in) ? U.addDays(td, Number(b.dataset.in)) : ''; paint(); }; });
    if (f.check) f.check.onchange = paint; paint();
    const say = (t, bad) => { msg.textContent = t; msg.classList.toggle('late', !!bad); };
    /** 읽은 내용으로 칸 채우기 (못 찾은 칸은 손으로 적은 것을 그대로) */
    const fill = (d, name) => {
      kind = d.kind; if (d.title) f.title.value = d.title;
      if (d.won) f.won.value = d.won / 10000; else if (f.won.value === auto) f.won.value = '';   // 지난 서류의 금액이 새 서류에 남지 않게 (손으로 적은 금액은 그대로)
      auto = f.won.value;
      if (d.lines.length) f.lines.value = d.lines.join('\n');
      if (P.isYmd(d.date) && d.date <= td) f.date.value = d.date; if (d.until) f.until.value = d.until;
      v.file = name; paint();
      const other = d.to && P.wrongName(d.to, c);
      say(other ? `서류에 적힌 받는 곳은 '${other}'예요. ${c.name}에게 준 것이 맞는지 확인해 주세요` : '요점을 뽑았어요. 틀린 곳은 고친 뒤 저장하세요', !!other);
    };
    const busy = on => { m.querySelector('.pu-file').classList.toggle('busy', on); f.querySelector('.sp-dark').disabled = on; };
    async function runAi() {
      if (!last) return;
      if (!agreed()) {
        say(last.images ? '사진을 읽으려면 아래에서 골라 주세요' : '아래에서 골라 주세요');
        aiBox.innerHTML = `<div class="sp-tipline"><b>AI로 요약할까요?</b><br>이 서류의 ${last.images ? '사진이' : '글자가'} 앤트로픽(미국)의 AI로 전송돼요. 요약이 끝나면 바로 버리고, AI 학습에 쓰지 않아요. 고객이나 회사가 밖으로 내보내지 말라고 한 서류는 쓰지 마세요.
          <div class="sp-actions"><button type="button" class="sp-btn" data-no>직접 적을게요</button><button type="button" class="sp-btn sp-dark" data-yes>동의하고 요약</button></div></div>`;
        aiBox.querySelector('[data-no]').onclick = () => { aiBox.innerHTML = ''; say('요점을 직접 적어 주세요'); };
        aiBox.querySelector('[data-yes]').onclick = () => { try { localStorage.setItem(AI_OK, 'yes'); } catch { /* */ } runAi(); };
        return;
      }
      const cur = last; aiBox.innerHTML = ''; busy(true); say('AI가 읽고 있어요…');
      try { const d = await askAi({ name: cur.name, text: cur.text || '', images: cur.images || [] }); if (m.isConnected && cur === last) fill(d, cur.name); }
      catch (e) { say(window.Offline ? Offline.say(e) : e.message, true); aiButton(); } finally { busy(false); }
    }
    function aiButton() { if (aiOn() && last) { aiBox.innerHTML = '<button type="button" class="sp-btn sp-wide" data-go>AI로 더 자세히 요약하기</button>'; aiBox.querySelector('[data-go]').onclick = runAi; } }
    m.querySelector('[data-pu-file]').onchange = async e => {
      const fs = [...e.target.files]; e.target.value = ''; if (!fs.length) return;
      const file = fs[0], pics = fs.filter(isImg); aiBox.innerHTML = ''; err.textContent = ''; last = null;
      if (file.size > 30e6) return say('파일이 너무 커요 (30MB까지). 요점을 직접 적어 주세요', true);
      busy(true); say('읽고 있어요…');
      try {
        if (pics.length) {
          if (!aiOn()) return say('사진 속 글자는 아직 읽지 못해요. 파일을 고르거나 요점을 직접 적어 주세요', true);
          last = { name: file.name, images: await Promise.all(pics.slice(0, 3).map(shrink)) }; return await runAi();
        }
        await need();
        if (DocRead.nameOnly(file.name)) return say('옛날 형식(.xls · .doc)은 읽지 못해요. PDF로 저장해서 고르거나 요점을 직접 적어 주세요', true);
        if (!DocRead.supported(file.name)) return say('읽을 수 없는 파일이에요. 엑셀 · PDF · 한글 · 워드 · 파워포인트 파일을 골라 주세요', true);
        const text = await DocRead.text(file, file.name, { rows: true }); if (!m.isConnected) return;
        if (text.replace(/\s/g, '').length < 20) {
          if (DocRead.ext(file.name) === 'pdf' && aiOn()) { last = { name: file.name, images: await pdfShots(file) }; return await runAi(); }
          return say('파일에서 글자를 찾지 못했어요 (사진으로 스캔한 파일일 수 있어요). 요점을 직접 적어 주세요', true);
        }
        last = { name: file.name, text }; fill(P.digest(file.name, text, td), file.name); aiButton();
      } catch (x) { say(x.message || '파일을 읽지 못했어요. 요점을 직접 적어 주세요', true); } finally { busy(false); }
    };
    f.onsubmit = e => {
      e.preventDefault();
      const man = f.won.value.trim(), num = Number(man);
      if (!f.title.value.trim()) { err.textContent = '무엇을 제안했는지 적어 주세요'; return; }
      if (man && !(num >= 0 && num < 1e9)) { err.textContent = '금액을 다시 확인해 주세요 (만 원 단위)'; return; }
      if (!P.isYmd(f.date.value) || f.date.value > td) { err.textContent = '준 날을 다시 확인해 주세요'; return; }
      const rec = Object.assign({}, v, { kind, title: f.title.value, won: num ? Math.round(num * 10000) : null, date: f.date.value, until: f.until.value || null, lines: f.lines.value, check: f.check ? f.check.value || null : null });
      if (f.prev && f.prev.checked) rec.prev = waiting(kind).id;
      K().act(async () => {
        const old = c.fields, patch = P.put(c, rec, won);
        c.fields = Object.assign({}, edit ? c.fields : Templates.alive(c.fields, td), patch, kind === 'quote' && rec.won && versions() && !won ? { amount: Math.round(rec.won / 10000) } : {});   // 기업 영업: 예상 금액도 새 견적으로 (예전 '견적 버전'과 같게)
        try {
          if (!edit) await SalesStore.addActivity(c, 'memo', { pk: 1, prop: rec.id, text: `${P.kindName(kind)} 줌 · ${P.oneLine(P.clean(rec))}` }, 'user', rec.date);
          await SalesStore.updateCustomer(c);
        } catch (x) { c.fields = old; throw x; }
        K().closeModal(); K().openCard(c.id); K().toast(edit ? '고쳤어요' : rec.check ? `남겼어요 · ${day(rec.check)}에 답을 확인하라고 알려 드려요` : '남겼어요');
      });
    };
  }
  /** 저장 → 카드에서 했으면 카드를 다시, 보기에서 했으면 보기를 다시 */
  const change = (el, c, patch, text) => { const card = !!el.closest('.sp-modal'); return K().act(async () => {
    const old = c.fields; c.fields = Object.assign({}, c.fields, patch);
    try { await SalesStore.updateCustomer(c); } catch (x) { c.fields = old; throw x; }
    if (card) { K().closeModal(); K().openCard(c.id); }
    K().toast(text);
  }); };
  /** '견적 한 장'을 정말 보냈을 때 저절로 남김 (저장은 부른 쪽이) */
  function fromOpts(c) {
    const o = ((c.fields || {}).__quoteOpts || []).filter(x => x && x.name); if (!o.length) return;
    const td = today(), title = P.tidy(o.map(x => x.name).join(' / '), 60), same = list(c).find(x => x.file === '견적 한 장' && x.date === td && x.st === 'wait');
    c.fields = Object.assign({}, c.fields, P.put(c, { id: same ? same.id : SalesStore.newId(), kind: 'quote', title, won: o.length === 1 && o[0].price ? o[0].price * 10000 : null, date: td, st: 'wait', check: U.addDays(td, 3), file: '견적 한 장',
      lines: o.map(x => [x.name, x.price ? P.money(x.price * 10000) : '', x.monthly ? `월 ${Number(x.monthly).toLocaleString('ko-KR')}원` : '', x.note].filter(Boolean).join(' · ')) }, isWon(c)));
  }

  function click(e) {
    const el = e.target.closest('[data-pu]'); if (!el) return;
    const k = el.dataset.pu, c = el.dataset.id && byId(el.dataset.id), x = c && el.dataset.x && list(c).find(y => y.id === el.dataset.x);
    if (k === 'add') return c ? sheet(c) : CallUI.whoSheet('누구에게 줬어요?', 'data-pu="add"');
    if (k === 'pick') { pick = el.dataset.k; return K().rerender(); }
    if (k === 'more' && c) { el.closest('[data-pu-sec]').outerHTML = cardSec(c, true); return; }
    if (k === 'card' && c) return K().openCard(c.id);
    if ((k === 'edit' || k === 'again') && x) return sheet(c, x, k);
    if (k === 'st' && x && x.st !== el.dataset.k) {
      const to = el.dataset.k, alive = to !== 'no' && Lost.of(c) ? Templates.alive(c.fields, today()) : null;
      return change(el, c, Object.assign(alive || {}, P.setState(c, x.id, to, isWon(c))), `'${P.ST[to]}'으로 남겼어요`).then(() => {   // 기다리던 답이 모두 '안 하기로 함'이면 이유도 물어봄 (2026-12-30)
        const l = list(c), y = l.find(z => z.id === x.id); if (to === 'no' && y && y.st === 'no' && !isWon(c) && !Lost.of(c) && !l.some(z => z.st === 'wait')) LostUI.sheet(c);
      });
    }
    if (k === 'del' && x && confirm(`'${x.title}' 기록을 지울까요?`)) return change(el, c, P.drop(c, x.id, isWon(c)), '지웠어요');
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('click', click);
    document.addEventListener('input', e => { if (!e.target.matches('[data-pu-q]')) return; q = e.target.value.trim(); const r = document.querySelector('[data-pu-rows]'); if (r) r.innerHTML = rows(); });
  }
  return { line, cardSec, view, sheet, fromOpts };
})();
if (typeof window !== 'undefined') window.PropUI = PropUI;
