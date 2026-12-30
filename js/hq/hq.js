/* =========================================
   세일즈플래너 — 본사·팀장 상황판 (PC 웹 · 폰에서도 보임)
   오늘 현황 · 팀원이 지금 어디서 무엇을 · 진행 단계 전체 · 최근 활동
   고객 배정 · 방문 루트 보내기 (팀원 앱 홈에 '확인 대기'로 도착)
   ========================================= */
const Hq = {
  async start() {
    const root = document.getElementById('root');
    try { await Store.init('secretary'); }
    catch (e) { root.innerHTML = U.failBox(e); return; }
    if (Store.needsLogin) return Login.render(root, '세일즈플래너 본사 로그인', () => this.boot());
    this.boot();
  },

  async boot() {
    document.getElementById('root').innerHTML = '<p class="hq-muted" style="padding:40px;text-align:center">팀 현황을 불러오는 중…</p>';
    await HqStore.load();
    this.render();
    setInterval(() => { if (!['docs', 'quote'].includes(this.view) && !document.querySelector('.hq-mback')) this.render(); }, 60000);   // 입력 중인 화면은 다시 그리지 않음
    if (typeof Docs !== 'undefined') Docs.init();   // 서류함: 연결된 폴더를 본사 웹이 열려 있는 동안 계속 확인
    document.addEventListener('click', e => this.onClick(e));
  },

  // ---------- 계산 ----------
  tpl() { return Templates.get(HqStore.data.templateId, HqStore.pickedLabel()); },
  feat(k) { return !!(window.CEOP_CONFIG && CEOP_CONFIG.FEATURES && CEOP_CONFIG.FEATURES[k]); },
  noun() { return Templates.type(this.tpl()).noun; },

  /** 회사 업종 고르기 (처음 · 바꾸기). 묶음 5개 + 찾기칸 */
  renderPick() {
    const esc = U.esc, TY = Templates.GROUPS;   // 2026-12-08 묶음 5개
    document.getElementById('root').innerHTML = `
      <div class="hq-pick">
        <small class="hq-muted">SALES PLANNER · 본사</small>
        <h1>우리 회사는 어떤 영업을 하나요?</h1>
        <p class="hq-muted">고르면 상황판 숫자 · 진행 단계 · 팀원 앱 메뉴가 그 영업에 맞게 짜여요. 나중에 바꿀 수 있어요.</p>
        <input type="search" class="hq-picksearch" data-hqq placeholder="업종 찾기 — 예: 정수기, 아파트, 약국, 식당 납품" autocomplete="off">
        <p class="hq-muted" data-hqnone hidden>딱 맞는 업종이 없어요. 아래 '그 밖의 …'에서 가까운 영업 방식을 골라 이름을 적어 주세요.</p>
        ${Object.values(TY).map(ty => `<section class="hq-card" data-grp><h2>${esc(ty.name)} <span class="hq-muted">${esc(ty.desc)}</span></h2>
          <div class="hq-indgrid">${Templates.listGroup(ty.id).map(x => `<button class="hq-ind ${x.rep ? 'rep' : ''}" data-hq="pick" data-id="${x.id}"><b>${esc(x.name)}</b><small>${esc(x.stages.join(' → '))}</small></button>`).join('')}
          <button class="hq-ind" data-hq="pickcustom" data-type="${Templates.has('gen-' + ty.id) ? ty.id : ty.engine}"><b>그 밖의 ${esc(ty.name)}</b><small>업종 이름을 직접 적어요</small></button></div></section>`).join('')}
        ${HqStore.data && HqStore.data.templateId ? '<button class="hq-btn" data-hq="cancelpick">바꾸지 않고 돌아가기</button>' : ''}
      </div>`;
    // 찾기 (2026-12-10): 맞는 업종만 남기고, 하나도 없으면 '그 밖의 …' 단추만
    const inp = document.querySelector('[data-hqq]');
    inp.addEventListener('input', () => {
      const q = inp.value.trim(), hit = new Set(Templates.search(q).map(t => t.id));
      document.querySelectorAll('.hq-pick [data-hq="pick"]').forEach(b => { b.hidden = !!q && !hit.has(b.dataset.id); });
      document.querySelectorAll('.hq-pick [data-hq="pickcustom"]').forEach(b => { b.hidden = !!q && hit.size > 0; });
      document.querySelectorAll('.hq-pick [data-grp]').forEach(g => { g.hidden = !!q && !g.querySelector('button:not([hidden])'); });
      document.querySelector('[data-hqnone]').hidden = !q || hit.size > 0;
    });
    inp.focus();
  },
  now() { return new Date(); },
  todayOf(repId) { return HqStore.data.schedules.filter(s => s.repId === repId && s.date === U.today() && s.status !== 'cancelled' && s.category === 'external').sort((a, b) => a.start.localeCompare(b.start)); },
  doneOf(list) { const n = this.now(); return list.filter(s => U.at(s.date, s.end) <= n); },
  where(repId) {
    const n = this.now(), list = this.todayOf(repId);
    const cur = list.find(s => U.at(s.date, s.start) <= n && U.at(s.date, s.end) > n);
    if (cur) return { dot: 'busy', text: `${cur.title} 중` };
    const nx = list.find(s => U.at(s.date, s.start) > n);
    if (nx) return { dot: 'move', text: `다음 ${nx.start} · ${nx.title}` };
    return list.length ? { dot: 'done', text: '오늘 방문 끝' } : { dot: 'none', text: '오늘 방문 없음' };
  },
  /** 고객마다 그 고객의 업종으로 (팀원마다 업종이 다를 수 있음) */
  tplOf(c) { return c && c.templateId !== HqStore.data.templateId && Templates.has(c.templateId) ? Templates.get(c.templateId) : this.tpl(); },
  monthWins(repId) {
    const m = U.today().slice(0, 7), byId = new Map(HqStore.data.customers.map(c => [c.id, c]));
    return HqStore.data.activities.filter(a => a.kind === 'stage' && String(a.date).slice(0, 7) === m && (!repId || a.repId === repId)
      && a.body.to === Templates.winStage(this.tplOf(byId.get(a.customerId)))).length;
  },
  pendingRoutes(repId) { return HqStore.data.schedules.filter(s => s.createdBy === 'secretary' && !s.ackAt && s.date >= U.today() && s.status !== 'cancelled' && (!repId || s.repId === repId)); },
  overdue() {
    return HqStore.data.customers.flatMap(c => Templates.followups(this.tplOf(c), c, U.today()).filter(f => f.overdue).map(f => Object.assign(f, { name: c.name, repId: c.repId })))
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));   // 오래 밀린 것부터
  },
  view: 'today',
  repsSorted() { return HqStore.data.reps.slice(); },
  actText(a) {
    const RES = { good: '좋음', hold: '고민 중', later: '다시 연락', noans: '안 받음', no: '거절' }, b = a.body || {};
    if (b.message) return `메시지 보냄 — ${String(b.message.text || '').slice(0, 40)}`;
    if (b.meeting) return `미팅 — ${String(b.meeting.text || '').slice(0, 50)}`;
    if (b.paid) return `입금 ${Care.wonText(b.paid)}${HqStore.data.activities.some(x => x.body && x.body.payUndo === a.id) ? ' (취소함)' : ''}`;
    if (a.kind === 'stage') return `${b.from || '처음'} → ${b.to}`;
    if (a.kind === 'call') return `${b.result === 'noans' ? '전화 · 안 받음' : b.dial && !b.result ? '전화 걸었음' : `통화${b.minutes ? ` ${b.minutes}분` : ''}${b.result ? ' · ' + (RES[b.result] || '') : ''}`}${b.text ? ' — ' + b.text : ''}`;
    if (a.kind === 'visit' && b.order) return `주문 ${b.order.items || ''}${b.order.credit ? ' · 외상' : ''}`;
    if (a.kind === 'visit') return `방문${b.tags && b.tags.length ? ' · ' + b.tags.join(' · ') : ''}${b.text ? ' — ' + b.text : ''}`;
    return b.text || a.kind;
  },
  repName(id) { const r = HqStore.data.reps.find(x => x.id === id); return r ? r.name : '팀원'; },
  custName(id) { const c = HqStore.data.customers.find(x => x.id === id); return c ? c.name : '고객'; },

  // ---------- 화면 ----------
  render() {
    if (!HqStore.data.templateId || this.picking) return this.renderPick();
    if (!HqCare.views().some(([k]) => k === this.view)) this.view = 'today';
    const d = HqStore.data, t = this.tpl(), esc = U.esc;
    const reps = d.reps;
    const todayAll = reps.flatMap(r => this.todayOf(r.id)), done = this.doneOf(todayAll);
    const od = this.overdue(), pend = this.pendingRoutes();
    // 진행 단계는 회사 업종 고객만 셈 (다른 업종 고객은 단계 이름이 달라 따로 알려 줌)
    const same = d.customers.filter(c => c.templateId === d.templateId), otherN = d.customers.length - same.length;
    const counts = t.stages.map(s => same.filter(c => c.stage === s).length), maxC = Math.max(1, ...counts);
    const repTag = r => r.templateId && r.templateId !== d.templateId ? ` <em class="hq-tag">업종 · ${esc(Templates.get(r.templateId).name)}</em>` : '';
    const actLine = a => esc(this.actText(a));
    const longDate = (() => { const x = this.now(); return `${x.getMonth() + 1}월 ${x.getDate()}일 ${U.WEEK[x.getDay()]}요일 · ${U.hm(x)} 기준`; })();
    document.getElementById('root').innerHTML = `
      ${Store.mode === 'demo' ? `<div class="hq-demo">데모 화면이에요 — 가상 팀 5명 · 가상 ${this.noun()} 30${Templates.type(this.tpl()).id === 'personal' ? '명' : '곳'}.${Store.forcedDemo ? ' <button data-hq="exitdemo">데모 끝내기</button>' : ''}</div>` : ''}
      ${HqStore.error ? `<div class="hq-demo hq-err">일부를 불러오지 못했어요: ${esc(HqStore.error)}</div>` : ''}
      <div class="hq-shell">
        <aside class="hq-side">
          <div class="hq-brand"><small>SALES PLANNER</small><b>본사 · 팀장</b></div>
          <nav aria-label="관리 메뉴">
            ${HqCare.views().map(([k, l]) => `<a href="#" class="${this.view === k ? 'on' : ''}" data-hqview="${k}">${esc(l)}</a>`).join('')}
            <span class="hq-navsep"></span>
            <a href="#" data-hq="assign">${this.noun()} 배정</a>
            <a href="#" data-hq="route">방문 루트 보내기</a>
            ${this.feat('signup') ? '<a href="#" data-hq="invite">팀원 초대 (회사 코드)</a>' : ''}
            <a href="secretary.html">세일즈톡 · 팀원 일정</a>
            <a href="#" data-hq="export">${this.noun()} 엑셀로 내보내기</a>
            <a href="#" data-hq="words">우리 회사 용어</a>
            <a href="#" data-hq="withdraw">회원 탈퇴</a>
          </nav>
          <p class="hq-tpl">${esc(Templates.group(t).name)} · <b>${esc(t.name)}</b><br>성과 단계 '${esc(Templates.winStage(t))}' · <a href="#" data-hq="changeind">업종 바꾸기</a></p>
        </aside>
        <main class="hq-main">${this.view !== 'today' ? HqCare.main(this.view) : `
          <div class="hq-head">
            <div><div class="hq-muted">${esc(longDate)}</div><h1>오늘 현황</h1></div>
            <div class="hq-btns">${this.feat('signup') ? '<button class="hq-btn" data-hq="invite">팀원 초대</button>' : ''}<button class="hq-btn" data-hq="assign">${this.noun()} 배정</button><button class="hq-btn hq-dark" data-hq="route">방문 루트 보내기</button></div>
          </div>
          <div class="hq-kpis">
            <div class="hq-kpi dark"><span>오늘 방문</span><b>${done.length} / ${todayAll.length}</b><small>끝남 / 계획</small></div>
            <div class="hq-kpi"><span>이번 달 성과</span><b>${this.monthWins()}</b><small>'${esc(Templates.winStage(t))}' 단계 도달</small></div>
            <div class="hq-kpi"><span>다시 연락 지연</span><b>${od.length}</b><small>날짜가 지난 ${this.noun()}</small></div>
            <div class="hq-kpi"><span>루트 확인 대기</span><b>${pend.length}</b><small>보냈는데 아직 확인 안 함</small></div>
          </div>
          <div class="hq-cols">
            <section class="hq-card hq-wide">
              <h2>팀원 지금 어디서 무엇을 <span class="hq-muted">방문 일정 기준</span></h2>
              <div class="hq-scroll"><table class="hq-table">
                <thead><tr><th>팀원</th><th>지금</th><th>오늘 방문</th><th>이번 달 성과</th><th>확인 대기</th></tr></thead>
                <tbody>${reps.map(r => { const w = this.where(r.id), td = this.todayOf(r.id), p = this.pendingRoutes(r.id).length;
                  return `<tr><td><b>${esc(r.name)}</b>${r.area ? `<span class="hq-muted"> · ${esc(r.area)}</span>` : ''}${HqStore.live() && !r.linked ? ' <em class="hq-tag">연결 안 됨</em>' : ''}${repTag(r)}</td>
                    <td><span class="hq-dot ${w.dot}"></span>${esc(w.text)}</td><td class="num">${this.doneOf(td).length} / ${td.length}</td>
                    <td class="num">${this.monthWins(r.id)}</td><td class="num">${p ? `<em class="hq-tag warn">${p}</em>` : '—'}</td></tr>`; }).join('') || '<tr><td colspan="5" class="hq-muted">같은 회사 영업사원이 아직 없어요</td></tr>'}</tbody>
              </table></div>
            </section>
            <section class="hq-card">
              <h2>진행 단계 전체 <span class="hq-muted">${this.noun()} ${same.length}${Templates.type(t).id === 'personal' ? '명' : '곳'}</span></h2>
              ${t.stages.map((s, i) => `<div class="hq-bar"><span>${esc(s)}</span><i><u style="width:${Math.round(counts[i] / maxC * 100)}%"></u></i><b>${counts[i]}</b></div>`).join('')}
              ${otherN ? `<p class="hq-muted">다른 업종 ${this.noun()} ${otherN}${Templates.type(t).id === 'personal' ? '명' : '곳'}은 단계 이름이 달라 여기서 뺐어요 (팀원이 다른 업종을 쓰는 중)</p>` : ''}
            </section>
          </div>
          <div class="hq-cols">
            <section class="hq-card hq-wide">
              <h2>최근 활동 <span class="hq-muted">자동 기록 포함</span></h2>
              ${d.activities.slice(0, 8).map(a => `<div class="hq-act"><b>${esc(String(a.date).slice(5).replace('-', '.'))}</b><span>${esc(this.repName(a.repId))} · ${esc(this.custName(a.customerId))} — ${actLine(a)}</span><em class="${a.by}">${a.by === 'auto' ? '자동' : '직접'}</em></div>`).join('') || '<p class="hq-muted">아직 활동이 없어요</p>'}
            </section>
            <section class="hq-card">
              <h2>다시 연락 지연 <span class="hq-muted">${od.length}건</span></h2>
              ${od.slice(0, 6).map(f => `<div class="hq-act"><b>${esc(f.date.slice(5).replace('-', '.'))}</b><span>${esc(this.repName(f.repId))} · <button class="hq-linkbtn" data-hqc="cust" data-id="${esc(f.customerId)}">${esc(f.name)}</button> — ${esc(f.task)}</span></div>`).join('') || '<p class="hq-muted">밀린 연락이 없어요</p>'}
            </section>
          </div>`}
        </main>
      </div>`;
  },

  // ---------- 창 ----------
  modal(html) { this.close(); const b = document.createElement('div'); b.className = 'hq-mback'; b.innerHTML = `<div class="hq-modal" role="dialog" aria-modal="true">${html}</div>`; document.body.appendChild(b); return b; },
  close() { document.querySelectorAll('.hq-mback').forEach(x => x.remove()); },
  /** 본사가 보는 고객 전부를 엑셀(CSV)로 — 담당 칸을 맨 앞에, 업종이 섞여 있으면 업종 칸도 (2026-12-10) */
  exportAll() {
    const d = HqStore.data, t = this.tpl(), list = d.customers.filter(c => !(c.fields && c.fields.__sample));
    if (!list.length) return U.toast(`내보낼 ${U.jo(this.noun(), '이', '가')} 없어요`);
    const mixed = list.some(c => c.templateId !== d.templateId);
    const extra = [{ label: '담당', get: c => this.repName(c.repId) }].concat(mixed ? [{ label: '업종', get: c => (Templates.has(c.templateId) ? Templates.get(c.templateId).name : '') }] : []);
    ImportParse.download(ImportParse.fileName(`회사_${HqStore.pickedLabel() || t.name}`, U.today()), ImportParse.toCsv(t, list, { acts: d.activities, extra }))
      .then(r => { if (r === 'download') U.toast(`${list.length}${Templates.type(t).id === 'personal' ? '명' : '곳'}을 엑셀 파일(CSV)로 내려받았어요${mixed ? ' · 다른 업종 고객의 업종 칸은 빠져요' : ''}`); })
      .catch(e => U.toast('내보내지 못했어요: ' + (e && e.message || e)));
  },
  /** 우리 회사 용어 (2026-12-10): 회사 업종의 단계 · 칸 · 부르는 말을 회사 말로. 팀원 앱에도 그대로 (팀원은 못 바꿈)
   *  서버에는 원래 단계 이름으로 저장해서, 이름을 바꿔도 고객 기록은 그대로예요 */
  openWords() {
    const d = HqStore.data, id = d && d.templateId, esc = U.esc, o = { lock: false, row: 'hq-wrow', noun: this.noun(), unit: Templates.type(this.tpl()).id === 'personal' ? '명' : '곳', count: k => (d.customers || []).filter(c => c.templateId === id && Templates.toCanon(id, c.stage) === k).length };
    if (!id || !Templates.has(id)) return U.toast('회사 업종을 먼저 골라 주세요');
    const m = this.modal(`<h2>우리 회사 용어</h2>
      <p class="hq-muted">'${esc(Templates.original(id).name)}' 업종을 우리 회사에서 쓰는 말 · 순서 · 단계로 바꿔요. 팀원 앱에도 그대로 보이고, 팀원은 바꿀 수 없어요. 비워 두면 기본 이름을 써요. 바꿔도 저장된 고객 · 기록은 그대로예요.</p>
      <form class="hq-words">
        ${WordsForm.html(id, o)}
        <p class="hq-muted hq-werr" aria-live="polite"></p>
        <div class="hq-foot">${Templates.edit(id) ? '<button type="button" class="hq-btn" data-wreset>처음 이름으로</button>' : ''}<button type="button" class="hq-btn" data-hq="close">닫기</button><button class="hq-btn hq-dark">저장</button></div>
      </form>`);
    const f = m.querySelector('form'), err = m.querySelector('.hq-werr'), wf = WordsForm.bind(f, id, o);
    const save = async edit => {
      try { await HqStore.setCompanyEdit(id, edit); this.close(); this.render(); U.toast(edit ? '우리 회사 용어로 바꿨어요 · 팀원 앱은 다시 열 때부터 보여요' : '처음 이름 · 순서로 돌렸어요'); }
      catch (e2) { err.textContent = e2.message || String(e2); }
    };
    const rs = m.querySelector('[data-wreset]'); if (rs) rs.onclick = () => { if (confirm('회사 용어 · 순서를 모두 지우고 처음대로 돌릴까요?')) save(null); };
    f.onsubmit = e => {
      e.preventDefault();
      let edit; try { edit = Templates.cleanEdit(id, wf.collect()); } catch (e2) { err.textContent = e2.message; return; }
      save(edit);
    };
  },
  repOptions(sel) { return HqStore.data.reps.map(r => `<option value="${U.esc(r.id)}" ${r.id === sel ? 'selected' : ''}>${U.esc(r.name)}</option>`).join(''); },

  openAssign() {
    const t = this.tpl();
    if (!HqStore.data.reps.length) return U.toast('배정할 영업사원이 아직 없어요');
    const m = this.modal(`<h2>${this.noun()} 배정</h2><p class="hq-muted">배정하면 회사 ${U.jo(this.noun(), '이', '가')} 돼요. 영업사원이 퇴사해도 회사에 남아요. 다음 날 첫 연락 알림이 자동으로 잡혀요.</p>
      <form><label>담당 영업사원<select name="rep">${this.repOptions()}</select></label>
      <label>${this.noun()} 이름<input name="name" required maxlength="40"></label>
      <label>연락처<input name="phone" inputmode="tel" maxlength="20"></label>
      <label>시작 단계<select name="stage">${t.stages.map(s => `<option>${U.esc(s)}</option>`).join('')}</select></label>
      <p class="hq-muted" data-reptpl hidden></p>
      <p class="hq-warn" data-warn aria-live="polite" hidden></p>
      <div class="hq-foot"><button type="button" class="hq-btn" data-hq="close">취소</button><button class="hq-btn hq-dark">배정</button></div></form>`);
    // 팀원이 다른 업종을 쓰면 그 업종 단계로 (그래야 팀원 앱에서 보여요)
    const fm = m.querySelector('form'), note = m.querySelector('[data-reptpl]');
    const syncRep = () => {
      const rid = HqStore.repTemplate(fm.rep.value), rt = Templates.has(rid) ? Templates.get(rid) : t, cur = fm.stage.value;
      fm.stage.innerHTML = rt.stages.map(s => `<option ${s === cur ? 'selected' : ''}>${U.esc(s)}</option>`).join('');
      note.hidden = rt.id === t.id; note.textContent = `이 팀원은 '${rt.name}' 업종을 써서 그 단계로 배정해요`;
    };
    fm.rep.addEventListener('change', syncRep); syncRep();
    const warn = m.querySelector('[data-warn]'), btn = fm.querySelector('.hq-dark');
    fm.addEventListener('input', () => { warn.hidden = true; });
    m.querySelector('form').onsubmit = async e => {
      e.preventDefault(); const f = e.target; if (btn.disabled) return;
      const dup = HqStore.dupOf(f.phone.value);   // 같은 분을 두 번 배정하면 두 사람이 따로 연락하게 됨
      if (dup && warn.hidden) { warn.textContent = `같은 번호로 ${dup.name} 님이 이미 있어요 (담당 ${this.repName(dup.repId)}). 그래도 배정하려면 한 번 더 눌러 주세요.`; warn.hidden = false; return; }
      btn.disabled = true;
      try { await HqStore.assignCustomer({ repId: f.rep.value, name: f.name.value.trim(), phone: f.phone.value.trim(), stage: f.stage.value }); this.close(); this.render(); U.toast(`${this.repName(f.rep.value)}님에게 배정했어요`); }
      catch (err) { U.toast(err.message); btn.disabled = false; }
    };
  },

  openRoute(day) {
    const d = HqStore.data; if (!d.reps.length) return U.toast('루트를 보낼 영업사원이 아직 없어요');
    let rep = d.reps[0].id;
    // 2026-12-08 점검: 고객을 골라도 장소가 빈칸(카드엔 주소가 있음) → 고른 고객 주소를 장소에 자동으로 (고치면 그대로 둠)
    const addrOf = id => { const c = d.customers.find(x => x.id === id); return (c && c.address) || ''; };
    const row = i => { const mine = d.customers.filter(c => c.repId === rep), sel = mine[i % Math.max(1, mine.length)];
      return `<div class="hq-stop" data-i="${i}"><input name="start" type="time" value="${['10:00', '11:30', '14:00', '15:30', '17:00'][i] || '10:00'}" aria-label="시간">
      <select name="cust" aria-label="고객">${mine.map(c => `<option value="${U.esc(c.id)}" ${sel && c.id === sel.id ? 'selected' : ''}>${U.esc(c.name)} · ${U.esc(c.stage)}</option>`).join('')}</select>
      <input name="loc" placeholder="장소 (고객 주소가 없으면 적어 주세요)" aria-label="장소" maxlength="80" value="${U.esc(sel ? addrOf(sel.id).slice(0, 80) : '')}" data-auto="1"><input name="tm" type="number" min="0" max="300" value="20" aria-label="이동 분"></div>`; };
    const m = this.modal(`<h2>방문 루트 보내기</h2><p class="hq-muted">보내면 영업사원 앱 홈에 '확인 대기'로 가고, 출발 알람이 자동으로 잡혀요.</p>
      <form><div class="hq-two"><label>영업사원<select name="rep">${this.repOptions(rep)}</select></label><label>날짜<input name="date" type="date" required value="${day && day >= U.today() ? day : U.addDays(U.today(), 1)}"></label></div>
      <div class="hq-stops-head"><span>시간</span><span>${this.noun()}</span><span>장소</span><span>이동(분)</span></div>
      <div class="hq-stops">${row(0)}${row(1)}${row(2)}</div>
      <button type="button" class="hq-btn" data-addstop>+ 한 곳 더</button>
      <p class="hq-warn" data-warn aria-live="polite" hidden></p>
      <div class="hq-foot"><button type="button" class="hq-btn" data-hq="close">취소</button><button class="hq-btn hq-dark">루트 보내기</button></div></form>`);
    const box = m.querySelector('.hq-stops');
    m.querySelector('[name=rep]').onchange = e => { rep = e.target.value; box.innerHTML = row(0) + row(1) + row(2); };
    m.querySelector('[data-addstop]').onclick = () => { const n = box.children.length; if (n < 8) box.insertAdjacentHTML('beforeend', row(n)); };
    box.addEventListener('change', e => {
      if (e.target.name !== 'cust') return;
      const loc = e.target.closest('.hq-stop').querySelector('[name=loc]');
      if (loc.dataset.auto === '1' || !loc.value.trim()) { loc.value = addrOf(e.target.value).slice(0, 80); loc.dataset.auto = '1'; }
    });
    box.addEventListener('input', e => { if (e.target.name === 'loc') e.target.dataset.auto = '0'; });
    const warn = m.querySelector('[data-warn]'), btn = m.querySelector('form .hq-dark');
    m.querySelector('form').addEventListener('input', () => { warn.hidden = true; });
    m.querySelector('form').onsubmit = async e => {
      e.preventDefault(); const f = e.target;
      const stops = [...box.children].map(r => ({ start: r.querySelector('[name=start]').value, customerId: r.querySelector('[name=cust]').value, location: r.querySelector('[name=loc]').value.trim(), travelMin: r.querySelector('[name=tm]').value }))
        .filter(s => s.start && s.customerId);
      if (!stops.length) return U.toast(`이 영업사원에게 배정된 ${U.jo(this.noun(), '이', '가')} 없어요. 먼저 배정해 주세요`);
      if (btn.disabled) return; btn.disabled = true;
      if (warn.hidden) {   // 겹치거나 이동 시간이 모자라면 한 번 알려 주고, 한 번 더 누르면 보냄
        const w = await HqStore.routeWarn(f.rep.value, f.date.value, stops);
        if (w.length) { warn.innerHTML = `${w.map(x => U.esc(x)).join('<br>')}<br><b>그래도 보내려면 한 번 더 눌러 주세요.</b>`; warn.hidden = false; btn.disabled = false; return; }
      }
      try { await HqStore.sendRoute(f.rep.value, f.date.value, stops); this.close(); this.render(); U.toast(`${this.repName(f.rep.value)}님에게 ${stops.length}곳 루트를 보냈어요`); }
      catch (err) { U.toast(err.message); btn.disabled = false; }
    };
  },

  /** 팀원 초대: 회사 코드 보기 · 복사 · 안내문 복사 · 새로 받기 */
  async openInvite(renew) {
    const m = this.modal(`<h2>팀원 초대</h2><p class="hq-muted">코드를 불러오는 중…</p>`);
    let code;
    try { code = await Store.joinCode(!!renew); }
    catch (e) { m.querySelector('.hq-modal').innerHTML = `<h2>팀원 초대</h2><p class="hq-err">${U.esc(e.message || e)}</p><div class="hq-foot"><button class="hq-btn" data-hq="close">닫기</button></div>`; return; }
    const cfg = window.CEOP_CONFIG && CEOP_CONFIG.APP_URL, app = /^https?:/.test(cfg || '') ? cfg : 'https://ktj8824-stack.github.io/salesplanner-app/';
    const msg = `[세일즈플래너] 우리 팀에 들어와 주세요.\n① 앱 열기: ${app}\n② '회사 코드로 시작'을 누르고 코드 ${code} 를 넣어 주세요.\n가입하면 제 팀으로 바로 연결돼요.`;
    m.querySelector('.hq-modal').innerHTML = `<h2>팀원 초대</h2>
      <p class="hq-muted">영업사원이 앱에서 '회사 코드로 시작'을 누르고 이 코드를 넣으면, 가입과 동시에 내 팀으로 연결돼요.</p>
      <div class="hq-code">${U.esc(code)}</div>
      <div class="hq-btns"><button class="hq-btn" data-copy="code">코드 복사</button><button class="hq-btn hq-dark" data-copy="msg">초대 문자 복사</button></div>
      <pre class="hq-invite">${U.esc(msg)}</pre>
      <p class="hq-muted">코드가 밖으로 새면 새로 받으세요. 옛 코드로는 더는 가입할 수 없고, 이미 들어온 팀원은 그대로예요.</p>
      <div class="hq-foot"><button class="hq-btn" data-renew>새 코드 받기</button><button class="hq-btn" data-hq="close">닫기</button></div>`;
    m.querySelectorAll('[data-copy]').forEach(b => b.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(b.dataset.copy === 'code' ? code : msg); U.toast('복사했어요'); } catch { U.toast('복사하지 못했어요. 직접 골라서 복사해 주세요'); }
    }));
    m.querySelector('[data-renew]').addEventListener('click', () => { if (confirm('새 코드를 받을까요? 지금 코드로는 더 이상 가입할 수 없어요.')) this.openInvite(true); });
  },

  onClick(e) {
    const v = e.target.closest('[data-hqview]');
    if (v) { e.preventDefault(); this.view = v.dataset.hqview; this.render(); window.scrollTo(0, 0); return; }
    const hc = e.target.closest('[data-hcal]');
    if (hc) { e.preventDefault(); HqCal.click(hc); return; }
    const c = e.target.closest('[data-hqc]');
    if (c) { e.preventDefault(); HqCare.click(c); return; }
    const el = e.target.closest('[data-hq]'); if (!el) { if (e.target.classList.contains('hq-mback')) this.close(); return; }
    e.preventDefault();
    const k = el.dataset.hq;
    if (k === 'assign') this.openAssign();
    else if (k === 'export') { e.preventDefault(); this.exportAll(); }
    else if (k === 'words') this.openWords();
    else if (k === 'route') this.openRoute();
    else if (k === 'invite') this.openInvite();
    else if (k === 'changeind') { this.picking = true; this.render(); }
    else if (k === 'cancelpick') { this.picking = false; this.render(); }
    else if (k === 'pick' || k === 'pickcustom') {
      let label = null;
      if (k === 'pickcustom') { const q = document.querySelector('[data-hqq]'); label = (prompt('업종 이름을 적어 주세요 (예: 사무용품 납품)', q ? q.value.trim().slice(0, 20) : '') || '').trim(); if (!label) return; }
      const id = k === 'pick' ? el.dataset.id : 'gen-' + el.dataset.type;
      HqStore.setTemplate(id, label); this.picking = false;
      HqStore.load().then(() => { this.render(); U.toast(`'${this.tpl().name}' 업종으로 바꿨어요`); });
    }
    else if (k === 'close') this.close();
    else if (k === 'exitdemo') Store.exitDemo();
    else if (k === 'withdraw') U.withdraw();
  },
};

Hq.start();
