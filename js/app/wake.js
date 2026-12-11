/*
 * "세리야" 하고 부르면 AI 비서 세리가 바로 들어요 (2026-12-11)
 *   - 설정(내 정보)에서 켜야 동작해요. 기본은 꺼짐 (마이크를 계속 쓰니까 본인이 고르게)
 *   - 앱 화면이 켜져 있을 때만 들어요. 화면이 꺼지거나 다른 앱으로 가면 쉬어요 (휴대폰 · 브라우저 규칙)
 *   - 폰에 들어 있는 받아쓰기(SpeechRecognition)를 써요. 없는 폰에서는 설정 줄이 안 보여요
 *   - "세리야 오늘 누구한테 연락해?"처럼 이어서 말하면 그 말까지 바로 처리해요
 */
(function () {
  const KEY = 'sp_wake_seri';
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  // 받아쓰기가 '세리야'를 다르게 적을 때가 있어요 (세리아 · 새리야 · 쎄리야 · 셀리야 · 세리 야)
  const CALL = /(세|새|쎄|셰)\s?(리|릴)\s?(야|아|씨|님)|셀리\s?(야|아)/;
  let rec = null, on = false, busy = false, retry = 0, timer = 0;

  const enabled = () => !!SR && localStorage.getItem(KEY) === '1';
  const sheetOpen = () => !!document.querySelector('.voice-back');

  /** 받아쓴 글에서 부르는 말을 찾고, 그 뒤에 이어진 말을 돌려줘요 (없으면 '') · 못 찾으면 null */
  function heard(text) {
    const t = String(text || '');
    const m = t.match(CALL);
    if (!m) return null;
    return t.slice(m.index + m[0].length).replace(/^[\s,.!?~]+/, '').trim();
  }

  function stop() {
    on = false; clearTimeout(timer);
    if (rec) { try { rec.onend = null; rec.abort(); } catch { /* */ } rec = null; }
    mark();
  }
  function mark() {
    const b = document.querySelector('#tabs .mic-tab');
    if (b) b.classList.toggle('waking', on);
  }

  function start() {
    if (!enabled() || on || sheetOpen() || document.visibilityState !== 'visible') return;
    try {
      rec = new SR();
      rec.lang = 'ko-KR'; rec.continuous = true; rec.interimResults = true;
      rec.onresult = e => {
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i], text = r[0].transcript, rest = heard(text);
          if (rest === null) continue;
          // 부르는 말만 들리면 바로 열고, 이어서 말하는 중이면 말이 끝날 때(isFinal)까지 기다려요
          if (rest && !r.isFinal) continue;
          fire(rest);
          return;
        }
      };
      rec.onerror = e => {
        const err = e && e.error;
        if (err === 'not-allowed' || err === 'service-not-allowed') {
          localStorage.setItem(KEY, '0'); stop();
          if (window.U && U.toast) U.toast("마이크를 쓸 수 없어 '세리야로 부르기'를 껐어요");
        }
      };
      rec.onend = () => {
        rec = null; on = false; mark();
        // 받아쓰기는 조용하면 저절로 끝나요 → 다시 켜기 (계속 실패하면 점점 천천히)
        if (!enabled() || sheetOpen()) return;
        retry = Math.min(retry + 1, 6);
        timer = setTimeout(start, retry > 3 ? 4000 : 400);
      };
      rec.start(); on = true; mark();
      setTimeout(() => { retry = 0; }, 8000);
    } catch { on = false; mark(); }
  }

  function fire(rest) {
    if (busy) return;
    busy = true; setTimeout(() => { busy = false; }, 1500);
    stop();
    if (typeof App !== 'undefined' && App.openAI) App.openAI({ ask: rest || '', called: true });
  }

  /** AI 비서 창이 닫히면 다시 기다리기 */
  function resume() { setTimeout(start, 700); }

  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') start(); else stop(); });

  window.Wake = {
    supported: () => !!SR,
    enabled,
    set(v) { localStorage.setItem(KEY, v ? '1' : '0'); if (v) { retry = 0; start(); } else stop(); },
    start, stop, resume, _heard: heard
  };
})();
