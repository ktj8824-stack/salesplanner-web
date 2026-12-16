/* =========================================
   세일즈플래너 — 서류함 (2026-12-16)
   B. 컴퓨터 폴더 연결: 크롬 · 엣지에서 폴더를 한 번 고르면, 본사 웹이 열려 있는 동안 30초마다 새 파일 · 바뀐 파일을 읽어 정리
      (구글 드라이브 PC 앱의 G: 드라이브 폴더를 골라도 그대로 연동돼요)
   A. 구글 드라이브 직접 연결: 폴더 링크를 넣으면 드라이브에서 읽음 (config GOOGLE_CLIENT_ID 가 있을 때)
   C. 파일 올리기: 끌어다 놓기 · 고르기
   정리 결과(종류 · 거래처 · 금액 · 날짜 · 글자)는 이 컴퓨터 브라우저 안(IndexedDB)에만 저장 — 서버로 보내지 않음
   ========================================= */
const DocsDB = {
  NAME: 'sp_docs', VER: 1,
  open() {
    if (this._db) return this._db;
    this._db = new Promise((ok, no) => {
      const r = indexedDB.open(this.NAME, this.VER);
      r.onupgradeneeded = () => { const db = r.result; ['docs', 'meta', 'blobs'].forEach(n => { if (!db.objectStoreNames.contains(n)) db.createObjectStore(n); }); };
      r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
    });
    return this._db;
  },
  async tx(store, mode, fn) {
    const db = await this.open();
    return new Promise((ok, no) => { const t = db.transaction(store, mode), s = t.objectStore(store); const r = fn(s); t.oncomplete = () => ok(r && 'result' in r ? r.result : undefined); t.onerror = () => no(t.error); });
  },
  get(store, k) { return this.tx(store, 'readonly', s => s.get(k)); },
  put(store, k, v) { return this.tx(store, 'readwrite', s => s.put(v, k)); },
  del(store, k) { return this.tx(store, 'readwrite', s => s.delete(k)); },
  async all(store) {
    const db = await this.open();
    return new Promise((ok, no) => { const out = [], t = db.transaction(store, 'readonly'); t.objectStore(store).openCursor().onsuccess = e => { const c = e.target.result; if (c) { out.push(c.value); c.continue(); } }; t.oncomplete = () => ok(out); t.onerror = () => no(t.error); });
  },
};

