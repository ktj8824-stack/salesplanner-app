/* =========================================================================
   세일즈플래너 통화 녹음 정리 (앱 쪽) · 2026-12-11
   - 휴대폰이 자동 녹음한 통화 파일 고르기 → 길이 · 크기 확인 → 서버 sp-call-note 로 보내기
   - 서버가 돌려주는 것은 정리된 요점뿐. 녹음 파일 · 대화 글은 서버에도 앱에도 남기지 않음
   - 체험(데모) 모드에서는 서버 없이 예시 정리 하나를 돌려줌
   ========================================================================= */
(function (root) {
  'use strict';
  const MAX_MB = 25, MAX_MIN = 15;
  // 갤럭시 통화 녹음은 m4a, 예전 폰은 amr · 3gp, 아이폰 메모 앱에서 꺼내면 m4a
  const ACCEPT = 'audio/*,.m4a,.amr,.3gp,.3ga,.mp3,.wav,.aac,.ogg,.opus,.mp4';

  const ERR = {
    login_required: '로그인한 뒤에 쓸 수 있어요.',
    not_configured: '통화 녹음 정리가 아직 준비 중이에요. 곧 열려요.',
    call_paid: '통화 녹음 정리는 유료 도구예요. 요금 안내를 확인해 주세요.',
    month_limit: '통화 녹음 정리는 한 달 60통까지예요. 다음 달에 다시 쓸 수 있어요.',
    daily_limit: '통화 녹음 정리는 하루 20통까지예요. 내일 다시 해 주세요.',
    too_big: `녹음 파일이 너무 커요. ${MAX_MB}MB까지 올릴 수 있어요.`,
    no_file: '녹음 파일을 열지 못했어요.',
    no_speech: '녹음에서 말소리를 찾지 못했어요. 다른 파일인지 확인해 주세요.',
    stt_failed: '녹음을 글로 바꾸지 못했어요. 잠시 뒤 다시 해 주세요.',
    ai_failed: '통화 내용을 정리하지 못했어요. 잠시 뒤 다시 해 주세요.',
  };

  function pickFile() {
    return new Promise(resolve => {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.accept = ACCEPT; inp.style.display = 'none';
      inp.onchange = () => { const f = inp.files && inp.files[0]; inp.remove(); resolve(f || null); };
      document.body.appendChild(inp); inp.click();
    });
  }
  /** 녹음 길이(분). 휴대폰이 못 여는 형식(amr 등)이면 null → 서버가 확인 */
  function minutesOf(file) {
    return new Promise(resolve => {
      let done = false; const fin = v => { if (!done) { done = true; URL.revokeObjectURL(url); resolve(v); } };
      const url = URL.createObjectURL(file), a = document.createElement('audio');
      a.preload = 'metadata';
      a.onloadedmetadata = () => fin(Number.isFinite(a.duration) && a.duration > 0 ? a.duration / 60 : null);
      a.onerror = () => fin(null);
      setTimeout(() => fin(null), 4000);
      a.src = url;
    });
  }
  /** 고르기 전에 확인할 것 → 문제 있으면 글, 없으면 '' */
  function check(file, min) {
    if (!file) return '';
    if (file.size > MAX_MB * 1024 * 1024) return ERR.too_big;
    if (min != null && min > MAX_MIN + 0.5) return `통화가 ${Math.round(min)}분이에요. 한 통에 ${MAX_MIN}분까지 정리할 수 있어요.`;
    if (min != null && min < 0.15) return '녹음이 너무 짧아요.';
    return '';
  }

  const CallNote = {
    MAX_MB, MAX_MIN, ERR, check,
    /** 데모: 서버 없이 예시 정리 (오늘 기준 3일 뒤 다시 연락) */
    demo(c, today) {
      const d = new Date(today + 'T00:00:00'); d.setDate(d.getDate() + 3);
      const ymd = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return { minutes: 6, note: {
        summary: `${(c && c.name) || '고객'}님이 지금 조건에 관심 있으나 월 부담을 걱정함. 비교 자료를 보내고 3일 뒤 다시 통화하기로 함.`,
        said: ['월 납입이 조금 부담된다', '배우자와 상의하고 정하고 싶다'],
        promised: ['비교 자료를 문자로 보내기', '3일 뒤 저녁에 다시 전화하기'],
        next: { date: ymd, task: '비교 자료 반응 확인 전화' },
        todos: ['비교 자료 문자 보내기'],
        mood: 'hold', health: false,
      } };
    },
    /**
     * 파일 고르기부터 정리까지. 취소하면 null, 실패하면 Error 를 던짐
     * ctx: { customer, industry, rep, visit, today, live, client } · onBusy(true|false)
     */
    async run(ctx, onBusy) {
      const file = await pickFile(); if (!file) return null;
      const min = await minutesOf(file), bad = check(file, min);
      if (bad) throw new Error(bad);
      if (onBusy) onBusy(true);
      try {
        if (!ctx.live || !ctx.client) { await new Promise(r => setTimeout(r, 1200)); return this.demo({ name: ctx.customer }, ctx.today); }
        const fd = new FormData();
        fd.append('audio', file, file.name || 'call.m4a');
        ['customer', 'industry', 'rep', 'visit'].forEach(k => fd.append(k, String(ctx[k] || '').slice(0, 30)));
        const { data, error } = await ctx.client.functions.invoke('sp-call-note', { body: fd });
        if (error) {
          let code = '';
          try { const b = await error.context.json(); code = b.error; } catch { /* */ }
          const err = new Error(ERR[code] || '통화 내용을 정리하지 못했어요. 잠시 뒤 다시 해 주세요.');
          err.code = code; throw err;
        }
        if (!data || !data.note) throw new Error(ERR.ai_failed);
        return { note: data.note, minutes: data.minutes || (min ? Math.max(1, Math.round(min)) : 1) };
      } finally { if (onBusy) onBusy(false); }
    },
  };
  root.CallNote = CallNote;
  if (typeof module !== 'undefined') module.exports = CallNote;
})(typeof window !== 'undefined' ? window : globalThis);
