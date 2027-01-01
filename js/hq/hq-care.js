/* =========================================
   세일즈플래너 — 본사 · 팀장 고객 관리 화면 (영업사원 앱 시안 13개의 팀 버전)
   고객 온도(팀 전체) · 팀원 효율(이번 주) · 업종별: 관리 일정 · 소개 / 방문 비중 · 미수금 / 팀 수주
   계산은 영업사원 앱과 같은 js/shared/care.js — 숫자가 앱과 똑같이 나와요
   ========================================= */
const HqCare = {
  T: () => Hq.tpl(),
  ty() { return Templates.type(this.T()).id; },
  d: () => HqStore.data,
  esc: s => U.esc(s),
  md: d => String(d || '').slice(5).replace('-', '.'),
  won: n => Number(n || 0).toLocaleString('ko-KR'),
  man: n => (Math.round(Number(n || 0) * 10) / 10).toLocaleString('ko-KR'),
  of(repId) { return this.d().customers.filter(c => c.repId === repId); },
  rep(id) { return Hq.repName(id); },

  /** 왼쪽 메뉴 (업종에 따라 달라짐) */
  views() {
    const v = [['today', '오늘 현황'], ['cal', '팀 달력'], ['temp', '고객 온도'], ['team', '팀원 효율']];
    const ty = this.ty();
    if (ty === 'personal') v.push(['care', '관리 일정 · 소개']);
    if (ty === 'route') v.push(['route', '방문 비중 (A·B·C)'], ['ar', '미수금']);
    if (ty === 'b2b') v.push(['pipe', '팀 수주 · 딜']);
    if (Templates.listing(this.T())) v.splice(3, 0, ['listing', '팀 매물 · 짝 맞추기']);   // 중고차 · 부동산 · 분양 (2026-12-09)
    v.push(['docs', '서류함 · 검색'], ['quote', '견적서 만들기']);   // 2026-12-16 컴퓨터 · 드라이브 파일 연동
    return v;
  },
  main(view) {
    try { return ({ temp: () => this.temp(), team: () => this.team(), care: () => this.care(), route: () => this.route(), ar: () => this.ar(), pipe: () => this.pipe(), listing: () => this.listing(), cal: () => HqCal.view(), docs: () => DocsUI.view(), quote: () => QuoteUI.view() })[view](); }
    catch (e) { console.error(e); return `<p class="hq-err">화면을 그리지 못했어요: ${this.esc(e.message)}</p>`; }
  },
  head(title, sub) { return `<div class="hq-head"><div><div class="hq-muted">${this.esc(sub || '')}</div><h1>${this.esc(title)}</h1></div></div>`; },
  custBtn(c, extra) { return `<button class="hq-linkbtn" data-hqc="cust" data-id="${this.esc(c.id)}"><b>${this.esc(c.name)}</b>${extra ? ` <span class="hq-muted">${extra}</span>` : ''}</button>`; },
  unit() { return this.ty() === 'personal' ? '명' : '곳'; },   // 고객은 명 · 거래처는 곳 (2026-12-28)
  chip(tp) { return `<em class="hq-temp ${tp.level}">${tp.label} ${tp.score}</em>`; },

  // ───────── 팀 매물 · 짝 맞추기 (중고차 · 부동산 · 분양) ─────────
  // 팀원 한 명의 매물이 다른 팀원 고객이 찾던 것일 수 있어요 → 팀 전체로 짝을 맞춰 보여 줌
  listing() {
    const t = this.T(), d = this.d(), e = this.esc, td = U.today(), cfg = Templates.listing(t);
    const L = (d.listings || []).filter(l => !l.templateId || l.templateId === t.id || l.templateId === d.templateId);
    const sm = Listing.summary(L, td, cfg.staleDays);
    const repName = id => (d.reps.find(r => r.id === id) || {}).name || '—';
    const open = L.filter(l => l.status !== 'sold');
    const rows = open.map(l => ({ l, b: Listing.buyersFor(l, d.customers, t), age: Listing.age(l, td) }))
      .sort((a, b) => (b.b.length - a.b.length) || (b.age - a.age));
    const cross = rows.reduce((n, r) => n + r.b.filter(c => c.repId !== r.l.repId).length, 0);
    const perRep = d.reps.map(r => { const mine = L.filter(l => l.repId === r.id); const s = Listing.summary(mine, td, cfg.staleDays); return { r, s }; });
    const photo = l => { const p = ((l.fields || {}).__photos || [])[0]; return p ? `<img class="hq-lthumb" src="${e(p.u)}" alt="">` : ''; };
    return `${this.head('팀 매물 · 짝 맞추기', `${cfg.noun} ${sm.open}${cfg.unit} ${cfg.deal || '판매'} 중 · 팀원 고객과 짝 맞춤`)}
      <div class="hq-kpis">
        <div class="hq-kpi"><small>${cfg.deal || '판매'} 중</small><b>${sm.open}</b><span class="hq-muted">계약 중 ${sm.hold}</span></div>
        <div class="hq-kpi ${sm.stale ? 'warn' : ''}"><small>${cfg.staleDays}일 넘은 ${e(cfg.noun)}</small><b>${sm.stale}</b><span class="hq-muted">가격 다시 보기</span></div>
        <div class="hq-kpi"><small>이번 달 ${cfg.deal || '판매'}</small><b>${sm.soldMonth}</b><span class="hq-muted">팀 전체</span></div>
        <div class="hq-kpi"><small>다른 팀원 고객과 맞음</small><b>${cross}</b><span class="hq-muted">팀 안에서 이어 주기</span></div>
      </div>
      <section class="hq-card"><h2>${e(cfg.noun)}마다 찾던 고객 <span class="hq-muted">많은 순</span></h2>
        <div class="hq-scroll"><table class="hq-table"><thead><tr><th>${e(cfg.noun)}</th><th>담당</th><th>들어온 지</th><th>찾던 고객 (담당)</th></tr></thead><tbody>
        ${rows.length ? rows.map(({ l, b, age }) => `<tr><td>${photo(l)}<b>${e(l.title)}</b><br><span class="hq-muted">${e(Listing.line(l).split(' · ').slice(1).join(' · '))}${l.status === 'hold' ? ' · 계약 중' : ''}</span></td>
          <td>${e(repName(l.repId))}</td><td class="${age >= cfg.staleDays ? 'hq-bad' : ''}">${age}일</td>
          <td>${b.length ? b.slice(0, 4).map(c => `${this.custBtn(c, '(' + e(repName(c.repId)) + (c.repId !== l.repId ? ' · 다른 팀원' : '') + ')')}`).join('<br>') + (b.length > 4 ? `<br><span class="hq-muted">외 ${b.length - 4}명</span>` : '') : '<span class="hq-muted">없음</span>'}</td></tr>`).join('')
          : `<tr><td colspan="4" class="hq-muted">아직 팀원이 등록한 ${e(U.jo(cfg.noun, '이', '가'))} 없어요</td></tr>`}
        </tbody></table></div>
        <p class="hq-muted">'다른 팀원' 표시는 매물 담당과 고객 담당이 달라요 — 두 사람을 이어 주면 팀 안에서 계약이 나요</p>
      </section>
      <section class="hq-card"><h2>팀원별</h2>
        <div class="hq-scroll"><table class="hq-table"><thead><tr><th>팀원</th><th>${cfg.deal || '판매'} 중</th><th>${cfg.staleDays}일 넘음</th><th>이번 달 ${cfg.deal || '판매'}</th></tr></thead><tbody>
        ${perRep.map(({ r, s }) => `<tr><td>${e(r.name)}</td><td>${s.open}</td><td class="${s.stale ? 'hq-bad' : ''}">${s.stale}</td><td>${s.soldMonth}</td></tr>`).join('')}
        </tbody></table></div></section>`;
  },

  // ───────── 고객 온도 (팀 전체) ─────────
  temp() {
    const t = this.T(), td = U.today(), d = this.d(), e = this.esc;
    const rows = d.customers.map(c => ({ c, tp: Care.temp(t, c, d.activities, td) }));
    const n = { hot: 0, warm: 0, cool: 0 }, lb = Lost.board(d.customers, td); rows.forEach(r => n[r.tp.level]++);
    const cooling = rows.filter(r => r.tp.cooling).sort((a, b) => b.tp.idle - a.tp.idle);
    const hot = rows.filter(r => r.tp.level === 'hot').sort((a, b) => b.tp.score - a.tp.score);
    const late = d.customers.filter(c => c.nextContact && c.nextContact.date < td && Care._d.diff(td, c.nextContact.date) <= 30);
    const memo = c => { const m = Care.memos(c, d.activities, 1)[0]; return m ? m.text : ''; };
    return `${this.head('고객 온도', `팀 전체 ${Hq.noun()} ${d.customers.length}${this.unit()} · 최근 연락 · 통화 반응 · 단계 · 남은 날짜로 자동 계산`)}
      ${(d.gone || []).length ? `<p><button class="hq-btn" data-hqc="gone">지운 ${e(Hq.noun())} ${d.gone.length}</button></p>` : ''}
      <div class="hq-kpis">
        <div class="hq-kpi dark"><span>뜨거움</span><b>${n.hot}</b><small>이번 주 성과 가능성 높음</small></div>
        <div class="hq-kpi"><span>따뜻함</span><b>${n.warm}</b><small>챙길 날이 다가옴</small></div>
        <div class="hq-kpi"><span>식는 중</span><b class="${cooling.length ? 'hq-cool' : ''}">${cooling.length}</b><small>진행 중인데 7일 넘게 연락 없음</small></div>
        <div class="hq-kpi"><span>지난 약속</span><b>${late.length}</b><small>정한 날짜에 연락 못 함</small></div>
      </div>
      <div class="hq-cols">
        <section class="hq-card hq-wide"><h2>식고 있는 ${e(Hq.noun())} <span class="hq-muted">오래 연락 못 한 순</span></h2>
          <div class="hq-scroll"><table class="hq-table"><thead><tr><th>${e(Hq.noun())}</th><th>담당</th><th>단계</th><th>연락 없음</th><th>마지막 기록</th></tr></thead><tbody>
          ${cooling.slice(0, 12).map(({ c, tp }) => `<tr><td>${this.custBtn(c)}</td><td>${e(this.rep(c.repId))}</td><td>${e(c.stage)}</td><td class="num hq-cool">${tp.idle}일</td><td class="hq-muted">${e(memo(c).slice(0, 34))}</td></tr>`).join('') || `<tr><td colspan="5" class="hq-muted">식고 있는 ${e(U.jo(Hq.noun(), '이', '가'))} 없어요</td></tr>`}
          </tbody></table></div></section>
        <section class="hq-card"><h2>뜨거운 ${e(Hq.noun())} <span class="hq-muted">${hot.length}</span></h2>
          ${hot.slice(0, 8).map(({ c, tp }) => `<div class="hq-act"><span>${this.custBtn(c, `${e(this.rep(c.repId))} · ${e(c.stage)}`)}</span>${this.chip(tp)}</div>`).join('') || '<p class="hq-muted">아직 없어요</p>'}
        </section>
      </div>
      ${lb.total ? `<section class="hq-card"><h2>놓친 이유 <span class="hq-muted">최근 1년 · ${lb.total}${this.unit()}${lb.back ? ` · 다시 살린 ${e(Hq.noun())} ${lb.back}${this.unit()}` : ''}</span></h2>
        ${lb.why.map(w => `<div class="hq-tbar"><span>${e(w.name)}</span><i><u class="warm" style="width:${w.n * 100 / lb.total}%"></u></i><b>${w.n}</b></div>`).join('')}</section>` : ''}
      <section class="hq-card"><h2>팀원별 온도 <span class="hq-muted">식는 ${e(U.jo(Hq.noun(), '이', '가'))} 많은 팀원부터 챙겨 주세요</span></h2>
        ${Hq.repsSorted().map(r => { const mine = rows.filter(x => x.c.repId === r.id), k = l => mine.filter(x => x.tp.level === l).length, tot = Math.max(1, mine.length);
          return `<div class="hq-tbar"><span>${e(r.name)}</span><i><u class="hot" style="width:${k('hot') * 100 / tot}%"></u><u class="warm" style="width:${k('warm') * 100 / tot}%"></u><u class="cool" style="width:${k('cool') * 100 / tot}%"></u></i><b>${k('hot')} · ${k('warm')} · <em class="hq-cool">${k('cool')}</em></b></div>`; }).join('')}
        <p class="hq-muted">뜨거움 · 따뜻함 · 식는 중</p></section>`;
  },

  // ───────── 팀원 효율 (이번 주) ─────────
  weekOf(r) { return Care.week(this.T(), this.of(r.id), this.d().activities, U.today()); },
  team() {
    const t = this.T(), td = U.today(), e = this.esc, d = this.d();
    const rows = Hq.repsSorted().map(r => ({ r, w: this.weekOf(r), cool: this.of(r.id).filter(c => Care.temp(t, c, d.activities, td).cooling).length }));
    const sum = k => rows.reduce((n, x) => n + x.w[k], 0);
    const saved = sum('saved');
    return `${this.head('팀원 효율 · 이번 주', `${this.md(Care.weekStart(td))}~${this.md(td)} · 팀원이 따로 보고서를 쓰지 않아도 기록에서 모여요`)}
      <div class="hq-kpis">
        <div class="hq-kpi dark"><span>팀이 아낀 시간 (추정)</span><b>${Math.floor(saved / 60)}시간 ${saved % 60}분</b><small>기록 · 일정 계산 · 메시지 초안 기준</small></div>
        <div class="hq-kpi"><span>연락한 ${e(Hq.noun())}</span><b>${sum('contacts')}</b><small>지난주 ${sum('last')}</small></div>
        <div class="hq-kpi"><span>놓친 약속</span><b>${sum('missed')}</b><small>정한 날짜가 지났는데 연락 없음</small></div>
        <div class="hq-kpi"><span>통화 · 메시지 · 방문</span><b>${sum('calls')} · ${sum('msgs')} · ${sum('visits')}</b><small>이번 주</small></div>
      </div>
      <section class="hq-card"><h2>팀원별 <span class="hq-muted">놓친 약속 · 식는 ${e(U.jo(Hq.noun(), '이', '가'))} 많은 순</span></h2>
        <div class="hq-scroll"><table class="hq-table"><thead><tr><th>팀원</th><th>연락</th><th>지난주</th><th>놓친 약속</th><th>식는 ${e(Hq.noun())}</th><th>통화</th><th>메시지</th><th>방문</th><th>단계 이동</th></tr></thead><tbody>
        ${rows.sort((a, b) => (b.w.missed + b.cool) - (a.w.missed + a.cool)).map(({ r, w, cool }) => `<tr><td><b>${e(r.name)}</b></td><td class="num">${w.contacts}</td><td class="num hq-muted">${w.last}</td>
          <td class="num">${w.missed ? `<em class="hq-tag warn">${w.missed}</em>` : '0'}</td><td class="num">${cool ? `<em class="hq-tag cool">${cool}</em>` : '0'}</td>
          <td class="num">${w.calls}</td><td class="num">${w.msgs}</td><td class="num">${w.visits}</td><td>${e(Object.entries(w.moves).map(([k, v]) => `${k} ${v}`).join(' · ') || '—')}</td></tr>`).join('') || '<tr><td colspan="9" class="hq-muted">팀원이 아직 없어요</td></tr>'}
        </tbody></table></div></section>
      <section class="hq-card"><h2>팀 주간 보고 <span class="hq-muted">자동 작성 · 위에 올릴 때 그대로</span></h2>
        <pre class="hq-invite" id="hqWeek">${e(this.teamReport(rows))}</pre>
        <div class="hq-btns"><button class="hq-btn hq-dark" data-hqc="copyweek">복사</button></div></section>`;
  },
  teamReport(rows) {
    const td = U.today(), t = this.T(), d = this.d();
    const sum = k => rows.reduce((n, x) => n + x.w[k], 0);
    const win = Templates.winStage(t);
    const byId = new Map(d.customers.map(c => [c.id, c]));   // 고객마다 그 고객 업종의 성사 단계로 셈
    const wins = d.activities.filter(a => a.kind === 'stage' && a.body && a.date >= Care.weekStart(td) && a.body.to === Templates.winStage(Hq.tplOf(byId.get(a.customerId)))).length;
    const L = [`[팀 주간 보고 · ${this.md(Care.weekStart(td))}~${this.md(td)}]`,
      `■ 연락한 ${Hq.noun()} ${sum('contacts')}${this.unit()} (지난주 ${sum('last')}) · 통화 ${sum('calls')} · 메시지 ${sum('msgs')} · 방문 ${sum('visits')}`,
      `■ '${win}' 도달 ${wins}건 · 놓친 약속 ${sum('missed')}건`];
    const worst = rows.filter(x => x.w.missed + x.cool > 0).sort((a, b) => (b.w.missed + b.cool) - (a.w.missed + a.cool)).slice(0, 2);
    if (worst.length) L.push('■ 챙길 팀원: ' + worst.map(x => `${x.r.name}(놓친 약속 ${x.w.missed} · 식는 ${Hq.noun()} ${x.cool})`).join(', '));
    if (this.ty() === 'b2b') { const p = Care.pipeline(t, d.customers, d.activities, td, 0); L.push(`■ 이번 달 예상 수주 ${this.won(p.expected)}만 원`); }
    if (this.ty() === 'route') { const r = Care.receivables(d.customers, d.activities, td); L.push(`■ 받을 돈 ${this.man(r.total)}만 원 · 60일 넘음 ${this.man(r.over)}만 원`); }
    return L.join('\n');
  },

  // ───────── 개인형: 관리 일정 · 소개 ─────────
  care() {
    const t = this.T(), td = U.today(), d = this.d(), e = this.esc;
    const due = d.customers.flatMap(c => Care.careSteps(t, c, d.activities, td).filter(s => s.state === 'due').map(s => ({ c, s })));
    const refs = Care.referrals(t, d.customers), lift = Care.referralLift(t, d.customers);
    return `${this.head('관리 일정 · 소개', '계약 뒤 연락이 끊기지 않게 · 소개는 공짜 영업')}
      <div class="hq-kpis">
        <div class="hq-kpi dark"><span>관리 연락할 때</span><b>${due.length}</b><small>계약 후 관리 일정이 됐는데 아직 연락 없음</small></div>
        <div class="hq-kpi"><span>소개로 온 ${e(Hq.noun())}</span><b>${refs.reduce((n, x) => n + x.kids.length, 0)}</b><small>소개해 준 분 ${refs.length}명</small></div>
        <div class="hq-kpi"><span>소개 계약률</span><b>${lift ? lift.ref + '%' : '—'}</b><small>${lift ? `그 밖 ${lift.other}%` : '3명 넘게 모이면 비교'}</small></div>
      </div>
      <div class="hq-cols">
        <section class="hq-card hq-wide"><h2>관리 연락할 때 <span class="hq-muted">팀원 앱 '오늘 연락할 사람'에도 떠 있어요</span></h2>
          <div class="hq-scroll"><table class="hq-table"><thead><tr><th>${e(Hq.noun())}</th><th>담당</th><th>관리 일정</th><th>날짜</th></tr></thead><tbody>
          ${due.slice(0, 15).map(({ c, s }) => `<tr><td>${this.custBtn(c)}</td><td>${e(this.rep(c.repId))}</td><td>${e(s.label)}</td><td class="num">${this.md(s.date)}</td></tr>`).join('') || '<tr><td colspan="4" class="hq-muted">밀린 관리 연락이 없어요</td></tr>'}
          </tbody></table></div></section>
        <section class="hq-card"><h2>소개를 많이 해 준 분</h2>
          ${refs.slice(0, 8).map((x, i) => `<div class="hq-act"><b>${i + 1}</b><span>${x.customer ? this.custBtn(x.customer) : `<b>${e(x.name)}</b>`} <span class="hq-muted">소개 ${x.kids.length} · 계약 ${x.wins}</span></span></div>`).join('') || '<p class="hq-muted">고객 카드의 \'소개해 준 분\'이 채워지면 모여요</p>'}
        </section>
      </div>`;
  },

  // ───────── 순회형: 방문 비중 · 미수금 ─────────
  route() {
    const t = this.T(), td = U.today(), d = this.d(), e = this.esc;
    const all = Care.visitMix(d.customers, d.activities, td);
    const bar = m => `<div class="hq-mix"><span class="a" style="flex:${m.A || 0.01}">A ${m.A}%</span><span class="b" style="flex:${m.B || 0.01}">B ${m.B}%</span><span class="c" style="flex:${m.C || 0.01}">C ${m.C}%</span></div>`;
    return `${this.head('방문 비중 · A·B·C', '이번 달 방문이 중요한 거래처에 가고 있는지 · A급 목표 50%')}
      <section class="hq-card"><h2>팀 전체 <span class="hq-muted">방문 ${all.n}번</span></h2>${bar(all)}
        ${all.cBias ? '<p class="hq-err">가기 편한 C급에 시간이 많이 가고 있어요</p>' : ''}</section>
      <section class="hq-card"><h2>팀원별</h2>
        <div class="hq-scroll"><table class="hq-table"><thead><tr><th>팀원</th><th style="width:45%">A · B · C 비중</th><th>방문</th><th>3주째 못 간 A급</th></tr></thead><tbody>
        ${Hq.repsSorted().map(r => { const m = Care.visitMix(this.of(r.id), d.activities, td);
          return `<tr><td><b>${e(r.name)}</b></td><td>${bar(m)}</td><td class="num">${m.n}</td><td>${m.warn.length ? m.warn.slice(0, 3).map(w => this.custBtn(w.c)).join(' ') : '—'}</td></tr>`; }).join('')}
        </tbody></table></div></section>`;
  },
  ar() {
    const td = U.today(), d = this.d(), e = this.esc, r = Care.receivables(d.customers, d.activities, td);
    const bar = `<div class="hq-mix ar"><span class="a" style="flex:${r.b30 || 0.01}">30일 안 ${this.man(r.b30)}만</span><span class="b" style="flex:${r.b60 || 0.01}">31~60일 ${this.man(r.b60)}만</span><span class="c" style="flex:${r.over || 0.01}">60일 넘음 ${this.man(r.over)}만</span></div>`;
    return `${this.head('미수금', `거래처 ${r.n}곳 · 오래된 외상부터 · 위험 신호는 폐업 전 흔한 모습`)}
      <div class="hq-kpis"><div class="hq-kpi dark"><span>받을 돈</span><b>${this.man(r.total)}만 원</b><small>${r.n}곳</small></div>
        <div class="hq-kpi"><span>60일 넘음</span><b class="${r.over ? 'hq-cool' : ''}">${this.man(r.over)}만</b><small>결제일 약속 받기</small></div>
        <div class="hq-kpi"><span>위험 신호</span><b>${r.list.filter(x => x.risk.length).length}곳</b><small>주문 급감 · 약속 미룸 · 오래됨</small></div></div>
      <section class="hq-card">${bar}</section>
      <section class="hq-card"><h2>거래처별</h2><div class="hq-scroll"><table class="hq-table"><thead><tr><th>거래처</th><th>담당</th><th>받을 돈</th><th>가장 오래된</th><th>위험 신호</th></tr></thead><tbody>
        ${r.list.map(x => `<tr><td>${this.custBtn(x.c, x.c.fields && x.c.fields.__creditStop ? '<em class="hq-tag warn">외상 멈춤</em>' : '')}</td><td>${e(this.rep(x.c.repId))}</td><td class="num">${Care.wonText(x.total)}</td><td class="num">${x.days}일</td><td>${x.risk.length ? `<span class="hq-err">${e(x.risk.join(' · '))}</span>` : '—'}</td></tr>`).join('')}
      </tbody></table></div></section>`;
  },

  // ───────── 기업형: 팀 수주 · 딜 ─────────
  tgt() { return Number(localStorage.getItem('sp_hq_target') || 0); },
  pipe() {
    const t = this.T(), td = U.today(), d = this.d(), e = this.esc;
    const pl = Care.pipeline(t, d.customers, d.activities, td, this.tgt());
    const warn = d.customers.filter(c => c.stage !== Templates.winStage(t)).map(c => ({ c, w: Care.dealWarn(t, c, d.activities, td) })).filter(x => x.w.length);
    return `${this.head('팀 수주 · 딜', '수주 가능성을 곱한 예상 · 멈출 수 있는 딜')}
      <div class="hq-kpis"><div class="hq-kpi dark"><span>이번 달 예상 수주</span><b>${this.won(pl.expected)}만</b><small>진행 중 딜 ${pl.open}건</small></div>
        <div class="hq-kpi"><span>목표</span><b>${pl.target ? this.won(pl.target) + '만' : '—'}</b><small><a href="#" data-hqc="target">${pl.target ? '바꾸기' : '목표 넣기'}</a></small></div>
        <div class="hq-kpi"><span>모자란 금액</span><b>${pl.target ? this.won(pl.gap) + '만' : '—'}</b><small>목표 − 예상</small></div>
        <div class="hq-kpi"><span>멈출 수 있는 딜</span><b>${warn.length}</b><small>결정권자 못 만남 · 2주 멈춤 · 결정일 지남</small></div></div>
      <section class="hq-card"><h2>팀원별 예상 수주</h2><div class="hq-scroll"><table class="hq-table"><thead><tr><th>팀원</th><th>진행 딜</th><th>예상 수주</th><th>이번 주 밀어야 할 딜</th></tr></thead><tbody>
        ${Hq.repsSorted().map(r => { const p = Care.pipeline(t, this.of(r.id), d.activities, td, 0);
          return `<tr><td><b>${e(r.name)}</b></td><td class="num">${p.open}</td><td class="num">${this.won(p.expected)}만</td><td>${p.push[0] ? `${this.custBtn(p.push[0].c, `${this.won(p.push[0].amount)}만 · ${p.push[0].chance}% — ${e(p.push[0].why)}`)}` : '—'}</td></tr>`; }).join('')}
      </tbody></table></div></section>
      <section class="hq-card"><h2>이 딜들이 멈출 수 있어요</h2>
        ${warn.slice(0, 10).map(x => `<div class="hq-act"><span>${this.custBtn(x.c, `${e(this.rep(x.c.repId))} · ${this.won(x.c.fields && x.c.fields.amount)}만`)}<br><span class="hq-muted">${e(x.w[0].text)} → ${e(x.w[0].act)}</span></span></div>`).join('') || '<p class="hq-muted">멈춘 딜이 없어요</p>'}
      </section>`;
  },

  // ───────── 고객 한 장 (본사에서 보기) ─────────
  custModal(id) {
    const d = this.d(), c = d.customers.find(x => x.id === id); if (!c) return;
    const t = Hq.tplOf(c), td = U.today(), e = this.esc, ty = this.ty(), f = c.fields || {};   // 그 고객의 업종 (팀원마다 다를 수 있음)
    const tp = Care.temp(t, c, d.activities, td), mem = Care.memos(c, d.activities, 4);
    const fu = Templates.followups(t, c, td).filter(x => Care._d.diff(x.date, td) <= 60).slice(0, 4);
    const acts = d.activities.filter(a => a.customerId === c.id).slice(0, 8);
    const facts = t.fields.map(x => [x.label, f[x.key]]).filter(([, v]) => v !== undefined && v !== null && v !== '');
    const pr = Props.list(c, t.stages.indexOf(c.stage) >= t.stages.indexOf(Templates.winStage(t)));   // 팀원이 준 제안 · 견적 요약
    const lost = Lost.of(c);
    let extra = '';
    if (ty === 'personal') { const cs = Care.careSteps(t, c, d.activities, td); if (cs.length) extra = `<h3>계약 후 관리</h3>${cs.map(s => `<div class="hq-act"><b>${this.md(s.date)}</b><span>${e(s.label)}</span><em class="${s.state === 'done' ? '' : 'auto'}">${s.state === 'done' ? '연락함' : s.state === 'due' ? '연락할 때' : '예정'}</em></div>`).join('')}`; }
    if (ty === 'route') { const ar = Care.arOpen(c); extra = `<h3>등급 ${e(Care.grade(c))}급 · 받을 돈 ${Care.wonText(ar.reduce((n, x) => n + x.a, 0))}</h3>${ar.map(x => `<div class="hq-act"><b>${this.md(x.d)}</b><span>${Care.wonText(x.a)} · ${Care._d.diff(td, x.d)}일째</span></div>`).join('')}`; }
    if (ty === 'b2b') { const w = Care.dealWarn(t, c, d.activities, td), ppl = f.__people || [];
      extra = `<h3>사람 지도</h3>${ppl.map(p => `<div class="hq-act"><b>${p.role === '결정권자' ? '★' : ''}</b><span>${e(p.name)} · ${e(p.role)}</span><em class="${p.met ? '' : 'auto'}">${p.met ? '만남' : '만난 적 없음'}</em></div>`).join('') || '<p class="hq-muted">아직 없어요</p>'}${w.map(x => `<p class="hq-err">${e(x.text)} → ${e(x.act)}</p>`).join('')}`; }
    Hq.modal(`<h2>${e(c.name)} <em class="hq-temp ${tp.level}">${tp.label} ${tp.score}</em></h2>
      <p class="hq-muted">담당 ${e(this.rep(c.repId))} · ${e(c.stage)} 단계 · ${c.owner === 'company' ? '회사 ' + e(Hq.noun()) : '공유된 개인 ' + e(Hq.noun())}${tp.cooling ? ` · <b class="hq-cool">${tp.idle}일째 연락 없음</b>` : ''}</p>
      ${facts.length ? `<dl class="hq-facts">${facts.slice(0, 6).map(([k, v]) => `<dt>${e(k)}</dt><dd>${e(v)}</dd>`).join('')}</dl>` : ''}
      <h3>기억할 것 <span class="hq-muted">팀원 기록에서</span></h3>${mem.length ? `<ul class="hq-mem">${mem.map(m => `<li>${e(m.text)} <span class="hq-muted">(${this.md(m.date)})</span></li>`).join('')}</ul>` : '<p class="hq-muted">아직 남긴 말이 없어요</p>'}
      ${fu.length ? `<h3>다음 할 일</h3>${fu.map(x => `<div class="hq-act"><b class="${x.overdue ? 'hq-cool' : ''}">${this.md(x.date)}</b><span>${e(x.task)}</span></div>`).join('')}` : ''}
      ${lost ? `<p class="hq-lost"><b>안 하기로 함</b> · ${e(Lost.name(lost.why))}${lost.note ? ` (${e(lost.note)})` : ''} · ${this.md(lost.at)}${lost.back ? ` · ${this.md(lost.back)} 다시 연락` : ''}</p>` : ''}
      ${pr.length ? `<h3>제안 · 견적 <span class="hq-muted">${pr.length}건</span></h3>${pr.slice(0, 6).map(x => `<details class="hq-prop"><summary><b>${this.md(x.date)}</b> ${e(Props.oneLine(x))} <em>${Props.ST[x.st]}</em></summary>${(x.lines || []).length ? `<ul class="hq-mem">${x.lines.map(s => `<li>${e(s)}</li>`).join('')}</ul>` : ''}</details>`).join('')}` : ''}
      ${extra}
      <h3>지나온 기록</h3>${acts.map(a => `<div class="hq-act"><b>${this.md(a.date)}</b><span>${e(Hq.actText(a))}</span><em class="${a.by}">${a.by === 'auto' ? '자동' : '직접'}</em></div>`).join('') || '<p class="hq-muted">아직 기록이 없어요</p>'}
      <div class="hq-foot">${c.owner === 'company' ? `<button class="hq-btn" data-hqc="del" data-id="${e(c.id)}" style="margin-right:auto">지우기</button>` : ''}<button class="hq-btn" data-hq="close">닫기</button></div>`);
  },
  /** 지운 회사 고객 */
  goneModal() {
    const e = this.esc, list = this.d().gone || [];
    Hq.modal(`<h2>지운 ${e(Hq.noun())} ${list.length}</h2><p class="hq-muted">${SalesStore.GONE_DAYS}일이 지나면 완전히 지워져요. 완전히 지우면 기록과 일정까지 사라지고 되돌릴 수 없어요.</p>
      ${list.map(c => `<div class="hq-act"><span><b>${e(c.name)}</b> <span class="hq-muted">담당 ${e(this.rep(c.repId))} · ${this.md(c.fields.__gone)} 지움 · ${HqStore.goneLeft(c)}일 남음</span></span><button class="hq-btn" data-hqc="undel" data-id="${e(c.id)}">되살리기</button> <button class="hq-btn" data-hqc="purge" data-id="${e(c.id)}">완전히 지우기</button></div>`).join('') || '<p class="hq-muted">없어요</p>'}
      <div class="hq-foot"><button class="hq-btn" data-hq="close">닫기</button></div>`);
  },
  async _do(fn, msg) { try { const left = await fn(); Hq.close(); Hq.render(); U.toast(left > 0 ? `${msg} · 영업사원 달력에 적힌 일정 ${left}개는 담당이 직접 지워야 해요` : msg); } catch (x) { U.toast(x.message || String(x)); } },

  click(el) {
    const k = el.dataset.hqc;
    if (k === 'cust') this.custModal(el.dataset.id);
    else if (k === 'gone') this.goneModal();
    else if (k === 'del') { const c = this.d().customers.find(x => x.id === el.dataset.id); if (c && confirm(`${c.name} — 지울까요?\n담당 영업사원 앱에서도 사라져요. 이미 잡힌 일정은 영업사원 달력에 남아요. ${SalesStore.GONE_DAYS}일 안에는 '고객 온도 → 지운 ${Hq.noun()}'에서 되살릴 수 있어요.`)) this._do(() => HqStore.trash(c), `${c.name} 지웠어요`); }
    else if (k === 'undel') this._do(() => HqStore.untrash(el.dataset.id), '되살렸어요');
    else if (k === 'purge') { const c = (this.d().gone || []).find(x => x.id === el.dataset.id); if (c && confirm(`${c.name} — 완전히 지울까요?\n기록과 일정까지 모두 사라지고 되돌릴 수 없어요.`)) this._do(() => HqStore.purge([c.id]), '완전히 지웠어요'); }
    else if (k === 'copyweek') { const x = document.getElementById('hqWeek'); navigator.clipboard.writeText(x ? x.textContent : '').then(() => U.toast('복사했어요'), () => U.toast('복사하지 못했어요')); }
    else if (k === 'target') { const v = prompt('이번 달 팀 수주 목표 (만 원)', String(this.tgt() || '')); if (v != null && !isNaN(Number(v))) { try { localStorage.setItem('sp_hq_target', String(Math.max(0, Number(v)))); } catch { /* */ } Hq.render(); } }
  },
};
