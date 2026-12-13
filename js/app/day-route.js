/* =========================================================================
   세일즈플래너 하루 동선 (홈 카드)
   - 오늘 장소가 있는 일정을 시간 순서대로 한 줄 동선으로 보여 줌
   - 장소 → 좌표: 서버 sp-route (카카오 주소 · 장소 검색). 한 번 찾은 좌표는 폰에 저장
   - 구간마다 이동 시간: 자가용 · 기사 차량 · 택시는 카카오모빌리티 길찾기 (지금 교통 = 실시간,
     나중 출발 = 그 시각 교통 예측). 길찾기가 안 되면 거리로 어림. '빠듯해요' 표시
   - 실시간 값은 5분, 예측 값은 30분마다 새로 물어봄 (앱 화면은 1분마다 다시 그림)
   - 시간 순서보다 짧은 순서가 있으면 알려 줌 (일정은 바꾸지 않음 — 바꿀지는 사람이 정함)
   - 네이버 지도 앱으로 경유지까지 한 번에 길안내 (앱이 없으면 다음 장소만 웹 지도로)
   ========================================================================= */
(function () {
  'use strict';
  const KEY = 'sp_geo_v1';
  const CITY_KMH = 22, ROAD = 1.35;   // 도심 평균 속도 · 직선 → 도로 거리 보정 (대략값)
  const DEMO = {   // 체험 모드 예시 좌표 (서버 없이)
    '성수 지점 3층': [37.5446, 127.0559], '왕십리역 카페': [37.5612, 127.0371], '성수동 사무실': [37.5420, 127.0600],
    '뚝섬역 근처': [37.5474, 127.0473], '건대입구 사무실': [37.5404, 127.0692],
    // 예시 고객 주소 (samples.js · 대략 좌표)
    '서울 성동구 왕십리로 50': [37.5446, 127.0430], '서울 성동구 성수일로 77': [37.5460, 127.0560], '서울 광진구 능동로 120': [37.5430, 127.0760],
    '서울 강남구 테헤란로 152': [37.5000, 127.0364], '서울 송파구 올림픽로 300': [37.5130, 127.1025], '서울 마포구 양화로 45': [37.5500, 126.9140],
    '서울 영등포구 여의대로 24': [37.5260, 126.9270], '경기 수원시 팔달구 덕영대로 924': [37.2657, 126.9997], '서울 서초구 서초대로 398': [37.4960, 127.0280],
    '서울 용산구 한강대로 92': [37.5300, 126.9700], '서울 중구 세종대로 110': [37.5663, 126.9779], '서울 동작구 상도로 55': [37.5050, 126.9400],
  };
  const MISS_MS = 6 * 3600e3;   // 못 찾은 주소는 6시간 뒤 다시 찾아봄 (예전엔 한 번 못 찾으면 영영 안 찾았음)
  const ROAD_MODES = ['car', 'driver', 'taxi'];
  let cache = {};
  try { cache = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { cache = {}; }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cache)); } catch { /* */ } };
  const drives = new Map();   // 길찾기 결과 (앱이 켜져 있는 동안만)
  const pad = n => String(n).padStart(2, '0');
  const stamp = d => `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}${pad(d.getHours())}${pad(d.getMinutes())}`;
  const online = () => !!(window.Store && Store.mode === 'supabase' && Store.client);

  /** 두 좌표 사이 직선 거리 (km) */
  function km(a, b) {
    const R = 6371, r = x => x * Math.PI / 180;
    const dLat = r(b[0] - a[0]), dLng = r(b[1] - a[1]);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(r(a[0])) * Math.cos(r(b[0])) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  /** 대략 이동 분 (차 기준). 걸어갈 거리(1km 안)는 도보로 */
  function minutes(d, mode) {
    if (mode === 'walk' || d < 1) return Math.max(3, Math.round(d * ROAD / 4.5 * 60));
    return Math.max(5, Math.round(d * ROAD / CITY_KMH * 60));   // 운전 시간만 (주차 · 일찍 도착 여유는 일정표 역산이 따로 더함)
  }
  const toMin = hm => { const [h, m] = String(hm || '0:0').split(':').map(Number); return h * 60 + m; };

  /** 순서 그대로 지나는 총 거리 */
  function pathKm(pts) { let s = 0; for (let i = 1; i < pts.length; i++) s += km(pts[i - 1], pts[i]); return s; }
  /** 첫 장소는 그대로 두고 가까운 곳부터 (작은 동선에 충분) */
  function nearestOrder(items) {
    if (items.length < 3) return items.slice();
    const left = items.slice(1), out = [items[0]];
    while (left.length) {
      const last = out[out.length - 1].geo;
      let bi = 0; left.forEach((x, i) => { if (km(last, x.geo) < km(last, left[bi].geo)) bi = i; });
      out.push(left.splice(bi, 1)[0]);
    }
    return out;
  }

  window.DayRoute = {
    km, minutes, nearestOrder, pathKm, stamp,
    /** 주소 검색에서 고른 좌표를 기억 (일정표 동선이 다시 찾지 않게) */
    remember(q, geo) { q = String(q || '').trim(); if (q && Array.isArray(geo)) { cache[q] = [Number(geo[0]), Number(geo[1])]; save(); } },
    /** 체험 모드 주소 검색 (서버 없이 예시 좌표에서) */
    demoSearch(q) { q = String(q || '').trim(); return q ? Object.keys(DEMO).filter(k => k.includes(q)).map(k => ({ name: k, address: k, geo: DEMO[k] })) : []; },
    online,
    /** 이미 찾아 둔 좌표만 (기다리지 않음 · 버튼을 누른 그 순간 바로 내비를 열 때) */
    cached(q) { q = String(q || '').trim(); const c = cache[q]; return Array.isArray(c) ? c : (!online() && DEMO[q]) || null; },
    /** 장소 이름 · 주소의 좌표 (못 찾으면 null). 찾은 좌표는 폰에 저장, 못 찾은 곳은 6시간 뒤 다시 */
    async geocode(q, now = Date.now()) {
      q = String(q || '').trim(); if (!q) return null;
      const c = cache[q];
      if (Array.isArray(c)) return c;
      if (c && c.miss && now - c.miss < MISS_MS) return null;
      if (!online()) return DEMO[q] || null;
      let hit = null, answered = false;
      for (const service of ['kakao_address', 'kakao_local']) {
        try {
          const { data, error } = await Store.client.functions.invoke('sp-route', { body: { service, keyword: q } });
          if (error || !data || !Array.isArray(data.documents)) continue;   // 서버 오류 · 로그인 만료 → '없음'으로 저장하지 않음
          answered = true;
          const d = data.documents[0];
          if (d && d.x && d.y) { hit = [Number(d.y), Number(d.x)]; break; }
        } catch { /* 다음 방법 */ }
      }
      if (hit) cache[q] = hit; else if (answered) cache[q] = { miss: now };
      save();
      return hit;
    },

    /** 자동차 길찾기 (교통 반영). depart가 10분 넘게 남았으면 그 시각 예측, 아니면 지금 교통.
     *  반환 { min, km, live } · 안 되면 null (그때는 거리로 어림) */
    async drive(a, b, depart, now = Date.now()) {
      if (!online() || !a || !b) return null;
      const future = depart && depart.getTime() - now > 10 * 60000;
      const key = `${a.join(',')}>${b.join(',')}>${future ? stamp(depart) : 'now'}`;
      const c = drives.get(key);
      if (c && now - c.at < (future ? 1800e3 : 300e3)) return c.v;
      let v = null;
      try {
        const { data, error } = await Store.client.functions.invoke('sp-route', { body: { service: 'kakao_directions', from: a, to: b, ...(future ? { depart: stamp(depart) } : {}) } });
        if (!error && data && data.min > 0) v = { min: Number(data.min), km: Number(data.km) || 0, live: !!data.live };
      } catch { /* 거리로 어림 */ }
      drives.set(key, { at: now, v });   // 실패도 잠깐 기억 (1분마다 다시 그릴 때 서버를 두드리지 않게)
      if (drives.size > 200) drives.delete(drives.keys().next().value);
      return v;
    },

    /** 오늘 동선 계산: [{ s, place, geo, leg: {km, min, gap, tight} }] + 더 짧은 순서 제안 */
    async plan(list, placeOf) {
      const items = [];
      for (const s of list) {
        const place = placeOf(s); if (!place) continue;
        items.push({ s, place, geo: await this.geocode(place) });
      }
      for (let i = 1; i < items.length; i++) {
        const a = items[i - 1], b = items[i];
        if (!a.geo || !b.geo) continue;
        const d = km(a.geo, b.geo), gap = toMin(b.s.start) - toMin(a.s.end || a.s.start);
        let min = minutes(d, b.s.mode), dist = Math.round(d * ROAD * 10) / 10, src = 'est';
        if (ROAD_MODES.includes(b.s.mode) && d >= 0.3) {
          const depart = a.s.date ? new Date(`${a.s.date}T${a.s.end || a.s.start}:00`) : null;
          const r = await this.drive(a.geo, b.geo, depart);
          if (r) { min = r.min; dist = r.km || dist; src = r.live ? 'live' : 'future'; }
        }
        b.leg = { km: dist, min, gap, tight: gap < min, src };
      }
      const known = items.filter(x => x.geo);
      let better = null;
      if (known.length >= 3) {
        const alt = nearestOrder(known), now = pathKm(known.map(x => x.geo)), alt_ = pathKm(alt.map(x => x.geo));
        if (now - alt_ > 2 && alt_ < now * 0.8) better = { order: alt.map(x => x.s.title), saveKm: Math.round((now - alt_) * ROAD * 10) / 10 };
      }
      return { items, better, missing: items.filter(x => !x.geo).map(x => x.place) };
    },

    /** 네이버 지도 앱: 출발(첫 장소) → 경유(최대 5곳) → 도착(마지막 장소) */
    naverApp(items) {
      const g = items.filter(x => x.geo); if (g.length < 2) return '';
      const p = (k, x) => `${k}lat=${x.geo[0]}&${k}lng=${x.geo[1]}&${k}name=${encodeURIComponent(x.place)}`;
      const vias = g.slice(1, -1).slice(0, 5).map((x, i) => p('v' + (i + 1), x)).join('&');
      return `nmap://route/car?${p('s', g[0])}&${p('d', g[g.length - 1])}${vias ? '&' + vias : ''}&appname=${encodeURIComponent(location.hostname || 'salesplanner')}`;
    },
    /** 웹 지도: 한 곳 길찾기 */
    webTo(x) {
      return x.geo ? `https://map.kakao.com/link/to/${encodeURIComponent(x.place)},${x.geo[0]},${x.geo[1]}`
        : `https://map.kakao.com/link/search/${encodeURIComponent(x.place)}`;
    },
  };
})();
