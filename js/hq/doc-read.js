/* =========================================
   세일즈플래너 — 파일 속 글자 읽기 (2026-12-16)
   엑셀(.xlsx) · 한글(.hwpx · .hwp) · PDF · 워드(.docx) · 파워포인트(.pptx) · .csv · .txt
   모두 이 컴퓨터 브라우저 안에서 읽어요 (파일을 밖으로 보내지 않음)
   필요한 것: JSZip (js/vendor/jszip.min.js) · PDF는 pdf.js 를 쓸 때만 불러옴
   ========================================= */
const DocRead = {
  MAX: 30000,
  EXT: ['xlsx', 'xlsm', 'xls', 'csv', 'hwp', 'hwpx', 'pdf', 'docx', 'doc', 'pptx', 'txt'],
  ext(name) { const m = String(name || '').toLowerCase().match(/\.([a-z0-9]+)$/); return m ? m[1] : ''; },
  supported(name) { return this.EXT.includes(this.ext(name)); },
  /** 글자를 못 읽는 형식 (이름 · 날짜로만 찾아요) */
  nameOnly(name) { return ['xls', 'doc'].includes(this.ext(name)); },

  /** opt.rows: PDF를 보이는 줄대로 (표의 품목 이름과 금액이 한 줄에) — 영업사원 앱의 요점 뽑기 */
  async text(blob, name, opt) {
    const ext = this.ext(name);
    try {
      let t = '';
      if (['xlsx', 'xlsm'].includes(ext)) t = await this.xlsx(blob);
      else if (ext === 'hwpx') t = await this.zipXml(blob, /^Contents\/section\d+\.xml$/, /<\/hp:p>/g, /<hp:t(?:\s[^>]*)?>([\s\S]*?)<\/hp:t>/g);
      else if (ext === 'docx') t = await this.zipXml(blob, /^word\/document\.xml$/, /<\/w:p>/g, /<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g);
      else if (ext === 'pptx') t = await this.zipXml(blob, /^ppt\/slides\/slide\d+\.xml$/, /<\/a:p>/g, /<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/g);
      else if (ext === 'hwp') t = await this.hwp(blob);
      else if (ext === 'pdf') t = await this.pdf(blob, opt && opt.rows);
      else if (['csv', 'txt'].includes(ext)) t = this.decode(new Uint8Array(await blob.arrayBuffer()));
      return t.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').slice(0, this.MAX);
    } catch (e) { console.warn('읽기 실패', name, e); return ''; }
  },

  decode(u8) {
    try { return new TextDecoder('utf-8', { fatal: true }).decode(u8); }
    catch { try { return new TextDecoder('euc-kr').decode(u8); } catch { return ''; } }
  },
  unxml(s) { return String(s).replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)).replace(/&amp;/g, '&'); },
  zipLib() { if (typeof JSZip !== 'undefined') return JSZip; if (typeof require !== 'undefined') return require('../vendor/jszip.min.js'); throw new Error('JSZip 없음'); },

  async zipXml(blob, fileRe, paraRe, textRe) {
    const zip = await this.zipLib().loadAsync(await blob.arrayBuffer());
    const names = Object.keys(zip.files).filter(n => fileRe.test(n)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const out = [];
    for (const n of names) {
      const xml = await zip.file(n).async('string');
      for (const para of xml.split(paraRe)) { const line = [...para.matchAll(textRe)].map(m => this.unxml(m[1])).join(''); if (line.trim()) out.push(line); }
    }
    return out.join('\n');
  },

  /** 엑셀: 시트마다 줄 = 행, 칸 사이 탭 */
  async xlsx(blob) {
    const zip = await this.zipLib().loadAsync(await blob.arrayBuffer());
    const ss = zip.file('xl/sharedStrings.xml') ? await zip.file('xl/sharedStrings.xml').async('string') : '';
    const shared = [...ss.matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => [...m[1].matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(x => this.unxml(x[1])).join(''));
    const sheets = Object.keys(zip.files).filter(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    const out = [];
    for (const n of sheets) {
      const xml = await zip.file(n).async('string');
      for (const row of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
        const cells = [...row[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map(c => {
          const attr = c[1], body = c[2] || '', type = (attr.match(/\bt="(\w+)"/) || [])[1];
          if (type === 'inlineStr') return [...body.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(x => this.unxml(x[1])).join('');
          const v = (body.match(/<v>([\s\S]*?)<\/v>/) || [])[1]; if (v == null) return '';
          if (type === 's') return shared[Number(v)] || '';
          if (!type || type === 'n') { const num = Number(v); return Number.isFinite(num) && Math.abs(num) >= 1000 && Number.isInteger(num) ? num.toLocaleString('en-US') : v; }   // 금액은 1,234 꼴로 (검색 · 금액 찾기에 맞춤)
          return this.unxml(v);
        }).filter(x => x !== '');
        if (cells.length) out.push(cells.join('\t'));
      }
    }
    return out.join('\n');
  },

  // ───────── PDF (pdf.js) ─────────
  base() { const s = document.querySelector('script[src*="doc-read.js"]'); return s ? new URL('../vendor/pdfjs/', s.src).href : './js/vendor/pdfjs/'; },
  async pdfLib() {
    if (!this._pdf) { this._pdf = import(this.base() + 'pdf.min.mjs').then(m => { m.GlobalWorkerOptions.workerSrc = this.base() + 'pdf.worker.min.mjs'; return m; }); }
    return this._pdf;
  },
  /** 글자 조각들을 위 → 아래, 왼쪽 → 오른쪽으로 모아 줄로 */
  pdfRows(items) {
    const it = items.filter(x => x.str && x.str.trim() && x.transform).map(x => ({ s: x.str, x: x.transform[4], y: x.transform[5], w: x.width || 0, h: Math.abs(x.transform[3]) || x.height || 10 })).sort((a, b) => b.y - a.y || a.x - b.x), rows = [];
    for (const x of it) { const r = rows[rows.length - 1]; if (r && Math.abs(r.y - x.y) <= Math.max(2, Math.min(r.h, x.h) * 0.45)) r.l.push(x); else rows.push({ y: x.y, h: x.h, l: [x] }); }
    return rows.map(r => { let s = '', end = null; for (const x of r.l.sort((a, b) => a.x - b.x)) { s += (end != null && x.x - end > x.h * 0.1 && !/\s$/.test(s) && !/^\s/.test(x.s) ? ' ' : '') + x.s; end = x.x + x.w; } return s.trim(); });
  },
  async pdf(blob, rows) {
    const lib = await this.pdfLib();
    const doc = await lib.getDocument({ data: new Uint8Array(await blob.arrayBuffer()), cMapUrl: this.base() + 'cmaps/', cMapPacked: true, isEvalSupported: false }).promise;
    const out = [];
    for (let i = 1; i <= Math.min(doc.numPages, 30); i++) {
      const tc = await (await doc.getPage(i)).getTextContent();
      if (rows) { out.push(...this.pdfRows(tc.items)); continue; }
      let line = '', lastY = null;
      for (const it of tc.items) {
        const y = it.transform ? Math.round(it.transform[5]) : null;
        if (lastY != null && y != null && Math.abs(y - lastY) > 3) { out.push(line); line = ''; }
        line += (line && !line.endsWith(' ') && it.str && !it.str.startsWith(' ') ? ' ' : '') + it.str; lastY = y;
        if (it.hasEOL) { out.push(line); line = ''; lastY = null; }
      }
      if (line) out.push(line);
    }
    doc.destroy && doc.destroy();
    return out.join('\n');
  },

  // ───────── 한글 .hwp (복합 문서 · 본문은 압축된 레코드) ─────────
  async hwp(blob) {
    const cfb = this.cfb(new Uint8Array(await blob.arrayBuffer()));
    const hdr = cfb.read('FileHeader'), flags = hdr ? new DataView(hdr.buffer, hdr.byteOffset).getUint32(36, true) : 1;
    const compressed = !!(flags & 1), locked = !!(flags & 2) || !!(flags & 4);
    let body = '';
    if (!locked) {
      for (let i = 0; i < 200; i++) {
        let sec = cfb.read('Section' + i, 'BodyText'); if (!sec) break;
        if (compressed) sec = await this.inflate(sec);
        body += this.hwpRecords(sec) + '\n';
      }
    }
    if (body.trim()) return body;
    const prv = cfb.read('PrvText');   // 배포용 · 암호 문서: 미리보기 글자(앞부분)만
    return prv ? new TextDecoder('utf-16le').decode(prv).replace(/<|>/g, ' ') : '';
  },
  async inflate(u8) {
    const ds = new DecompressionStream('deflate-raw'), w = ds.writable.getWriter();
    w.write(u8); w.close();
    return new Uint8Array(await new Response(ds.readable).arrayBuffer());
  },
  hwpRecords(u8) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), out = [];
    const CHAR = new Set([0, 10, 13, 24, 25, 26, 27, 28, 29, 30, 31]);
    let p = 0;
    while (p + 4 <= u8.length) {
      const h = dv.getUint32(p, true); p += 4;
      const tag = h & 0x3FF; let size = h >>> 20;
      if (size === 0xFFF) { size = dv.getUint32(p, true); p += 4; }
      if (tag === 67) {   // 문단 글자
        let s = '';
        for (let i = 0; i + 1 < size; i += 2) {
          const c = dv.getUint16(p + i, true);
          if (c >= 32) s += String.fromCharCode(c);
          else if (c === 10 || c === 13) s += '\n';
          else if (c === 9) { s += '\t'; i += 14; }
          else if (!CHAR.has(c)) i += 14;   // 조판 부호(8글자 자리)는 건너뜀
        }
        out.push(s);
      }
      p += size;
    }
    return out.join('\n');
  },
  /** 복합 문서(CFB) 읽기 — 이름으로 스트림 꺼내기 */
  cfb(u8) {
    const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    if (dv.getUint32(0, true) !== 0xE011CFD0) throw new Error('한글(.hwp) 파일이 아니에요');
    const ss = 1 << dv.getUint16(30, true), mss = 1 << dv.getUint16(32, true);
    const nFat = dv.getUint32(44, true), dir0 = dv.getUint32(48, true), cutoff = dv.getUint32(56, true);
    const mfat0 = dv.getUint32(60, true), dif0 = dv.getUint32(68, true);
    const off = s => (s + 1) * ss;
    const difat = []; for (let i = 0; i < 109; i++) difat.push(dv.getUint32(76 + i * 4, true));
    for (let s = dif0, g = 0; s < 0xFFFFFFFA && g < 10000; g++) { for (let i = 0; i < ss / 4 - 1; i++) difat.push(dv.getUint32(off(s) + i * 4, true)); s = dv.getUint32(off(s) + ss - 4, true); }
    const fat = []; difat.slice(0, nFat).forEach(s => { for (let i = 0; i < ss / 4; i++) fat.push(dv.getUint32(off(s) + i * 4, true)); });
    const chain = (s, tbl) => { const c = []; for (let g = 0; s < 0xFFFFFFFA && g < 1e6; g++) { c.push(s); s = tbl[s]; } return c; };
    const big = (s, size) => { const out = new Uint8Array(size); let w = 0; for (const x of chain(s, fat)) { const n = Math.min(ss, size - w); if (n <= 0) break; out.set(u8.subarray(off(x), off(x) + n), w); w += n; } return out; };
    const dirBytes = (() => { const c = chain(dir0, fat), out = new Uint8Array(c.length * ss); c.forEach((x, i) => out.set(u8.subarray(off(x), off(x) + ss), i * ss)); return out; })();
    const ddv = new DataView(dirBytes.buffer), ents = [];
    for (let i = 0; i * 128 < dirBytes.length; i++) {
      const b = i * 128, nl = ddv.getUint16(b + 64, true), type = dirBytes[b + 66];
      if (!type) { ents.push(null); continue; }
      const name = new TextDecoder('utf-16le').decode(dirBytes.subarray(b, b + Math.max(0, nl - 2)));
      ents.push({ name, type, left: ddv.getUint32(b + 68, true), right: ddv.getUint32(b + 72, true), child: ddv.getUint32(b + 76, true), start: ddv.getUint32(b + 116, true), size: ddv.getUint32(b + 120, true) });
    }
    const root = ents[0], mini = root ? big(root.start, root.size) : new Uint8Array(0);
    const mfat = []; if (mfat0 < 0xFFFFFFFA) chain(mfat0, fat).forEach(s => { for (let i = 0; i < ss / 4; i++) mfat.push(dv.getUint32(off(s) + i * 4, true)); });
    const small = (s, size) => { const out = new Uint8Array(size); let w = 0; for (const x of chain(s, mfat)) { const n = Math.min(mss, size - w); if (n <= 0) break; out.set(mini.subarray(x * mss, x * mss + n), w); w += n; } return out; };
    const kids = idx => { const out = [], walk = i => { if (i >= ents.length || !ents[i] || i > 0xFFFFFFF0) return; walk(ents[i].left); out.push(ents[i]); walk(ents[i].right); }; const e = ents[idx]; if (e && e.child < 0xFFFFFFF0) walk(e.child); return out; };
    return {
      read(name, storage) {
        let list = kids(0);
        if (storage) { const st = list.find(e => e.name === storage && e.type === 1); if (!st) return null; list = kids(ents.indexOf(st)); }
        const e = list.find(x => x.name === name && x.type === 2); if (!e) return null;
        return e.size < cutoff ? small(e.start, e.size) : big(e.start, e.size);
      },
    };
  },
};
if (typeof module !== 'undefined') module.exports = DocRead;
