/* =========================================
   세일즈플래너 — '우리 말로 바꾸기' 입력 칸 (2026-12-10)
   영업사원 앱('우리 말로')과 본사 웹('우리 회사 용어')이 같이 씀
   부르는 말 · 진행 단계(이름 + 순서) · 기록 칸 이름
   순서: 성과 단계(계약 · 수주 …)는 자리 그대로, 그 앞 단계끼리 · 뒤 단계끼리만 화살표로 바꿈
   값 정리 · 검사는 Templates.cleanEdit 가 함 (여기는 화면만)
   ========================================= */
(function () {
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  /** 진행 단계 줄들. order: 원래 단계 이름을 지금 순서로 · names: 원래 이름 → 적은 이름 */
  function stagesHtml(order, names, win, o) {
    const can = (i, d) => !o.lock && order[i] !== win && order[i + d] !== undefined && order[i + d] !== win;
    return order.map((s, i) => {
      const shown = names[s] || s;
      return `<div class="${o.row} wf-stage${s === win ? ' wf-win' : ''}">
        <span class="wf-lab"><span>${i + 1}단계${s === win ? ' <em class="wf-badge">성과 단계</em>' : ''}</span><small>기본: ${esc(s)}</small></span>
        <span class="wf-line"><input data-sk="${esc(s)}" maxlength="20" value="${esc(names[s] || '')}" placeholder="${esc(s)}" aria-label="${i + 1}단계 이름 (기본: ${esc(s)})"${o.lock ? ' disabled' : ''}>${o.lock ? '' : `
          <button type="button" class="wf-mv" data-mv="-1" data-i="${i}" aria-label="${esc(shown)} 위로"${can(i, -1) ? '' : ' disabled'}>▲</button><button type="button" class="wf-mv" data-mv="1" data-i="${i}" aria-label="${esc(shown)} 아래로"${can(i, 1) ? '' : ' disabled'}>▼</button>`}</span>
      </div>`;
    }).join('');
  }

  const WordsForm = {
    /** 지금 저장된 값으로 시작 상태 */
    _state(id) {
      const T = Templates, base = T.original(id), cur = T.edit(id) || {};
      return { base, cur, win: T.winStage(base), order: (T.orderOk(id, cur.order) ? cur.order : base.stages).slice(), names: Object.assign({}, cur.stages || {}) };
    },
    /**
     * 입력 칸 HTML (form 안에 넣음).
     * o.lock: 본사가 정해 잠김 · o.row: 줄 class (앱 'sp-field sp-wordrow' · 본사 'hq-wrow')
     */
    html(id, o) {
      const T = Templates, s = this._state(id), dis = o.lock ? ' disabled' : '';
      const cw = s.cur.words || {}, cf = s.cur.fields || {};
      const row = (label, def, attr, v, max) => `<label class="${o.row}"><span class="wf-lab"><span>${esc(label)}</span><small>기본: ${esc(def)}</small></span><input ${attr} maxlength="${max}" value="${esc(v || '')}" placeholder="${esc(def)}"${dis}></label>`;
      const fields = (s.base.fields || []).filter(f => !String(f.key).startsWith('__'));
      const moving = s.order.length - 1 > 1;   // 성과 단계 빼고 두 개 이상이어야 바꿀 게 있음
      return `<h3>부르는 말</h3>
        ${row('목록 이름', T.type(id).noun, 'data-w="noun"', cw.noun, 10)}
        ${row('부를 때', T.word(s.base, 'customer'), 'data-w="customer"', cw.customer, 10)}
        ${row('만나는 일', T.word(s.base, 'visit'), 'data-w="visit"', cw.visit, 10)}
        <h3>진행 단계 <small class="wf-sub">${o.lock ? '' : moving ? '이름은 칸에 · 순서는 ▲▼로 바꿔요. 성과 단계는 자리 그대로예요' : '이름을 바꿀 수 있어요'}</small></h3>
        <div class="wf-stages">${stagesHtml(s.order, s.names, s.win, o)}</div>
        <p class="wf-said" aria-live="polite"></p>
        ${fields.length ? `<h3>기록 칸</h3>${fields.map(f => row(f.label, f.label, `data-fk="${esc(f.key)}"`, cf[f.key], 20)).join('')}` : ''}`;
    },
    /** 화살표 · 입력 연결. → { collect() } : Templates.cleanEdit 에 넘길 값 */
    bind(root, id, o) {
      const s = this._state(id), box = root.querySelector('.wf-stages'), said = root.querySelector('.wf-said');
      const read = () => box.querySelectorAll('[data-sk]').forEach(x => { s.names[x.dataset.sk] = x.value; });
      box.addEventListener('input', e => { if (e.target.dataset && e.target.dataset.sk != null) s.names[e.target.dataset.sk] = e.target.value; });
      box.addEventListener('click', e => {
        const b = e.target.closest('[data-mv]'); if (!b || b.disabled || o.lock) return;
        e.preventDefault(); read();
        const i = +b.dataset.i, d = +b.dataset.mv, j = i + d, moved = s.order[i];
        if (s.order[j] === undefined || s.order[j] === s.win || moved === s.win) return;
        [s.order[i], s.order[j]] = [s.order[j], s.order[i]];
        box.innerHTML = stagesHtml(s.order, s.names, s.win, o);
        const t = box.querySelector(`[data-i="${j}"][data-mv="${d}"]`), other = box.querySelector(`[data-i="${j}"][data-mv="${-d}"]`);
        (t && !t.disabled ? t : other).focus();   // 옮긴 단계를 따라감
        if (said) said.textContent = `'${(s.names[moved] || '').trim() || moved}'을(를) ${j + 1}단계로 옮겼어요`;
      });
      return {
        collect() {
          read();
          const raw = { stages: Object.assign({}, s.names), fields: {}, words: {}, order: s.order.slice() };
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
