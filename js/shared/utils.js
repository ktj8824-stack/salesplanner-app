/* =========================================
   세일즈플래너 — 공통 도우미 (화면·계산 공용)
   ========================================= */
const U = {
  pad(n) { return String(n).padStart(2, '0'); },
  ymd(d) { return `${d.getFullYear()}-${U.pad(d.getMonth() + 1)}-${U.pad(d.getDate())}`; },
  hm(d) { return d ? `${U.pad(d.getHours())}:${U.pad(d.getMinutes())}` : ''; },
  today() { return U.ymd(new Date()); },
  /** 받침에 맞는 토씨: U.jo('고객사', '이', '가') → '고객사가' */
  jo(w, a, b) { const n = String(w).charCodeAt(String(w).length - 1) - 0xAC00; return w + (n >= 0 && n < 11172 && n % 28 ? a : b); },
  addDays(ymd, n) {
    const [y, m, d] = ymd.split('-').map(Number);
    return U.ymd(new Date(y, m - 1, d + n));
  },
  /** 'YYYY-MM-DD' + 'HH:MM' → Date (기기 로컬 시간) */
  at(ymd, hm) {
    const [y, m, d] = ymd.split('-').map(Number);
    const [hh, mm] = (hm || '00:00').split(':').map(Number);
    return new Date(y, m - 1, d, hh, mm, 0, 0);
  },
  /** 기사님이 기다릴 곳: '본사 15층 대회의실' → '본사' (층 · 호실 · 회의실은 빼고 건물 이름만) */
  building(place) {
    const p = String(place || '').trim();
    const b = p.replace(/\s*(B|b|지하\s*)?\d+\s*층.*$|\s*\d+\s*호.*$|\s*(대|소|중)?회의실.*$|\s*(접견실|사무실|대표실|임원실|라운지).*$/, '').trim();
    return b || p;
  },
  /** 연결 실패 화면 (대표 앱 · 비서 웹 · 기사님 · 결제 공용) — '다시 시도' 버튼 */
  failBox(err) {
    const msg = (err && err.message) || String(err || '');
    return `<div style="padding:48px 24px;text-align:center;max-width:420px;margin:0 auto"><p style="font-size:17px;font-weight:700;margin:0 0 8px">연결하지 못했어요</p>`
      + `<p style="color:#556274;margin:0 0 20px">${U.esc(msg)}</p><button type="button" class="btn primary" onclick="location.reload()">다시 시도</button></div>`;
  },
  /** 문자용 대기 장소: 건물 이름 + 주차장·현관처럼 기사님께 필요한 위치면 괄호로 ('S타워 (B2층 주차장)') */
  pickupLabel(place) {
    const full = String(place || '').trim(), b = U.building(full);
    if (!full || b === full) return b || '';
    return /주차|현관|로비|정문|입구|후문|게이트/.test(full) ? `${b} (${full.slice(b.length).trim()})` : b;
  },
  /** 회원 탈퇴 창 (영업사원 앱 · 본사 웹 공용). 마지막 팀장이면 회사 전체가 지워진다고 분명히 알려요 */
  withdraw() {
    const rep = Store.role === 'ceo', hq = Store.role === 'secretary';
    const back = document.createElement('div'); back.className = 'modal-back withdraw-back';
    back.innerHTML = `<div class="modal withdraw" role="dialog" aria-label="회원 탈퇴" style="max-width:420px;background:#fff;border-radius:16px;padding:22px;margin:auto">
      <h3 style="margin:0 0 8px">회원 탈퇴</h3>
      <p style="margin:0 0 10px">${rep ? '내 계정과 내 개인 고객 · 일정 · 기록이 지워지고 되돌릴 수 없어요. <b>회사가 배정한 고객은 회사(팀장)에게 남아요.</b>' : hq ? '다른 팀장이 있으면 내 계정만 지워져요. <b>마지막 팀장이면 회사 전체</b>(모든 팀원 계정 · 고객 · 일정 · 세일즈톡 · 사업자 정보)가 지워지고 되돌릴 수 없어요.' : '내 계정이 지워지고 다시 로그인할 수 없어요.'}</p>
      <label style="display:block;margin:0 0 12px;font-size:14px">계속하려면 <b>탈퇴</b>라고 적어 주세요<input data-w style="display:block;width:100%;margin-top:6px;padding:10px;border:1px solid #CBD2DC;border-radius:10px;font-size:16px" autocomplete="off"></label>
      <p data-err style="color:#B4442E;font-size:14px;margin:0 0 10px" hidden></p>
      <div style="display:flex;gap:8px;justify-content:flex-end"><button type="button" class="btn" data-x>취소</button><button type="button" class="btn danger" data-go disabled>탈퇴하기</button></div></div>`;
    document.body.appendChild(back);
    const inp = back.querySelector('[data-w]'), go = back.querySelector('[data-go]'), err = back.querySelector('[data-err]');
    inp.addEventListener('input', () => { go.disabled = inp.value.trim() !== '탈퇴'; });
    back.addEventListener('click', e => { if (e.target === back || e.target.closest('[data-x]')) back.remove(); });
    go.addEventListener('click', async () => {
      go.disabled = true; err.hidden = true;
      try { const r = await Store.deleteMe(); back.remove(); alert(r && r.scope === 'company' ? '회사와 모든 계정을 지웠어요. 그동안 이용해 주셔서 감사합니다.' : '계정을 지웠어요. 그동안 이용해 주셔서 감사합니다.'); location.reload(); }
      catch (e) { err.textContent = e.message || '지우지 못했어요. 잠시 후 다시 해 주세요.'; err.hidden = false; go.disabled = false; }
    });
    setTimeout(() => inp.focus(), 50);
  },
  addMin(date, min) { return new Date(date.getTime() + Math.round(min) * 60000); },
  diffMin(a, b) { return Math.round((a.getTime() - b.getTime()) / 60000); },
  WEEK: ['일', '월', '화', '수', '목', '금', '토'],
  dateLabel(ymd) {
    const d = U.at(ymd, '00:00');
    const t = U.today();
    const rel = ymd === t ? '오늘' : ymd === U.addDays(t, 1) ? '내일' : ymd === U.addDays(t, -1) ? '어제' : '';
    return `${d.getMonth() + 1}월 ${d.getDate()}일 (${U.WEEK[d.getDay()]})${rel ? ' · ' + rel : ''}`;
  },
  durLabel(min) {
    const m = Math.max(0, Math.round(min));
    if (m < 60) return `${m}분`;
    return `${Math.floor(m / 60)}시간${m % 60 ? ' ' + (m % 60) + '분' : ''}`;
  },
  esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  },
  uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 8); },
  /** 저장 · 보내기가 끝나기 전에 같은 단추를 또 눌러도 한 번만 (2026-12-28: 인터넷이 느릴 때 두 번 눌러 일정 · 글이 두 번 들어가던 것) */
  _going: new WeakSet(),
  async once(key, fn) { if (U._going.has(key)) return undefined; U._going.add(key); try { return await fn(); } finally { U._going.delete(key); } },
  toast(msg) {
    if (typeof document === 'undefined') return;
    let el = document.getElementById('toast');
    if (!el) { el = document.createElement('div'); el.id = 'toast'; document.body.appendChild(el); }
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(U._toastT);
    U._toastT = setTimeout(() => el.classList.remove('show'), 2200);
  },
  /** 티맵 길안내 딥링크 (장소 이름 검색) */
  tmapLink(place) { return `tmap://search?name=${encodeURIComponent(place || '')}`; },
  telLink(phone) { return `tel:${String(phone || '').replace(/[^0-9+]/g, '')}`; },
};

if (typeof window !== 'undefined') window.U = U;
if (typeof module !== 'undefined') module.exports = U;
