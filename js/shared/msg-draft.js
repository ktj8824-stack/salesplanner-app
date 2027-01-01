/* =========================================================================
   세일즈플래너 '고객에게 보내기' — 메시지 초안 (폰 안에서 · 서버 없이)
   - 고객 기록(단계 · 다시 연락 이유 · 마지막 메모 · 날짜 칸)으로 사람마다 다른 글을 만듦
   - 서버 AI(sp-message-draft)가 켜져 있으면 그쪽 글을 쓰고, 꺼져 있거나 실패하면 이 글을 씀
   - 광고(ad) 글은 법으로 정한 표시를 자동으로 붙임: 맨 앞 (광고) · 보내는 사람 · 연락처 · 수신거부 방법
   - 숫자(금액 · 보장 · 할인율)는 지어내지 않음. 영업사원이 직접 넣음
   ========================================================================= */
(function (root) {
  'use strict';
  const AD_START = 8, AD_END = 21;   // 광고는 오전 8시 ~ 오후 9시 전에만 (그 밖은 야간 동의가 따로 필요)

  /** 전화를 안 받았을 때 남기는 문자 (2026-12-25) */
  function missed(name, honor, me) {
    return `${callName(name, honor)}, 안녕하세요.${me ? ` ${me}입니다.` : ''}\n전화드렸는데 바쁘신 것 같아 문자로 남겨요. 편하실 때 연락 주시면 감사하겠습니다.`;
  }
  /** '15:30' → '오후 3시 30분' */
  function timeKo(hm) {
    const [h, m] = String(hm || '0:0').split(':').map(Number);
    return `${h === 12 ? '낮' : h < 6 ? '새벽' : h < 12 ? '오전' : '오후'} ${h % 12 || 12}시${m ? ` ${m}분` : ''}`;
  }
  /** '12월 28일 (월)' · 오늘 · 내일이면 앞에 붙임 */
  function dayKo(ymd, today) {
    const gap = today ? dayNo(ymd) - dayNo(today) : 99, d = `${md(ymd)} ${'일월화수목금토'[(dayNo(ymd) + 4) % 7]}요일`;
    return gap === 0 ? `오늘(${d})` : gap === 1 ? `내일(${d})` : d;
  }
  /**
   * 약속 확인 문자 (2026-12-26). 고객이 놓치지 않게 날짜 · 요일 · 시각 · 장소를 꼭 넣음
   * @param o { today, name, honor, visit, date, start, location, atCustomer(고객 주소로 찾아감), old:{date,start}(시간을 바꿨을 때), rep:{name} }
   */
  function meet(o) {
    const when = `${dayKo(o.date, o.today)} ${timeKo(o.start)}`, w = o.visit || '상담', gap = dayNo(o.date) - dayNo(o.today);
    const L = [`${callName(o.name, o.honor)}, 안녕하세요.${o.rep && o.rep.name ? ` ${o.rep.name}입니다.` : ''}`];
    if (o.old) L.push(`${w} 약속을 ${when}${/분$/.test(when) ? '으로' : '로'} 바꿨어요. (원래 ${md(o.old.date)} ${timeKo(o.old.start)})`);
    else L.push(`${when} ${w} 약속 확인차 연락드려요.`);
    if (o.atCustomer) L.push('말씀해 주신 주소로 찾아뵐게요.');
    else if (o.location) L.push(`장소: ${o.location}`);
    L.push(`혹시 시간이 어려우시면 편하게 말씀해 주세요. ${gap === 0 ? '이따' : gap === 1 ? '내일' : '그때'} 뵙겠습니다.`);
    return L.join('\n');
  }
  /** 부르는 이름: '남궁진 님' · '성수 한식당 사장님' · '이재훈 과장님' · '청운건설 담당자님' */
  function callName(name, honor) {
    name = String(name || '').trim(); honor = String(honor || '님');
    const p = name.match(/\(([^)]+)\)/);
    if (p) {   // '청운건설 (이재훈 과장)' → '이재훈 과장님'
      const who = p[1].trim();
      return /(님)$/.test(who) ? who : who + '님';
    }
    if (/(원장|사장|대표|과장|부장|팀장|실장|차장|이사|상무|전무)$/.test(name)) return name + '님';
    if (/학부모$/.test(name)) return name + '님';
    if (honor === '님') return name + ' 님';
    if (honor === '담당자님') return name + ' 담당자님';
    return name + ' ' + honor;
  }
  const md = ymd => { const [, m, d] = String(ymd).split('-').map(Number); return `${m}월 ${d}일`; };
  const clip = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };

  /** 안 하기로 한 고객에게 다시 — 이유에 맞게, 조르지 않는 말로 (2026-12-30) */
  const LOST_LINE = {
    price: '지난번에 금액이 고민되신다고 하셨던 게 생각나서 연락드려요. 조건을 다시 맞춰 볼 수 있는지 알아봐 드릴까요?',
    time: '지난번에 시기가 안 맞는다고 하셔서, 요즘은 어떠신지 여쭤보려고 연락드려요.',
    other: '지난번 이후로 잘 지내셨지요? 혹시 쓰시면서 불편하거나 궁금한 점이 있으시면 편하게 물어봐 주세요.',
    need: '그동안 잘 지내셨지요? 혹시 상황이 달라지신 게 있는지 안부 여쭤요.',
    quiet: '바쁘신 것 같아 한동안 연락을 못 드렸어요. 편하신 때가 있으면 알려 주세요.',
  };
  /** 연락하는 이유 한 문장 */
  function reasonLine(r, ctx) {
    const visit = ctx.visit || '상담';
    if (!r) return `지난번 ${visit} 이후 궁금하신 점은 없으신지 여쭤보려고 연락드려요.`;
    switch (r.kind) {
      case 'birthday': return r.date && ctx.today && r.date > ctx.today
        ? `${md(r.date)} 생일이 다가와서 미리 축하드려요! 기분 좋은 하루 보내시길 바랄게요.`
        : '생일 진심으로 축하드려요! 오늘 하루 기분 좋은 일만 가득하시길 바랄게요.';
      case 'field': return r.label && r.date ? `${r.label.replace(/\(.*\)|일$/g, '').trim()}이 ${md(r.date)}로 다가와서 미리 챙겨 드리려고 연락드려요.` : '챙겨 드릴 일정이 다가와서 연락드려요.';
      case 'idle': return '한동안 연락을 못 드렸네요. 그동안 잘 지내셨지요?';
      case 'lost': return LOST_LINE[r.why] || '그동안 잘 지내셨지요? 지난번 이후로 어떠신지 안부 여쭤요.';
      case 'cycle': return '이번 주 들를 날을 잡으려고 연락드려요. 편하신 요일이나 시간 있으면 알려 주세요.';
      case 'next': return r.task ? `지난번 이야기 나눈 '${clip(r.task, 24)}' 건으로 연락드려요.` : '지난번 말씀 나눈 건으로 연락드려요.';
      case 'stage': return r.task ? `${clip(r.task.replace(/\s*확인$/, ''), 24)} 관련해서 어떻게 생각하셨는지 여쭤보려고 연락드려요.` : `지난번 ${visit} 이후 생각해 보셨는지 여쭤보려고 연락드려요.`;
      default: return r.task ? `${clip(r.task, 30)} — 그 일로 연락드려요.` : `지난번 ${visit} 이후 안부 여쭤요.`;
    }
  }

  /**
   * @param o { today(YYYY-MM-DD), name, honor, visit, reason:{kind, task, label, date}, lastNote, purpose:'care'|'ad'|'season:newyear'|'season:seollal'|'season:chuseok', request, rep:{name, phone} }
   * @returns 글 (광고면 표시 포함)
   */
  /** 철 인사 (연말 · 새해 / 설날 / 추석) — 2026-12-15 점검: 생일 고객에게 연말 인사를 덧붙이면 생일 축하 글과 섞여 어색했음
      → 개인 사정(생일 · 만기 · 지난 메모) 줄은 빼고 모두에게 같은 흐름의 인사 */
  const SEASON = {
    newyear: { label: '연말 · 새해 인사', body: (o, jan) => [jan ? '지난 한 해 보내주신 관심과 믿음에 진심으로 감사드려요.' : '올 한 해 보내주신 관심과 믿음에 진심으로 감사드려요.', '새해에도 건강하시고 좋은 일만 가득하시길 바랄게요.'], end: '새해 복 많이 받으세요!' },
    seollal: { label: '설날 인사', body: () => ['설 명절을 앞두고 인사드려요.', '가족분들과 따뜻하고 넉넉한 설 보내세요.'], end: '새해 복 많이 받으시고, 올해도 잘 부탁드려요.' },
    chuseok: { label: '추석 인사', body: () => ['한가위를 앞두고 인사드려요.', '가족분들과 풍성하고 편안한 추석 보내세요.'], end: '늘 감사드려요.' },
  };
  /** 지금 철에 맞는 인사 (12 · 1월 연말 · 새해, 2월 설날, 9 · 10월 추석, 그 밖엔 없음) */
  // 설날 · 추석 (음력이라 해마다 날짜가 다름 — 설날이 1월 말인 해도 있음. 표에 없는 해는 달로 어림)
  const LUNAR = {
    seollal: { 2026: '02-17', 2027: '02-07', 2028: '01-27', 2029: '02-13', 2030: '02-03', 2031: '01-23', 2032: '02-11', 2033: '01-31', 2034: '02-19', 2035: '02-08' },
    chuseok: { 2026: '09-25', 2027: '09-15', 2028: '10-03', 2029: '09-22', 2030: '09-12', 2031: '10-01', 2032: '09-19', 2033: '09-08', 2034: '09-27', 2035: '09-16' },
  };
  const dayNo = ymd => { const [y, m, d] = String(ymd).split('-').map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
  /** 명절 14일 전 ~ 2일 뒤면 그 명절 */
  function nearHoliday(k, ymd) {
    const y = String(ymd).slice(0, 4), md = LUNAR[k][y];
    if (!md) return null;
    const gap = dayNo(`${y}-${md}`) - dayNo(ymd);
    return gap <= 14 && gap >= -2;
  }
  /** 지금 철에 맞는 인사 — 12월은 연말 · 새해, 설날 · 추석 2주 전부터, 그 밖의 1월은 새해 */
  function seasonNow(ymd) {
    const s = String(ymd || ''), m = Number(s.slice(5, 7));
    if (m === 12) return 'newyear';
    const sl = nearHoliday('seollal', s), cs = nearHoliday('chuseok', s);
    if (sl) return 'seollal';
    if (cs) return 'chuseok';
    if (sl === null && cs === null) return m === 1 ? 'newyear' : m === 2 ? 'seollal' : m === 9 || m === 10 ? 'chuseok' : '';   // 표에 없는 해
    return m === 1 ? 'newyear' : '';
  }
  const endDot = q => /[.!?~。…)]$|[ㄱ-ㅎㅏ-ㅣ]$/.test(q) ? q : q + '.';

  function draft(o) {
    const lines = [];
    const sk = /^season:/.test(o.purpose || '') ? o.purpose.slice(7) : '';
    if (SEASON[sk]) {
      const S = SEASON[sk];
      lines.push(`${callName(o.name, o.honor)}, 안녕하세요. ${o.rep && o.rep.name ? o.rep.name + '입니다.' : ''}`.trim());
      lines.push(...S.body(o, String(o.today || '').slice(5, 7) === '01'));
      if (o.request) lines.push(endDot(clip(o.request, 120).trim()));
      lines.push(S.end);
      return lines.join('\n');
    }
    if (o.purpose === 'met') {   // 명함 받은 직후 인사 (2026-12-19)
      lines.push(`${callName(o.name, o.honor)}, 안녕하세요. 오늘 인사드린 ${o.rep && o.rep.name ? o.rep.name + '입니다' : '사람입니다'}.`);
      lines.push('만나 뵙게 되어 반가웠어요. 주신 명함 번호로 제 연락처도 남겨 드려요.');
      if (o.request) lines.push(endDot(clip(o.request, 120).trim()));
      lines.push('필요하신 일 있으시면 언제든 편하게 연락 주세요.');
      return lines.join('\n');
    }
    lines.push(`${callName(o.name, o.honor)}, 안녕하세요. ${o.rep && o.rep.name ? o.rep.name + '입니다.' : ''}`.trim());
    lines.push(reasonLine(o.reason, o));
    if (o.lastNote && o.purpose !== 'ad' && (!o.reason || !['birthday', 'lost'].includes(o.reason.kind))) lines.push(`지난번에 말씀하신 '${clip(o.lastNote, 28)}' 부분도 계속 신경 쓰고 있어요.`);
    if (o.request) lines.push(endDot(clip(o.request, 120).trim()));   // 덧붙인 말 끝에 마침표 (앞뒤 문장과 맞게)
    lines.push(o.reason && o.reason.kind === 'birthday' ? '늘 감사드려요.' : '편하실 때 답장 주시면 맞춰서 연락드릴게요.');
    const body = lines.join('\n');
    return o.purpose === 'ad' ? adWrap(body, o.rep) : body;
  }

  /** 광고 표시 붙이기 (이미 붙어 있으면 그대로) */
  function adWrap(text, rep) {
    text = String(text || '').trim();
    if (!/^\(광고\)/.test(text)) text = '(광고) ' + text;
    const sender = [rep && rep.name, rep && rep.org].filter(Boolean).join(' · ') || '보내는 사람';
    if (!/수신거부/.test(text)) text += `\n\n보낸 사람: ${sender}${rep && rep.phone ? ' ' + rep.phone : ''}\n수신거부: 이 번호로 '거부'라고 답장 주세요 (무료)`;
    return text;
  }

  /** 광고를 지금 보내도 되는 시간인가 (오전 8시 ~ 오후 9시 전) */
  function adTimeOk(d) { const h = (d || new Date()).getHours(); return h >= AD_START && h < AD_END; }

  /** 문자 앱 열기 주소 (아이폰은 &body, 나머지는 ?body) */
  function smsHref(phone, text, ios) {
    const n = String(phone || '').replace(/[^0-9+]/g, '');
    return `sms:${n}${ios ? '&' : '?'}body=${encodeURIComponent(text)}`;
  }

  const api = { missed, meet, timeKo, dayKo, draft, adWrap, adTimeOk, smsHref, callName, reasonLine, SEASON, seasonNow, LUNAR };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.MsgDraft = api;
})(typeof window !== 'undefined' ? window : globalThis);
