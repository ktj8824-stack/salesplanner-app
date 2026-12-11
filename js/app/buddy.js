/*
 * AI 비서 캐릭터 '버디' (2026-12-11) — 말을 걸면 반응하고, 말할 때 입이 움직여요. 추가 요금 없음.
 *   그림: img/buddy/*.webp (사장님이 만든 그림, 투명 배경, 680x880 을 0.8배로 줄임)
 *   blank.webp 는 얼굴 없는 그림 → 얼굴(눈 · 입 · 볼)을 SVG 로 그려서 깜빡이고 말하게 해요.
 *   wave / cheer / thumb / sad 는 얼굴까지 그려진 동작 그림 → 잠깐 바꿔 보여 줘요.
 *   소리: 폰에 들어 있는 읽어 주기(speechSynthesis). 끄고 켤 수 있어요.
 */
(function () {
  const POSES = ['blank', 'wave', 'cheer', 'thumb', 'sad'];
  // 만세 · 시무룩은 그림에 얼굴이 그려져 있어 그 얼굴을 써요. 나머지는 얼굴 없는 그림 위에 얼굴을 그려 입이 움직여요
  const OWN_FACE = ['cheer', 'sad'];
  const VOICE_KEY = 'sp_buddy_voice';
  // 얼굴 자리 (680x880 기준, 원본 그림에서 잰 값)
  const FACE = `
    <defs><filter id="bdGlow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="7" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
      <filter id="bdSoft"><feGaussianBlur stdDeviation="8"/></filter></defs>
    <g class="bd-cheek" filter="url(#bdSoft)"><ellipse cx="229" cy="399" rx="25" ry="17"/><ellipse cx="463" cy="389" rx="22" ry="16"/></g>
    <g class="bd-face-in" filter="url(#bdGlow)">
      <g class="bd-eyes">
        <ellipse class="bd-eye" cx="267" cy="340" rx="31" ry="39"/>
        <ellipse class="bd-eye" cx="437" cy="346" rx="26" ry="35"/>
        <path class="bd-happy" d="M238 352 Q267 312 296 352 M413 356 Q437 320 461 356"/>
      </g>
      <path class="bd-mouth bd-smile" d="M327 384 Q354 408 381 384"/>
      <ellipse class="bd-mouth bd-talk" cx="354" cy="392" rx="20" ry="12"/>
      <g class="bd-dots"><circle cx="322" cy="395" r="6"/><circle cx="354" cy="395" r="6"/><circle cx="386" cy="395" r="6"/></g>
    </g>
    <circle class="bd-ball" cx="194" cy="72" r="30" filter="url(#bdSoft)"/>`;

  const strip = html => {
    const d = document.createElement('div');
    d.innerHTML = String(html || '').replace(/<br\s*\/?>/gi, '. ');
    d.querySelectorAll('small, button, .ai-do, .ai-pick, ul').forEach(x => x.remove());
    return d.textContent.replace(/[“”"]/g, '').replace(/\s+/g, ' ').trim();
  };

  function Buddy(host, opts) {
    opts = opts || {};
    const el = document.createElement('div');
    el.className = 'bd';
    el.dataset.s = 'idle';
    el.innerHTML = `<div class="bd-fig">${POSES.map(p => `<img class="bd-img${p === 'blank' ? ' on' : ''}" data-p="${p}" src="img/buddy/${p}.webp" alt="" draggable="false">`).join('')}
      <img class="bd-arm" src="img/buddy/wave-arm.webp" alt="" draggable="false">
      <svg class="bd-face" viewBox="0 0 680 880" aria-hidden="true">${FACE}</svg></div>`;
    host.appendChild(el);
    const talk = el.querySelector('.bd-talk');
    let poseTimer = 0, mouthTimer = 0, blinkTimer = 0, talkEnd = 0, alive = true, uttering = 0;

    const pose = (p, ms) => {
      clearTimeout(poseTimer);
      el.querySelectorAll('.bd-img').forEach(i => i.classList.toggle('on', i.dataset.p === p));
      el.classList.toggle('posed', OWN_FACE.includes(p));
      el.dataset.p = p;
      if (p !== 'blank') { el.classList.remove('hop'); void el.offsetWidth; el.classList.add('hop'); }
      if (ms) poseTimer = setTimeout(() => pose('blank'), ms);
    };
    const set = s => { el.dataset.s = s; };
    const blink = () => {
      if (!alive) return;
      el.classList.add('blink'); setTimeout(() => el.classList.remove('blink'), 140);
      blinkTimer = setTimeout(blink, 2600 + Math.random() * 3000);
    };
    blinkTimer = setTimeout(blink, 1800);

    // 말하는 동안 입 모양을 바꿔요 (소리가 꺼져 있어도 글 길이만큼 움직여요)
    const mouth = on => {
      clearInterval(mouthTimer);
      if (!on) { talk.setAttribute('ry', 12); return; }
      mouthTimer = setInterval(() => {
        if (Date.now() > talkEnd && !uttering) { stopTalk(); return; }
        const r = [4, 9, 14, 18, 11, 6][Math.floor(Math.random() * 6)];
        talk.setAttribute('ry', r); talk.setAttribute('rx', 15 + r * 0.45);
      }, 95);
    };
    const stopTalk = () => { mouth(false); if (el.dataset.s === 'talk') set('idle'); };

    const voiceOn = () => localStorage.getItem(VOICE_KEY) !== '0' && 'speechSynthesis' in window;
    let koVoice = null;
    const pickVoice = () => {
      try {
        const vs = speechSynthesis.getVoices().filter(v => /^ko/i.test(v.lang));
        koVoice = vs.find(v => /yuna|sora|female|여|google/i.test(v.name)) || vs[0] || null;
      } catch { /* */ }
    };
    if ('speechSynthesis' in window) { pickVoice(); try { speechSynthesis.addEventListener('voiceschanged', pickVoice); } catch { /* */ } }

    /** 말하기. done 은 말이 끝나면(또는 소리가 꺼져 있으면 바로) 불려요 */
    const say = (html, done) => {
      const text = strip(html).slice(0, 160);
      if (!text) { done && done(); return; }
      set('talk');
      talkEnd = Date.now() + Math.min(6000, 600 + text.length * 75);
      mouth(true);
      if (!voiceOn()) { done && setTimeout(done, 0); return; }
      try {
        speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(text);
        u.lang = 'ko-KR'; if (koVoice) u.voice = koVoice;
        u.rate = 1.05; u.pitch = 1.25;
        const my = ++uttering;
        let fin = false;
        const end = ok => { if (fin) return; fin = true; if (uttering === my) uttering = 0; if (ok) talkEnd = 0; done && done(); };
        // 소리가 안 나도(목소리 없음 · 오류) 입은 글 길이만큼 움직여요
        u.onend = () => end(true); u.onerror = () => end(false);
        // 어떤 폰은 끝 알림이 안 와요 → 글 길이로 넉넉히 기다린 뒤 넘어가요
        setTimeout(end, 1500 + text.length * 160);
        speechSynthesis.speak(u);
      } catch { uttering = 0; done && done(); }
    };
    const quiet = () => { try { 'speechSynthesis' in window && speechSynthesis.cancel(); } catch { /* */ } uttering = 0; talkEnd = 0; stopTalk(); };

    /** 답장 글을 보고 몸짓을 골라요 */
    const react = html => {
      const t = strip(html);
      if (/못|없어요|모르겠|다시 말씀|실패|쓸 수 없/.test(t)) pose('sad', 2600);
      else if (/바꿨어요|저장했|남겼어요|등록했|알렸어요|보냈어요|정리했어요/.test(t)) pose('thumb', 2600);
      else if (/축하|좋아요|잘하셨/.test(t)) pose('cheer', 2400);
      // 그 밖의 대답은 손을 들고 설명하듯 흔들며 말해요
      else pose('wave', Math.min(6000, 1600 + t.length * 90));
    };

    return {
      el,
      pose, say, quiet, react,
      listen() { if (!uttering) quiet(); set('listen'); },
      think() { quiet(); pose('blank'); set('think'); },
      idle() { if (el.dataset.s !== 'talk') set('idle'); },
      cheer() { pose('cheer', 2200); },
      hello(text, done) { pose('wave', 3200); say(text, done); },
      voiceOn,
      setVoice(on) { localStorage.setItem(VOICE_KEY, on ? '1' : '0'); if (!on) quiet(); },
      destroy() { alive = false; quiet(); clearTimeout(poseTimer); clearTimeout(blinkTimer); clearInterval(mouthTimer); el.remove(); }
    };
  }

  window.Buddy = { mount: (host, opts) => (window.Buddy._last = Buddy(host, opts)), _strip: strip };
})();
