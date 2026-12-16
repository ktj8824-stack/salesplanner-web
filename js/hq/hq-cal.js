/* =========================================
   세일즈플래너 — 본사 팀 달력 (2026-12-16)
   한 달 달력에 팀원 전체 일정 · 팀원별 색 · 날짜를 누르면 그날 누가 어디 가는지
   지난 방문은 '기록 남김 / 기록 없음'(그날 그 고객 활동이 있는지)으로 · 본사가 보낸 루트는 '확인 대기'
   일정은 영업사원 앱에서 넣은 것 그대로 (sp_schedule_feed) · 비공개 일정은 서버가 가려서 안 옴
   ========================================= */
const HqCal = {
  COLORS: ['#3d63dd', '#c9852a', '#0f8a5f', '#b8418a', '#6b4fd6', '#d1543b', '#1f8aa8', '#7a7f2a'],
  month: null,          // 'YYYY-MM'
  sel: null,            // 고른 날짜
  rep: 'all',           // 'all' 또는 팀원 id
  loading: false,

  color(repId) { const i = HqStore.data.reps.findIndex(r => r.id === repId); return this.COLORS[(i < 0 ? 0 : i) % this.COLORS.length]; },
  ym(ymd) { return ymd.slice(0, 7); },
  first(ym) { return ym + '-01'; },
  lastDay(ym) { const [y, m] = ym.split('-').map(Number); return new Date(y, m, 0).getDate(); },
  shift(ym, n) { const [y, m] = ym.split('-').map(Number), d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; },

  list(from, to) {
    return HqStore.data.schedules.filter(s => s.date >= from && s.date <= to && s.status !== 'cancelled' && (this.rep === 'all' || s.repId === this.rep))
      .sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start));
  },
  /** 그 일정의 상태: 확인 대기 · 기록 남김 · 기록 없음 · 예정 */
  state(s) {
    const today = U.today(), past = s.date < today || (s.date === today && U.at(s.date, s.end) <= new Date());
    if (s.createdBy === 'secretary' && !s.ackAt && !past) return { k: 'wait', t: '확인 대기' };
    if (!past) return { k: 'plan', t: s.date === today ? '오늘' : '예정' };
    const cid = s.briefing && s.briefing.customerId;
    if (!cid || s.category !== 'external' || s.date === today) return { k: 'done', t: '끝남' };   // 오늘 것은 저녁에 기록할 수 있으니 판단하지 않음
    const rec = HqStore.data.activities.some(a => a.customerId === cid && String(a.date).slice(0, 10) === s.date);
    return rec ? { k: 'done', t: '기록 남김' } : { k: 'miss', t: '기록 없음' };
  },

  view() {
    const d = HqStore.data, esc = U.esc, today = U.today();
    if (!this.month) this.month = this.ym(today);
    if (!this.sel || this.ym(this.sel) !== this.month) this.sel = this.ym(today) === this.month ? today : this.first(this.month);
    const ym = this.month, [y, m] = ym.split('-').map(Number), n = this.lastDay(ym);
    const from = this.first(ym), to = `${ym}-${String(n).padStart(2, '0')}`;
    this.ensure(from, to);
    const all = this.list(from, to), byDay = {};
    all.forEach(s => (byDay[s.date] = byDay[s.date] || []).push(s));
    const lead = new Date(y, m - 1, 1).getDay(), cells = [];
    for (let i = 0; i < lead; i++) cells.push('<div class="hc-cell off"></div>');
    for (let i = 1; i <= n; i++) {
      const day = `${ym}-${String(i).padStart(2, '0')}`, l = byDay[day] || [], dw = (lead + i - 1) % 7;
      const miss = l.filter(s => this.state(s).k === 'miss').length, wait = l.filter(s => this.state(s).k === 'wait').length;
      cells.push(`<button class="hc-cell${day === today ? ' today' : ''}${day === this.sel ? ' sel' : ''}${dw === 0 ? ' sun' : dw === 6 ? ' sat' : ''}" data-hcal="day" data-d="${day}">
        <span class="hc-num">${i}${l.length ? `<small>${l.length}건</small>` : ''}</span>
        ${l.slice(0, 3).map(s => `<span class="hc-ev" style="--c:${this.color(s.repId)}"><b>${esc(s.start)}</b> ${this.rep === 'all' ? esc(Hq.repName(s.repId)) + ' · ' : ''}${esc(this.who(s))}</span>`).join('')}
        ${l.length > 3 ? `<span class="hc-more">+${l.length - 3}건 더</span>` : ''}
        ${miss || wait ? `<span class="hc-flags">${miss ? `<em class="miss">기록 없음 ${miss}</em>` : ''}${wait ? `<em class="wait">확인 대기 ${wait}</em>` : ''}</span>` : ''}
      </button>`);
    }
    const reps = d.reps, perRep = reps.map(r => ({ r, n: HqStore.data.schedules.filter(s => s.repId === r.id && s.date >= from && s.date <= to && s.status !== 'cancelled').length }));
    const missAll = all.filter(s => this.state(s).k === 'miss').length;
    return `
      <div class="hq-head">
        <div><div class="hq-muted">팀원 앱에 넣은 일정이 그대로 올라와요 · 비공개 일정은 안 보여요</div><h1>팀 달력</h1></div>
        <div class="hq-btns"><button class="hq-btn" data-hcal="prev" aria-label="이전 달">‹</button><button class="hq-btn" data-hcal="today">오늘</button><button class="hq-btn" data-hcal="next" aria-label="다음 달">›</button></div>
      </div>
      <div class="hq-kpis">
        <div class="hq-kpi dark"><span>${m}월 팀 일정</span><b>${all.length}</b><small>${this.rep === 'all' ? '팀 전체' : esc(Hq.repName(this.rep))}</small></div>
        <div class="hq-kpi"><span>지난 방문 중 기록 없음</span><b>${missAll}</b><small>그날 고객 기록을 안 남긴 방문</small></div>
        <div class="hq-kpi"><span>루트 확인 대기</span><b>${all.filter(s => this.state(s).k === 'wait').length}</b><small>본사가 보냈는데 아직 확인 안 함</small></div>
      </div>
      <div class="hc-reps" role="group" aria-label="팀원 고르기">
        <button class="hc-rep${this.rep === 'all' ? ' on' : ''}" data-hcal="rep" data-id="all">팀 전체</button>
        ${perRep.map(({ r, n: k }) => `<button class="hc-rep${this.rep === r.id ? ' on' : ''}" data-hcal="rep" data-id="${esc(r.id)}" style="--c:${this.color(r.id)}"><i></i>${esc(r.name)} <small>${k}</small></button>`).join('')}
      </div>
      ${this.loading ? '<p class="hq-muted">이 달 일정을 불러오는 중…</p>' : ''}
      <div class="hc-wrap">
        <section class="hq-card hc-cal">
          <h2>${y}년 ${m}월</h2>
          <div class="hc-grid hc-week">${U.WEEK.map((w, i) => `<span class="${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}">${w}</span>`).join('')}</div>
          <div class="hc-grid">${cells.join('')}</div>
        </section>
        ${this.dayPanel(this.sel)}
      </div>`;
  },

  who(s) { return (s.briefing && s.briefing.who) || String(s.title || '').replace(/\s*(방문|상담|미팅)$/, '') || '일정'; },

  dayPanel(day) {
    const esc = U.esc, l = this.list(day, day), dt = new Date(day + 'T12:00:00');
    return `<section class="hq-card hc-day">
      <h2>${dt.getMonth() + 1}월 ${dt.getDate()}일 (${U.WEEK[dt.getDay()]}) <span class="hq-muted">${l.length}건</span></h2>
      ${l.map(s => { const st = this.state(s), cid = s.briefing && s.briefing.customerId, c = cid && HqStore.data.customers.find(x => x.id === cid);
        return `<div class="hc-item" style="--c:${this.color(s.repId)}">
          <b class="hc-time">${esc(s.start)}<small>${esc(s.end || '')}</small></b>
          <div><div class="hc-t">${esc(Hq.repName(s.repId))} · ${c ? `<button class="hq-linkbtn" data-hqc="cust" data-id="${esc(c.id)}">${esc(s.title)}</button>` : esc(s.title)}</div>
            ${s.location ? `<div class="hq-muted">${esc(s.location)}</div>` : ''}</div>
          <em class="hc-st ${st.k}">${st.t}</em></div>`; }).join('') || '<p class="hq-muted">이 날은 일정이 없어요</p>'}
      ${day >= U.today() ? `<button class="hq-btn hq-dark hc-route" data-hcal="route" data-d="${day}">이 날 방문 루트 보내기</button>` : ''}
    </section>`;
  },

  async ensure(from, to) {
    if (this.loading || !HqStore.live()) return;
    const r = HqStore.range; if (r && from >= r.from && to <= r.to) return;
    if (this.failed === from) return;   // 한 번 실패한 달은 다시 조르지 않음 (무한 반복 방지)
    this.loading = true;
    try { await HqStore.ensureRange(U.addDays(from, -7), U.addDays(to, 7)); }
    catch (e) { this.failed = from; U.toast('일정을 더 불러오지 못했어요: ' + (e.message || e)); }
    this.loading = false; if (Hq.view === 'cal') Hq.render();
  },

  click(el) {
    const k = el.dataset.hcal;
    if (k === 'prev' || k === 'next') { this.month = this.shift(this.month || this.ym(U.today()), k === 'prev' ? -1 : 1); this.sel = null; }
    else if (k === 'today') { this.month = this.ym(U.today()); this.sel = U.today(); }
    else if (k === 'day') this.sel = el.dataset.d;
    else if (k === 'rep') this.rep = el.dataset.id;
    else if (k === 'route') return Hq.openRoute(el.dataset.d);
    Hq.render();
  },
};
if (typeof module !== 'undefined') module.exports = HqCal;
