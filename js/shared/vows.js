/* 내가 한 약속 (2026-12-30) — "자료 보내 드릴게요", "금요일까지 알아볼게요"를 고객마다 남기고 기한에 알려 주기
   고객 fields.__vows: [{ id, t(무엇을), due(언제까지, 없으면 null), made(말한 날), done(지킨 날) }]
   화면은 js/app/vow-ui.js, 알림은 templates.js followups('vow'). 화면 · 저장과 상관없는 순수 계산 */
const Vows = (() => {
  const DAY = 864e5, no = s => { const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) / DAY; };
  const isYmd = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && new Date(no(s) * DAY).toISOString().slice(0, 10) === s;
  const diff = (a, b) => no(a) - no(b);
  const tidy = s => { const x = [...String(s == null ? '' : s).replace(/\s+/g, ' ').trim()]; return x.length > 60 ? x.slice(0, 59).join('') + '…' : x.join(''); };
  const DONE_KEEP = 10, OPEN_MAX = 30;
  const raw = c => (c && c.fields && Array.isArray(c.fields.__vows) ? c.fields.__vows : []).filter(x => x && x.id && tidy(x.t));
  const by = (a, b) => (a.due || '9999').localeCompare(b.due || '9999') || String(a.made || '').localeCompare(String(b.made || ''));
  /** 아직 안 지킨 것 (급한 순) · 지킨 것 (최근 순) */
  const open = c => raw(c).filter(x => !x.done).sort(by);
  const kept = c => raw(c).filter(x => x.done).sort((a, b) => (a.done < b.done ? 1 : -1));
  const pack = l => ({ __vows: l.filter(x => !x.done).slice(-OPEN_MAX).concat(l.filter(x => x.done).sort((a, b) => (a.done < b.done ? 1 : -1)).slice(0, DONE_KEEP)) });
  /** 남기기 · 고치기 → 고객 fields 에 덧붙일 조각 */
  function put(c, v) {
    const x = { id: String(v.id), t: tidy(v.t), due: isYmd(v.due) ? v.due : null, made: isYmd(v.made) ? v.made : null, done: isYmd(v.done) ? v.done : null }, l = raw(c), i = l.findIndex(y => y.id === x.id);
    if (!x.t) throw new Error('무엇을 하기로 했는지 적어 주세요');
    return pack(i < 0 ? l.concat(x) : l.map((y, k) => (k === i ? x : y)));
  }
  const patch = (c, id, p) => pack(raw(c).map(x => (x.id === id ? Object.assign({}, x, p) : x)));
  const drop = (c, id) => pack(raw(c).filter(x => x.id !== id));
  /** 기한이 today + within 일 안인 약속 모으기 (급한 순). within 이 없으면 모두 */
  function gather(customers, today, within) {
    const out = [];
    for (const c of customers || []) for (const x of open(c)) if (within == null || (x.due && diff(x.due, today) <= within)) out.push({ c, x });
    return out.sort((a, b) => by(a.x, b.x));
  }
  /** '3일 지남' · '오늘까지' · '내일까지' · '1월 5일까지' · '날짜 없음' */
  function when(x, today) {
    if (!x.due) return '날짜 없음';
    const n = diff(x.due, today);
    return n < 0 ? `${-n}일 지남` : n === 0 ? '오늘까지' : n === 1 ? '내일까지' : `${x.due.slice(0, 4) !== today.slice(0, 4) ? x.due.slice(0, 4) + '년 ' : ''}${Number(x.due.slice(5, 7))}월 ${Number(x.due.slice(8))}일까지`;
  }

  // ───────── 한마디에서 약속 알아보기 ─────────
  const DO = /(보내|챙겨|챙기|준비|알아\s?보|알아\s?봐|확인해|뽑아|만들어|전달|가져가|가져다|갖다|찾아\s?봐|드리기로|해\s?주기로|주기로|달래|달라고|달라네|부탁)/;
  const PAST = /(보냈|드렸|챙겼|전달했|확인했|알아봤|준비했|만들었|가져갔|갖다줬)/;                       // 이미 한 일
  const THEM = /(준대|한대|온대|신대|겠대|겠다고|준다고|주신다|한다고|하신다)/;                          // 고객이 하기로 한 일
  const CONTACT = /(연락|전화|통화|만나|만남|미팅|방문|상담|보재|보자|뵙|뵈)/;
  /** 내가 해 주기로 한 말인가 */
  const mine = s => { const t = String(s || ''); return DO.test(t) && !PAST.test(t) && (!THEM.test(t) || /(내가|제가|달라|달래)/.test(t)); };
  /** 기한이 적힌 약속인가 ("금요일까지 견적 보내기로") — 다시 만나거나 연락하는 날이면 아님 */
  const dated = s => mine(s) && !CONTACT.test(s);
  return { open, kept, put, patch, drop, gather, when, mine, dated, tidy, diff, isYmd };
})();
if (typeof window !== 'undefined') window.Vows = Vows;
if (typeof module !== 'undefined') module.exports = Vows;
