/* =========================================
   세일즈플래너 — 본사·팀장 상황판 데이터
   로그인(본사 = secretary 역할): 같은 회사 팀원 · 회사 고객 · 연결된 팀원 일정을 서버에서 읽음
   데모: 가상 팀(5명)을 이 브라우저에 만들어 둠
   권한은 서버 규칙(RLS)이 지킴 — 본사는 '회사 고객'과 '공유된 개인 고객'만 보고, 일정은 연결된 팀원 것만 보냄
   ========================================= */
/** 데모 고객 주소 (방문 루트 보내기에 장소가 자동으로 들어가는지 보이게) */
const HQ_DEMO_ADDR = ['서울 성동구 성수이로 88', '서울 강남구 테헤란로 152', '서울 송파구 올림픽로 300', '서울 마포구 양화로 45', '서울 영등포구 국제금융로 10', '서울 광진구 능동로 120', '서울 중구 세종대로 110', '경기 성남시 분당구 판교역로 235'];
const HqStore = {
  KEY: 'sp_demo_hq_v3',
  data: null,
  error: null,

  live() { return typeof Store !== 'undefined' && Store.mode === 'supabase' && !!Store.client && !!Store.user; },
  newId() { return (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); },

  async load() {
    this.error = null;
    if (!this.live()) Templates.setEdits(this._demoCoEdit());   // 데모: 우리 회사 용어는 이 기기에
    try { this.data = this.live() ? await this._loadLive() : this._loadDemo(); }
    catch (e) { this.error = e.message || String(e); this.data = this.data || { templateId: this.pickedTemplate(), reps: [], customers: [], activities: [], schedules: [] }; }
  },

  // ---------- 서버 ----------
  async _loadLive() {
    const c = Store.client, me = Store.user.id, from = U.addDays(U.today(), -45), to = U.addDays(U.today(), 45);
    this.range = { from, to };
    const [pr, lk, fd, cu, ac, li, tp] = await Promise.all([
      c.from('sp_profiles').select('id, name, role, phone, login_id, tpl:settings->>templateId').eq('company_id', Store.companyId),   // 팀원 업종만 (설정 전체는 안 가져옴)
      c.from('sp_links').select('ceo_id').eq('member_id', me).eq('role', 'secretary'),
      c.from('sp_schedule_feed').select('*').gte('date', from).lte('date', to),
      c.from('sp_customers').select('*'),
      c.from('sp_activities').select('*').order('created_at', { ascending: false }).limit(500),
      // 팀 매물 (중고차 · 부동산 · 분양) — 표가 없거나 못 읽어도 나머지는 그대로
      c.from('sp_listings').select('*').order('in_at', { ascending: false }).limit(1000).then(r => r, () => ({ data: [] })),
      // 우리 회사 용어 (업종마다 한 줄 · 본사만 고침)
      c.from('sp_templates').select('id, base, body').eq('company_id', Store.companyId).is('owner_id', null).then(r => r, () => ({ data: [] })),
    ]);
    const err = [pr, lk, fd, cu, ac].find(r => r.error); if (err) throw new Error(err.error.message);
    const coEdit = {}, coRows = {};
    ((tp && !tp.error && tp.data) || []).forEach(r => { if (r.body && Templates.has(r.base)) { coEdit[r.base] = r.body; coRows[r.base] = r.id; } });
    Templates.setEdits(coEdit);   // 고객 단계 이름을 회사 용어로 보이게 (서버에는 원래 이름)
    const linked = new Set(lk.data.map(r => r.ceo_id));
    const isGone = r => !!(r.fields && r.fields.__gone), goneIds = new Set(cu.data.filter(isGone).map(r => r.id));   // 지운 고객은 상황판 · 셈에서 모두 뺌
    const gone = cu.data.filter(r => isGone(r) && r.owner === 'company').map(r => Object.assign(SalesStore.fromRow(r), { repId: r.rep_id }));
    const old = gone.filter(x => this.goneLeft(x) <= 0).map(x => x.id); if (old.length) setTimeout(() => this.purge(old).catch(() => { }), 3000);   // 30일 지난 것은 완전히 지움
    const customers = cu.data.filter(r => !isGone(r)).map(r => Object.assign(SalesStore.fromRow(r), { repId: r.rep_id }));
    const tally = {}; customers.forEach(x => { tally[x.templateId] = (tally[x.templateId] || 0) + 1; });
    // 회사 업종: 본사가 고른 것 → 없으면 팀원 고객에 가장 많이 쓰인 업종 → 없으면 아직 안 정함(null)
    const templateId = this.pickedTemplate() || Object.keys(tally).filter(id => Templates.has(id)).sort((a, b) => tally[b] - tally[a])[0] || null;
    return {
      templateId,
      reps: pr.data.filter(p => p.role === 'ceo').map(p => ({ id: p.id, name: p.name || p.login_id, phone: p.phone || '', linked: linked.has(p.id), templateId: Templates.has(p.tpl) ? p.tpl : null })),
      customers, gone,
      activities: SalesStore.mapActs(ac.data.filter(a => !goneIds.has(a.customer_id)).map(a => Object.assign(SalesStore.actFromRow(a), { repId: a.rep_id })), customers, 'show'),
      coEdit, coRows,
      schedules: fd.data.filter(r => !r.masked).map(r => Object.assign(Store._fromRow(r), { repId: r.ceo_id })),
      listings: ((li && !li.error && li.data) || []).map(r => Object.assign(SalesStore.listFromRow(r), { repId: r.rep_id })),
    };
  },

  /** 팀 달력: 보려는 달이 아직 안 불러온 기간이면 그 기간 일정을 더 가져와 합침 (2026-12-16) */
  range: null,
  async ensureRange(from, to) {
    if (!this.live()) return false;
    const r = this.range || { from: U.today(), to: U.today() };
    if (from >= r.from && to <= r.to) return false;
    const f = from < r.from ? from : r.from, t = to > r.to ? to : r.to;
    const { data, error } = await Store.client.from('sp_schedule_feed').select('*').gte('date', f).lte('date', t);
    if (error) throw new Error(error.message);
    const have = new Set(this.data.schedules.map(s => s.id));
    data.filter(x => !x.masked && !have.has(x.id)).forEach(x => this.data.schedules.push(Object.assign(Store._fromRow(x), { repId: x.ceo_id })));
    this.range = { from: f, to: t };
    return true;
  },

  /** 본사가 고른 회사 업종 (이 브라우저 · 데모는 앱에서 고른 업종도 이어받음) */
  PICK: 'sp_hq_tpl',
  pickedTemplate() {
    try {
      const v = JSON.parse(localStorage.getItem(this.PICK) || 'null'); if (v && Templates.has(v.id)) return v.id;
      if (!this.live()) { const a = JSON.parse(localStorage.getItem('sp_demo_sales_v1') || 'null'); if (a && Templates.has(a.templateId)) return a.templateId; }
    } catch { /* */ }
    return null;
  },
  pickedLabel() { try { const v = JSON.parse(localStorage.getItem(this.PICK) || 'null'); return v && v.label || null; } catch { return null; } },
  setTemplate(id, label) {
    try { localStorage.setItem(this.PICK, JSON.stringify({ id, label: label || null })); localStorage.removeItem(this.KEY); } catch { /* */ }
  },

  // ---------- 데모 (가상 팀 · 가상 고객) ----------
  _loadDemo() {
    const want = this.pickedTemplate();
    if (!want) return { day: U.today(), templateId: null, reps: [], customers: [], activities: [], schedules: [] };   // 업종부터 고르기
    try {
      const d = JSON.parse(localStorage.getItem(this.KEY));
      if (d && d.day === U.today() && d.templateId === want) {   // 원래 단계 이름으로 저장돼 있어 회사 용어로 바꿔 보여 줌
        d.customers.forEach(c => { c.stage = Templates.fromCanon(c.templateId, c.stage); });
        d.activities = SalesStore.mapActs(d.activities || [], d.customers, 'show');
        return d;
      }
    } catch { /* */ }
    const d = this._demo(want); this._save(d); return d;
  },
  // ---------- 우리 회사 용어 (2026-12-10) ----------
  CO_KEY: 'sp_hq_tplEdit',   // 데모: 영업사원 데모 앱과 같은 기기 저장소를 같이 씀 (본사가 바꾸면 앱도 바뀜)
  _demoCoEdit() { try { const v = JSON.parse(localStorage.getItem(this.CO_KEY)); return v && typeof v === 'object' ? v : {}; } catch { return {}; } },
  /** 이 업종의 회사 용어 저장 (edit = Templates.cleanEdit 결과 · null = 처음 이름으로). 팀원 앱은 다음에 열 때부터 이 이름으로 보여요 */
  async setCompanyEdit(id, edit) {
    const d = this.data, all = Object.assign({}, this.live() ? (d.coEdit || {}) : this._demoCoEdit());
    if (this.live()) {
      const c = Store.client, rowId = (d.coRows || {})[id];
      if (rowId && edit) { const { error } = await c.from('sp_templates').update({ body: edit, updated_at: new Date().toISOString() }).eq('id', rowId); if (error) throw new Error('저장하지 못했어요: ' + error.message); }
      else if (!edit) {   // 처음 이름으로: 이 업종 회사 용어 줄을 모두 지움 (두 사람이 동시에 만들어 두 줄이 됐어도)
        const { error } = await c.from('sp_templates').delete().eq('company_id', Store.companyId).eq('base', id).is('owner_id', null);
        if (error) throw new Error('저장하지 못했어요: ' + error.message); if (d.coRows) delete d.coRows[id];
      }
      else if (edit) {
        const { data, error } = await c.from('sp_templates').insert({ company_id: Store.companyId, base: id, body: edit }).select('id').single();
        if (error) throw new Error('저장하지 못했어요: ' + error.message);
        d.coRows = Object.assign({}, d.coRows, { [id]: data.id });
      }
    }
    // 화면에 있는 고객 · 활동: 원래 이름으로 돌렸다가 새 이름으로
    d.customers.forEach(c => { c.stage = Templates.toCanon(c.templateId, c.stage); });
    d.activities = SalesStore.mapActs(d.activities, d.customers, 'save');
    if (edit) all[id] = edit; else delete all[id];
    Templates.setEdits(all);
    d.customers.forEach(c => { c.stage = Templates.fromCanon(c.templateId, c.stage); });
    d.activities = SalesStore.mapActs(d.activities, d.customers, 'show');
    d.coEdit = all;
    if (!this.live()) { try { localStorage.setItem(this.CO_KEY, JSON.stringify(all)); } catch { /* */ } }
    this._save();
  },

  /** 데모: 이 기기에 원래 단계 이름으로 저장 (회사 용어를 또 바꿔도 안 꼬이게) */
  _save(d) {
    if (this.live()) return;
    const x = d || this.data;
    try {
      const copy = Object.assign({}, x, { customers: x.customers.map(c => Object.assign({}, c, { stage: Templates.toCanon(c.templateId, c.stage) })), activities: SalesStore.mapActs(x.activities || [], x.customers, 'save') });
      localStorage.setItem(this.KEY, JSON.stringify(copy));
    } catch { /* */ }
  },
  _demo(tid) {
    const t = U.today(), tm = U.addDays(t, 1), T = Templates.get(tid), type = Templates.type(T).id;
    const names = [['박지훈', '성동·광진'], ['이서연', '강남'], ['김도윤', '송파'], ['정하린', '마포'], ['최민준', '영등포']];
    const reps = names.map(([n, area], i) => ({ id: 'r' + i, name: n, area, phone: '010-0000-10' + i + '0', linked: true }));
    const PEOPLE = ['오태민', '남궁진', '류하나', '표지원', '윤보람', '서동현', '길소영', '하승우', '변정우', '탁준영', '명수아', '도하늘', '권도영', '엄태준', '차서윤', '피주원', '국하린', '예민재', '한지성', '문채아', '배성호', '노은서', '심재윤', '홍다인', '구본혁', '석예린', '맹준수', '연가은', '편승호', '육다빈'];
    const SHOPS = ['성수 한식당', '뚝섬 분식', '왕십리 카페', '건대 고깃집', '성동 급식소', '강남 일식', '역삼 베이커리', '선릉 국밥', '삼성 중식당', '잠실 치킨', '송파 피자', '석촌 카페', '문정 샐러드', '합정 파스타', '망원 칼국수', '연남 타코', '상수 브런치', '여의도 한정식', '당산 냉면', '문래 이자카야', '영등포 김밥', '신길 족발', '대림 마라탕', '구로 백반', '가산 도시락', '신림 순대', '봉천 감자탕', '사당 해장국', '방배 스시', '서초 버거'];
    const COMPANIES = ['청운건설', '한결테크', '동아정밀', '미래물산', '대성산업', '삼호기계', '우리소프트', '가람물류', '새빛전자', '태평양식품', '누리텔레콤', '하나디자인', '정우금속', '보람제약', '세진화학', '한빛캐피탈', '나래항공', '한빛전자', '그린벤처스', '루이테크', '동해수산', '서울광고', '빛고을에너지', '산들교육', '바른의료', '온누리유통', '대한건설', '큰숲목재', '푸른바다', '제일정공'];
    const CLINICS = ['김민호 내과', '이수진 정형외과', '최현우 이비인후과', '성수 연세의원', '뚝섬 가정의학과', '강남 피부과', '역삼 소아과', '선릉 한의원', '삼성 내과', '잠실 정형외과', '송파 비뇨기과', '석촌 안과', '문정 치과', '합정 내과', '망원 소아과', '연남 피부과', '상수 이비인후과', '여의도 내과', '당산 정형외과', '문래 가정의학과', '영등포 한의원', '신길 내과', '대림 소아과', '구로 안과', '가산 의원', '신림 내과', '봉천 정형외과', '사당 이비인후과', '방배 피부과', '서초 내과'];
    const BARS = ['성수 포차', '한강 펍', '뚝섬 호프', '왕십리 이자카야', '건대 맥주집', '강남 와인바', '역삼 포차', '선릉 호프', '삼성 펍', '잠실 맥줏집', '송파 막걸리집', '석촌 이자카야', '문정 포차', '합정 펍', '망원 와인바', '연남 수제맥주', '상수 칵테일바', '여의도 호프', '당산 포차', '문래 펍', '영등포 막걸리집', '신길 호프', '대림 포차', '구로 맥주집', '가산 펍', '신림 포차', '봉천 호프', '사당 이자카야', '방배 와인바', '서초 펍'];
    const base = T.base || T.id;
    const people = type === 'route' ? (base === 'pharma' ? CLINICS : base === 'liquor' ? BARS : SHOPS) : type === 'b2b' ? COMPANIES : PEOPLE;
    const word = Templates.word(T, 'visit');
    const customers = [], activities = [], schedules = [];
    people.forEach((p, i) => {
      const r = reps[i % reps.length], st = T.stages[Math.min(T.stages.length - 1, [0, 1, 2, 1, 0, 2, 3, 1, 2, 4][i % 10])], ago = (i * 7) % 26;
      const fields = type === 'route' ? { cycle: ['매주', '2주', '한 달'][i % 3], unpaid: i % 4 === 0 ? 30 + i * 5 : 0 } : type === 'b2b' ? { amount: 500 + (i * 370) % 5000, chance: ['10%', '30%', '50%', '70%', '90%'][i % 5] } : {};
      const c = { id: 'c' + i, repId: r.id, templateId: tid, name: p, phone: '', stage: st, fields, stageAt: U.addDays(t, -ago), lastActivityAt: U.addDays(t, -((i * 5) % 70)), birthday: null, owner: 'company', source: i % 4 ? 'manual' : 'hq', nextContact: null, address: HQ_DEMO_ADDR[i % HQ_DEMO_ADDR.length] };
      const NOTES = ['보험료 부담된다고 함', '다음 달에 다시 보자고 함', '경쟁사 견적도 받는 중', '가족과 상의한다고 함', '샘플 반응 좋음', '단가 조금 더 맞춰 달라고 함'];
      if (type === 'route') {
        fields.__grade = ['A', 'B', 'C'][i % 3];
        if (fields.unpaid) { fields.__ar = [{ d: U.addDays(t, -(8 + i * 3)), a: fields.unpaid }]; if (i === 8) fields.__miss = 2; }
      }
      if (type === 'b2b' && i % 3 === 0) fields.__people = [{ name: '박 상무', role: '결정권자', met: i % 2 === 0, side: '' }, { name: '이 과장', role: '실무', met: true, side: 'ours' }];
      if (type === 'personal' && i % 5 === 0 && i > 0) fields.referrer = people[i - 5];
      if (i % 7 === 3) c.nextContact = { date: U.addDays(t, -2), task: '약속한 연락' };
      if (i % 4 === 1) activities.push({ id: 'n' + i, customerId: c.id, repId: r.id, kind: 'memo', date: U.addDays(t, -((i * 5) % 70)), by: 'user', body: { text: NOTES[i % NOTES.length] } });
      if (type === 'route') for (let k = 0; k < (3 - i % 3); k++) activities.push({ id: `v${i}-${k}`, customerId: c.id, repId: r.id, kind: 'visit', date: U.addDays(t, -(k * 6 + (i % 5))), by: 'user', body: { tags: [['만남'], ['못 만남'], ['만남', '신제품 관심']][k % 3] } });
      customers.push(c);
      if (ago < 20) activities.push({ id: 'a' + i, customerId: c.id, repId: r.id, kind: 'stage', date: c.stageAt, by: i % 3 ? 'user' : 'auto', body: { from: T.stages[Math.max(0, T.stages.indexOf(st) - 1)], to: st } });
      if (i % 3 === 0) activities.push({ id: 'm' + i, customerId: c.id, repId: r.id, kind: 'call', date: U.addDays(t, -(i % 3)), by: 'user', body: { minutes: 3 + (i % 9), result: ['good', 'hold', 'later'][i % 3] } });
    });
    const slot = ['09:30', '11:00', '14:00', '16:30'];
    reps.forEach((r, ri) => {
      const mine = customers.filter(c => c.repId === r.id);
      mine.slice(0, 2 + (ri % 3)).forEach((c, k) => schedules.push({ id: `s${ri}${k}`, repId: r.id, title: `${c.name} ${word}`, category: 'external', date: t, start: slot[k], end: slot[k].replace(/^(\d\d)/, h => String(Number(h) + 1).padStart(2, '0')), location: `${r.area} 일대`, mode: 'car', travelMin: 20, bufferMin: 10, visibility: 'normal', status: 'scheduled', ackAt: t, createdBy: 'ceo', briefing: { customerId: c.id, who: c.name } }));
      if (ri % 2 === 0) schedules.push({ id: `n${ri}`, repId: r.id, title: `${mine[mine.length - 1].name} ${word}`, category: 'external', date: tm, start: '10:00', end: '11:00', location: `${r.area} 일대`, mode: 'car', travelMin: 20, bufferMin: 10, visibility: 'normal', status: 'scheduled', ackAt: null, createdBy: 'secretary', briefing: { customerId: mine[mine.length - 1].id, who: mine[mine.length - 1].name, purpose: '본사 배정 루트' } });
    });
    // 팀 달력용: 앞뒤 4주 평일 방문 일정 (지난 건 끝남 · 하나씩은 기록 없음)
    const SL = ['09:30', '10:30', '11:30', '14:00', '15:00', '16:30'];
    for (let k = -24; k <= 24; k++) {
      const day = U.addDays(t, k), dw = new Date(day + 'T12:00:00').getDay();
      if (!k || k === 1 || dw === 0 || dw === 6) continue;
      reps.forEach((r, ri) => {
        const mine = customers.filter(c => c.repId === r.id), n = 1 + ((ri + k + 30) % 3 === 0 ? 1 : 0) + (ri === 1 && k % 2 ? 1 : 0);
        for (let j = 0; j < n; j++) {
          const c = mine[(k + 30 + j * 3 + ri) % mine.length], st = SL[(ri + j * 2 + (k + 30)) % SL.length];
          schedules.push({ id: `m${ri}_${k + 30}_${j}`, repId: r.id, title: `${c.name} ${word}`, category: 'external', date: day, start: st, end: st.replace(/^(\d\d)/, h => String(Number(h) + 1).padStart(2, '0')),
            location: c.address || `${r.area} 일대`, mode: 'car', travelMin: 20, bufferMin: 10, visibility: 'normal', status: k < 0 ? 'done' : 'scheduled', ackAt: t, createdBy: (k + ri) % 9 === 0 ? 'secretary' : 'ceo', briefing: { customerId: c.id, who: c.name } });
          if (k < 0 && (k + ri + j) % 6 !== 0) activities.push({ id: `mv${ri}_${k + 30}_${j}`, customerId: c.id, repId: r.id, kind: type === 'route' ? 'visit' : 'memo', date: day, by: 'user', body: type === 'route' ? { tags: ['만남'] } : { text: '방문 상담 · 다음에 다시 보기로' } });   // 지난 방문 대부분은 기록 남김 (몇 건만 '기록 없음')
        }
      });
    }
    activities.sort((a, b) => (a.date < b.date ? 1 : -1));
    // 매물 (매물 중개 업종): 예시 매물을 팀원에게 나눠 줌 · 고객 몇 명에게 '찾는 조건'
    let listings = [];
    if (Templates.listing(T) && typeof Samples !== 'undefined') {
      const ex = Samples.build(T, t, new Date()).listings || [];
      listings = ex.map((l, i) => Object.assign({ id: 'l' + i, templateId: tid, repId: reps[i % reps.length].id }, l));
      const wants = Samples.build(T, t, new Date()).customers.map(c => c.fields).filter(f => f.want);
      customers.forEach((c, i) => { const f = wants[i % Math.max(1, wants.length)]; if (f && i % 2 === 0) { c.fields.want = f.want; if (f.side) c.fields.side = f.side; } });
    }
    return { day: t, templateId: tid, reps, customers, activities, schedules, listings };
  },

  // ---------- 본사가 하는 일 ----------
  /** 팀원이 쓰는 업종 (모르면 회사 업종). 배정한 고객이 팀원 앱에서 보이려면 팀원 업종으로 넣어야 해요 (2026-12-10) */
  repTemplate(repId) { const r = (this.data.reps || []).find(x => x.id === repId); return (r && r.templateId) || this.data.templateId; },
  /** 회사 고객을 팀원에게 배정 — 단계가 팀원 업종에 없으면 맞춰 바꿈 */
  async assignCustomer({ repId, name, phone, stage }) {
    const d = this.data, today = U.today(), tid = this.repTemplate(repId);
    if (!Templates.has(tid)) throw new Error('회사 업종을 먼저 골라 주세요.');
    const to = Templates.get(tid);
    if (!to.stages.includes(stage)) stage = Templates.has(d.templateId) ? Templates.mapStage(Templates.get(d.templateId), to, stage) : to.stages[0];
    const c = { id: this.newId(), repId, templateId: tid, name, phone: phone || '', stage, stageAt: today, lastActivityAt: today, fields: {}, birthday: null, owner: 'company', source: 'hq', nextContact: { date: U.addDays(today, 1), task: '본사 배정 고객 · 첫 연락' } };
    if (this.live()) {
      const row = Object.assign(SalesStore.toRow(c), { rep_id: repId, company_id: Store.companyId, owner: 'company', source: 'hq' });
      const { error } = await Store.client.from('sp_customers').insert(row);
      if (error) throw new Error('배정하지 못했어요: ' + error.message);
    }
    d.customers.push(c); this._save(); return c;
  },

  /** 회사 고객 지우기 · 되살리기 (2026-12-25) — 30일 안에는 되살릴 수 있고, 지나면 완전히 지움. 영업사원 앱에서도 함께 사라짐 */
  goneLeft(c) { return Math.max(0, SalesStore.GONE_DAYS - Math.round((Date.parse(U.today()) - Date.parse(c.fields.__gone)) / 864e5)); },
  /** 고객 칸을 서버에서 다시 읽음 (그 사이 영업사원이 고친 것을 덮지 않게) */
  async _fields(c) {
    if (!this.live()) return c.fields;
    const { data, error } = await Store.client.from('sp_customers').select('fields').eq('id', c.id).maybeSingle();
    if (error || !data) throw new Error('고객을 다시 읽지 못했어요' + (error ? ': ' + error.message : ''));
    return data.fields || {};
  },
  async trash(c) {
    const d = this.data, fields = Object.assign({}, await this._fields(c), { __gone: U.today() });
    if (this.live()) { const { data, error } = await Store.client.from('sp_customers').update({ fields }).eq('id', c.id).select('id'); if (error || !data.length) throw new Error('지우지 못했어요' + (error ? ': ' + error.message : '')); }
    c.fields = fields; d.gone = (d.gone || []).concat([c]); d.customers = d.customers.filter(x => x.id !== c.id); this._save();
  },
  async untrash(id) {
    const d = this.data, c = (d.gone || []).find(x => x.id === id); if (!c) return;
    const fields = Object.assign({}, await this._fields(c)); delete fields.__gone; delete fields.__goneSch;
    if (this.live()) { const { data, error } = await Store.client.from('sp_customers').update({ fields }).eq('id', id).select('id'); if (error || !data.length) throw new Error('되살리지 못했어요' + (error ? ': ' + error.message : '')); }
    c.fields = fields; d.gone = d.gone.filter(x => x !== c); d.customers.push(c); this._save();
  },
  async purge(ids) {
    if (!ids.length) return 0;
    let left = 0;   // 권한이 없어 못 지운 일정 (아직 연결 안 된 영업사원 달력)
    const d = this.data, sch = d.schedules.filter(s => s.briefing && ids.includes(s.briefing.customerId)).map(s => s.id);
    if (this.live()) {
      const r = await Store.client.from('sp_schedules').delete().in('briefing->>customerId', ids).select('id'); if (r.error) throw new Error('일정을 지우지 못했어요: ' + r.error.message);
      const done = new Set(r.data.map(x => x.id)); left = sch.filter(id => !done.has(id)).length;
      const { error } = await Store.client.from('sp_customers').delete().in('id', ids); if (error) throw new Error('지우지 못했어요: ' + error.message);
    }
    d.gone = (d.gone || []).filter(c => !ids.includes(c.id)); d.schedules = d.schedules.filter(s => !sch.includes(s.id)); d.activities = d.activities.filter(a => !ids.includes(a.customerId)); this._save();
    return left;
  },

  /** 방문 루트 보내기 → 팀원 일정(확인 대기) + 세일즈톡 알림 */
  /** 같은 번호로 이미 있는 회사 고객 (2026-12-27) */
  dupOf(phone) { const n = v => String(v || '').replace(/\D/g, ''), d = n(phone); return d.length >= 9 ? this.data.customers.find(c => n(c.phone) === d) || null : null; },
  /** 보내기 전에 확인할 것: 루트 안에서 겹침 · 이동 시간 부족 · 그날 이미 있는 일정과 겹침 (2026-12-27) → 알려 줄 글 목록 */
  async routeWarn(repId, date, stops) {
    if (this.live()) try { await this.ensureRange(date, date); } catch { }   // 멀리 있는 날은 일정을 더 불러와서 비교
    const mn = v => { const [h, m] = String(v).split(':').map(Number); return h * 60 + m; }, hm = v => `${String(Math.floor(v / 60)).padStart(2, '0')}:${String(v % 60).padStart(2, '0')}`, out = [];
    const list = stops.map(s => { const a = mn(s.start), c = this.data.customers.find(x => x.id === s.customerId); return { a, b: Math.min(a + 60, 1439), go: Number(s.travelMin) || 0, name: c ? c.name : '고객' }; }).sort((x, y) => x.a - y.a);
    list.forEach((s, i) => { const p = list[i - 1]; if (!p) return;
      if (s.a < p.b) out.push(`${hm(p.a)} ${p.name} · ${hm(s.a)} ${s.name} 시간이 겹쳐요 (한 곳에 1시간으로 계산)`);
      else if (s.a - s.go < p.b) out.push(`${p.name}에서 ${hm(p.b)}에 끝나면 ${hm(s.a)} ${s.name}까지 이동 ${s.go}분이 모자라요`); });
    const had = this.data.schedules.filter(s => s.repId === repId && s.date === date && s.status !== 'cancelled' && s.start && s.end);
    list.forEach(s => { const h = had.find(x => mn(x.start) < s.b && mn(x.end) > s.a); if (h) out.push(`${hm(s.a)} ${s.name} — 그 시간에 이미 일정이 있어요 (${h.start}~${h.end})`); });
    return out;
  },

  async sendRoute(repId, date, stops) {
    const d = this.data, rep = d.reps.find(r => r.id === repId);
    if (this.live() && rep && !rep.linked) throw new Error(`${rep.name}님과 아직 연결되지 않았어요. '계정 관리'에서 연결한 뒤 보낼 수 있어요`);
    const list = stops.map(s => {
      const c = d.customers.find(x => x.id === s.customerId);
      const [h, m] = s.start.split(':').map(Number), e = Math.min(h * 60 + m + 60, 23 * 60 + 59);
      return { id: U.uid(), repId, title: `${c ? c.name : '고객'} 방문`, category: 'external', date, start: s.start, end: `${String(Math.floor(e / 60)).padStart(2, '0')}:${String(e % 60).padStart(2, '0')}`,
        location: s.location || '', mode: 'car', travelMin: Number(s.travelMin) || 20, bufferMin: 10, visibility: 'normal', status: 'scheduled', ackAt: null, createdBy: 'secretary',
        briefing: { customerId: c ? c.id : null, who: c ? c.name : '', purpose: '본사 배정 루트' } };
    });
    if (this.live()) {
      const rows = list.map(s => ({ id: s.id, ceo_id: repId, title: s.title, category: s.category, date: s.date, start_time: s.start, end_time: s.end, location: s.location || null,
        mode: s.mode, travel_min: s.travelMin, buffer_min: s.bufferMin, visibility: 'normal', briefing: s.briefing, status: 'scheduled', created_role: 'secretary' }));
      const { error } = await Store.client.from('sp_schedules').insert(rows);
      if (error) throw new Error('루트를 보내지 못했어요: ' + error.message);
      await Store.client.from('sp_messages').insert({ ceo_id: repId, sender_id: Store.user.id, sender_role: 'secretary',
        body: `${date.slice(5).replace('-', '/')} 방문 루트 ${list.length}곳을 보냈어요. 홈에서 확인해 주세요.`, ref_id: 'brief:' + date });
    }
    d.schedules.push(...list); this._save(); return list;
  },
};
if (typeof module !== 'undefined') module.exports = HqStore;
