/* =========================================
   세일즈플래너 — 본사 웹 '서류함 · 검색' 화면 (2026-12-16)
   위: 검색 (말하듯이) · 종류별 개수  /  왼쪽: 찾은 서류  /  오른쪽: 연결된 곳 (컴퓨터 폴더 · 구글 드라이브 · 올린 파일)
   ========================================= */
const DocsUI = {
  q: '', kind: '', shown: 100,
  EX: ['견적서', '이번 달 세금계산서', '지난달 견적서 100만 원 이상', '계약서'],
  esc: s => U.esc(s),
  won: n => n == null ? '' : Number(n).toLocaleString('ko-KR') + '원',
  ago(t) { if (!t) return '아직'; const m = Math.round((Date.now() - t) / 60000); return m < 1 ? '방금' : m < 60 ? `${m}분 전` : `${Math.round(m / 60)}시간 전`; },

  view() {
    this.bind(); Docs.init();
    return `
      <div class="hq-head">
        <div><div class="hq-muted">컴퓨터 폴더 · 구글 드라이브의 견적서 · 세금계산서를 자동으로 읽어 정리해요 · 파일은 이 컴퓨터 밖으로 나가지 않아요</div><h1>서류함 · 검색</h1></div>
        <div class="hq-btns"><label class="hq-btn dc-up">파일 올리기<input type="file" multiple hidden data-docfile accept=".xlsx,.xlsm,.xls,.csv,.hwp,.hwpx,.pdf,.docx,.doc,.pptx,.txt"></label><button class="hq-btn hq-dark" data-doc="addfolder">+ 컴퓨터 폴더 연결</button></div>
      </div>
      <div class="dc-search">
        <input id="dc-q" type="search" value="${this.esc(this.q)}" placeholder="예: 청운건설 견적서 · 11월 세금계산서 300만 원 이상 · 사업자번호" aria-label="서류 검색" autocomplete="off">
        <div class="dc-ex">${this.EX.map(x => `<button class="hc-rep" data-doc="ex" data-q="${this.esc(x)}">${this.esc(x)}</button>`).join('')}</div>
      </div>
      <div class="hq-cols">
        <section class="hq-card hq-wide" id="dc-results">${this.results()}</section>
        <section class="hq-card dc-side" id="dc-src">${this.sources()}</section>
      </div>`;
  },

  refresh() {
    if (typeof Hq === 'undefined' || Hq.view !== 'docs') return;
    const r = document.getElementById('dc-results'), s = document.getElementById('dc-src');
    if (r) r.innerHTML = this.results(); if (s) s.innerHTML = this.sources();
  },

  results() {
    if (!Docs.ready) return '<p class="hq-muted">서류함을 여는 중…</p>';
    const esc = this.esc, all = Docs.list, p = DocKit.parseQuery(this.q, U.today());
    if (this.kind && !p.kind) p.kind = this.kind;
    const found = DocKit.search(all, p, U.today());
    const counts = {}; DocKit.search(all, Object.assign({}, p, { kind: null }), U.today()).forEach(d => { counts[d.kind] = (counts[d.kind] || 0) + 1; });
    const sum = found.reduce((a, d) => a + (d.amount || 0), 0);
    if (!all.length) return `<h2>아직 서류가 없어요</h2>
      <div class="dc-empty"><p><b>+ 컴퓨터 폴더 연결</b>을 누르고 견적서 · 세금계산서가 모여 있는 폴더를 고르세요. 그 안(하위 폴더 포함)의 엑셀 · 한글 · PDF를 읽어서 종류 · 거래처 · 금액 · 날짜로 정리해요.</p>
      <p>구글 드라이브를 PC에 깔아 두셨다면 <b>G: 드라이브 안 폴더</b>를 고르면 드라이브와 그대로 이어져요.</p>
      <p class="hq-muted">이 화면에 파일을 끌어다 놓아도 돼요.</p></div>`;
    return `<h2>${this.q || this.kind ? `찾은 서류 ${found.length}개` : `전체 서류 ${all.length}개`}${sum ? ` <span class="hq-muted">금액 합계 ${this.won(sum)}</span>` : ''}</h2>
      <div class="hc-reps">${[['', '전체']].concat(DocKit.KINDS.map(k => [k.id, k.name]), [['etc', '기타']]).filter(([id]) => !id || counts[id]).map(([id, n]) =>
        `<button class="hc-rep${(p.kind || '') === id ? ' on' : ''}" data-doc="kind" data-k="${id}">${n}${id ? ` <small>${counts[id] || 0}</small>` : ''}</button>`).join('')}</div>
      ${Docs.status ? `<p class="hq-muted dc-status">${esc(Docs.status)}</p>` : ''}
      <div class="dc-list">${found.slice(0, this.shown).map(d => this.row(d, p)).join('') || '<p class="hq-muted">맞는 서류가 없어요. 낱말을 줄이거나 다르게 적어 보세요</p>'}</div>
      ${found.length > this.shown ? `<button class="hq-btn" data-doc="more">${found.length - this.shown}개 더 보기</button>` : ''}`;
  },

  row(d, p) {
    const esc = this.esc, src = { folder: '폴더', drive: '드라이브', upload: '올린 파일', made: '만든 서류' }[d.source] || '';
    const w = (p.words || [])[0], txt = String(d.text || '');
    const mine = DocKit.norm((typeof QuoteUI !== 'undefined' && QuoteUI.me().name) || ''), co = (d.companies || []).filter(c => !mine || DocKit.norm(c) !== mine);   // 우리 회사 이름은 거래처에서 뺌
    let snip = '';
    if (w) { const i = txt.toLowerCase().indexOf(w.toLowerCase()); if (i >= 0) snip = (i > 30 ? '…' : '') + txt.slice(Math.max(0, i - 30), i + 60).replace(/\s+/g, ' ') + '…'; }
    return `<div class="dc-row">
      <em class="dc-kind ${d.kind}">${DocKit.kindName(d.kind)}</em>
      <div class="dc-main"><button class="hq-linkbtn dc-name" data-doc="open" data-id="${esc(d.id)}">${esc(d.name)}</button>
        <div class="hq-muted">${esc(src)}${d.srcName && d.srcName !== src ? ' · ' + esc(d.srcName) : ''}${d.path && d.path !== d.name ? ' / ' + esc(d.path.replace(/\/[^/]+$/, '')) : ''}${co.length ? ' · ' + esc(co.slice(0, 2).join(', ')) : ''}</div>
        ${snip ? `<div class="dc-snip">${esc(snip)}</div>` : ''}
        ${(d.custIds || []).length ? `<div class="dc-cust">${d.custIds.map((id, i) => `<button class="hq-linkbtn" data-hqc="cust" data-id="${esc(id)}">고객 · ${esc((d.custNames || [])[i] || '')}</button>`).join(' ')}</div>` : ''}
      </div>
      <div class="dc-amt">${d.amount ? `<b>${this.won(d.amount)}</b>` : ''}<span class="hq-muted">${esc(d.date || (d.mtime ? new Date(d.mtime).toISOString().slice(0, 10) : ''))}</span>
        ${['xlsx', 'xlsm'].includes(d.ext) ? `<button class="hq-linkbtn dc-tpl" data-doc="tpl" data-id="${esc(d.id)}">이 양식으로 견적서</button>` : ''}</div>
    </div>`;
  },

  sources() {
    const esc = this.esc;
    const fold = Docs.folders.map(f => `<div class="dc-src"><b>📁 ${esc(f.name)}</b>
      <span class="hq-muted">${f.need ? '<em class="hq-tag warn">권한 다시 필요</em>' : `${f.count || 0}개 · ${this.ago(f.at)} 확인`}</span>
      <span class="dc-srcbtn">${f.need ? `<button class="hq-linkbtn" data-doc="reconnect" data-id="${f.id}">다시 연결</button>` : ''}<button class="hq-linkbtn" data-doc="dropfolder" data-id="${f.id}">끊기</button></span></div>`).join('');
    const drv = Docs.drives.map(d => `<div class="dc-src"><b>☁ ${esc(d.name)}</b><span class="hq-muted">${d.need ? '<em class="hq-tag warn">구글 로그인 필요</em>' : `${d.count || 0}개 · ${this.ago(d.at)} 확인`}</span>
      <span class="dc-srcbtn">${d.need ? `<button class="hq-linkbtn" data-doc="drivelogin">로그인</button>` : ''}<button class="hq-linkbtn" data-doc="dropdrive" data-id="${esc(d.id)}">끊기</button></span></div>`).join('');
    const up = Docs.list.filter(d => d.source === 'upload' || d.source === 'made').length;
    return `<h2>연결된 곳 ${Docs.busy ? '<span class="hq-muted">확인 중…</span>' : ''}</h2>
      <h3 class="dc-h3">컴퓨터 폴더 <span class="hq-muted">30초마다 새 파일 확인</span></h3>
      ${fold || '<p class="hq-muted">아직 없어요</p>'}
      ${Docs.canFolder() ? '<button class="hq-btn" data-doc="addfolder">+ 폴더 연결</button>' : '<p class="hq-muted">이 브라우저는 폴더 연결이 안 돼요. 크롬 · 엣지에서 열거나 파일을 올려 주세요</p>'}
      <h3 class="dc-h3">구글 드라이브</h3>
      ${drv}
      ${Docs.driveId() ? '<button class="hq-btn" data-doc="adddrive">+ 드라이브 폴더 연결</button>'
        : '<p class="hq-muted dc-note">PC에 구글 드라이브 앱이 있으면 위 <b>폴더 연결</b>에서 G: 드라이브 안 폴더를 고르세요 — 드라이브에 저장하는 순간 여기에도 들어와요. 드라이브 직접 연결은 구글 연결 설정을 마치면 켜져요.</p>'}
      <h3 class="dc-h3">올린 파일 · 만든 서류 <span class="hq-muted">${up}개</span></h3>
      <p class="hq-muted dc-note">읽는 형식: 엑셀(.xlsx) · 한글(.hwp · .hwpx) · PDF · 워드 · .csv. 옛 엑셀(.xls)은 이름 · 날짜로만 찾아요. 스캔한 그림 PDF는 글자를 못 읽어요.</p>`;
  },

  bind() {
    if (this._b) return; this._b = true;
    let tm;
    document.addEventListener('input', e => { if (e.target.id !== 'dc-q') return; clearTimeout(tm); tm = setTimeout(() => { this.q = e.target.value; this.shown = 100; this.refresh(); }, 150); });
    document.addEventListener('change', e => { if (e.target.matches('[data-docfile]')) { this.upload([...e.target.files]); e.target.value = ''; } });
    document.addEventListener('click', e => { const el = e.target.closest('[data-doc]'); if (el) { e.preventDefault(); this.click(el); } });
    document.addEventListener('dragover', e => { if (Hq.view === 'docs') { e.preventDefault(); document.body.classList.add('dc-drag'); } });
    document.addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('dc-drag'); });
    document.addEventListener('drop', e => { if (Hq.view !== 'docs') return; e.preventDefault(); document.body.classList.remove('dc-drag'); this.upload([...(e.dataTransfer.files || [])]); });
  },
  async upload(files) {
    const ok = files.filter(f => DocRead.supported(f.name));
    if (!ok.length) return U.toast('읽을 수 있는 서류가 없어요 (엑셀 · 한글 · PDF · 워드)');
    Docs.status = `${ok.length}개 읽는 중…`; this.refresh();
    try { await Docs.init(); const r = await Docs.addFiles(ok, 'upload'); Docs.status = ''; this.refresh(); U.toast(`${r.length}개를 서류함에 넣었어요`); }
    catch (e) { Docs.status = ''; U.toast('넣지 못했어요: ' + (e.message || e)); }
  },
  async open(d) {
    if (d.source === 'drive' && d.webLink) { window.open(d.webLink, '_blank', 'noopener'); return; }
    try {
      const b = await Docs.blobOf(d); if (!b) throw new Error('원본을 찾지 못했어요');
      const a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = d.name;
      if (d.ext === 'pdf') { a.removeAttribute('download'); a.target = '_blank'; a.rel = 'noopener'; }
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    } catch (e) { U.toast(e.message || String(e)); }
  },
  async click(el) {
    const k = el.dataset.doc, id = el.dataset.id;
    try {
      if (k === 'ex') { this.q = el.dataset.q; const i = document.getElementById('dc-q'); if (i) i.value = this.q; this.kind = ''; this.refresh(); }
      else if (k === 'kind') { this.kind = el.dataset.k; if (DocKit.parseQuery(this.q).kind) { this.q = this.q.replace(/세\s*금\s*계\s*산\s*서|거\s*래\s*명\s*세\s*서?|견\s*적\s*서?|발\s*주\s*서?|청\s*구\s*서|계\s*약\s*서|영\s*수\s*증/g, '').trim(); const i = document.getElementById('dc-q'); if (i) i.value = this.q; } this.refresh(); }
      else if (k === 'more') { this.shown += 100; this.refresh(); }
      else if (k === 'open') { const d = Docs.list.find(x => x.id === id); if (d) await this.open(d); }
      else if (k === 'addfolder') { await Docs.init(); const f = await Docs.addFolder(); U.toast(`'${f.name}' 폴더를 연결했어요 · ${f.count}개`); }
      else if (k === 'reconnect') await Docs.reconnect(id);
      else if (k === 'dropfolder') { if (confirm('이 폴더 연결을 끊을까요? 폴더 안 파일은 그대로 있고, 서류함 목록에서만 빠져요.')) await Docs.dropFolder(id); }
      else if (k === 'adddrive') { const link = prompt('구글 드라이브 폴더 주소를 붙여 넣어 주세요\n(드라이브에서 폴더를 열고 주소창 주소 복사)'); if (link) { const d = await Docs.addDrive(link); U.toast(`'${d.name}' 드라이브 폴더를 연결했어요`); } }
      else if (k === 'drivelogin') { await Docs.token(true); await Docs.sync(); }
      else if (k === 'dropdrive') { if (confirm('이 드라이브 폴더 연결을 끊을까요?')) await Docs.dropDrive(id); }
      else if (k === 'tpl') { const d = Docs.list.find(x => x.id === id); if (d) { Hq.view = 'quote'; await QuoteUI.fromDoc(d); } }
    } catch (e) { if (e && e.name === 'AbortError') return; U.toast(e.message || String(e)); }
    this.refresh();
  },
};
if (typeof module !== 'undefined') module.exports = DocsUI;
