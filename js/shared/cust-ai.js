/* =========================================
   세일즈플래너 — AI 비서가 '고객 일'을 알아듣기 (2026-12-10)
   일정 말(미뤄 줘 · 취소 · 등록)은 assistant.js, 고객 말은 여기서 먼저 봐요.
     "오늘 누구한테 연락해?"                       → list   (오늘 연락할 사람)
     "남궁진 통화했고 다음 주 화요일 다시 연락"      → log    (통화 기록 → 다음 연락 · 단계)
     "오태민 만났는데 반응 좋았어"                  → log    (만남 기록)
     "표지원한테 안부 문자 보내 줘"                  → msg    (문자 초안)
     "류하나 메모: 아이 둘, 점심시간 통화 편함"       → memo
     "윤보람 계약했어"                             → won    (성과 단계로)
     "내가 약속한 거 뭐 있어?"                     → vows   (지킬 약속)
     "다음 주 수요일에 고은채 다시 연락"            → next   (다음 연락만)
     "정하린 어때?" · "정하린 보여 줘"               → open   (고객 카드)
   이름이 없으면 null → 일정 말로 넘어가요. 화면 · 저장과 상관없는 순수 계산 (tests/cust-ai-test.cjs)
   ========================================= */
(function (root) {
  const clean = s => String(s || '').replace(/\s+/g, ' ').trim();

  /** 말 안에서 고객 찾기 — 긴 이름 먼저 ('김민수'가 '민수'보다 먼저) · '님' · '고객' · '사장님' 붙어도 */
  function findCustomer(text, customers) {
    const t = String(text || '');
    const list = (customers || []).filter(c => c && c.name && String(c.name).trim().length >= 2)
      .map(c => ({ c, n: String(c.name).replace(/\s*(님|고객님?|사장님)$/, '').trim() }))
      .sort((a, b) => b.n.length - a.n.length);
    for (const x of list) {
      const i = t.indexOf(x.n);
      if (i < 0) continue;
      return { c: x.c, at: i, end: i + x.n.length };
    }
    // 성 빼고 이름 두 글자만 ('하린이랑 통화했어') — 같은 이름이 하나뿐일 때만
    const short = list.filter(x => x.n.length === 3 && /^[가-힣]+$/.test(x.n));
    const hits = short.filter(x => t.includes(x.n.slice(1)));
    if (hits.length === 1) { const i = t.indexOf(hits[0].n.slice(1)); return { c: hits[0].c, at: i, end: i + 2 }; }
    return null;
  }

  const LIST = /(오늘|지금|이번 ?주).*(누구|연락할|전화할|챙길|연락해야)|연락할 ?사람|누구(한테|에게) ?(연락|전화)|오늘 할 일|누구부터/;
  const VOWS = /(약속한|해 ?주기로 한|보내 ?주기로 한|드리기로 한)\s*(거|것|게|일(?!정))|지킬 약속/;
  const MSG = /(문자|메시지|메세지|안부|카톡|톡)\s*(좀\s*)?(보내|써|남겨|해\s*줘|해줘|드려|돌려)/;
  const CALLED = /(통화|전화)\s*(했|함|하고|해서|드렸|왔|됐|끝)/;
  const MET = /(만났|만나고|만나서|미팅했|미팅하고|상담했|상담하고|방문했|방문하고|다녀왔|뵀|뵙고|보고 왔)/;
  const WON = /(계약|청약|가입|수주|개통|등록|발급|구매|출고)\s*(했|함|완료|됐|하셨|해 ?주셨|끝)/;
  const MEMO = /(메모|기억|적어|기록해)\s*(해\s*줘|해줘|둬|:|：)?/;
  const NEXT = /(다시|또)\s*(연락|전화|통화)|연락\s*(하기로|할게|해야)|전화\s*(하기로|할게|해야)/;
  const OPEN = /(어때|어떤가|보여|열어|찾아|정보|카드)/;
  // 일정 말 (이름이 들어 있어도 일정 비서에게): 미뤄 · 취소 · 옮겨 · 잡아 · ○시 · 내일 …
  const SCHED = /(미뤄|미루|당겨|늦춰|앞당|취소|옮겨|바꿔|잡아|넣어|등록해|일정|\d+\s*시|내일|모레|오전|오후|저녁)/;
  const NOANS = /(안\s*받|부재|못\s*받|연결이?\s*안)/;
  const NO = /(거절|안\s*한대|안\s*하신대|관심\s*없|필요\s*없|싫대)/;

  const CustAI = {
    findCustomer,
    /**
     * @returns {null | { kind: 'list'|'log'|'msg'|'memo'|'won'|'next'|'open', c?, how?: 'call'|'meet', mood?: string|null, text?: string }}
     */
    parse(text, customers) {
      const t = clean(text);
      if (!t) return null;
      const f = findCustomer(t, customers);
      if (!f) return VOWS.test(t) ? { kind: 'vows' } : LIST.test(t) ? { kind: 'list' } : null;
      const c = f.c;
      // 이름 뒤 말 (조사 떼기) — 기록 · 메모 내용으로 씀
      const rest = clean(t.slice(f.end).replace(/^(님|고객님?|사장님)?\s*(이랑|랑|하고|과|와|한테|에게|께|은|는|이|가|을|를|의)?\s*/, ''));
      if (MSG.test(t)) return { kind: 'msg', c };
      if (MEMO.test(t) && !CALLED.test(t) && !MET.test(t)) {
        const body = clean(rest.replace(MEMO, '').replace(/^[:：\s,]+/, ''));
        return { kind: 'memo', c, text: body || rest };
      }
      if (WON.test(t) && !NEXT.test(t)) return { kind: 'won', c };
      const called = CALLED.test(t), met = MET.test(t);
      if (called || met || NOANS.test(t)) {
        const mood = NOANS.test(t) ? 'noans' : NO.test(t) ? 'no' : null;   // 좋음 · 고민은 한마디를 보고 기록 창이 정함
        return { kind: 'log', c, how: met && !called ? 'meet' : 'call', mood, text: rest };
      }
      if (NEXT.test(t) && !/\d+\s*시/.test(t)) return { kind: 'next', c, text: rest || t };
      if (SCHED.test(t)) return null;   // '남궁진 상담 30분 미뤄 줘' · '내일 3시 오태민 미팅' → 일정 비서
      return { kind: 'open', c };
    },
  };

  root.CustAI = CustAI;
  if (typeof module !== 'undefined') module.exports = CustAI;
})(typeof window !== 'undefined' ? window : globalThis);
