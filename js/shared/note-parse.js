/* =========================================
   세일즈플래너 — 말 한마디 정리 (축 ② 입력 제로)
   "샘플 반응 좋대. 다음 주 화요일에 처방 얘기 다시 하재. 실장님이 자료 메일로 보내 달래"
   → 반응(좋음/고민/거절) · 다음 연락 날짜 · 할 일 목록
   지금은 규칙으로 정리 (기기 안에서, 무료 · 즉시). 서버 AI 정리는 나중에 이 결과를 다듬는 데 씀.
   ========================================= */
(function (root) {
  const WD = { 일: 0, 월: 1, 화: 2, 수: 3, 목: 4, 금: 5, 토: 6 };
  const NUM = { 한: 1, 하루: 1, 두: 2, 이틀: 2, 세: 3, 사흘: 3, 네: 4, 나흘: 4, 다섯: 5, 여섯: 6, 일곱: 7, 열: 10 };

  const toDay = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
  const fromDay = n => new Date(n * 864e5).toISOString().slice(0, 10);
  const add = (s, n) => fromDay(toDay(s) + n);
  const dow = s => new Date(toDay(s) * 864e5).getUTCDay();
  const num = w => (/^\d+$/.test(w) ? Number(w) : NUM[w] || null);

  const POS = /(좋대|좋았|좋다고|좋아하|괜찮대|괜찮다고|긍정|하재|하자고|하자네|진행하|계약하|계약서 쓰|계약서쓰|도장|사인|결정했|해 보재|해보재|오케이|하기로)/;
  const NEG = /(거절|안 한대|안한대|안 하겠|싫대|관심 없|관심없|필요 없|필요없|다른 데로|다른데로|다른 데서 하기로|다른 데 했|다른 데랑 하기로|취소)/;
  const HOLD = /(고민|생각해 보|생각해보|보류|미루|나중에|애매|비교해|비교하)/;
  /** '관심 없다고 하진 않았어'처럼 부정을 다시 부정한 말은 거절로 치지 않음 */
  const unNeg = t => t.replace(/(관심\s?없|필요\s?없|싫|안\s?한)[^.!?\n]{0,10}?(하진|하지는|진|지는|지)\s?않/g, ' ');
  const TODO = /(보내|챙겨|준비|자료|메일|문자|견적|확인해|알아봐|드리기로|가져가)/;

  // ───────── 새해 점검 (2027-01-01): '월말 · 이번 주 안 · 3월에 다시 · 설 지나고' ─────────
  /** 이미 지난 때를 말한 것 — '지난주 금요일에 만났어'가 다음 금요일로 잡히지 않게 뺌 */
  const GONE = /(지지난|지난|저번|전)\s?주\s*[일월화수목금토]요일|(지난|저번)\s?[일월화수목금토]요일|(지지난|지난|저번)\s?달\s*(\d{1,2}\s*일|초|말|중순)?|(작년|지난해|재작년)\s*(\d{1,2}\s*월(\s*\d{1,2}\s*일)?)?/g;
  const p2 = n => String(n).padStart(2, '0');
  const lastDay = (y, mo) => new Date(Date.UTC(y, mo, 0)).getUTCDate();
  /** n달 뒤 같은 날 (없는 날이면 그 달 마지막 날: 1월 31일 + 한 달 = 2월 28일) */
  const addMonths = (d, n) => { const k = Number(d.slice(0, 4)) * 12 + Number(d.slice(5, 7)) - 1 + n, y = Math.floor(k / 12), mo = k % 12 + 1; return `${y}-${p2(mo)}-${p2(Math.min(Number(d.slice(8)), lastDay(y, mo)))}`; };
  const TAIL = '(?=\\s|까지|에|쯤|경|로|으로|이나|,|$)';
  const PART = new RegExp(`(?:(이번\\s*달|이달|다음\\s*달|담달)|(내년|올해)?\\s*(\\d{1,2})\\s*월)\\s*(말일|말|초순|초|중순|하순|안|중(?!에?\\s[^.!?\\n]{0,14}[았었했봤났]))${TAIL}`);   // '이번 달 안에 · 1월 중으로' → 그 달 마지막 날
  const WHEN = { 초: 5, 초순: 5, 중순: 15, 하순: 25 };
  const NEXT = /다시|연락|전화|보자|보재|보기로|만나|뵙|하재|하자|시작|진행|검토|결정|까지/;
  /** 달의 어느 때 → 날짜. 지났으면 null */
  function partDate(m, today) {
    const y0 = Number(today.slice(0, 4)), mo0 = Number(today.slice(5, 7));
    let y = y0, mo;
    if (m[1]) { mo = mo0 + (/다음|담/.test(m[1]) ? 1 : 0); if (mo > 12) { mo = 1; y++; } }
    else { mo = Number(m[3]); if (mo < 1 || mo > 12) return null; if (m[2] === '내년') y++; }
    const at = yy => `${yy}-${p2(mo)}-${p2(WHEN[m[4]] || lastDay(yy, mo))}`;
    if (!m[1] && !m[2] && [at(y), at(y - 1)].some(x => x < today && toDay(today) - toDay(x) <= 60)) return null;   // 지난 두 달 안이면 이미 한 일
    if (at(y) >= today) return at(y);
    if (m[1] || m[2]) return null;
    return at(y + 1);
  }
  /** 설 · 추석 연휴 (음력 — 날짜 표는 msg-draft.js). '지나고' → 연휴 뒤 첫 평일 · '전에' → 연휴 앞 마지막 평일 */
  function feast(m, today) {
    const L = root.MsgDraft && root.MsgDraft.LUNAR; if (!L) return null;
    const any = /명절|연휴/.test(m[1]), keys = any ? ['seollal', 'chuseok'] : [/추석|한가위/.test(m[1]) ? 'chuseok' : 'seollal'];
    const y = Number(today.slice(0, 4)), days = keys.flatMap(k => [y, y + 1].filter(v => L[k][v]).map(v => `${v}-${L[k][v]}`)).filter(d => add(d, 1) >= today).sort();
    const d = days[0]; if (!d || (any && toDay(d) - toDay(today) > 45)) return null;      // 멀리 있는 명절이면 다른 연휴 이야기
    const before = /전/.test(m[2]);
    let x = add(d, before ? -2 : 2);
    if (!before && [-1, 0, 1].some(k => dow(add(d, k)) === 0)) x = add(x, 1);               // 일요일과 겹치면 대체 휴일 하루
    while ([0, 6].includes(dow(x))) x = add(x, before ? -1 : 1);
    return x < today ? null : x;
  }

  /** 날짜 찾기 → { date, text } 또는 null. today: 'YYYY-MM-DD' */
  function findDate(text, today) {
    const t = text.replace(GONE, ' ').replace(/\s+/g, ' ');
    let m;
    if ((m = t.match(/내년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/))) {
      const d = `${Number(today.slice(0, 4)) + 1}-${p2(m[1])}-${p2(m[2])}`;
      return fromDay(toDay(d)) === d ? { date: d, text: m[0] } : null;
    }
    // '다음 달 15일' · '이번 달 20일' → 그 달의 그날
    if ((m = t.match(/(다음\s*달|담달|이번\s*달|이달)\s*(\d{1,2})\s*일/))) {
      const y = Number(today.slice(0, 4)), mo = Number(today.slice(5, 7)) + (/다음|담/.test(m[1]) ? 1 : 0);
      const yy = mo > 12 ? y + 1 : y, mm = String(mo > 12 ? mo - 12 : mo).padStart(2, '0'), dd = String(m[2]).padStart(2, '0');
      const d = `${yy}-${mm}-${dd}`;
      if (fromDay(toDay(d)) !== d) return null;
      return { date: d, text: m[0] };
    }
    if ((m = t.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/)) || (m = t.match(/(?:^|\s)(\d{1,2})\/(\d{1,2})(?:\s|$)/))) {
      const y = Number(today.slice(0, 4)), mm = String(m[1]).padStart(2, '0'), dd = String(m[2]).padStart(2, '0');
      let d = `${y}-${mm}-${dd}`;
      if (fromDay(toDay(d)) !== d) return null;
      // 지난 두 달 안의 날은 '이미 한 일' (12월 31일에 "12월 30일에 만났어" · 1월 2일에 "12월 30일에 통화") → 내년으로 잡지 않고 뒤에 나오는 날짜를 찾음 (2026-12-31 점검)
      const last = [d, `${y - 1}-${mm}-${dd}`].find(x => x < today && toDay(today) - toDay(x) <= 60);
      if (last) return findDate(t.replace(m[0], ' '), today);
      if (d < today) d = `${y + 1}-${mm}-${dd}`;
      return { date: d, text: m[0].trim() };
    }
    if ((m = t.match(/(다다음\s*주|다음\s*주|담주|이번\s*주)\s*([일월화수목금토])요일?/))) {
      const next = /다다음/.test(m[1]) ? 2 : /다음|담주/.test(m[1]) ? 1 : 0;
      const monday = add(today, -((dow(today) + 6) % 7));          // 이번 주 월요일
      const d = add(monday, next * 7 + ((WD[m[2]] + 6) % 7));
      return { date: d < today ? add(d, 7) : d, text: m[0] };
    }
    if ((m = t.match(/([일월화수목금토])요일/))) {
      let n = (WD[m[1]] - dow(today) + 7) % 7; if (n === 0) n = 7;  // 오늘과 같은 요일이면 다음 주
      return { date: add(today, n), text: m[0] };
    }
    if ((m = t.match(/(\d+|한|두|세|네|다섯|여섯|일곱|열)\s*(일|주|달|개월|년)\s*(뒤|후|있다가|안에|안으로|이내)/))) {
      const n = num(m[1]); if (!n) return null;
      return { date: m[2] === '일' ? add(today, n) : m[2] === '주' ? add(today, n * 7) : addMonths(today, m[2] === '년' ? n * 12 : n), text: m[0] };
    }
    if ((m = t.match(/(하루|이틀|사흘|나흘)\s*(뒤|후|안에|안으로|이내)/))) return { date: add(today, NUM[m[1]]), text: m[0] };
    if ((m = t.match(/반년\s*(뒤|후|쯤|있다가)/))) return { date: addMonths(today, 6), text: m[0] };
    if ((m = t.match(/(일주일|열흘|보름)\s*(뒤|후|있다가|쯤|안에|안으로|이내)/))) return { date: add(today, { 일주일: 7, 열흘: 10, 보름: 15 }[m[1]]), text: m[0] };
    // 날짜만 말한 '15일에' → 이번 달 15일 (지났으면 다음 달)
    if ((m = t.match(/(?:^|[^\d월])(\d{1,2})\s*일\s*(에|까지|날|쯤)/))) {
      const y = Number(today.slice(0, 4)), mo = Number(today.slice(5, 7)), dd = String(m[1]).padStart(2, '0');
      let d = `${y}-${String(mo).padStart(2, '0')}-${dd}`;
      if (fromDay(toDay(d)) === d) {
        if (d < today) { const nm = mo === 12 ? 1 : mo + 1, ny = mo === 12 ? y + 1 : y; d = `${ny}-${String(nm).padStart(2, '0')}-${dd}`; }
        if (fromDay(toDay(d)) === d) return { date: d, text: m[0].replace(/^[^\d]/, '').trim() };
      }
    }
    if ((m = t.match(PART))) { const d = partDate(m, today); if (d) return { date: d, text: m[0].trim() }; }
    if ((m = t.match(new RegExp(`(?:^|\\s)(월말|말일)${TAIL}`)))) return { date: `${today.slice(0, 8)}${lastDay(Number(today.slice(0, 4)), Number(today.slice(5, 7)))}`, text: m[1] };
    if ((m = t.match(new RegExp(`(내년\\s*초|연말)${TAIL}`)))) return { date: /내년/.test(m[1]) ? `${Number(today.slice(0, 4)) + 1}-01-05` : `${today.slice(0, 4)}-12-31`, text: m[0] };
    if ((m = t.match(/(설날|구정|추석|한가위|명절|연휴|(?:^|\s)설)\s*(?:연휴)?\s*(지나[고면서]?|끝나[고면서]?|쇠고|쇠면|이후|뒤|전에|전까지)/))) { const d = feast(m, today); if (d) return { date: d, text: m[0].trim() }; }
    // '3월에 다시 연락 달래' → 그 달 첫 평일 (뒤에 앞으로 할 말이 있을 때만)
    if ((m = t.match(/(내년|올해)?\s*(\d{1,2})\s*월\s*(에|쯤|달에|부터)(?=(.{0,24}))/)) && m[2] >= 1 && m[2] <= 12 && NEXT.test(m[4])) {
      const y = Number(today.slice(0, 4)) + (m[1] === '내년' ? 1 : 0), at = v => `${v}-${p2(m[2])}-01`;
      const near = !m[1] && [at(y), at(y - 1)].some(x => x < today && toDay(today) - toDay(x) <= 90);   // 지난 석 달 안의 달은 '이미 한 일'
      let d = at(y); if (d < today && !m[1]) d = at(y + 1);
      if (d >= today && !near) { while ([0, 6].includes(dow(d))) d = add(d, 1); return { date: d, text: m[0].trim() }; }
    }
    // '이번 주말' → 토요일 · '이번 주 안에 / 이번 주까지' → 금요일 · '다음 주 초' → 월요일
    const mon = add(today, -((dow(today) + 6) % 7)), late = d => (d < today ? today : d);
    if ((m = t.match(/(다음\s*|이번\s*)?주말\s*(지나|끝나|보내고|이후|뒤)[고면서]*/))) return { date: add(mon, /다음/.test(m[1] || '') ? 14 : 7), text: m[0].trim() };   // '주말 지나고' → 월요일
    if ((m = t.match(/(다음\s*|담\s?|이번\s*)?주말/))) return { date: /다음|담/.test(m[1] || '') ? add(mon, 12) : late(add(mon, 5)), text: m[0].trim() };
    if ((m = t.match(/이번\s*주\s*(안|내|중|까지)/))) return { date: late(add(mon, 4)), text: m[0] };
    if ((m = t.match(new RegExp(`(다음\\s*주|담주)\\s*(초)${TAIL}`)))) return { date: add(mon, 7), text: m[0] };
    if ((m = t.match(/다음\s*달|담달/))) return { date: addMonths(today, 1), text: m[0] };   // 1월 1일의 '다음 달'이 1월 31일이 되지 않게 (2027-01-02 점검)
    // '다음 주에' → 일주일 뒤. 주말에 말하면 다음 주말이 되므로 월요일로
    if ((m = t.match(/(다다음|다음)\s*주|담주/))) { const w = m[1] === '다다음' ? 2 : 1; return { date: [0, 6].includes(dow(today)) ? add(mon, w * 7) : add(today, w * 7), text: m[0] }; }
    if ((m = t.match(/글피/))) return { date: add(today, 3), text: m[0] };
    if ((m = t.match(/모레/))) return { date: add(today, 2), text: m[0] };
    if ((m = t.match(/내일/))) return { date: add(today, 1), text: m[0] };
    if ((m = t.match(/오늘\s*(까지|중으로|안에|안으로)/))) return { date: today, text: m[0] };
    return null;
  }

  /** 문장 나누기 (마침표 · 줄바꿈 · '그리고' · '아 그리고') */
  const sentences = text => String(text || '').split(/[.!?。\n]+|\s(?:아\s)?그리고\s/).map(s => s.trim()).filter(Boolean);

  /** '오후 2시' · '2시 반' · '14:30' → 'HH:MM' (오전/오후 없이 1~6시는 오후로 봄) */
  function findTime(t) {
    let m = String(t || '').match(/(\d{1,2}):(\d{2})/);
    if (m && +m[1] < 24 && +m[2] < 60) return `${String(+m[1]).padStart(2, '0')}:${m[2]}`;
    m = String(t || '').match(/(오전|오후|아침|저녁|밤|낮)?\s*(\d{1,2})\s*시\s*(반|(\d{1,2})\s*분)?/);
    if (!m) return null;
    let h = +m[2]; const min = m[3] === '반' ? 30 : m[4] ? +m[4] : 0;
    if (/오후|저녁|밤/.test(m[1] || '') && h < 12) h += 12;
    else if (!m[1] && h >= 1 && h <= 6) h += 12;
    if (h > 23 || min > 59) return null;
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
  }
  /** 날짜 문장이 '만나는 약속'인지 (방문 · 미팅 · 상담 · 보기로 …) */
  const MEET = /방문|만나|만남|미팅|상담|뵙|뵈|찾아|들르|들를|보기로|보자|가기로|오시기로|오기로|약속|시승|실측|설명/;

  const NoteParse = {
    findDate, findTime,
    /**
     * @returns {{ mood: 'good'|'hold'|'no'|null, nextStage: boolean, date: string|null, dateText: string|null, dateSentence: string|null, todos: string[], text: string, time: string|null, meet: boolean }}
     */
    parse(text, today) {
      const clean = String(text || '').trim();
      const ss = sentences(clean);
      const m2 = unNeg(clean);
      const mood = NEG.test(m2) ? 'no' : POS.test(m2) ? 'good' : HOLD.test(m2) ? 'hold' : null;
      const d = findDate(clean, today);
      const ds = d ? ss.find(x => x.includes(d.text)) || null : null;          // 날짜가 들어 있는 문장 = 다음 연락 내용
      const todos = ss.filter(x => TODO.test(x) && x !== ds).map(x => x.replace(/\s+/g, ' ').slice(0, 60));
      // 2026-12-08 점검: '다음 주 화요일 오후 2시 사무실 방문'이 할 일로만 남고 일정(출발 알람)은 안 생김 → 시각 + 만남이면 약속으로
      const time = ds ? findTime(ds) : null;
      const meet = !!(ds && time && MEET.test(ds));
      return { mood, nextStage: mood === 'good', date: d ? d.date : null, dateText: d ? d.text : null,
        dateSentence: ds ? ds.replace(/\s+/g, ' ').slice(0, 60) : null, todos, text: clean, time, meet };
    },
  };

  root.NoteParse = NoteParse;
  if (typeof module !== 'undefined') module.exports = NoteParse;
})(typeof window !== 'undefined' ? window : globalThis);
