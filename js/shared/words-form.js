/* =========================================
   세일즈플래너 — '우리 말로 바꾸기' 입력 칸 (2026-12-10)
   영업사원 앱('우리 말로')과 본사 웹('우리 회사 용어')이 같이 씀
   부르는 말 · 진행 단계(이름 · 순서 · 더하기 · 빼기) · 기록 칸 이름
   규칙: 성과 단계(계약 · 수주 …)는 못 빼고, 원래 단계는 성과 단계 앞/뒤 제 쪽에서만 움직임 (새로 더한 단계는 어디든)
   뺀 단계에 있던 고객은 가까운 단계로 보여요 (Templates.landOn) · 값 정리 · 검사는 Templates.cleanEdit
   ========================================= */
(function () {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const MAX = () => Templates.LIMITS.maxStages, MIN = () => Templates.LIMITS.minStages;

  /** 이 자리에서 d(-1 위 · 1 아래)로 옮길 수 있나: 원래 단계는 성과 단계를 못 넘음 */
  function canMove(s, i, d) {
    const j = i + d, a = s.order[i], b = s.order[j];
    if (s.lock || b === undefined) return false;
    const added = x => !s.base.stages.includes(x);
    if (a === s.win) return added(b);
    if (b === s.win) return added(a);
    return true;
  }
  function stagesHtml(s, o) {
    const rm = !s.lock && s.order.length > MIN();
    return s.order.map((k, i) => {
      const shown = s.names[k] || k, win = k === s.win, added = !s.base.stages.includes(k);
      return `<div class="${o.row} wf-stage${win ? ' wf-win' : ''}">
        <span class="wf-lab"><span>${i + 1}단계${win ? ' <em class="wf-badge">성과 단계</em>' : added ? ' <em class="wf-badge wf-new">새 단계</em>' : ''}</span><small>${added ? '내가 더한 단계' : `기본: ${esc(k)}`}</small></span>
        <span class="wf-line"><input data-sk="${esc(k)}" maxlength="20" value="${esc(s.names[k] || '')}" placeholder="${esc(k)}" aria-label="${i + 1}단계 이름 (기본: ${esc(k)})"${s.lock ? ' disabled' : ''}>${s.lock ? '' : `
          <button type="button" class="wf-mv" data-mv="-1" data-i="${i}" aria-label="${esc(shown)} 위로"${canMove(s, i, -1) ? '' : ' disabled'}>▲</button><button type="button" class="wf-mv" data-mv="1" data-i="${i}" aria-label="${esc(shown)} 아래로"${canMove(s, i, 1) ? '' : ' disabled'}>▼</button><button type="button" class="wf-mv wf-rm" data-rm="${i}" aria-label="${esc(shown)} 빼기" title="${win ? '성과 단계는 뺄 수 없어요' : '이 단계 빼기'}"${!win && rm ? '' : ' disabled'}>✕</button>`}</span>
      </div>`;
    }).join('');
  }
  function toolsHtml(s) {
    if (s.lock) return '';
    const back = s.base.stages.filter(k => !s.order.includes(k));
    return `<div class="wf-add"><input class="wf-newname" maxlength="20" placeholder="새 단계 이름 (예: 서류 받기)" aria-label="새 단계 이름"${s.order.length >= MAX() ? ' disabled' : ''}><button type="button" class="wf-addbtn" data-add${s.order.length >= MAX() ? ' disabled' : ''}>+ 단계 더하기</button></div>
      ${s.order.length >= MAX() ? `<p class="wf-said">단계는 ${MAX()}개까지예요</p>` : ''}
      ${back.length ? `<p class="wf-back">뺀 단계: ${back.map(k => `<button type="button" class="wf-backbtn" data-back="${esc(k)}">${esc(s.names[k] || k)} 되살리기</button>`).join(' ')}</p>` : ''}`;
  }

  const WordsForm = {
    _state(id, lock) {
      const T = Templates, base = T.original(id), cur = T.edit(id) || {};
      return { id, lock: !!lock, base, cur, win: T.winStage(base), order: (T.orderOk(id, cur.order) ? cur.order : base.stages).slice(), names: Object.assign({}, cur.stages || {}), gone: Object.assign({}, cur.gone || {}) };
    },
    /**
     * 입력 칸 HTML (form 안에 넣음).
     * o.lock: 본사가 정해 잠김 · o.row: 줄 class (앱 'sp-field sp-wordrow' · 본사 'hq-wrow')
     */
    html(id, o) {
      const T = Templates, s = this._state(id, o.lock), dis = o.lock ? ' disabled' : '';
      const cw = s.cur.words || {}, cf = s.cur.fields || {};
      const row = (label, def, attr, v, max) => `<label class="${o.row}"><span class="wf-lab"><span>${esc(label)}</span><small>기본: ${esc(def)}</small></span><input ${attr} maxlength="${max}" value="${esc(v || '')}" placeholder="${esc(def)}"${dis}></label>`;
      const fields = (s.base.fields || []).filter(f => !String(f.key).startsWith('__'));
      return `<h3>부르는 말</h3>
        ${row('목록 이름', T.type(id).noun, 'data-w="noun"', cw.noun, 10)}
        ${row('부를 때', T.word(s.base, 'customer'), 'data-w="customer"', cw.customer, 10)}
        ${row('만나는 일', T.word(s.base, 'visit'), 'data-w="visit"', cw.visit, 10)}
        <h3>진행 단계 <small class="wf-sub">${o.lock ? '' : '이름은 칸에 · 순서는 ▲▼ · 빼기는 ✕. 성과 단계는 꼭 있어야 해요'}</small></h3>
        <div class="wf-stages">${stagesHtml(s, o)}</div>
        <div class="wf-tools">${toolsHtml(s)}</div>
        <p class="wf-said" aria-live="polite"></p>
        ${fields.length ? `<h3>기록 칸</h3>${fields.map(f => row(f.label, f.label, `data-fk="${esc(f.key)}"`, cf[f.key], 20)).join('')}` : ''}`;
    },
    /**
     * 화살표 · 빼기 · 더하기 연결. → { collect() } : Templates.cleanEdit 에 넘길 값
     * o.count(저장 이름) → 그 단계 고객 수 (뺄 때 '몇 명이 어디로 가요' 확인) · o.noun: 고객 · 거래처 …
     */
    bind(root, id, o) {
      const T = Templates, s = this._state(id, o.lock), box = root.querySelector('.wf-stages'), tools = root.querySelector('.wf-tools'), said = root.querySelector('.wf-said');
      const read = () => box.querySelectorAll('[data-sk]').forEach(x => { s.names[x.dataset.sk] = x.value; });
      const show = k => (s.names[k] || '').trim() || k;
      const draw = () => { box.innerHTML = stagesHtml(s, o); if (tools) tools.innerHTML = toolsHtml(s); };
      const tell = t => { if (said) said.textContent = t; };
      box.addEventListener('input', e => { if (e.target.dataset && e.target.dataset.sk != null) s.names[e.target.dataset.sk] = e.target.value; });
      const add = () => {
        const inp = root.querySelector('.wf-newname'); if (!inp) return; read();
        const name = T.cleanName(inp.value);
        if (!name) return tell('새 단계 이름을 적어 주세요');
        if (s.order.length >= MAX()) return tell(`단계는 ${MAX()}개까지예요`);
        if (s.order.some(k => k === name || show(k) === name)) return tell(`'${name}' 단계가 이미 있어요`);
        delete s.gone[name];   // 예전에 뺐던 새 단계를 다시 만들면 그 고객도 돌아옴
        const back = s.base.stages.includes(name), at = back && s.base.stages.indexOf(name) > s.base.stages.indexOf(s.win) ? s.order.length : s.order.indexOf(s.win);
        s.order.splice(at, 0, name); draw();
        tell(back ? `'${name}' 단계를 되살렸어요` : `'${name}' 단계를 ${at + 1}단계로 더했어요 · ▲▼로 자리를 옮겨요`);
        const ni = root.querySelector('.wf-newname'); if (ni) ni.focus();
      };
      root.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.classList && e.target.classList.contains('wf-newname')) { e.preventDefault(); add(); } });
      root.addEventListener('click', e => {
        if (o.lock) return;
        const mv = e.target.closest('[data-mv]'), rmb = e.target.closest('[data-rm]'), ad = e.target.closest('[data-add]'), bk = e.target.closest('[data-back]');
        if (ad) { e.preventDefault(); return add(); }
        if (bk) {
          e.preventDefault(); read(); const k = bk.dataset.back;
          if (s.order.length >= MAX()) return tell(`단계는 ${MAX()}개까지예요`);
          s.order.splice(s.base.stages.indexOf(k) > s.base.stages.indexOf(s.win) ? s.order.length : s.order.indexOf(s.win), 0, k);
          draw(); return tell(`'${show(k)}' 단계를 되살렸어요`);
        }
        if (rmb && !rmb.disabled) {
          e.preventDefault(); read();
          const i = +rmb.dataset.rm, k = s.order[i]; if (k === s.win || s.order.length <= MIN()) return;
          const next = s.order.filter(x => x !== k), gone = Object.assign({}, s.gone);
          if (!s.base.stages.includes(k)) gone[k] = s.order[i - 1] || next[0];   // 새 단계를 빼면 바로 위 단계로
          const to = T.landOn(id, { order: next, gone }, k), n = o.count ? o.count(k) : 0;
          if (n && !confirm(`'${show(k)}' 단계의 ${o.noun || '고객'} ${n}${o.unit || '명'}은 '${show(to)}' 단계로 옮겨져요. 뺄까요?`)) return;
          s.order = next; s.gone = gone; draw();
          return tell(`'${show(k)}' 단계를 뺐어요${n ? ` · ${n}${o.unit || '명'}은 '${show(to)}' 단계로` : ''}`);
        }
        if (mv && !mv.disabled) {
          e.preventDefault(); read();
          const i = +mv.dataset.i, d = +mv.dataset.mv, j = i + d, moved = s.order[i];
          if (!canMove(s, i, d)) return;
          [s.order[i], s.order[j]] = [s.order[j], s.order[i]]; draw();
          const t = box.querySelector(`[data-i="${j}"][data-mv="${d}"]`), other = box.querySelector(`[data-i="${j}"][data-mv="${-d}"]`);
          (t && !t.disabled ? t : other).focus();   // 옮긴 단계를 따라감
          tell(`'${show(moved)}'을(를) ${j + 1}단계로 옮겼어요`);
        }
      });
      return {
        collect() {
          read();
          const raw = { stages: Object.assign({}, s.names), fields: {}, words: {}, order: s.order.slice(), gone: Object.assign({}, s.gone) };
          root.querySelectorAll('[data-fk]').forEach(x => { raw.fields[x.dataset.fk] = x.value; });
          root.querySelectorAll('[data-w]').forEach(x => { raw.words[x.dataset.w] = x.value; });
          return raw;
        },
      };
    },
  };

  if (typeof window !== 'undefined') window.WordsForm = WordsForm;
  if (typeof module !== 'undefined') module.exports = WordsForm;
})();