const Docs = {
  list: [],            // 정리된 서류 (글자 포함)
  folders: [],         // [{ id, name, handle, at, count, need }]
  drives: [],          // [{ id, name, at, count }]
  busy: false, ready: false, status: '',
  SKIP: /^(\.|~\$|node_modules$|\$RECYCLE|System Volume|desktop\.ini$|Thumbs\.db$)/i,

  canFolder() { return typeof window !== 'undefined' && 'showDirectoryPicker' in window; },
  driveId() { return (window.CEOP_CONFIG && CEOP_CONFIG.GOOGLE_CLIENT_ID) || ''; },

  async init() {
    if (this._init) return this._init;
    this._init = (async () => {
      try {
        this.list = await DocsDB.all('docs');
        this.folders = (await DocsDB.get('meta', 'folders')) || [];
        this.drives = (await DocsDB.get('meta', 'drives')) || [];
      } catch (e) { this.status = '이 브라우저는 서류함 저장을 지원하지 않아요: ' + (e.message || e); }
      this.ready = true; this.changed();
      this.sync();
      setInterval(() => this.sync(), 30000);
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') this.sync(); });
    })();
    return this._init;
  },
  changed() { if (typeof DocsUI !== 'undefined') DocsUI.refresh(); },
  saveMeta() { return Promise.all([DocsDB.put('meta', 'folders', this.folders.map(f => ({ id: f.id, name: f.name, handle: f.handle, at: f.at, count: f.count }))), DocsDB.put('meta', 'drives', this.drives)]); },

  /** 파일 하나 정리해서 넣기 */
  async index(meta, blob, extra) {
    const text = DocRead.nameOnly(meta.name) ? '' : await DocRead.text(blob, meta.name);
    const a = DocKit.analyze(meta.name, text);
    const custs = (typeof HqStore !== 'undefined' && HqStore.data) ? HqStore.data.customers : [];
    const doc = Object.assign({}, meta, a, extra || {}, { text, ext: DocRead.ext(meta.name), custIds: DocKit.matchCustomers(Object.assign({ text }, meta, a), custs), indexedAt: Date.now() });
    doc.custNames = doc.custIds.map(id => (custs.find(c => c.id === id) || {}).name).filter(Boolean);
    await DocsDB.put('docs', doc.id, doc);
    const i = this.list.findIndex(x => x.id === doc.id); if (i >= 0) this.list[i] = doc; else this.list.push(doc);
    return doc;
  },
  async remove(id) { await DocsDB.del('docs', id); await DocsDB.del('blobs', id).catch(() => {}); this.list = this.list.filter(d => d.id !== id); },

  // ───────── B. 컴퓨터 폴더 ─────────
  async addFolder() {
    if (!this.canFolder()) throw new Error('이 브라우저는 폴더 연결을 못 해요. 크롬이나 엣지에서 열어 주세요 (아래 "파일 올리기"는 돼요)');
    const handle = await window.showDirectoryPicker({ id: 'sp-docs', mode: 'read' });
    return this.connectHandle(handle);
  },
  /** 폴더 손잡이(handle)를 받아 연결 — 테스트에서는 브라우저 안 폴더(OPFS)를 그대로 넘김 */
  async connectHandle(handle, name) {
    for (const f of this.folders) if (f.handle && f.handle.isSameEntry && await f.handle.isSameEntry(handle)) throw new Error(`'${f.name}' 폴더는 이미 연결돼 있어요`);
    const f = { id: 'F' + Date.now().toString(36), name: name || handle.name, handle, at: null, count: 0 };
    this.folders.push(f); await this.saveMeta(); this.changed();
    await this.scanFolder(f);
    return f;
  },
  async perm(f, ask) {
    if (!f.handle.queryPermission) return true;
    let p = await f.handle.queryPermission({ mode: 'read' });
    if (p !== 'granted' && ask) p = await f.handle.requestPermission({ mode: 'read' });
    f.need = p !== 'granted'; return !f.need;
  },
  async reconnect(id) { const f = this.folders.find(x => x.id === id); if (f && await this.perm(f, true)) { await this.scanFolder(f); } this.changed(); },
  async dropFolder(id) {
    this.folders = this.folders.filter(f => f.id !== id);
    for (const d of this.list.filter(d => d.srcId === id)) await this.remove(d.id);
    await this.saveMeta(); this.changed();
  },
  async walk(dir, base, out, depth) {
    if (depth > 6 || out.length > 5000) return out;
    for await (const [name, h] of dir.entries()) {
      if (this.SKIP.test(name)) continue;
      const path = base ? base + '/' + name : name;
      if (h.kind === 'directory') await this.walk(h, path, out, depth + 1);
      else if (DocRead.supported(name)) out.push({ path, name, h });
    }
    return out;
  },
  async scanFolder(f) {
    if (!f.handle || !(await this.perm(f, false))) { this.changed(); return; }
    const files = await this.walk(f.handle, '', [], 0), seen = new Set();
    let n = 0;
    for (const x of files) {
      const id = `f:${f.id}:${x.path}`; seen.add(id);
      const file = await x.h.getFile(), old = this.list.find(d => d.id === id);
      if (old && old.mtime === file.lastModified && old.size === file.size) continue;
      if (n++ >= 60) continue;   // 한 번에 60개씩 (많으면 다음 차례에 이어서)
      this.status = `${f.name} · ${x.name} 읽는 중`; this.changed();
      await this.index({ id, source: 'folder', srcId: f.id, srcName: f.name, path: x.path, name: x.name, size: file.size, mtime: file.lastModified }, file);
    }
    for (const d of this.list.filter(d => d.srcId === f.id && !seen.has(d.id))) await this.remove(d.id);   // 폴더에서 지운 파일
    f.at = Date.now(); f.count = files.length; this.status = n > 60 ? `아직 ${n - 60}개 남았어요 · 30초 뒤 이어서 읽어요` : '';
    await this.saveMeta(); this.changed();
  },

  // ───────── A. 구글 드라이브 ─────────
  folderIdOf(link) { const s = String(link || '').trim(), m = s.match(/folders\/([A-Za-z0-9_-]{10,})/) || s.match(/[?&]id=([A-Za-z0-9_-]{10,})/) || s.match(/^([A-Za-z0-9_-]{20,})$/); return m ? m[1] : null; },
  async gis() {
    if (window.google && google.accounts && google.accounts.oauth2) return;
    await new Promise((ok, no) => { const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.onload = ok; s.onerror = () => no(new Error('구글 로그인 도구를 불러오지 못했어요')); document.head.appendChild(s); });
  },
  async token(interactive) {
    if (this._tok && this._tok.exp > Date.now() + 60000) return this._tok.v;
    if (!interactive) return null;
    if (!this.driveId()) throw new Error('드라이브 연결 설정(GOOGLE_CLIENT_ID)이 아직 없어요');
    await this.gis();
    return new Promise((ok, no) => {
      const c = google.accounts.oauth2.initTokenClient({ client_id: this.driveId(), scope: 'https://www.googleapis.com/auth/drive.readonly',
        callback: r => { if (r.error) return no(new Error(r.error_description || r.error)); this._tok = { v: r.access_token, exp: Date.now() + (Number(r.expires_in) || 3600) * 1000 }; ok(r.access_token); } });
      c.requestAccessToken({ prompt: this._tok ? '' : 'consent' });
    });
  },
  async gapi(path, tok, raw) {
    const r = await fetch('https://www.googleapis.com/drive/v3/' + path, { headers: { Authorization: 'Bearer ' + tok } });
    if (!r.ok) throw new Error(`드라이브 ${r.status}: ${(await r.text()).slice(0, 120)}`);
    return raw ? r.blob() : r.json();
  },
  async addDrive(link) {
    const id = this.folderIdOf(link); if (!id) throw new Error('드라이브 폴더 링크를 알아보지 못했어요. 폴더를 열고 주소창의 주소를 붙여 넣어 주세요');
    const tok = await this.token(true), meta = await this.gapi(`files/${id}?fields=id,name&supportsAllDrives=true`, tok);
    if (this.drives.some(d => d.id === id)) throw new Error(`'${meta.name}' 폴더는 이미 연결돼 있어요`);
    const d = { id, name: meta.name, at: null, count: 0 }; this.drives.push(d); await this.saveMeta(); this.changed();
    await this.scanDrive(d, tok); return d;
  },
  async dropDrive(id) { this.drives = this.drives.filter(d => d.id !== id); for (const d of this.list.filter(x => x.srcId === 'D' + id)) await this.remove(d.id); await this.saveMeta(); this.changed(); },
  GMIME: { 'application/vnd.google-apps.document': ['text/plain', '.txt'], 'application/vnd.google-apps.spreadsheet': ['text/csv', '.csv'] },
  async scanDrive(d, tok) {
    tok = tok || await this.token(false); if (!tok) { d.need = true; this.changed(); return; }
    d.need = false;
    const files = [], q = [[d.id, '']];
    while (q.length && files.length < 3000) {
      const [fid, base] = q.shift(); let page = '';
      do {
        const r = await this.gapi(`files?q=${encodeURIComponent(`'${fid}' in parents and trashed=false`)}&fields=nextPageToken,files(id,name,mimeType,modifiedTime,size,webViewLink)&pageSize=200&supportsAllDrives=true&includeItemsFromAllDrives=true${page ? '&pageToken=' + page : ''}`, tok);
        for (const f of r.files) {
          const path = base ? base + '/' + f.name : f.name;
          if (f.mimeType === 'application/vnd.google-apps.folder') q.push([f.id, path]);
          else if (DocRead.supported(f.name) || this.GMIME[f.mimeType]) files.push(Object.assign(f, { path }));
        }
        page = r.nextPageToken;
      } while (page);
    }
    const seen = new Set(); let n = 0;
    for (const f of files) {
      const id = 'd:' + f.id, mtime = Date.parse(f.modifiedTime) || 0; seen.add(id);
      const old = this.list.find(x => x.id === id); if (old && old.mtime === mtime) continue;
      if (n++ >= 40 || Number(f.size) > 25e6) continue;
      const g = this.GMIME[f.mimeType], name = g ? f.name + g[1] : f.name;
      this.status = `드라이브 · ${f.name} 읽는 중`; this.changed();
      const blob = g ? await this.gapi(`files/${f.id}/export?mimeType=${encodeURIComponent(g[0])}`, tok, true) : await this.gapi(`files/${f.id}?alt=media&supportsAllDrives=true`, tok, true);
      await this.index({ id, source: 'drive', srcId: 'D' + d.id, srcName: d.name, path: f.path, name, size: Number(f.size) || blob.size, mtime, webLink: f.webViewLink }, blob);
    }
    for (const x of this.list.filter(x => x.srcId === 'D' + d.id && !seen.has(x.id))) await this.remove(x.id);
    d.at = Date.now(); d.count = files.length; this.status = n > 40 ? '드라이브 파일이 많아 나눠서 읽고 있어요' : '';
    await this.saveMeta(); this.changed();
  },

  // ───────── C. 올리기 · 만든 서류 ─────────
  async addFiles(files, source, extra) {
    const out = [];
    for (const file of files) {
      if (!DocRead.supported(file.name)) continue;
      const id = `${source === 'made' ? 'm' : 'u'}:${file.name}:${file.size}:${file.lastModified || Date.now()}`;
      await DocsDB.put('blobs', id, file);
      out.push(await this.index({ id, source: source || 'upload', srcId: source || 'upload', srcName: source === 'made' ? '세일즈플래너에서 만듦' : '올린 파일', path: file.name, name: file.name, size: file.size, mtime: file.lastModified || Date.now() }, file, extra));
    }
    this.changed(); return out;
  },

  /** 원본 파일 꺼내기 (열기 · 견적서 틀로 쓰기) */
  async blobOf(doc) {
    if (doc.source === 'folder') {
      const f = this.folders.find(x => x.id === doc.srcId); if (!f || !(await this.perm(f, true))) throw new Error('폴더 권한이 필요해요');
      let dir = f.handle; const parts = doc.path.split('/');
      for (const p of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(p);
      return (await dir.getFileHandle(parts[parts.length - 1])).getFile();
    }
    if (doc.source === 'drive') { const tok = await this.token(true); return this.gapi(`files/${doc.id.slice(2)}?alt=media&supportsAllDrives=true`, tok, true); }
    return DocsDB.get('blobs', doc.id);
  },

  async sync() {
    if (this.busy || !this.ready) return; this.busy = true;
    try {
      for (const f of this.folders) await this.scanFolder(f).catch(e => { console.warn(e); f.err = e.message; });
      for (const d of this.drives) await this.scanDrive(d).catch(e => { console.warn(e); d.err = e.message; });
    } finally { this.busy = false; this.status = this.status && /읽는 중/.test(this.status) ? '' : this.status; this.changed(); }
  },
  /** 고객 목록이 바뀌면 서류 ↔ 고객 다시 잇기 */
  async relink() {
    const custs = (HqStore.data && HqStore.data.customers) || [];
    for (const d of this.list) { d.custIds = DocKit.matchCustomers(d, custs); d.custNames = d.custIds.map(id => (custs.find(c => c.id === id) || {}).name).filter(Boolean); await DocsDB.put('docs', d.id, d); }
  },
};
if (typeof module !== 'undefined') module.exports = { Docs, DocsDB };
