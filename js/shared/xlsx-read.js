/* =========================================================================
   세일즈플래너 엑셀 파일(.xlsx) 읽기 — 폰 안에서, 서버 · 외부 도구 없이 (2026-12-15)
   - 2026-12-15 점검: 엑셀 파일을 그대로 못 올리고 CSV로 다시 저장해야 했음 → 첫 사용 때 가장 먼저 막히는 곳
   - .xlsx = 압축 파일 안의 글자 파일들. 브라우저에 들어 있는 압축 풀기(DecompressionStream)로 풀고
     첫 번째 시트를 줄 · 칸으로 읽어 '탭으로 나눈 글자'로 바꿔 줌 → 기존 ImportParse 가 그대로 해석
   - 엑셀이 날짜를 숫자(예: 31121)로 저장하는 생일 칸은 날짜로, 앞의 0이 지워진 전화번호는 ImportParse 가 고침
   - 옛 .xls(2003 이전) 는 못 읽음 → 'xlsx로 다시 저장' 안내
   ========================================================================= */
(function (root) {
  'use strict';
  const td = new TextDecoder('utf-8');

  /** 압축 풀기 (raw deflate). 시험(node)에서는 root.__inflateRaw 로 바꿔 끼움 */
  async function inflate(bytes) {
    if (typeof root.__inflateRaw === 'function') return root.__inflateRaw(bytes);
    if (typeof DecompressionStream === 'undefined') throw new Error('no_inflate');
    const out = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(out).arrayBuffer());
  }

  /** 압축 파일 목차 (맨 끝의 '중앙 목록'을 읽음) */
  function entries(buf) {
    const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    const dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
    let e = -1;
    for (let i = u.length - 22; i >= Math.max(0, u.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { e = i; break; }
    if (e < 0) throw new Error('not_zip');
    const n = dv.getUint16(e + 10, true), out = {};
    let p = dv.getUint32(e + 16, true);
    for (let k = 0; k < n; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
      const nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), off = dv.getUint32(p + 42, true);
      out[td.decode(u.subarray(p + 46, p + 46 + nl))] = { method, csize, off };
      p += 46 + nl + xl + cl;
    }
    return { u, dv, out };
  }
  async function file(z, name) {
    const f = z.out[name] || z.out[name.replace(/^\//, '')]; if (!f) return null;
    const p = f.off, nl = z.dv.getUint16(p + 26, true), xl = z.dv.getUint16(p + 28, true);
    const data = z.u.subarray(p + 30 + nl + xl, p + 30 + nl + xl + f.csize);
    const raw = f.method === 0 ? data : f.method === 8 ? await inflate(data) : null;
    return raw ? td.decode(raw) : null;
  }

  const ent = s => s.replace(/&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-f]+);/gi, (m, k) => ({ lt: '<', gt: '>', amp: '&', quot: '"', apos: "'" }[k.toLowerCase()]
    || (k[1] === 'x' || k[1] === 'X' ? String.fromCodePoint(parseInt(k.slice(2), 16)) : String.fromCodePoint(Number(k.slice(1))))));
  /** <si> · <is> 안의 글자 (여러 조각 <r><t> 포함, 일본어 읽는 법 <rPh> 는 뺌) */
  const textOf = xml => ent((xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').match(/<t\b[^>]*>[\s\S]*?<\/t>/g) || []).map(t => t.replace(/^<t\b[^>]*>|<\/t>$/g, '')).join(''));
  const colOf = ref => { const m = /^([A-Z]+)/.exec(ref || ''); if (!m) return -1; let n = 0; for (const ch of m[1]) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };
  const BDAY = /^(생일|생년월일|birthday|birth)/i;
  /** 엑셀 날짜 숫자 → YYYY-MM-DD (1900 날짜 체계) */
  const serial = v => { const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v) * 864e5); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`; };

  /** 첫 번째 시트 → [[칸, 칸, …], …] */
  async function rows(buf) {
    const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    if (u[0] === 0xD0 && u[1] === 0xCF) throw new Error('old_xls');   // 옛 엑셀 형식
    if (u[0] !== 0x50 || u[1] !== 0x4B) throw new Error('not_zip');
    const z = entries(u);
    let path = 'xl/worksheets/sheet1.xml';
    const wb = await file(z, 'xl/workbook.xml'), rels = await file(z, 'xl/_rels/workbook.xml.rels');
    const first = wb && /<sheet\b[^>]*\br:id="([^"]+)"/.exec(wb);
    if (first && rels) {
      const rel = new RegExp(`<Relationship\\b[^>]*\\bId="${first[1]}"[^>]*>`).exec(rels);
      const tg = rel && /\bTarget="([^"]+)"/.exec(rel[0]);
      if (tg) path = tg[1].startsWith('/') ? tg[1].slice(1) : 'xl/' + tg[1].replace(/^\.\//, '');
    }
    const sheet = await file(z, path);
    if (!sheet) throw new Error('no_sheet');
    const sst = await file(z, 'xl/sharedStrings.xml');
    const strings = sst ? (sst.match(/<si\b[\s\S]*?<\/si>/g) || []).map(textOf) : [];
    const out = [];
    for (const rm of sheet.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const rn = /\br="(\d+)"/.exec(rm[1]), idx = rn ? Number(rn[1]) - 1 : out.length;
      const row = [];
      for (const cm of (rm[2] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const at = cm[1], inner = cm[2] || '';
        const r = /\br="([A-Z]+)\d*"/.exec(at), t = (/\bt="([^"]+)"/.exec(at) || [])[1];
        const c = r ? colOf(r[1]) : row.length;
        const v = (/<v>([\s\S]*?)<\/v>/.exec(inner) || [])[1];
        let val = '';
        if (t === 's') val = strings[Number(v)] ?? '';
        else if (t === 'inlineStr') val = textOf(inner);
        else if (t === 'b') val = v === '1' ? 'TRUE' : 'FALSE';
        else if (v != null) val = ent(v);
        row[c] = val;
      }
      out[idx] = Array.from(row, x => x ?? '');
    }
    const list = Array.from(out, x => x || []).filter((r, i, a) => r.some(c => String(c).trim()) || a.slice(i + 1).some(x => x && x.some(c => String(c).trim())));
    // 생일 칸이 날짜 숫자로 들어 있으면 날짜로
    const head = list[0] || [], bi = head.findIndex(h => BDAY.test(String(h).trim()));
    if (bi >= 0) list.slice(1).forEach(r => { const n = Number(r[bi]); if (r[bi] !== '' && Number.isFinite(n) && n > 1000 && n < 80000 && !/\D/.test(String(r[bi]).replace('.', ''))) r[bi] = serial(n); });
    return list;
  }

  /** 첫 번째 시트 → 탭으로 나눈 글자 (ImportParse.parse 에 그대로) */
  async function toText(buf) {
    return (await rows(buf)).map(r => r.map(c => String(c).replace(/[\t\r\n]+/g, ' ').trim()).join('\t')).join('\n');
  }
  /** 파일이 .xlsx 인지 (이름 또는 앞 두 바이트 'PK') */
  const isXlsx = (name, buf) => /\.xlsx$/i.test(name || '') || (buf && new Uint8Array(buf.slice ? buf.slice(0, 2) : buf)[0] === 0x50 && new Uint8Array(buf.slice ? buf.slice(0, 2) : buf)[1] === 0x4B);

  const api = { rows, toText, isXlsx, serial };
  root.XlsxRead = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
