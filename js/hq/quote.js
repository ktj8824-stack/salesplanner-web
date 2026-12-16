/* =========================================
   세일즈플래너 — 견적서 만들기 (2026-12-16)
   ① 내 엑셀 견적서를 '틀'로: 받는 곳 · 날짜 · 품목 표 · 합계 칸을 자동으로 찾아 두고, 다음부터 값만 채워 같은 모양의 새 엑셀을 만듦
      (칸에 수식이 있으면 수식은 그대로 두고, 엑셀이 열 때 다시 계산하게 함)
   ② 기본 양식: 우리 회사 정보 + 품목 → 엑셀 받기 · PDF로 인쇄
   만든 견적서는 서류함에 들어가 검색돼요
   ========================================= */
const QuoteKit = {
  // ───────── 칸 주소 ─────────
  col(ref) { const m = String(ref).match(/^([A-Z]+)(\d+)$/); if (!m) return null; let c = 0; for (const ch of m[1]) c = c * 26 + ch.charCodeAt(0) - 64; return { c, r: Number(m[2]) }; },
  name(c) { let s = ''; while (c > 0) { const m = (c - 1) % 26; s = String.fromCharCode(65 + m) + s; c = Math.floor((c - 1) / 26); } return s; },
  ref(c, r) { return this.name(c) + r; },
  xesc: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),

  /** 금액을 한글로: 2750000 → 이백칠십오만 */
  kor(n) {
    n = Math.round(Number(n) || 0); if (!n) return '영';
    const D = ['', '일', '이', '삼', '사', '오', '육', '칠', '팔', '구'], P = ['', '십', '백', '천'], G = ['', '만', '억', '조'];
    let out = '', g = 0;
    while (n > 0) {
      const part = n % 10000; n = Math.floor(n / 10000);
      if (part) { let s = ''; String(part).padStart(4, '0').split('').forEach((d, i) => { if (d !== '0') s += D[Number(d)] + P[3 - i]; }); out = s + G[g] + out; }
      g++;
    }
    return out;
  },

  // ───────── 엑셀 시트 읽기 ─────────
  async open(blob) {
    const zip = await DocRead.zipLib().loadAsync(await blob.arrayBuffer());
    const sheet = this.firstSheet(zip, await zip.file('xl/workbook.xml').async('string'), zip.file('xl/_rels/workbook.xml.rels') ? await zip.file('xl/_rels/workbook.xml.rels').async('string') : '');
    const xml = await zip.file(sheet).async('string');
    const ssx = zip.file('xl/sharedStrings.xml') ? await zip.file('xl/sharedStrings.xml').async('string') : '';
    const shared = [...ssx.matchAll(/<si>([\s\S]*?)<\/si>/g)].map(m => [...m[1].matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(x => DocRead.unxml(x[1])).join(''));
    const cells = [...xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)].map(m => {
      const ref = (m[1].match(/\br="([A-Z]+\d+)"/) || [])[1], body = m[2] || '', type = (m[1].match(/\bt="(\w+)"/) || [])[1];
      const v = (body.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
      const text = type === 's' ? (shared[Number(v)] || '') : type === 'inlineStr' ? [...body.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(x => DocRead.unxml(x[1])).join('') : (v != null ? DocRead.unxml(v) : '');
      return Object.assign({ ref, text, formula: /<f[\s>/]/.test(body) }, this.col(ref));
    }).filter(c => c.ref);
    const merges = [...xml.matchAll(/<mergeCell\s+ref="([A-Z]+\d+):([A-Z]+\d+)"/g)].map(m => ({ a: this.col(m[1]), b: this.col(m[2]) }));
    return { zip, sheet, xml, cells, merges };
  },
  firstSheet(zip, wb, rels) {
    const rid = (wb.match(/<sheet\b[^>]*r:id="([^"]+)"/) || [])[1];
    const tgt = rid && (rels.match(new RegExp(`<Relationship\\b[^>]*Id="${rid}"[^>]*Target="([^"]+)"`)) || rels.match(new RegExp(`<Relationship\\b[^>]*Target="([^"]+)"[^>]*Id="${rid}"`)) || [])[1];
    const p = tgt ? (tgt.startsWith('/') ? tgt.slice(1) : 'xl/' + tgt.replace(/^\.\//, '')) : 'xl/worksheets/sheet1.xml';
    return zip.file(p) ? p : Object.keys(zip.files).find(n => /^xl\/worksheets\/sheet\d+\.xml$/.test(n));
  },
  mergeOf(sh, c, r) { return sh.merges.find(m => c >= m.a.c && c <= m.b.c && r >= m.a.r && r <= m.b.r); },
  /** 이름표 칸의 오른쪽 '값 칸' (병합된 이름표면 병합 끝 다음 칸 · 이름표 같은 글자가 있는 칸은 건너뜀) */
  rightOf(sh, cell, LABEL) {
    const mg = this.mergeOf(sh, cell.c, cell.r); let c = (mg ? mg.b.c : cell.c) + 1;
    for (let k = 0; k < 6; k++, c++) {
      const x = sh.cells.find(y => y.r === cell.r && y.c === c);
      if (!x || !x.text.trim() || x.formula || /^[\d,.\s₩\\-]+$/.test(x.text) || /\d{4}\s*[-./년]/.test(x.text)) { const m2 = this.mergeOf(sh, c, cell.r); return this.ref(m2 ? m2.a.c : c, m2 ? m2.a.r : cell.r); }
      if (LABEL && LABEL.test(x.text)) continue;
      const m3 = this.mergeOf(sh, c, cell.r); if (m3) c = m3.b.c;
    }
    return this.ref((mg ? mg.b.c : cell.c) + 1, cell.r);
  },

  COLS: { name: /품\s*명|품\s*목|내\s*역|항\s*목|제\s*품\s*명|description|item/i, spec: /규\s*격|사\s*양|spec/i, unit: /단\s*위/, qty: /수\s*량|qty/i, price: /단\s*가|unit\s*price/i, amount: /금\s*액|공\s*급\s*가\s*액|amount/i, vat: /세\s*액|부\s*가\s*세/, note: /비\s*고|note/i },

  /** 틀 찾기: 받는 곳 · 날짜 · 품목 표 · 합계 칸 */
  detect(sh) {
    const map = { customer: null, date: null, items: null, total: null, supply: null, vat: null, ilgeum: null };
    // 품목 표 머리 줄
    const rows = [...new Set(sh.cells.map(c => c.r))].sort((a, b) => a - b);
    for (const r of rows) {
      const rc = sh.cells.filter(c => c.r === r), cols = {};
      for (const [k, re] of Object.entries(this.COLS)) { const hit = rc.find(c => re.test(c.text) && c.text.length <= 12 && !Object.values(cols).includes(c.c)); if (hit) cols[k] = hit.c; }
      if (cols.name && (cols.qty || cols.price || cols.amount)) {
        let end = r + 1;
        for (let rr = r + 1; rr <= r + 40; rr++) { if (sh.cells.some(c => c.r === rr && /합\s*계|소\s*계|총\s*계|총\s*액|부\s*가\s*세\s*합|공급가액\s*합|이\s*하\s*여\s*백/.test(c.text))) break; end = rr; }
        map.items = { header: r, from: r + 1, to: Math.max(r + 1, end), cols };
        break;
      }
    }
    const before = c => !map.items || c.r < map.items.header, after = c => map.items && c.r > map.items.to;
    const find = (re, where) => sh.cells.find(c => re.test(c.text) && c.text.length <= 30 && (!where || where(c)));
    const g = find(/귀\s*하|귀\s*중/, before);
    if (g) map.customer = { ref: g.ref, mode: /^\s*(귀\s*하|귀\s*중)\s*$/.test(g.text) ? 'left' : 'suffix', word: (g.text.match(/귀\s*하|귀\s*중/) || ['귀하'])[0].replace(/\s+/g, '') };
    if (map.customer && map.customer.mode === 'left' && (/^\s{2,}/.test(g.text) || this.col(g.ref).c === 1)) map.customer = { ref: g.ref, mode: 'suffix', word: map.customer.word };   // '      귀하' 처럼 앞을 비워 둔 칸
    if (map.customer && map.customer.mode === 'left') { const c0 = this.col(g.ref), mg = this.mergeOf(sh, c0.c - 1, c0.r); map.customer = { ref: mg ? this.ref(mg.a.c, mg.a.r) : this.ref(Math.max(1, c0.c - 1), c0.r), mode: 'value' }; }
    if (!map.customer) { const L = /수\s*신|거\s*래\s*처|고\s*객\s*명|업\s*체\s*명|받\s*는\s*(분|곳)|공급받는자\s*상호|상\s*호/; const l = find(L, before); if (l) map.customer = { ref: this.rightOf(sh, l, L), mode: 'value' }; }
    const DL = /견\s*적\s*일|작\s*성\s*일|발\s*행\s*일|일\s*자|날\s*짜|date/i, dl = find(DL, before);
    if (dl) map.date = /[:：]|\d{4}/.test(dl.text) && dl.text.replace(DL, '').replace(/[:：\s]/g, '').length > 0 ? { ref: dl.ref, mode: 'inline', label: (dl.text.match(new RegExp('^[\\s\\S]*?(?:' + DL.source + ')[^:：]*[:：]?', 'i')) || [dl.text])[0] } : { ref: this.rightOf(sh, dl, DL), mode: 'value' };
    const il = find(/일\s*금/); if (il) map.ilgeum = { ref: il.ref };
    const TS = /합\s*계\s*금\s*액|총\s*금\s*액|견\s*적\s*금\s*액|총\s*합\s*계|총\s*액/, TW = /합\s*계/, out = c => !map.items || c.r < map.items.header || c.r > map.items.to;
    const tl = find(TS, out) || find(TW, after) || find(TW, before); if (tl) map.total = { ref: this.rightOf(sh, tl, TS.test(tl.text) ? TS : TW) };
    const sl = find(/공\s*급\s*가\s*액/, after); if (sl) map.supply = { ref: this.rightOf(sh, sl) };
    const vl = find(/^\s*(세\s*액|부\s*가\s*세)/, after); if (vl) map.vat = { ref: this.rightOf(sh, vl) };
    if (map.ilgeum && map.total && map.ilgeum.ref === map.total.ref) map.total = null;
    return map;
  },

  // ───────── 칸 쓰기 ─────────
  setCell(xml, ref, val) {
    const isNum = typeof val === 'number' && Number.isFinite(val);
    const re = new RegExp(`<c\\b(?=[^>]*\\br="${ref}")([^>]*?)(?:/>|>([\\s\\S]*?)</c>)`);
    const m = xml.match(re);
    if (m && /<f[\s>/]/.test(m[2] || '')) return xml;   // 수식 칸은 그대로
    const s = m ? ((m[1].match(/\bs="(\d+)"/) || [])[0] || '') : '';
    const cell = val === '' || val == null ? `<c r="${ref}"${s ? ' ' + s : ''}/>`
      : isNum ? `<c r="${ref}"${s ? ' ' + s : ''}><v>${val}</v></c>` : `<c r="${ref}"${s ? ' ' + s : ''} t="inlineStr"><is><t xml:space="preserve">${this.xesc(val)}</t></is></c>`;
    if (m) return xml.replace(re, cell);
    const { c, r } = this.col(ref), rowRe = new RegExp(`<row\\b(?=[^>]*\\br="${r}")[^>]*?(?:/>|>([\\s\\S]*?)</row>)`), rm = xml.match(rowRe);
    if (rm) {
      if (rm[0].endsWith('/>')) return xml.replace(rowRe, rm[0].replace(/\/>$/, `>${cell}</row>`));
      const inner = rm[1], cs = [...inner.matchAll(/<c\b[^>]*\br="([A-Z]+)\d+"[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g)];
      const next = cs.find(x => this.col(x[1] + r).c > c);
      const ni = next ? inner.slice(0, next.index) + cell + inner.slice(next.index) : inner + cell;
      return xml.replace(rowRe, rm[0].replace(inner, ni));
    }
    const rows = [...xml.matchAll(/<row\b[^>]*\br="(\d+)"/g)], after = rows.find(x => Number(x[1]) > r);
    const nr = `<row r="${r}">${cell}</row>`;
    if (after) return xml.slice(0, after.index) + nr + xml.slice(after.index);
    return xml.replace(/<sheetData\s*\/>/, `<sheetData>${nr}</sheetData>`).replace('</sheetData>', nr + '</sheetData>');
  },

  totals(items, vatOn) {
    const rows = items.filter(i => i.name || i.qty || i.price).map(i => { const qty = Number(i.qty) || 0, price = Number(i.price) || 0, amount = Math.round(qty * price); return Object.assign({}, i, { qty, price, amount, vat: vatOn ? Math.round(amount * 0.1) : 0 }); });
    const supply = rows.reduce((a, x) => a + x.amount, 0), vat = rows.reduce((a, x) => a + x.vat, 0);
    return { rows, supply, vat, total: supply + vat };
  },

  /** 틀에 값 채워 새 엑셀 (Blob) */
  async fill(blob, map, v) {
    const sh = await this.open(blob), T = this.totals(v.items, v.vat);
    let xml = sh.xml;
    const put = (ref, val) => { if (ref) xml = this.setCell(xml, ref, val); };
    if (map.customer) put(map.customer.ref, map.customer.mode === 'suffix' ? `${v.customer} ${map.customer.word}` : v.customer);
    if (map.date) put(map.date.ref, map.date.mode === 'inline' ? `${map.date.label} ${v.dateText}` : v.dateText);
    if (map.items) {
      const { from, to, cols } = map.items;
      for (let r = from, i = 0; r <= to; r++, i++) {
        const it = T.rows[i];
        for (const k of ['name', 'spec', 'unit', 'qty', 'price', 'amount', 'vat', 'note']) if (cols[k]) put(this.ref(cols[k], r), it && it[k] != null ? it[k] : '');
      }
    }
    if (map.supply) put(map.supply.ref, T.supply);
    if (map.vat) put(map.vat.ref, T.vat);
    if (map.total) put(map.total.ref, T.total);
    if (map.ilgeum) put(map.ilgeum.ref, `일금 ${this.kor(T.total)}원정 (₩${T.total.toLocaleString('en-US')})`);
    sh.zip.file(sh.sheet, xml);
    let wb = await sh.zip.file('xl/workbook.xml').async('string');
    if (/<calcPr\b/.test(wb)) wb = wb.replace(/<calcPr\b([^>]*?)(\/?)>/, (m, a, sl) => `<calcPr${a.replace(/\sfullCalcOnLoad="[^"]*"/, '')} fullCalcOnLoad="1"${sl}>`);
    else { const nx = wb.search(/<(oleSize|customWorkbookViews|pivotCaches|smartTagPr|smartTagTypes|webPublishing|fileRecoveryPr|webPublishObjects|extLst)\b/); wb = nx > 0 ? wb.slice(0, nx) + '<calcPr fullCalcOnLoad="1"/>' + wb.slice(nx) : wb.replace('</workbook>', '<calcPr fullCalcOnLoad="1"/></workbook>'); }
    sh.zip.file('xl/workbook.xml', wb);
    if (sh.zip.file('xl/calcChain.xml')) { sh.zip.remove('xl/calcChain.xml'); const ct = await sh.zip.file('[Content_Types].xml').async('string'); sh.zip.file('[Content_Types].xml', ct.replace(/<Override[^>]*calcChain[^>]*\/>/, '')); const wr = await sh.zip.file('xl/_rels/workbook.xml.rels').async('string'); sh.zip.file('xl/_rels/workbook.xml.rels', wr.replace(/<Relationship[^>]*calcChain[^>]*\/>/, '')); }
    return sh.zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', compression: 'DEFLATE' });
  },

  /** 기본 양식 엑셀 (틀 없이) */
  async basic(me, v) {
    const T = this.totals(v.items, v.vat), Z = DocRead.zipLib(), zip = new Z();
    const rows = []; let r = 0;
    const row = (cells, ht) => { r++; rows.push(`<row r="${r}"${ht ? ` ht="${ht}" customHeight="1"` : ''}>${cells.map(([c, val, s]) => val === '' || val == null ? `<c r="${c}${r}" s="${s || 0}"/>` : typeof val === 'number' ? `<c r="${c}${r}" s="${s || 3}"><v>${val}</v></c>` : `<c r="${c}${r}" s="${s || 0}" t="inlineStr"><is><t xml:space="preserve">${this.xesc(val)}</t></is></c>`).join('')}</row>`); return r; };
    row([['A', '견 적 서', 1]], 36); row([]);
    row([['A', `${v.customer} 귀하`, 4], ['E', '상호', 2], ['F', me.name || '', 2]]);
    row([['A', `견적일: ${v.dateText}`], ['E', '대표', 2], ['F', me.ceo || '', 2]]);
    row([['A', '아래와 같이 견적합니다.'], ['E', '사업자번호', 2], ['F', me.biz || '', 2]]);
    row([['E', '주소', 2], ['F', me.addr || '', 2]]);
    row([['E', '연락처', 2], ['F', me.tel || '', 2]]);
    row([]); row([['A', `합계금액  일금 ${this.kor(T.total)}원정`, 4], ['F', T.total, 5]]); row([]);
    row(['품명', '규격', '수량', '단가', '금액', '비고'].map((h, i) => ['ABCDEF'[i], h, 6]));
    T.rows.forEach(it => row([['A', it.name, 2], ['B', it.spec || '', 2], ['C', it.qty, 3], ['D', it.price, 3], ['E', it.amount, 3], ['F', it.note || '', 2]]));
    row([['D', '공급가액', 6], ['E', T.supply, 3]]); if (v.vat) row([['D', '세액', 6], ['E', T.vat, 3]]); row([['D', '합계', 6], ['E', T.total, 5]]);
    if (v.memo) { row([]); row([['A', v.memo]]); }
    zip.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>');
    zip.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
    zip.file('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="견적서" sheetId="1" r:id="rId1"/></sheets></workbook>');
    zip.file('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
    zip.file('xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="3"><font><sz val="11"/><name val="맑은 고딕"/></font><font><b/><sz val="20"/><name val="맑은 고딕"/></font><font><b/><sz val="11"/><name val="맑은 고딕"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF1EEE6"/></patternFill></fill></fills><borders count="2"><border/><border><left style="thin"><color rgb="FFBBBBBB"/></left><right style="thin"><color rgb="FFBBBBBB"/></right><top style="thin"><color rgb="FFBBBBBB"/></top><bottom style="thin"><color rgb="FFBBBBBB"/></bottom></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="7"><xf/><xf fontId="1" applyFont="1"/><xf borderId="1" applyBorder="1"/><xf numFmtId="3" borderId="1" applyNumberFormat="1" applyBorder="1"/><xf fontId="2" applyFont="1"/><xf numFmtId="3" fontId="2" borderId="1" applyNumberFormat="1" applyFont="1" applyBorder="1"/><xf fontId="2" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>');
    zip.file('xl/worksheets/sheet1.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols><col min="1" max="1" width="30" customWidth="1"/><col min="2" max="2" width="14" customWidth="1"/><col min="3" max="3" width="8" customWidth="1"/><col min="4" max="5" width="14" customWidth="1"/><col min="6" max="6" width="26" customWidth="1"/></cols><sheetData>${rows.join('')}</sheetData></worksheet>`);
    return zip.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', compression: 'DEFLATE' });
  },

  /** 기본 양식 인쇄용 화면 (PDF로 저장) */
  html(me, v) {
    const T = this.totals(v.items, v.vat), e = U.esc, w = n => Number(n || 0).toLocaleString('ko-KR');
    return `<!DOCTYPE html><html lang="ko"><head><meta charset="utf-8"><title>견적서_${e(v.customer)}_${e(v.dateText)}</title><style>
      @page{size:A4;margin:16mm} body{font-family:'Malgun Gothic','Apple SD Gothic Neo','Noto Sans KR',sans-serif;color:#111;font-size:12px}
      h1{text-align:center;letter-spacing:18px;font-size:30px;margin:0 0 18px} .top{display:flex;justify-content:space-between;gap:16px}
      .to{font-size:17px;font-weight:700;border-bottom:2px solid #111;padding-bottom:4px;margin:6px 0} table{border-collapse:collapse;width:100%}
      .me td{border:1px solid #999;padding:5px 8px} .me td:first-child{background:#f1eee6;width:70px;font-weight:700}
      .sum{margin:16px 0;padding:10px 12px;border:2px solid #111;font-size:15px;font-weight:700;display:flex;justify-content:space-between}
      .it th{background:#f1eee6;border:1px solid #999;padding:7px} .it td{border:1px solid #bbb;padding:7px} .n{text-align:right} .tot td{font-weight:700}
      .memo{margin-top:14px;white-space:pre-wrap}</style></head><body>
      <h1>견 적 서</h1>
      <div class="top"><div><div class="to">${e(v.customer)} 귀하</div><div>견적일: ${e(v.dateText)}</div><div style="margin-top:8px">아래와 같이 견적합니다.</div></div>
      <table class="me" style="width:52%"><tr><td>상호</td><td>${e(me.name || '')}</td></tr><tr><td>대표</td><td>${e(me.ceo || '')}</td></tr><tr><td>사업자번호</td><td>${e(me.biz || '')}</td></tr><tr><td>주소</td><td>${e(me.addr || '')}</td></tr><tr><td>연락처</td><td>${e(me.tel || '')}</td></tr></table></div>
      <div class="sum"><span>합계금액 &nbsp;일금 ${this.kor(T.total)}원정</span><span>₩${w(T.total)}${v.vat ? ' (부가세 포함)' : ''}</span></div>
      <table class="it"><tr><th>품명</th><th>규격</th><th>수량</th><th>단가</th><th>금액</th><th>비고</th></tr>
      ${T.rows.map(i => `<tr><td>${e(i.name)}</td><td>${e(i.spec || '')}</td><td class="n">${w(i.qty)}</td><td class="n">${w(i.price)}</td><td class="n">${w(i.amount)}</td><td>${e(i.note || '')}</td></tr>`).join('')}
      <tr class="tot"><td colspan="4" class="n">공급가액</td><td class="n">${w(T.supply)}</td><td></td></tr>${v.vat ? `<tr class="tot"><td colspan="4" class="n">세액</td><td class="n">${w(T.vat)}</td><td></td></tr>` : ''}
      <tr class="tot"><td colspan="4" class="n">합계</td><td class="n">${w(T.total)}</td><td></td></tr></table>
      ${v.memo ? `<div class="memo">${e(v.memo)}</div>` : ''}</body></html>`;
  },
};

const QuoteUI = {
  ME: 'sp_quote_me', tplId: 'basic', tpls: [], cur: null,
  v: null,
  me() { try { return JSON.parse(localStorage.getItem(this.ME) || '{}'); } catch { return {}; } },
  blank() { return { customer: '', date: U.today(), items: [{ name: '', spec: '', qty: 1, price: '', note: '' }, { name: '', spec: '', qty: '', price: '', note: '' }, { name: '', spec: '', qty: '', price: '', note: '' }], vat: true, memo: '견적 유효기간: 견적일로부터 30일' }; },
  async loadTpls() { if (this._l) return; this._l = true; try { this.tpls = (await DocsDB.get('meta', 'quoteTpls')) || []; } catch { this.tpls = []; } if (Hq.view === 'quote') Hq.render(); },

  view() {
    this.bind(); this.loadTpls(); Docs.init();
    const v = this.v = this.v || this.blank(), e = U.esc, me = this.me(), T = QuoteKit.totals(v.items, v.vat);
    const tpl = this.tpls.find(t => t.id === this.tplId);
    const custs = (HqStore.data.customers || []).slice(0, 500);
    return `
      <div class="hq-head"><div><div class="hq-muted">내 엑셀 견적서를 틀로 쓰거나, 기본 양식으로 바로 만들어요 · 만든 견적서는 서류함에서 검색돼요</div><h1>견적서 만들기</h1></div>
        <div class="hq-btns"><label class="hq-btn dc-up">내 엑셀 양식 가져오기<input type="file" hidden accept=".xlsx,.xlsm" data-qtfile></label></div></div>
      <div class="hq-cols">
        <section class="hq-card hq-wide"><form id="qt-form" class="qt-form">
          <div class="qt-two"><label>양식<select name="tpl">${[['basic', '기본 양식 (엑셀 · PDF)']].concat(this.tpls.map(t => [t.id, '내 양식 · ' + t.name])).map(([id, n]) => `<option value="${e(id)}" ${id === this.tplId ? 'selected' : ''}>${e(n)}</option>`).join('')}</select></label>
            <label>견적일<input type="date" name="date" value="${e(v.date)}"></label></div>
          <label>받는 곳 (고객 · 거래처)<input name="customer" list="qt-cust" value="${e(v.customer)}" placeholder="고객 이름이나 회사 이름" required></label>
          <datalist id="qt-cust">${[...new Set(custs.map(c => c.org || c.name))].map(n => `<option value="${e(n)}">`).join('')}</datalist>
          <div class="qt-items"><div class="qt-ih"><span>품명</span><span>규격</span><span>수량</span><span>단가</span><span>금액</span></div>
            ${v.items.map((it, i) => `<div class="qt-it" data-i="${i}"><input name="name" value="${e(it.name)}" aria-label="품명"><input name="spec" value="${e(it.spec || '')}" aria-label="규격"><input name="qty" inputmode="decimal" value="${e(it.qty)}" aria-label="수량"><input name="price" inputmode="numeric" value="${e(it.price)}" aria-label="단가"><b>${((Number(it.qty) || 0) * (Number(it.price) || 0)).toLocaleString('ko-KR')}</b></div>`).join('')}
          </div>
          <button type="button" class="hq-btn" data-qt="addrow">+ 품목 한 줄</button>
          <label class="qt-chk"><input type="checkbox" name="vat" ${v.vat ? 'checked' : ''}> 부가세 10% 따로 계산</label>
          ${tpl && !(tpl.map.vat || (tpl.map.items && tpl.map.items.cols.vat)) ? '<p class="hq-muted">이 양식에는 세액 칸이 없어서, 엑셀 합계는 양식의 수식대로 나와요.</p>' : ''}
          <label>메모 (유효기간 · 조건)<input name="memo" value="${e(v.memo || '')}"></label>
          <div class="qt-sum"><span>공급가액 <b>${T.supply.toLocaleString('ko-KR')}</b></span><span>세액 <b>${T.vat.toLocaleString('ko-KR')}</b></span><span>합계 <b class="big">${T.total.toLocaleString('ko-KR')}원</b></span></div>
          <div class="hq-btns"><button type="button" class="hq-btn hq-dark" data-qt="xlsx">엑셀로 받기</button>${tpl ? '' : '<button type="button" class="hq-btn" data-qt="print">PDF로 인쇄</button>'}</div>
          <p class="hq-muted">받은 견적서는 서류함에 자동으로 들어가요${Docs.folders.length ? ' · 연결된 폴더의 「세일즈플래너 견적서」 폴더에도 저장돼요' : ''}.</p>
        </form></section>
        <section class="hq-card dc-side">${tpl ? this.tplCard(tpl) : this.meCard(me)}</section>
      </div>`;
  },

  meCard(me) {
    const e = U.esc;
    return `<h2>우리 회사 정보 <span class="hq-muted">기본 양식에 들어가요</span></h2><form id="qt-me" class="qt-form">
      ${[['name', '상호'], ['ceo', '대표'], ['biz', '사업자번호'], ['addr', '주소'], ['tel', '연락처']].map(([k, l]) => `<label>${l}<input name="${k}" value="${e(me[k] || '')}"></label>`).join('')}
      </form><p class="hq-muted">이 컴퓨터에 저장돼요.</p>
      <h3 class="dc-h3">내 엑셀 양식 쓰기</h3><p class="hq-muted dc-note">평소 쓰던 견적서 엑셀을 <b>내 엑셀 양식 가져오기</b>로 넣거나, 서류함에서 <b>이 양식으로 견적서</b>를 누르세요. 받는 곳 · 날짜 · 품목 표 · 합계 칸을 자동으로 찾아 두고, 다음부터는 값만 넣으면 같은 모양으로 나와요.</p>`;
  },
  tplCard(t) {
    const e = U.esc, m = t.map, it = m.items, L = { name: '품명', spec: '규격', unit: '단위', qty: '수량', price: '단가', amount: '금액', vat: '세액', note: '비고' };
    const row = (k, label, val) => `<label class="qt-map">${label}<input data-map="${k}" value="${e(val || '')}" placeholder="못 찾음 (예: B4)"></label>`;
    return `<h2>내 양식 · ${e(t.name)}</h2>
      <p class="hq-muted">아래 칸에 값이 들어가요. 틀리면 칸 주소(B4 같은)를 고쳐 주세요.</p>
      <div class="qt-form">${row('customer', '받는 곳', m.customer && m.customer.ref)}${row('date', '날짜', m.date && m.date.ref)}
      ${row('items.from', '품목 첫 줄', it && it.from)}${row('items.to', '품목 끝 줄', it && it.to)}
      ${it ? Object.entries(it.cols).map(([k, c]) => row('cols.' + k, L[k] + ' 열', QuoteKit.name(c))).join('') : ''}
      ${row('total', '합계', m.total && m.total.ref)}${m.supply ? row('supply', '공급가액', m.supply.ref) : ''}${m.vat ? row('vat', '세액', m.vat.ref) : ''}${m.ilgeum ? row('ilgeum', '일금(한글 금액)', m.ilgeum.ref) : ''}</div>
      <p class="hq-muted">${it ? `품목 ${it.to - it.from + 1}줄까지 들어가요.` : '품목 표를 못 찾았어요. 품명 · 수량 · 단가 머리글이 있는 줄이 있어야 해요.'} 수식이 있는 칸은 그대로 두고 엑셀이 다시 계산해요.</p>
      <div class="hq-btns"><button class="hq-btn" data-qt="deltpl" data-id="${e(t.id)}">이 양식 지우기</button></div>`;
  },

  read() {
    const f = document.getElementById('qt-form'); if (!f) return this.v;
    const v = this.v;
    v.customer = f.customer.value.trim(); v.date = f.date.value || U.today(); v.vat = f.vat.checked; v.memo = f.memo.value;
    v.items = [...f.querySelectorAll('.qt-it')].map(r => ({ name: r.querySelector('[name=name]').value.trim(), spec: r.querySelector('[name=spec]').value.trim(), qty: r.querySelector('[name=qty]').value.replace(/,/g, ''), price: r.querySelector('[name=price]').value.replace(/[,원\s]/g, ''), note: '' }));
    const me = document.getElementById('qt-me'); if (me) { const o = {}; [...me.elements].forEach(x => { if (x.name) o[x.name] = x.value.trim(); }); localStorage.setItem(this.ME, JSON.stringify(o)); }
    return v;
  },
  sumOnly() {   // 칸을 다시 그리지 않고 금액만 (입력 중 커서 유지)
    const v = this.read(), T = QuoteKit.totals(v.items, v.vat), f = document.getElementById('qt-form'); if (!f) return;
    f.querySelectorAll('.qt-it').forEach((r, i) => { const it = v.items[i]; r.querySelector('b').textContent = ((Number(it.qty) || 0) * (Number(it.price) || 0)).toLocaleString('ko-KR'); });
    const s = f.querySelector('.qt-sum'); if (s) s.innerHTML = `<span>공급가액 <b>${T.supply.toLocaleString('ko-KR')}</b></span><span>세액 <b>${T.vat.toLocaleString('ko-KR')}</b></span><span>합계 <b class="big">${T.total.toLocaleString('ko-KR')}원</b></span>`;
  },
  dateText(d) { const [y, m, dd] = d.split('-'); return `${y}년 ${Number(m)}월 ${Number(dd)}일`; },
  fileName(v, ext) { return `견적서_${(v.customer || '고객').replace(/[\\/:*?"<>|]/g, '')}_${v.date.replace(/-/g, '')}.${ext}`; },

  async fromDoc(d) {
    const b = await Docs.blobOf(d); await this.addTpl(new File([b], d.name, { lastModified: d.mtime || Date.now() }));
  },
  async addTpl(file) {
    const sh = await QuoteKit.open(file), map = QuoteKit.detect(sh);
    const t = { id: 'T' + Date.now().toString(36), name: file.name.replace(/\.[^.]+$/, ''), map };
    await DocsDB.put('blobs', 'tpl:' + t.id, file);
    this.tpls.push(t); await DocsDB.put('meta', 'quoteTpls', this.tpls);
    this.tplId = t.id; Hq.view = 'quote'; Hq.render();
    const found = ['customer', 'date', 'items', 'total'].filter(k => map[k]).length;
    U.toast(`'${t.name}' 양식을 저장했어요 · 칸 ${found}/4개 찾음${found < 4 ? ' — 오른쪽에서 칸 주소를 채워 주세요' : ''}`);
    return t;
  },
  setMap(t, key, val) {
    val = String(val || '').trim().toUpperCase(); const m = t.map;
    if (key.startsWith('cols.')) { if (m.items) { const c = QuoteKit.col(val + '1'); if (c) m.items.cols[key.slice(5)] = c.c; } }
    else if (key.startsWith('items.')) { const n = Number(val); if (n > 0) { m.items = m.items || { header: n - 1, from: n, to: n + 9, cols: { name: 1, qty: 3, price: 4, amount: 5 } }; m.items[key.slice(6)] = n; } }
    else if (!val) m[key] = null;
    else if (QuoteKit.col(val)) m[key] = Object.assign(m[key] || { mode: 'value' }, { ref: val });
    DocsDB.put('meta', 'quoteTpls', this.tpls);
  },

  async make(kind) {
    const v = this.read(); if (!v.customer) return U.toast('받는 곳을 적어 주세요');
    const T = QuoteKit.totals(v.items, v.vat); if (!T.rows.length) return U.toast('품목을 하나 이상 적어 주세요');
    const vv = Object.assign({}, v, { dateText: this.dateText(v.date) }), me = this.me();
    if (kind === 'print') {
      const w = window.open('', '_blank'); if (!w) return U.toast('새 창이 막혔어요. 팝업을 허용해 주세요');
      w.document.write(QuoteKit.html(me, vv)); w.document.close(); setTimeout(() => w.print(), 300);
      return;
    }
    const tpl = this.tpls.find(t => t.id === this.tplId);
    const out = tpl ? await QuoteKit.fill(await DocsDB.get('blobs', 'tpl:' + tpl.id), tpl.map, vv) : await QuoteKit.basic(me, vv);
    const file = new File([out], this.fileName(v, 'xlsx'), { type: out.type, lastModified: Date.now() });
    const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    try { await Docs.addFiles([file], 'made', { kind: 'quote', amount: T.total, date: v.date, companies: [v.customer] }); } catch (e) { console.warn(e); }
    const saved = await this.saveToFolder(file).catch(() => null);
    U.toast(`견적서를 만들었어요 · 서류함에 넣었어요${saved ? ` · '${saved}' 폴더에도 저장` : ''}`);
  },
  /** 연결된 첫 폴더 안 「세일즈플래너 견적서」에 저장 (쓰기 허락을 한 번 물어요) */
  async saveToFolder(file) {
    const f = Docs.folders[0]; if (!f || !f.handle || !f.handle.requestPermission) return null;
    if ((await f.handle.requestPermission({ mode: 'readwrite' })) !== 'granted') return null;
    const dir = await f.handle.getDirectoryHandle('세일즈플래너 견적서', { create: true }), fh = await dir.getFileHandle(file.name, { create: true });
    const w = await fh.createWritable(); await w.write(file); await w.close();
    return f.name;
  },

  bind() {
    if (this._b) return; this._b = true;
    document.addEventListener('input', e => {
      if (e.target.closest('#qt-form')) this.sumOnly();
      else if (e.target.closest('#qt-me')) this.read();
      else if (e.target.dataset && e.target.dataset.map) { const t = this.tpls.find(x => x.id === this.tplId); if (t) this.setMap(t, e.target.dataset.map, e.target.value); }
    });
    document.addEventListener('change', async e => {
      if (e.target.name === 'tpl' && e.target.closest('#qt-form')) { this.read(); this.tplId = e.target.value; Hq.render(); }
      else if (e.target.name === 'vat' && e.target.closest('#qt-form')) this.sumOnly();
      else if (e.target.matches('[data-qtfile]')) { const f = e.target.files[0]; e.target.value = ''; if (f) { try { await this.addTpl(f); Docs.addFiles([f], 'upload').catch(() => {}); } catch (err) { U.toast('양식을 읽지 못했어요: ' + (err.message || err)); } } }
    });
    document.addEventListener('click', async e => {
      const el = e.target.closest('[data-qt]'); if (!el) return; e.preventDefault();
      const k = el.dataset.qt;
      try {
        if (k === 'addrow') { this.read(); this.v.items.push({ name: '', spec: '', qty: '', price: '', note: '' }); Hq.render(); }
        else if (k === 'xlsx' || k === 'print') await this.make(k);
        else if (k === 'deltpl') { if (!confirm('이 양식을 지울까요? 만든 견적서는 그대로 있어요.')) return; this.tpls = this.tpls.filter(t => t.id !== el.dataset.id); await DocsDB.put('meta', 'quoteTpls', this.tpls); await DocsDB.del('blobs', 'tpl:' + el.dataset.id); this.tplId = 'basic'; Hq.render(); }
      } catch (err) { U.toast('만들지 못했어요: ' + (err.message || err)); }
    });
  },
};
if (typeof module !== 'undefined') module.exports = { QuoteKit, QuoteUI };
