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

  // ───────── 엑셀 파일 만들기 (2026-12-22) — 시트 하나, 모든 칸을 '글자'로 (전화번호 앞 0 유지 · 수식으로 읽히지 않음) ─────────
  let CRC = null;
  function crc32(u) {
    if (!CRC) CRC = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xEDB88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
    let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = CRC[(c ^ u[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
  }
  /** 압축 없이 묶기 [{ name, text }] → 파일 바이트 */
  function pack(files) {
    const te = new TextEncoder(), parts = [], dir = []; let off = 0;
    for (const f of files) {
      const n = te.encode(f.name), d = te.encode(f.text), crc = crc32(d);
      const h = new DataView(new ArrayBuffer(30)), k = new DataView(new ArrayBuffer(46));
      h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(12, 0x21, true);   // 날짜 1980-01-01
      h.setUint32(14, crc, true); h.setUint32(18, d.length, true); h.setUint32(22, d.length, true); h.setUint16(26, n.length, true);
      k.setUint32(0, 0x02014b50, true); k.setUint16(4, 20, true); k.setUint16(6, 20, true); k.setUint16(14, 0x21, true);
      k.setUint32(16, crc, true); k.setUint32(20, d.length, true); k.setUint32(24, d.length, true); k.setUint16(28, n.length, true); k.setUint32(42, off, true);
      parts.push(new Uint8Array(h.buffer), n, d); dir.push(new Uint8Array(k.buffer), n);
      off += 30 + n.length + d.length;
    }
    const size = dir.reduce((s, x) => s + x.length, 0), e = new DataView(new ArrayBuffer(22));
    e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, off, true);
    const all = [...parts, ...dir, new Uint8Array(e.buffer)], out = new Uint8Array(off + size + 22);
    let p = 0; for (const x of all) { out.set(x, p); p += x.length; }
    return out;
  }
  const xesc = v => String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '').slice(0, 32000)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const colName = i => { let s = ''; for (i++; i; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + (i - 1) % 26) + s; return s; };
  /** [[제목…], [칸…]] → .xlsx 바이트. 첫 줄은 굵게 · 고정 */
  function write(list, sheetName) {
    const str = v => (Array.isArray(v) ? v.join(', ') : v == null || typeof v === 'object' ? '' : String(v));
    const data = list.map(r => r.map(str)), X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n', M = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', PR = 'http://schemas.openxmlformats.org/package/2006';
    const wide = s => [...s].reduce((n, ch) => n + (ch.charCodeAt(0) > 255 ? 2 : 1), 0);
    const cols = (data[0] || []).map((_, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.min(40, Math.max(8, ...data.slice(0, 200).map(r => wide(r[i] || '') + 2)))}" customWidth="1"/>`).join('');
    const body = data.map((r, y) => `<row r="${y + 1}">${r.map((v, x) => (v === '' ? '' : `<c r="${colName(x)}${y + 1}" s="${y ? 1 : 2}" t="inlineStr"><is><t xml:space="preserve">${xesc(v)}</t></is></c>`)).join('')}</row>`).join('');
    const font = b => `<font>${b ? '<b/>' : ''}<sz val="11"/><name val="맑은 고딕"/></font>`;
    return pack([
      { name: '[Content_Types].xml', text: `${X}<Types xmlns="${PR}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>` },
      { name: '_rels/.rels', text: `${X}<Relationships xmlns="${PR}/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
      { name: 'xl/workbook.xml', text: `${X}<workbook xmlns="${M}" xmlns:r="${R}"><sheets><sheet name="${xesc(String(sheetName || '고객').replace(/[\\/?*[\]:]/g, ' ').slice(0, 31))}" sheetId="1" r:id="rId1"/></sheets></workbook>` },
      { name: 'xl/_rels/workbook.xml.rels', text: `${X}<Relationships xmlns="${PR}/relationships"><Relationship Id="rId1" Type="${R}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${R}/styles" Target="styles.xml"/></Relationships>` },
      // 칸 모양: 1 = 글자(엑셀에서 고쳐 써도 앞 0 이 안 지워짐), 2 = 굵은 제목
      { name: 'xl/styles.xml', text: `${X}<styleSheet xmlns="${M}"><fonts count="2">${font(0)}${font(1)}</fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="3"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="49" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>` },
      { name: 'xl/worksheets/sheet1.xml', text: `${X}<worksheet xmlns="${M}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${cols ? `<cols>${cols}</cols>` : ''}<sheetData>${body}</sheetData></worksheet>` },
    ]);
  }

  const api = { rows, toText, isXlsx, serial, write };
  root.XlsxRead = api;
  if (typeof module !== 'undefined') module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
