(function () {
  'use strict';
  var KEY = 'baby-tracker:v2', OLD = 'baby-tracker:v1', OLDS = 'baby-tracker:settings';
  var $ = function (id) { return document.getElementById(id); };
  var ICON = { drink: '🥤', feed: '🍼', pump: '🥛', solid: '🥣', sleep: '😴', diaper: '🧷', bath: '🛁', play: '🧸', hospital: '🏥', memo: '📝', temp: '🌡️', growth: '📏', medicine: '💊', reminder: '⏰' };
  var TYPE_NAME = { drink: '음료', feed: '수유', pump: '유축', solid: '이유식', sleep: '수면', diaper: '기저귀', bath: '목욕', play: '놀이', hospital: '병원', memo: '메모', temp: '체온', growth: '성장', medicine: '투약', reminder: '알림' };

  // ---------- 저장소 ----------
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function jget(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function loadData() {
    var d = jget(KEY);
    if (d && d.babies && d.babies.length) return withDefaults(d);
    var oldRecs = jget(OLD) || [], oldSet = jget(OLDS) || {}, id = uid();   // v1 → v2 이전
    oldRecs = oldRecs.filter(function (r) { return r.type !== 'sleep_start' && r.type !== 'sleep_end'; });
    oldRecs.forEach(function (r) { r.babyId = id; });
    return withDefaults({ babies: [{ id: id, name: oldSet.name || '아기', birth: '' }], current: id, records: oldRecs, autoSave: !!oldSet.autoSave });
  }
  function withDefaults(d) {
    d.timers = d.timers || {}; d.records = d.records || []; d.reminders = d.reminders || [];
    d.feedRemind = Object.assign({ on: false, mode: 'auto', hours: 3 }, d.feedRemind || {}); d.feedNotified = d.feedNotified || {}; d.timerRemind = Object.assign({ on: true, minutes: 40 }, d.timerRemind || {}); d.timerNotified = d.timerNotified || {};
    return d;
  }
  var data = loadData();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { toast('저장 공간이 부족해요'); } }

  // ---------- 환경 ----------
  var IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var STANDALONE = navigator.standalone === true || (window.matchMedia && matchMedia('(display-mode: standalone)').matches);

  // ---------- 헬퍼 ----------
  function baby() { return data.babies.filter(function (b) { return b.id === data.current; })[0] || data.babies[0]; }
  function myRecs() { var id = baby().id; return data.records.filter(function (r) { return r.babyId === id; }); }
  function myTimers() { return data.timers[baby().id] || (data.timers[baby().id] = {}); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function pad(n) { return String(n).padStart(2, '0'); }
  function fmtTime(iso) { var d = new Date(iso), h = d.getHours(); return (h < 12 ? '오전 ' : '오후 ') + ((h % 12) || 12) + ':' + pad(d.getMinutes()); }
  function dayKey(d) { return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
  function startOfDay(d) { var x = new Date(d); x.setHours(0, 0, 0, 0); return x; }
  function toLocalInput(d) { return dayKey(d) + 'T' + pad(d.getHours()) + ':' + pad(d.getMinutes()); }
  function dur(m) { m = Math.round(m); return m >= 60 ? Math.floor(m / 60) + '시간 ' + (m % 60 ? (m % 60) + '분' : '') : m + '분'; }
  function ago(ms) { var m = Math.floor(ms / 60000); if (m < 1) return '방금'; return dur(m).trim() + ' 전'; }
  function clock(ms) { var s = Math.floor(ms / 1000); return pad(Math.floor(s / 3600)) + ':' + pad(Math.floor(s / 60) % 60) + ':' + pad(s % 60); }
  function toast(msg, undo, label) {
    var t = $('toast'); t.innerHTML = ''; var sp = document.createElement('span'); sp.textContent = msg; t.appendChild(sp);
    if (undo) { var b = document.createElement('button'); b.type = 'button'; b.textContent = label || '실행취소'; b.onclick = function () { undo(); t.classList.remove('show'); }; t.appendChild(b); }
    t.classList.toggle('act', !!undo); t.classList.add('show'); clearTimeout(toast.h);
    toast.h = setTimeout(function () { t.classList.remove('show'); }, undo ? 5000 : 2400);
  }
  // 브라우저 confirm 대신 쓰는 확인 창 (임베드/설치 환경에서도 동작)
  function ask(msg, okLabel) {
    return new Promise(function (res) {
      $('askMsg').textContent = msg; $('askOk').textContent = okLabel || '확인';
      var d = $('ask'); d.returnValue = '';
      d.onclose = function () { res(d.returnValue === 'ok'); }; d.showModal();
    });
  }
  function dayLabel(d) {
    var diff = Math.round((startOfDay(new Date()) - startOfDay(d)) / 864e5);
    return (diff === 0 ? '오늘 · ' : diff === 1 ? '어제 · ' : '') + (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
  }
  function ageText(b) {
    if (!b.birth) return '';
    var days = Math.floor((startOfDay(new Date()) - startOfDay(new Date(b.birth + 'T00:00'))) / 864e5);
    if (days < 0) return '';
    return 'D+' + (days + 1) + (days >= 30 ? ' · ' + Math.floor(days / 30.4) + '개월' : '');
  }
  function endTime(r) { return new Date(r.time).getTime() + (r.type === 'sleep' ? (r.minutes || 0) * 60000 : 0); }

  // ---------- 기록 추가 ----------
  function addRecord(r) { r.id = uid(); r.babyId = baby().id; data.records.push(r); return r; }
  function startTimer(name, iso) { myTimers()[name] = iso || new Date().toISOString(); }
  function stopTimer(name, endIso, extra) {
    var t = myTimers(), start = t[name]; if (!start) return null;
    delete t[name];
    var end = endIso ? new Date(endIso) : new Date(), min = Math.max(1, Math.round((end - new Date(start)) / 60000));
    if (name === 'sleep') return addRecord({ type: 'sleep', time: start, minutes: min });
    var r = name === 'formula' ? { type: 'feed', method: 'formula', time: start, minutes: min }
      : name === 'breast' ? { type: 'feed', method: 'breast', time: start, minutes: min }
      : { type: 'feed', method: 'breast', side: name, time: start, minutes: min };
    if (extra && extra.amount) r.amount = extra.amount;
    return addRecord(r);
  }
  var FEED_TIMERS = ['left', 'right', 'breast', 'formula'];
  // 시작/끝 기록(수면·수유)을 타이머로 처리. 결과: { msg, added:[id], started:[name], stopped:[{name,start,id}] }
  function timerRec(r, via) {
    var t = myTimers(), out = { msg: '', added: [], started: [], stopped: [] };
    function stop(name, extra) { var st = t[name], rec = stopTimer(name, r.time, extra); if (!rec) return null; if (via) rec.via = via; out.added.push(rec.id); out.stopped.push({ name: name, start: st, id: rec.id }); return rec; }
    if (r.type === 'sleep_start') {
      if (t.sleep) out.msg = '이미 수면 중이에요 (' + fmtTime(t.sleep) + '부터)';
      else { startTimer('sleep', r.time); out.started.push('sleep'); out.msg = '수면 타이머 시작'; }
    } else if (r.type === 'sleep_end') {
      var sr = stop('sleep'); out.msg = sr ? BabyParser.describe(sr) + ' 저장' : '진행 중인 수면이 없어요';
    } else if (r.type === 'feed_start') {
      var name = r.method === 'formula' ? 'formula' : (r.side === 'left' || r.side === 'right') ? r.side : 'breast', msgs = [];
      if (t[name]) out.msg = TIMER_LABEL[name].replace(/^\S+\s/, '') + ' 이미 진행 중 (' + fmtTime(t[name]) + '부터)';
      else {
        if (name !== 'formula') ['left', 'right', 'breast'].forEach(function (o) {   // 반대쪽으로 바꿔 물리면 이전 쪽은 끝난 것으로 기록
          if (o !== name && t[o]) { var pr = stop(o); if (pr) msgs.push(BabyParser.describe(pr) + ' 저장'); }
        });
        startTimer(name, r.time); out.started.push(name); msgs.push(TIMER_LABEL[name].replace(/^\S+\s/, '') + ' 시작');
        out.msg = msgs.join(' · ');
      }
    } else if (r.type === 'feed_end') {
      var cands = (r.side === 'left' || r.side === 'right') ? [r.side] : r.method === 'formula' ? ['formula'] : r.method === 'breast' ? ['left', 'right', 'breast'] : FEED_TIMERS;
      var run = cands.filter(function (n) { return t[n]; }).sort(function (a, b) { return new Date(t[b]) - new Date(t[a]); });
      if (run.length) { var fr = stop(run[0], { amount: r.amount }); out.msg = BabyParser.describe(fr) + ' 저장'; }
      else if (r.amount) {   // 진행 중인 타이머가 없으면 그냥 수유 기록 ("분유 100 다 먹었어")
        var fd = addRecord({ type: 'feed', method: r.method || 'formula', amount: r.amount, time: r.time }); if (via) fd.via = via; out.added.push(fd.id); out.msg = BabyParser.describe(fd);
      } else out.msg = '진행 중인 ' + (r.method === 'formula' ? '분유' : r.method === 'breast' ? '모유' : '') + ' 수유가 없어요';
    }
    return out;
  }
  function isTimerRec(r) { return /^(sleep|feed)_(start|end)$/.test(r.type); }
  function finishTimer(name) {
    var start = myTimers()[name], forgot = timerLong(name, start), r = stopTimer(name); if (!r) return; save(); render();
    if (forgot && name !== 'formula') { openSheet(r.type, r); toast('오래 켜져 있던 타이머예요. 실제 ' + (name === 'sleep' ? '잔' : '먹은') + ' 시간으로 고쳐 주세요'); return; }
    if (name === 'formula') { openSheet('feed', r); setTimeout(function () { var a = document.querySelector('#sheetFields [name=amount]'); if (a) a.focus(); }, 50); }   // 분유는 끝나면 양 입력
    toast(BabyParser.describe(r) + ' 저장됨', function () {   // 실수로 멈춘 경우: 기록 삭제 + 타이머 복구
      data.records = data.records.filter(function (x) { return x.id !== r.id; }); myTimers()[name] = start; save(); render();
    });
  }
  function commit(recs) {
    var msgs = [], added = [], remIds = [], started = [], stopped = [];
    recs.forEach(function (r) {
      if (r.type === 'reminder') { var rm = { id: uid(), babyId: baby().id, time: r.time, note: r.note, fired: false }; data.reminders.push(rm); remIds.push(rm.id); msgs.push('⏰ ' + fmtTime(r.time) + ' ' + r.note + ' 알림 예약'); }
      else if (isTimerRec(r)) { var o = timerRec(r); msgs.push(o.msg); added = added.concat(o.added); started = started.concat(o.started); stopped = stopped.concat(o.stopped); }
      else { added.push(addRecord(r).id); msgs.push(BabyParser.describe(r)); }
    });
    save(); render();
    var undoable = added.length || remIds.length || started.length;
    toast(msgs.join(' · '), undoable ? function () {   // 되돌리기: 새 기록 삭제, 시작한 타이머 끄기, 멈춘 타이머 다시 켜기
      data.records = data.records.filter(function (x) { return added.indexOf(x.id) < 0; });
      data.reminders = data.reminders.filter(function (x) { return remIds.indexOf(x.id) < 0; });
      started.forEach(function (n) { delete myTimers()[n]; });
      stopped.forEach(function (st) { myTimers()[st.name] = st.start; });
      save(); render(); toast('되돌렸어요');
    } : null);
  }

  // ---------- 렌더 ----------
  var viewDate = startOfDay(new Date()), tab = 'home';

  function renderHeader() { var b = baby(); $('babyName').textContent = b.name; $('babyAge').textContent = ageText(b); }

  function renderSince() {
    var recs = myRecs(), now = Date.now(), t = myTimers();
    function last(f) { var best = null; recs.forEach(function (r) { if (f(r) && (!best || new Date(r.time) > new Date(best.time))) best = r; }); return best; }
    var feed = last(function (r) { return r.type === 'feed'; }), dia = last(function (r) { return r.type === 'diaper'; });
    var sl = last(function (r) { return r.type === 'sleep'; });
    var sleepTxt = t.sleep ? '자는 중 😴' : sl ? ago(now - endTime(sl)) : '-';
    $('since').innerHTML =
      '<div><b>' + (feed ? ago(now - new Date(feed.time)) : '-') + '</b><span>마지막 수유</span></div>' +
      '<div><b>' + (dia ? ago(now - new Date(dia.time)) : '-') + '</b><span>마지막 기저귀</span></div>' +
      '<div><b>' + sleepTxt + '</b><span>' + (t.sleep ? '' : '깬 지') + '</span></div>' + nextFeedHtml(baby()) + nextVaxHtml(baby());
  }

  // ---------- 수유 간격 예측 / 알림 ----------
  function feedsOf(b) { return data.records.filter(function (r) { return r.babyId === b.id && r.type === 'feed'; }).map(function (r) { return new Date(r.time).getTime(); }).sort(function (a, b2) { return a - b2; }); }
  function avgGap(ts) {   // 최근 7번 수유 사이 간격 평균 (30분~8시간만, 2개 이상 필요)
    var gaps = []; for (var i = Math.max(1, ts.length - 7); i < ts.length; i++) { var g = ts[i] - ts[i - 1]; if (g >= 30 * 60000 && g <= 8 * 3600000) gaps.push(g); }
    return gaps.length >= 2 ? gaps.reduce(function (a, c) { return a + c; }, 0) / gaps.length : null;
  }
  function nextFeed(b) {
    var ts = feedsOf(b); if (!ts.length) return null;
    var fr = data.feedRemind, auto = avgGap(ts), gap = fr.mode === 'fixed' ? fr.hours * 3600000 : (auto || fr.hours * 3600000);
    return { last: ts[ts.length - 1], at: ts[ts.length - 1] + gap, gap: gap, auto: fr.mode !== 'fixed' && !!auto };
  }
  function nextFeedHtml(b) {
    var n = nextFeed(b); if (!n) return '';
    var left = n.at - Date.now(), when = left > 0 ? fmtTime(new Date(n.at).toISOString()) + ' (' + dur(left / 60000).trim() + ' 후)' : '지금 (' + dur(-left / 60000).trim() + ' 지남)';
    return '<div class="next">🍼 다음 수유 예상 <b>' + when + '</b><small>' + (n.auto ? '최근 평균 ' : '설정 ') + dur(n.gap / 60000).trim() + ' 간격' + (data.feedRemind.on ? ' · 알림 켜짐' : '') + '</small></div>';
  }
  function nextVaxHtml(b) {
    var v = nextVax(b); if (!v || v.status === 'soon' && v.start - Date.now() > 14 * 864e5) return '';
    var txt = v.status === 'late' ? '접종 시기가 지났어요' : v.status === 'due' ? fmtDate(v.end) + '까지' : fmtDate(v.start) + '부터';
    return '<div class="next vaxnext" role="button" tabindex="0" data-goto="vax">💉 ' + esc(v.name) + ' ' + esc(v.dose) + ' <b>' + txt + '</b><small>탭하면 접종 일정을 볼 수 있어요</small></div>';
  }
  var alerts = [];
  function notify(title, body) {
    alerts.push({ title: title, body: body, at: Date.now() }); renderAlerts();
    try { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate([200, 100, 200]); } catch (e) {}
    if (window.Notification && Notification.permission === 'granted') {
      var opt = { body: body, icon: 'icon.svg', tag: title + body };
      if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) {
        navigator.serviceWorker.getRegistration().then(function (reg) { if (reg) reg.showNotification(title, opt); else new Notification(title, opt); }).catch(function () { try { new Notification(title, opt); } catch (e) {} });
      } else { try { new Notification(title, opt); } catch (e) {} }
    }
  }
  function renderAlerts() {
    $('alerts').hidden = !alerts.length;
    $('alerts').innerHTML = alerts.map(function (a, i) { return '<div class="alert"><div><b>' + esc(a.title) + '</b><small>' + esc(a.body) + '</small></div><button data-ack="' + i + '">확인</button></div>'; }).join('');
  }
  function checkAlarms() {
    var now = Date.now(), multi = data.babies.length > 1, changed = false;
    data.reminders.forEach(function (r) {
      if (r.fired || new Date(r.time).getTime() > now) return;
      r.fired = true; changed = true;
      var b = data.babies.filter(function (x) { return x.id === r.babyId; })[0];
      notify('⏰ ' + r.note, (multi && b ? b.name + ' · ' : '') + fmtTime(r.time) + ' 알림');
    });
    if (data.feedRemind.on) data.babies.forEach(function (b) {
      var n = nextFeed(b); if (!n || now < n.at || data.feedNotified[b.id] === n.last) return;
      data.feedNotified[b.id] = n.last; changed = true;
      if (now - n.at < 3 * 3600000) notify('🍼 수유 시간이에요', (multi ? b.name + ' · ' : '') + '마지막 수유 ' + ago(now - n.last));
    });
    // 켜 둔 채 잊은 타이머: 수유는 설정한 분(기본 40분)마다 최대 3번, 수면은 12시간 넘으면 1번
    data.babies.forEach(function (b) {
      var t = (data.timers || {})[b.id] || {};
      Object.keys(t).forEach(function (n) {
        var feed = n !== 'sleep'; if (feed && !data.timerRemind.on) return;
        var lim = feed ? data.timerRemind.minutes * 60000 : 12 * 3600000, el = now - new Date(t[n]).getTime(), key = b.id + ':' + n + ':' + t[n];
        var due = Math.floor(el / lim), done = data.timerNotified[key] || 0;
        if (due < 1 || due <= done || done >= (feed ? 3 : 1)) return;
        data.timerNotified[key] = due; changed = true;
        notify(TIMER_LABEL[n] + ' 타이머가 ' + dur(el / 60000).trim() + '째 켜져 있어요', (multi ? b.name + ' · ' : '') + (feed ? '끝났다면 “중지·저장”을 누르거나 “' + (n === 'formula' ? '분유' : '모유') + ' 끝”이라고 말해 주세요. 저장 뒤 실제 시간으로 고칠 수 있어요.' : '깼다면 “중지·저장”을 눌러 주세요.'));
      });
    });
    Object.keys(data.timerNotified).forEach(function (k) {   // 끝난 타이머 기록 정리
      var a = k.split(':'), t = (data.timers || {})[a[0]] || {}; if (t[a[1]] !== a.slice(2).join(':')) { delete data.timerNotified[k]; changed = true; }
    });
    var cut = now - 7 * 864e5, before = data.reminders.length;   // 지난 알림은 7일 뒤 정리
    data.reminders = data.reminders.filter(function (r) { return !r.fired || new Date(r.time).getTime() > cut; });
    if (changed || before !== data.reminders.length) { save(); if (tab === 'home') { renderReminders(); renderSince(); } }
  }
  function renderReminders() {
    var list = data.reminders.filter(function (r) { return r.babyId === baby().id && !r.fired; }).sort(function (a, b) { return new Date(a.time) - new Date(b.time); });
    $('reminders').innerHTML = list.length ? list.map(function (r) {
      return '<div class="item rem"><span class="ic">⏰</span><div class="tx">' + esc(r.note) + '<small>' + dayLabel(new Date(r.time)).replace(/ · .*/, '') + ' ' + fmtTime(r.time) + ' · ' + dur((new Date(r.time) - Date.now()) / 60000).trim() + ' 후</small></div><button class="del" data-rem="' + r.id + '" aria-label="알림 삭제">✕</button></div>';
    }).join('') : '<p class="empty small">예약된 알림이 없어요. “4시간 뒤에 해열제 알려줘”라고 말해 보세요.</p>';
  }

  var TIMER_LABEL = { sleep: '😴 수면', left: '🤱 모유 왼쪽', right: '🤱 모유 오른쪽', breast: '🤱 모유', formula: '🍼 분유' };
  function timerLong(n, start) { return Date.now() - new Date(start) > (n === 'sleep' ? 12 * 3600000 : data.timerRemind.minutes * 60000); }
  function renderTimers() {
    var t = myTimers(), names = Object.keys(t);
    $('timers').hidden = !names.length;
    $('timers').innerHTML = names.map(function (n) {
      var long = timerLong(n, t[n]);
      return '<div class="timer' + (long ? ' long' : '') + '"><div class="t"><small>' + TIMER_LABEL[n] + ' · ' + dayLabel(new Date(t[n])).replace(/ · .*/, '') + ' ' + fmtTime(t[n]) + ' 시작' + (long ? ' · ⚠ 켜둔 채 잊으셨나요?' : '') + '</small><b data-timer="' + n + '">' + clock(Date.now() - new Date(t[n])) + '</b></div>' +
        '<button data-stop="' + n + '">중지·저장</button><button class="ghost" data-cancel="' + n + '">취소</button></div>';
    }).join('');
    ['sleep', 'left', 'right', 'formula'].forEach(function (n) { var b = document.querySelector('#grid [data-act="timer:' + n + '"]'); if (b) b.classList.toggle('run', !!t[n]); });
  }

  var GRID = [
    ['🍼', '분유', 'timer:formula'], ['🤱', '모유 왼', 'timer:left'], ['🤱', '모유 오른', 'timer:right'], ['🥣', '이유식', 'sheet:solid'],
    ['😴', '수면', 'timer:sleep'], ['💧', '소변', 'quick:pee'], ['💩', '대변', 'quick:poop'], ['🧷', '소변+대변', 'quick:both'],
    ['🛁', '목욕', 'sheet:bath'], ['🧸', '놀이', 'sheet:play'], ['💊', '투약', 'sheet:medicine'], ['🌡️', '체온', 'sheet:temp'],
    ['🥛', '유축', 'sheet:pump'], ['🏥', '병원', 'sheet:hospital'], ['📏', '성장', 'sheet:growth'], ['📝', '메모', 'sheet:memo']
  ];
  function renderGrid() {
    $('grid').innerHTML = GRID.map(function (g) { return '<button data-act="' + g[2] + '"><span>' + g[0] + '</span>' + g[1] + '</button>'; }).join('') +
      '<p class="hint gridhint">버튼을 <b>길게 누르면</b> 시각·양을 직접 입력해요</p>';
    renderTimers();
  }

  function sleepMinutesIn(date) {   // 자정을 넘긴 수면은 날짜별로 나눠서 합산
    var a = startOfDay(date).getTime(), b = startOfDay(new Date(a + 36 * 3600000)).getTime(), sum = 0;
    myRecs().forEach(function (r) {
      if (r.type !== 'sleep') return;
      var s0 = new Date(r.time).getTime(), s1 = endTime(r), o = Math.min(s1, b) - Math.max(s0, a);
      if (o > 0) sum += o / 60000;
    });
    return Math.round(sum);
  }
  function dayRecs(date) {
    var a = startOfDay(date).getTime(), b = a + 864e5;
    return myRecs().filter(function (r) { var t = new Date(r.time).getTime(); return t >= a && t < b; });
  }
  function totals(list, date) {
    var o = { feeds: 0, ml: 0, sleep: date ? sleepMinutesIn(date) : 0, pee: 0, poop: 0 };
    list.forEach(function (r) {
      if (r.type === 'feed') { o.feeds++; o.ml += r.amount || 0; }
      if (r.type === 'sleep' && !date) o.sleep += r.minutes || 0;
      if (r.type === 'diaper') { if (r.kind !== 'poop') o.pee++; if (r.kind === 'poop' || r.kind === 'both') o.poop++; }
    });
    return o;
  }
  function renderDay() {
    $('dLabel').textContent = dayLabel(viewDate);
    $('dNext').disabled = startOfDay(viewDate) >= startOfDay(new Date());
    var list = dayRecs(viewDate).sort(function (a, b) { return new Date(b.time) - new Date(a.time); }), o = totals(list, viewDate);
    $('summary').innerHTML = '<div class="sumgrid">' +
      '<div><b>' + o.feeds + '회</b><span>수유' + (o.ml ? ' · ' + o.ml + 'ml' : '') + '</span></div>' +
      '<div><b>' + (o.sleep ? (o.sleep / 60).toFixed(1) + 'h' : '-') + '</b><span>수면</span></div>' +
      '<div><b>' + o.pee + '</b><span>소변</span></div><div><b>' + o.poop + '</b><span>대변</span></div></div>';
    $('timeline').innerHTML = list.length ? list.map(function (r) {
      var endTxt = r.type === 'sleep' ? ' ~ ' + fmtTime(new Date(endTime(r))) : '';
      return '<div class="swipe" data-sid="' + r.id + '"><div class="acts"><button type="button" class="act-edit" data-edit="' + r.id + '">수정</button><button type="button" class="act-del" data-del="' + r.id + '">삭제</button></div>' +
        '<div class="item" role="button" tabindex="0" data-id="' + r.id + '"><span class="ic">' + (ICON[r.type] || '📝') + '</span><div class="tx">' + esc(BabyParser.describe(r)) +
        '<small>' + fmtTime(r.time) + endTxt + (r.via ? ' · 🎙 ' + esc(r.via) : '') + '</small></div><span class="chev">›</span></div></div>';
    }).join('') : '<p class="empty">이 날의 기록이 없어요.</p>';
  }

  // ----- SVG 차트 -----
  function barChart(vals, labels, unit, dec) {
    var W = 320, H = 150, pl = 6, pb = 22, pt = 18, n = vals.length, max = Math.max.apply(null, vals.concat([1])), bw = (W - pl * 2) / n, s = '';
    vals.forEach(function (v, i) {
      var h = (H - pb - pt) * v / max, x = pl + i * bw + bw * 0.15, y = H - pb - h;
      s += '<rect x="' + x + '" y="' + y + '" width="' + bw * 0.7 + '" height="' + Math.max(h, 0) + '" rx="4" style="fill:var(--pri)"/>' +
        '<text class="v" x="' + (x + bw * 0.35) + '" y="' + (y - 4) + '" text-anchor="middle">' + (v ? (dec ? v.toFixed(1) : Math.round(v)) : '') + '</text>' +
        '<text x="' + (x + bw * 0.35) + '" y="' + (H - 6) + '" text-anchor="middle">' + labels[i] + '</text>';
    });
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + unit + ' 막대 차트">' + s + '</svg>';
  }
  function lineChart(pts, unit) {
    if (!pts.length) return '<p class="empty">성장 기록이 없어요. 아래에서 추가해 보세요.</p>';
    var W = 320, H = 170, p = 28, ts = pts.map(function (q) { return q.t; }), vs = pts.map(function (q) { return q.v; });
    var t0 = Math.min.apply(null, ts), t1 = Math.max.apply(null, ts), v0 = Math.min.apply(null, vs), v1 = Math.max.apply(null, vs);
    if (v0 === v1) { v0 -= 1; v1 += 1; } var pv = (v1 - v0) * 0.15; v0 -= pv; v1 += pv;
    function X(t) { return t1 === t0 ? W / 2 : p + (W - p * 2) * (t - t0) / (t1 - t0); }
    function Y(v) { return H - 26 - (H - 26 - 14) * (v - v0) / (v1 - v0); }
    var path = pts.map(function (q, i) { return (i ? 'L' : 'M') + X(q.t).toFixed(1) + ' ' + Y(q.v).toFixed(1); }).join(' ');
    var s = '<path d="' + path + '" fill="none" stroke-width="2.5" style="stroke:var(--pri)"/>';
    pts.forEach(function (q) { s += '<circle cx="' + X(q.t) + '" cy="' + Y(q.v) + '" r="4" style="fill:var(--pri)"/><text class="v" x="' + X(q.t) + '" y="' + (Y(q.v) - 8) + '" text-anchor="middle">' + q.v + '</text>'; });
    var d0 = new Date(t0), d1 = new Date(t1);
    s += '<text x="' + p + '" y="' + (H - 6) + '" text-anchor="start">' + (d0.getMonth() + 1) + '/' + d0.getDate() + '</text>';
    if (t1 !== t0) s += '<text x="' + (W - p) + '" y="' + (H - 6) + '" text-anchor="end">' + (d1.getMonth() + 1) + '/' + d1.getDate() + '</text>';
    return '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + unit + ' 추이">' + s + '</svg>';
  }
  var DOW = ['일', '월', '화', '수', '목', '금', '토'];
  function renderStats() {
    renderPattern();
    var days = [], labels = [], feed = [], sleep = [], dia = [], today = startOfDay(new Date());
    for (var i = 6; i >= 0; i--) {
      var d = new Date(today); d.setDate(d.getDate() - i); var o = totals(dayRecs(d), d);
      labels.push((d.getMonth() + 1) + '/' + d.getDate() + DOW[d.getDay()]); days.push(o);
      feed.push(o.ml); sleep.push(o.sleep / 60); dia.push(o.pee + o.poop);
    }
    $('chFeed').innerHTML = barChart(feed, labels, '수유량'); $('chSleep').innerHTML = barChart(sleep, labels, '수면', true); $('chDiaper').innerHTML = barChart(dia, labels, '기저귀');
    var act = days.filter(function (o) { return o.feeds || o.sleep || o.pee || o.poop; }), n = Math.max(act.length, 1);
    function avg(f) { return act.reduce(function (a, o) { return a + f(o); }, 0) / n; }
    $('avg').innerHTML = !act.length ? '<p class="empty">기록이 쌓이면 평균이 보여요.</p>' :
      [['수유 횟수', avg(function (o) { return o.feeds; }).toFixed(1) + '회'], ['수유량', Math.round(avg(function (o) { return o.ml; })) + 'ml'],
       ['수면', (avg(function (o) { return o.sleep; }) / 60).toFixed(1) + '시간'], ['기저귀', avg(function (o) { return o.pee + o.poop; }).toFixed(1) + '회']]
        .map(function (a) { return '<div class="avgrow"><span>' + a[0] + '</span><b>' + a[1] + '</b></div>'; }).join('') + '<p class="hint">기록이 있는 ' + act.length + '일 기준</p>';
  }
  // ----- 하루 패턴: 날짜별 24시간 줄에 수면·수유·기저귀를 그려 생활 리듬을 한눈에 -----
  var patDays = 7;
  function patternChart(nd) {
    var today = startOfDay(new Date()), W = 340, L = 44, R = 6, T = 18, rowH = nd > 7 ? 16 : 24, H = T + rowH * nd + 4, s = '', recs = myRecs();
    function X(h) { return L + (W - L - R) * h / 24; }
    for (var h = 0; h <= 24; h += 6) s += '<line x1="' + X(h) + '" y1="' + (T - 4) + '" x2="' + X(h) + '" y2="' + (H - 4) + '" class="pt-grid"/><text x="' + X(h) + '" y="' + (T - 7) + '" text-anchor="' + (h === 24 ? 'end' : 'middle') + '">' + h + '시</text>';
    for (var i = 0; i < nd; i++) {
      var d = new Date(today); d.setDate(d.getDate() - i);
      var a = d.getTime(), b = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime(), y = T + i * rowH, mid = y + rowH / 2;
      if (i % 2) s += '<rect x="' + L + '" y="' + y + '" width="' + (W - L - R) + '" height="' + rowH + '" class="pt-alt"/>';
      s += '<text x="' + (L - 4) + '" y="' + (mid + 4) + '" text-anchor="end">' + (i === 0 ? '오늘' : (d.getMonth() + 1) + '/' + d.getDate()) + '</text>';
      var span = (b - a) / 3600000;
      recs.forEach(function (r) {
        var t0 = new Date(r.time).getTime(), t1 = endTime(r);
        if (r.type === 'sleep') {
          var o0 = Math.max(t0, a), o1 = Math.min(t1, b); if (o1 <= o0) return;
          var x0 = X((o0 - a) / 3600000 * 24 / span), x1 = X((o1 - a) / 3600000 * 24 / span);
          s += '<rect x="' + x0.toFixed(1) + '" y="' + (y + 3) + '" width="' + Math.max(x1 - x0, 1.5).toFixed(1) + '" height="' + (rowH - 6) + '" rx="2" class="pt-sleep"/>';
        } else if (t0 >= a && t0 < b && (r.type === 'feed' || r.type === 'diaper' || r.type === 'solid')) {
          var x = X((t0 - a) / 3600000 * 24 / span).toFixed(1);
          if (r.type === 'diaper') s += '<circle cx="' + x + '" cy="' + (y + rowH - 4) + '" r="' + (r.size === 'large' ? 3.6 : r.size === 'small' ? 1.9 : 2.6) + '" class="' + (r.kind === 'pee' ? 'pt-pee' : 'pt-poop') + '"/>';
          else s += '<rect x="' + (x - 1.5) + '" y="' + (y + 2) + '" width="3" height="' + (rowH / 2 + 1) + '" rx="1.5" class="' + (r.type === 'solid' ? 'pt-solid' : 'pt-feed') + '"/>';
        }
      });
    }
    return '<svg class="chart pattern" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="최근 ' + nd + '일 하루 패턴">' + s + '</svg>' +
      '<div class="legend"><span><i class="lg-sleep"></i>수면</span><span><i class="lg-feed"></i>수유</span><span><i class="lg-solid"></i>이유식</span><span><i class="lg-pee"></i>소변</span><span><i class="lg-poop"></i>대변</span></div>';
  }
  function hm(min) { min = Math.round(min); var h = Math.floor(min / 60), m = min % 60; return h ? h + '시간' + (m ? ' ' + m + '분' : '') : m + '분'; }
  function clock(minOfDay) { minOfDay = ((Math.round(minOfDay) % 1440) + 1440) % 1440; var h = Math.floor(minOfDay / 60), m = minOfDay % 60; return (h < 12 ? '오전 ' : '오후 ') + (h % 12 || 12) + '시' + (m ? ' ' + m + '분' : ''); }
  function patternInsights(nd) {
    var since = startOfDay(new Date()).getTime() - (nd - 1) * 864e5, recs = myRecs().filter(function (r) { return new Date(r.time).getTime() >= since; }), out = [];
    var feeds = recs.filter(function (r) { return r.type === 'feed'; }).map(function (r) { return new Date(r.time).getTime(); }).sort(function (a, b) { return a - b; });
    var gaps = []; for (var i = 1; i < feeds.length; i++) { var g = (feeds[i] - feeds[i - 1]) / 60000; if (g >= 20 && g <= 480) gaps.push(g); }
    if (gaps.length >= 3) out.push(['🍼 평균 수유 간격', hm(gaps.reduce(function (a, b) { return a + b; }, 0) / gaps.length)]);
    if (feeds.length >= 5) {
      var bins = [0, 0, 0, 0, 0, 0, 0, 0]; feeds.forEach(function (t) { bins[Math.floor(new Date(t).getHours() / 3)]++; });
      var top = bins.indexOf(Math.max.apply(null, bins)); out.push(['⏰ 수유가 가장 많은 때', top * 3 + '~' + (top * 3 + 3) + '시']);
    }
    var sleeps = recs.filter(function (r) { return r.type === 'sleep' && r.minutes; });
    var night = sleeps.filter(function (r) { var h = new Date(r.time).getHours(); return (h >= 18 || h < 3) && r.minutes >= 120; });
    if (night.length >= 2) {
      var avgStart = night.reduce(function (a, r) { var d = new Date(r.time), m = d.getHours() * 60 + d.getMinutes(); return a + (m < 720 ? m + 1440 : m); }, 0) / night.length;
      out.push(['🌙 밤잠 시작 (평균)', clock(avgStart)]);
    }
    if (sleeps.length) {
      var byDay = {}; sleeps.forEach(function (r) { var k = dayKey(new Date(r.time)); byDay[k] = Math.max(byDay[k] || 0, r.minutes); });
      var ks = Object.keys(byDay); out.push(['😴 하루 중 가장 긴 잠 (평균)', hm(ks.reduce(function (a, k) { return a + byDay[k]; }, 0) / ks.length)]);
      var naps = sleeps.filter(function (r) { var h = new Date(r.time).getHours(); return h >= 6 && h < 18; });
      if (naps.length) out.push(['☀️ 낮잠 (하루 평균)', (naps.length / Math.max(ks.length, 1)).toFixed(1) + '번 · 한 번에 ' + hm(naps.reduce(function (a, r) { return a + r.minutes; }, 0) / naps.length)]);
    }
    if (!out.length) return '<p class="empty">수유·수면 기록이 며칠 쌓이면 아이의 생활 리듬을 알려 드려요.</p>';
    return out.map(function (a) { return '<div class="avgrow"><span>' + a[0] + '</span><b>' + a[1] + '</b></div>'; }).join('') + '<p class="hint">최근 ' + nd + '일 기록 기준</p>';
  }
  function renderPattern() { $('pattern').innerHTML = patternChart(patDays); $('patInsight').innerHTML = patternInsights(patDays); }
  $('patSeg').onclick = function (e) {
    var b = e.target.closest('[data-days]'); if (!b) return; patDays = +b.dataset.days;
    [].forEach.call(this.children, function (x) { x.classList.toggle('on', x === b); }); renderPattern();
  };
  var KIND = { weightKg: ['w', 'kg'], heightCm: ['h', 'cm'], headCm: ['c', 'cm'] };
  function ageMonths(b, t) { return b.birth ? (t - new Date(b.birth + 'T00:00').getTime()) / (30.4375 * 864e5) : null; }
  function percentileChart(b, key, pts) {
    var k = KIND[key][0], unit = KIND[key][1];
    var P = pts.map(function (q) { return { m: ageMonths(b, q.t), v: q.v }; }).filter(function (q) { return q.m >= 0 && q.m <= 60; });
    var maxM = Math.min(60, Math.max(3, Math.ceil(Math.max.apply(null, P.map(function (q) { return q.m; }).concat([ageMonths(b, Date.now()) || 0]))) + 1));
    var W = 320, H = 200, L = 30, Rr = 22, T = 10, B = 24, steps = 60, curves = {};
    [3, 15, 50, 85, 97].forEach(function (pc) { curves[pc] = []; for (var i = 0; i <= steps; i++) { var m = maxM * i / steps; curves[pc].push([m, WHO.valueAt(k, b.sex, m, pc)]); } });
    var all = curves[3].concat(curves[97]).map(function (c) { return c[1]; }).concat(P.map(function (q) { return q.v; }));
    var v0 = Math.min.apply(null, all), v1 = Math.max.apply(null, all), pad2 = (v1 - v0) * 0.05; v0 -= pad2; v1 += pad2;
    function X(m) { return L + (W - L - Rr) * m / maxM; } function Y(v) { return T + (H - T - B) * (1 - (v - v0) / (v1 - v0)); }
    function line(arr) { return arr.map(function (c, i) { return (i ? 'L' : 'M') + X(c[0]).toFixed(1) + ' ' + Y(c[1]).toFixed(1); }).join(' '); }
    function band(lo, hi) { return line(curves[hi]) + ' ' + curves[lo].slice().reverse().map(function (c) { return 'L' + X(c[0]).toFixed(1) + ' ' + Y(c[1]).toFixed(1); }).join(' ') + ' Z'; }
    var s = '<path d="' + band(3, 97) + '" class="band1"/><path d="' + band(15, 85) + '" class="band2"/><path d="' + line(curves[50]) + '" class="p50"/>';
    [3, 50, 97].forEach(function (pc) { var c = curves[pc][steps]; s += '<text x="' + (W - Rr + 3) + '" y="' + (Y(c[1]) + 3) + '">' + pc + '</text>'; });
    var tick = maxM <= 12 ? 1 : maxM <= 24 ? 3 : 6;
    for (var m = 0; m <= maxM; m += tick) s += '<text x="' + X(m) + '" y="' + (H - 8) + '" text-anchor="middle">' + m + (m + tick > maxM ? '개월' : '') + '</text>';
    [v0 + (v1 - v0) * 0.1, (v0 + v1) / 2, v1 - (v1 - v0) * 0.1].forEach(function (v) { s += '<text x="' + (L - 4) + '" y="' + (Y(v) + 3) + '" text-anchor="end">' + (v1 - v0 < 10 ? v.toFixed(1) : Math.round(v)) + '</text>'; });
    if (P.length > 1) s += '<path d="' + line(P.map(function (q) { return [q.m, q.v]; })) + '" fill="none" stroke-width="2.5" style="stroke:var(--pri)"/>';
    P.forEach(function (q) { s += '<circle cx="' + X(q.m) + '" cy="' + Y(q.v) + '" r="4" style="fill:var(--pri)"/>'; });
    var html = '<svg class="chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + unit + ' WHO 백분위 곡선">' + s + '</svg>';
    if (P.length) {
      var last = P[P.length - 1], pc = WHO.percentile(k, b.sex, last.m, last.v), pr = Math.round(pc);
      html += '<p class="pct">최근 <b>' + last.v + unit + '</b> (' + last.m.toFixed(1) + '개월) · <b>' + (pr < 1 ? '1 미만' : pr > 99 ? '99 초과' : pr) + ' 백분위</b><small>같은 개월 수 ' + (b.sex === 'm' ? '남아' : '여아') + ' 100명 중 작은 쪽에서 ' + Math.max(1, Math.min(100, pr)) + '번째 정도</small>' +
        (pc < 3 || pc > 97 ? '<small class="warn">표준 범위(3~97)를 벗어났어요. 측정값을 다시 확인하고 필요하면 소아과와 상담하세요.</small>' : '') + '</p>';
    } else html += '<p class="empty small">아직 기록이 없어요.</p>';
    return html;
  }
  function renderGrowth() {
    var b = baby(), g = myRecs().filter(function (r) { return r.type === 'growth'; }), ok = !!(b.birth && b.sex && window.WHO);
    function pts(k) { return g.filter(function (r) { return r[k]; }).map(function (r) { return { t: new Date(r.time).getTime(), v: r[k] }; }).sort(function (a, c) { return a.t - c.t; }); }
    $('growthNote').innerHTML = ok ? '' : '설정(⚙︎)에서 <b>생일과 성별</b>을 입력하면 WHO 표준 백분위 곡선과 비교할 수 있어요.';
    [['chW', 'weightKg', '몸무게'], ['chH', 'heightCm', '키'], ['chHead', 'headCm', '머리둘레']].forEach(function (c) {
      $(c[0]).innerHTML = ok ? percentileChart(b, c[1], pts(c[1])) : lineChart(pts(c[1]), c[2]);
    });
  }
  // ----- 예방접종 -----
  function vaxDone(b) { data.vaccines = data.vaccines || {}; return data.vaccines[b.id] || (data.vaccines[b.id] = {}); }
  var VAX_ST = { done: ['완료', 'ok'], late: ['지남', 'late'], due: ['접종 시기', 'due'], soon: ['예정', 'soon'] };
  function fmtDate(d) { return (d.getFullYear() !== new Date().getFullYear() ? d.getFullYear() + '. ' : '') + (d.getMonth() + 1) + '/' + d.getDate(); }
  function nextVax(b) {
    if (!b.birth || !window.VACCINES) return null;
    return VACCINES.schedule(b.birth, vaxDone(b)).filter(function (v) { return v.status !== 'done'; })[0] || null;
  }
  function renderVax() {
    var b = baby();
    if (!b.birth) { $('vaxNote').innerHTML = '설정(⚙︎)에서 <b>생일</b>을 입력하면 접종 일정을 계산해 드려요.'; $('vaxSum').innerHTML = ''; $('vaxList').innerHTML = ''; return; }
    $('vaxNote').innerHTML = '';
    var list = VACCINES.schedule(b.birth, vaxDone(b)), cnt = { done: 0, late: 0, due: 0, soon: 0 };
    list.forEach(function (v) { cnt[v.status]++; });
    $('vaxSum').innerHTML = (cnt.late ? '<div class="row" style="justify-content:space-between;align-items:center;margin:0 0 8px"><span class="hint">이미 맞은 접종이 있다면</span><button class="ghost small" id="vaxBulk">지난 접종 ' + cnt.late + '개 모두 완료로</button></div>' : '') + '<div class="sumgrid"><div><b>' + cnt.done + '</b><span>완료</span></div><div><b class="c-due">' + cnt.due + '</b><span>지금 시기</span></div><div><b class="c-late">' + cnt.late + '</b><span>지남</span></div><div><b>' + cnt.soon + '</b><span>예정</span></div></div>';
    var html = '', group = '', RANK = { late: 0, due: 0, soon: 1, done: 2 };
    list = list.slice().sort(function (x, y) { return RANK[x.status] - RANK[y.status] || x.start - y.start; });
    list.forEach(function (v) {
      var g = v.status === 'done' ? '완료' : v.status === 'soon' ? '앞으로' : '지금 챙길 접종';
      if (g !== group) { html += '<div class="day">' + g + '</div>'; group = g; }
      var st = VAX_ST[v.status];
      html += '<div class="item vax"><span class="badge ' + st[1] + '">' + st[0] + '</span><div class="tx">' + esc(v.name) + ' <b>' + esc(v.dose) + '</b><small>' +
        (v.doneAt ? v.doneAt.replace(/-/g, '.') + ' 접종' : fmtDate(v.start) + ' ~ ' + fmtDate(v.end)) + '</small></div>' +
        '<button class="' + (v.doneAt ? 'ghost small' : 'small') + '" data-vax="' + v.id + '">' + (v.doneAt ? '취소' : '접종 완료') + '</button></div>';
    });
    $('vaxList').innerHTML = html;
  }
  // ----- Siri 수신함 (단축어 → Google Apps Script) -----
  function inbox() { return data.inbox || (data.inbox = { url: '', key: '', cursor: 0, seen: {} }); }
  function inboxReady() { var c = inbox(); return /^https:\/\/script\.google(usercontent)?\.com\//.test(c.url) && c.key; }
  function inboxUrl(params) {
    var c = inbox(), q = Object.keys(params).map(function (k) { return k + '=' + encodeURIComponent(params[k]); }).join('&');
    return c.url + (c.url.indexOf('?') < 0 ? '?' : '&') + 'key=' + encodeURIComponent(c.key) + (q ? '&' + q : '');
  }
  // JSONP: <script>로 불러오므로 Safari의 교차 출처 제한·리디렉션 문제를 피함
  var jsonpN = 0;
  function jsonp(url) {
    return new Promise(function (res, rej) {
      var name = '__btcb' + (++jsonpN) + Date.now().toString(36), sc = document.createElement('script'), done = false;
      function end() { done = true; delete window[name]; sc.remove(); clearTimeout(t); }
      window[name] = function (d) { if (!done) { end(); res(d); } };
      sc.onerror = function () { if (!done) { end(); rej(new Error('network')); } };
      var t = setTimeout(function () { if (!done) { end(); rej(new Error('timeout')); } }, 15000);
      sc.src = url + '&callback=' + name; document.head.appendChild(sc);
    });
  }
  function inboxGet(params) {
    var url = inboxUrl(params);
    return fetch(url, { cache: 'no-store', credentials: 'omit' })
      .then(function (r) { return r.json(); })
      .catch(function () { return jsonp(url); })   // fetch가 막히면 JSONP로 한 번 더
      .then(function (d) {
        if (!d || typeof d !== 'object') throw new Error('network');
        if (!d.ok) { var er = new Error(d.error || 'error'); er.detail = d.detail; throw er; }
        return d;
      });
  }
  function inboxErr(e) {
    var m = e && e.message;
    if (m === 'key') return '비밀 키가 Code.gs의 SECRET과 달라요';
    if (m === 'server') return '스크립트 오류: ' + (e.detail || '') + ' (Code.gs를 새 버전으로 다시 배포해 보세요)';
    if (m === 'timeout') return '응답이 없어요 (인터넷 연결 확인)';
    return '서버에 닿지 못했어요. 배포의 액세스 권한이 “모든 사용자”인지, 주소가 /exec로 끝나는지 확인해 주세요';
  }
  function urlProblem(u) {
    if (!u) return '';
    if (/\/dev(\?|$)/.test(u)) return '주소가 /dev로 끝나요. 배포 → 새 배포에서 받은 /exec 주소를 넣어 주세요';
    if (/script\.google\.com\/(home|d\/)|\/edit/.test(u)) return '편집기 주소예요. 배포 → 배포 관리에서 “웹 앱 URL”을 복사해 주세요';
    if (!/^https:\/\/script\.google(usercontent)?\.com\/.+\/exec$/.test(u)) return '주소는 https://script.google.com/macros/s/…/exec 형태여야 해요';
    return '';
  }
  function withBaby(bid, fn) { var prev = data.current; data.current = bid; try { return fn(); } finally { data.current = prev; } }
  // 받아 적은 문장 → 기록. 아기 이름이 들어 있으면 그 아기에게, 아니면 지금 선택된 아기에게.
  function applyInbox(items) {
    var c = inbox(), added = [], rems = [], n = 0;
    items.forEach(function (it) {
      if (c.seen[it.id]) return; c.seen[it.id] = Date.now();
      var text = String(it.text || '').trim(), b = data.babies.filter(function (x) { return x.name && text.indexOf(x.name) >= 0; })[0] || baby();
      if (b.name && text.indexOf(b.name) >= 0) text = text.replace(b.name, '').replace(/^\s*(이|가|는|은|이는|도)\s+/, '').trim();
      var at = new Date(it.at); if (isNaN(at)) at = new Date();
      var res = BabyParser.parseMany(text, at), via = 'Siri' + (it.who ? ' · ' + it.who : '');
      withBaby(b.id, function () {
        var okAny = false;
        res.forEach(function (r, i) {
          if (!r.ok) return; okAny = true; n++;
          if (isTimerRec(r)) { added = added.concat(timerRec(r, via).added); }
          else if (r.type === 'reminder') { if (new Date(r.time) > new Date()) { var rm = { id: 'siri-' + it.id + '-' + i, babyId: b.id, time: r.time, note: r.note, fired: false }; data.reminders.push(rm); rems.push(rm.id); } }
          else { r.id = 'siri-' + it.id + '-' + i; r.babyId = b.id; r.via = via; delete r.ok; data.records.push(r); added.push(r.id); }
        });
        if (!okAny) { data.records.push({ id: 'siri-' + it.id + '-m', babyId: b.id, type: 'memo', time: at.toISOString(), note: '확인 필요: ' + it.text, raw: it.text, via: via }); added.push('siri-' + it.id + '-m'); n++; }
      });
    });
    var keys = Object.keys(c.seen); if (keys.length > 1500) keys.sort(function (a, b2) { return c.seen[a] - c.seen[b2]; }).slice(0, keys.length - 1000).forEach(function (k) { delete c.seen[k]; });
    return { n: n, added: added, rems: rems };
  }
  var pulling = false;
  function pullInbox(manual) {
    if (!inboxReady() || pulling || !navigator.onLine && !manual) { if (manual && !inboxReady()) toast('Siri 수신함 주소와 비밀 키를 먼저 넣어 주세요'); return Promise.resolve(); }
    pulling = true;
    return inboxGet({ since: inbox().cursor || 0 }).then(function (res) {
      if (!res.ok) throw new Error(res.error || 'error');
      var r = applyInbox(res.items || []); inbox().cursor = res.cursor; inbox().last = new Date().toISOString(); inbox().err = '';
      save(); render();
      if (r.n) toast('🎙 Siri로 받은 기록 ' + r.n + '건 추가', function () {
        data.records = data.records.filter(function (x) { return r.added.indexOf(x.id) < 0; });
        data.reminders = data.reminders.filter(function (x) { return r.rems.indexOf(x.id) < 0; }); save(); render();
      }); else if (manual) toast('새 Siri 기록이 없어요');
    }).catch(function (e) {
      inbox().err = inboxErr(e); save();
      if (manual) toast('Siri 수신함: ' + inbox().err);
    }).then(function () { pulling = false; updateInboxStatus(); });
  }
  function updateInboxStatus() {
    var c = inbox(), el = $('siriStatus'); if (!el) return;
    el.textContent = !inboxReady() ? '연결 안 됨' : c.err ? '⚠ ' + c.err : c.last ? '연결됨 · 마지막 확인 ' + fmtTime(c.last) : '연결 확인 전';
    el.classList.toggle('warn', !!c.err);
    $('scRunBtn').hidden = !(IOS && inboxReady());
    var dg = $('siriDiag');   // 브라우저에서 직접 열어 보면 원인이 바로 보임 (JSON이 보이면 서버는 정상)
    if (dg) { dg.hidden = !(c.err && inboxReady()); if (!dg.hidden) dg.href = inboxUrl({ action: 'ping' }); }
  }

  // ----- 육아정보 탭 -----
  var newsCache = null;
  function renderInfo() {
    var b = baby(), m = ageMonths(b, Date.now()), st = window.INFO ? INFO.stageFor(m === null ? 0 : m) : null, h = '';
    if (st) {
      h += '<section><h2>👶 ' + (m === null ? '월령별 가이드' : esc(b.name) + ' 지금 시기: ' + st.title) + '</h2>' + (m === null ? '<p class="hint">설정에서 생일을 넣으면 우리 아기 월령에 맞춰 보여드려요. (지금은 신생아 기준)</p>' : '');
      Object.keys(st.tips).forEach(function (k) { h += '<h3>' + { 수유: '🍼', 수면: '😴', 발달: '🌱', 안전: '🛡' }[k] + ' ' + k + '</h3><ul class="tips">' + st.tips[k].map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>'; });
      h += '<details><summary>다른 시기 보기</summary>' + INFO.STAGES.filter(function (x) { return x !== st; }).map(function (x) {
        return '<details class="sub"><summary>' + x.title + '</summary>' + Object.keys(x.tips).map(function (k) { return '<b>' + k + '</b><ul class="tips">' + x.tips[k].map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul>'; }).join('') + '</details>';
      }).join('') + '</details></section>';
      h += '<section class="danger"><h2>🚨 이럴 땐 바로 병원·119</h2><ul class="tips">' + INFO.DANGER.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ul></section>';
    }
    h += '<section><div class="sechead"><h2>📰 최신 육아 소식</h2>' + (inboxReady() ? '<button class="ghost small" id="newsReload">새로고침</button>' : '') + '</div><div id="news">' +
      (inboxReady() ? '<p class="empty small">불러오는 중…</p>' : '<p class="hint">설정의 <b>Siri 수신함</b>을 연결하면 최신 육아 뉴스(육아·영유아 건강·지원 정책·예방접종)를 여기서 볼 수 있어요.</p>') + '</div></section>';
    h += '<section><h2>🔗 공식 사이트</h2>' + INFO.LINKS.map(function (l) { return '<a class="link" href="' + l[1] + '" target="_blank" rel="noopener"><b>' + l[0] + '</b><small>' + l[2] + '</small></a>'; }).join('') + '</section>';
    h += '<p class="hint">일반적인 참고 정보예요. 아기마다 다르니 걱정되는 점은 소아과와 상담하세요.</p>';
    $('tab-info').innerHTML = h;
    if (inboxReady()) loadNews(false);
  }
  function renderNews(topics) {
    var el = $('news'); if (!el) return;
    var names = { 육아: '육아', 건강: '영유아 건강', 정책: '지원 정책', 접종: '예방접종' }, h = '';
    (topics || []).forEach(function (t) {
      if (!t.items || !t.items.length) return;
      h += '<h3>' + esc(names[t.topic] || t.topic) + '</h3>' + t.items.slice(0, 5).map(function (it) {
        var d = new Date(it.date), ds = isNaN(d) ? '' : (d.getMonth() + 1) + '/' + d.getDate();
        return /^https?:\/\//.test(it.link) ? '<a class="link" href="' + esc(it.link) + '" target="_blank" rel="noopener"><span>' + esc(it.title) + '</span><small>' + esc(it.source || '') + (ds ? ' · ' + ds : '') + '</small></a>' : '';
      }).join('');
    });
    el.innerHTML = h || '<p class="empty small">불러온 소식이 없어요.</p>';
  }
  function loadNews(force) {
    var cached = newsCache || jget('baby-tracker:news');
    if (cached && !force && Date.now() - cached.t < 3600e3) { newsCache = cached; renderNews(cached.topics); return; }
    if (cached) renderNews(cached.topics);
    inboxGet({ action: 'news' }).then(function (res) {
      if (!res.ok) throw new Error(res.error);
      newsCache = { t: Date.now(), topics: res.topics }; try { localStorage.setItem('baby-tracker:news', JSON.stringify(newsCache)); } catch (e) {}
      renderNews(res.topics);
    }).catch(function () { if (!cached && $('news')) $('news').innerHTML = '<p class="empty small">소식을 불러오지 못했어요. 인터넷 연결이나 수신함 설정을 확인해 주세요.</p>'; });
  }

  function render() {
    renderHeader(); renderSince(); renderGrid(); renderReminders(); renderAlerts();
    if (tab === 'home') renderDay(); if (tab === 'stats') renderStats(); if (tab === 'growth') renderGrowth(); if (tab === 'vax') renderVax(); if (tab === 'info') renderInfo();
  }

  // ---------- 기록 입력/수정 시트 ----------
  var FIELDS = {
    feed: [['method', '종류', 'sel', [['formula', '분유'], ['breast', '모유'], ['pumped', '유축 수유']]], ['amount', '양 (ml)', 'num'], ['minutes', '시간 (분)', 'num'], ['side', '모유 방향', 'sel', [['', '-'], ['left', '왼쪽'], ['right', '오른쪽'], ['both', '양쪽']]]],
    pump: [['amount', '양 (ml)', 'num'], ['minutes', '시간 (분)', 'num'], ['side', '방향', 'sel', [['', '-'], ['left', '왼쪽'], ['right', '오른쪽'], ['both', '양쪽']]]],
    solid: [['note', '메뉴', 'text'], ['amount', '양', 'num'], ['unit', '단위', 'sel', [['', 'g'], ['ml', 'ml']]], ['portion', '양 (그릇·숟가락 등)', 'text']],
    drink: [['note', '종류 (물/보리차 등)', 'text'], ['amount', '양 (ml)', 'num']],
    sleep: [['minutes', '잔 시간 (분)', 'num', null, true]],
    diaper: [['kind', '종류', 'sel', [['pee', '소변'], ['poop', '대변'], ['both', '소변+대변']]], ['size', '양', 'sel', [['', '-'], ['small', '조금'], ['normal', '보통'], ['large', '많이']]], ['note', '상태 (묽음/단단함 등)', 'text']],
    bath: [['minutes', '시간 (분)', 'num']], play: [['note', '활동 (터미타임 등)', 'text'], ['minutes', '시간 (분)', 'num']],
    medicine: [['note', '약 이름', 'text', null, true]], hospital: [['note', '내용 (예방접종/검진 등)', 'text', null, true]],
    temp: [['value', '체온 (℃)', 'num', null, true]], growth: [['weightKg', '몸무게 (kg)', 'num'], ['heightCm', '키 (cm)', 'num'], ['headCm', '머리둘레 (cm)', 'num']],
    memo: [['note', '내용', 'text', null, true]],
    reminder: [['note', '알림 내용', 'text', null, true]]
  };
  var editing = null;
  function openSheet(type, rec, preset) {
    var r = rec || Object.assign({ type: type, time: new Date().toISOString() }, preset || {});
    editing = { rec: rec, type: r.type, preset: r };
    $('sheetTitle').textContent = (ICON[r.type] || '') + ' ' + TYPE_NAME[r.type] + (rec ? ' 수정' : ' 기록');
    var h = '<label>' + (r.type === 'sleep' ? '시작 시각' : r.type === 'reminder' ? '알림 시각' : '시각') + '<input type="datetime-local" name="_time" value="' + toLocalInput(new Date(r.time)) + '" required></label>';
    FIELDS[r.type].forEach(function (f) {
      var v = r[f[0]] === undefined ? '' : r[f[0]];
      if (f[2] === 'sel') h += '<label>' + f[1] + '<select name="' + f[0] + '">' + f[3].map(function (o) { return '<option value="' + o[0] + '"' + (String(v) === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>';
      else h += '<label>' + f[1] + (f[4] ? ' *' : '') + '<input name="' + f[0] + '" ' + (f[2] === 'num' ? 'type="number" inputmode="decimal" step="any" min="0"' : 'type="text"') + ' value="' + esc(v) + '"></label>';
    });
    $('sheetFields').innerHTML = h; $('sheetDel').hidden = !rec; $('sheet').showModal();
  }
  $('sheetForm').onsubmit = function (e) {
    e.preventDefault();
    var fd = new FormData($('sheetForm')), tm = new Date(fd.get('_time'));
    if (isNaN(tm)) { toast('시각을 입력해 주세요'); return; }
    if (editing.type !== 'reminder' && tm.getTime() > Date.now() + 5 * 60000) { toast('미래 시각으로는 기록할 수 없어요'); return; }
    if (editing.type === 'reminder' && tm.getTime() <= Date.now()) { toast('알림 시각은 지금 이후여야 해요'); return; }
    var out = { type: editing.type, time: tm.toISOString() }; if (editing.rec && editing.rec.raw) out.raw = editing.rec.raw;
    var ok = true;
    FIELDS[editing.type].forEach(function (f) {
      var v = (fd.get(f[0]) || '').toString().trim();
      if (!v) { if (f[4]) ok = false; return; }
      out[f[0]] = f[2] === 'num' ? parseFloat(v) : v;
    });
    if (editing.type === 'growth' && !(out.weightKg || out.heightCm || out.headCm)) ok = false;
    if (ok && editing.type === 'temp' && !(out.value >= 34 && out.value <= 43)) { toast('체온은 34~43℃ 사이로 입력해 주세요'); return; }
    if (ok && out.weightKg > 40) { toast('몸무게(kg)를 확인해 주세요'); return; }
    if (!ok) { toast('필수 항목(*)을 입력해 주세요'); return; }
    if (editing.rec) { Object.keys(editing.rec).forEach(function (k) { if (['id', 'babyId'].indexOf(k) < 0) delete editing.rec[k]; }); Object.assign(editing.rec, out); save(); render(); toast('수정했어요'); }
    else commit([out]);
    $('sheet').close();
  };
  $('sheetCancel').onclick = function () { $('sheet').close(); };
  $('sheetDel').onclick = function () {
    if (!editing.rec) return;
    var gone = editing.rec; data.records = data.records.filter(function (r) { return r.id !== gone.id; }); save(); render(); $('sheet').close();
    toast('삭제했어요', function () { data.records.push(gone); save(); render(); });
  };

  // ---------- 음성/텍스트 ----------
  var pending = [];
  function handleText(text) {
    var res = BabyParser.parseMany(text), ok = res.filter(function (r) { return r.ok; });
    if (data.autoSave && ok.length === res.length) { commit(ok); return; }
    pending = ok;
    $('confirmList').innerHTML = res.map(function (r) {
      return '<li class="' + (r.ok ? '' : 'bad') + '">' + (r.ok ? (ICON[r.type] || '⏱') + ' ' + esc(BabyParser.describe(r)) + ' · ' + fmtTime(r.time) : esc(r.error)) + '</li>';
    }).join('');
    $('confirmYes').disabled = !ok.length; $('confirm').hidden = false;
  }
  // 음성 인식 (아이폰 대응)
  // - 누를 때마다 새 인식기를 만들고 이전 것은 이벤트를 끊고 abort: 이전 세션이 마이크를 붙잡아 두 번째가 안 되는 문제
  // - stop 뒤 onend가 안 오는 iOS 버그 → 1.2초 감시 후 강제 종료(버튼이 '듣는 중'에 갇히지 않게)
  // - iOS는 연속 듣기 + 1.5초 조용하면 종료, 이전 세션 문장이 앞에 붙어 오면 잘라냄
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition, recog = null, listening = false, sess = null, voiceFails = 0, lastHeard = '', voiceOk = 0;
  function setMic(on) { listening = on; $('micBtn').classList.toggle('on', on); $('micBtn').setAttribute('aria-pressed', on); $('micLabel').textContent = on ? '듣는 중… (눌러서 끝내기)' : speechBroken ? '눌러서 받아쓰기' : '눌러서 말하기'; }
  function voiceTip(msg, live) { $('transcript').textContent = msg; $('transcript').classList.toggle('live', !!live); }
  function killRecog(r) { if (!r) return; r.onaudiostart = r.onresult = r.onerror = r.onend = r.onstart = null; try { r.abort(); } catch (e) {} }
  function stopVoice() {
    var s0 = sess; if (!s0) { setMic(false); return; }
    try { s0.r.stop(); } catch (e) {}
    clearTimeout(s0.dog); s0.dog = setTimeout(function () { if (sess === s0) { s0.log += 'x'; finishVoice(s0); } }, 1200);
  }
  function newRecog() {
    var r = new SR(); r.lang = 'ko-KR'; r.interimResults = true; r.maxAlternatives = 1; r.continuous = IOS;
    r.onstart = function () { if (sess && sess.r === r) sess.log += 's'; };
    r.onaudiostart = function () { if (sess && sess.r === r) { sess.audio = true; sess.log += 'a'; } };
    r.onresult = function (e) {
      var s0 = sess; if (!s0 || s0.r !== r) return;
      var all = '', fin = '';
      for (var i = 0; i < e.results.length; i++) { all += e.results[i][0].transcript; if (e.results[i].isFinal) fin = all; }
      if (s0.log.slice(-1) !== 'r') s0.log += 'r';
      clearTimeout(s0.stall);
      if (fin) s0.final = fin; s0.last = all; voiceTip(clean(all), true);
      if (IOS) { clearTimeout(s0.quiet); s0.quiet = setTimeout(stopVoice, 1500); }
    };
    r.onerror = function (e) { if (sess && sess.r === r) { sess.err = e.error; sess.log += 'e'; } };
    r.onend = function () { if (sess && sess.r === r) { sess.log += 'n'; finishVoice(sess); } };
    return r;
  }
  function clean(t) { t = (t || '').trim(); if (lastHeard && t.indexOf(lastHeard) === 0 && t.length > lastHeard.length) t = t.slice(lastHeard.length).trim(); return t; }
  function startVoice(retry) {
    if (!SR) {
      toast(IOS ? '여기선 음성 인식이 안 돼요. 입력칸을 누르고 키보드의 🎤 받아쓰기로 말해 주세요.' : '이 브라우저는 음성 인식을 지원하지 않아요. 직접 입력해 주세요.');
      $('textInput').focus(); return;
    }
    if (sess) { var old = sess; sess = null; clearTimeout(old.max); clearTimeout(old.quiet); clearTimeout(old.dog); clearTimeout(old.stall); }
    killRecog(recog);
    var s0 = sess = { final: '', last: '', err: null, audio: false, t0: Date.now(), retry: !!retry, log: '' };
    try { s0.r = recog = newRecog(); recog.start(); }
    catch (e) {
      killRecog(recog); recog = null; sess = null; setMic(false);
      voiceTip('마이크를 시작하지 못했어요. 한 번 더 눌러 주세요. (' + (e.name || e) + ')'); return;
    }
    s0.max = setTimeout(stopVoice, 15000);
    // 마이크는 켜졌는데 글자가 하나도 안 오는 아이폰 멈춤 → 6초 뒤 멈춘 것으로 보고 정리
    s0.stall = setTimeout(function () { if (sess === s0 && !s0.last) { s0.err = 'stall'; s0.log += 'z'; killRecog(s0.r); finishVoice(s0); } }, IOS ? 6000 : 9000);
    setMic(true); voiceTip('말씀하세요…'); $('confirm').hidden = true;
  }
  function finishVoice(s0) {
    if (!s0 || sess !== s0) return;
    sess = null; setMic(false);
    clearTimeout(s0.max); clearTimeout(s0.quiet); clearTimeout(s0.dog); clearTimeout(s0.stall);
    var r = s0.r; setTimeout(function () { if (recog === r) { killRecog(r); recog = null; } }, 0);
    var raw = (s0.final || s0.last).trim(), txt = clean(raw);
    if (txt) { lastHeard = raw; voiceOk++; voiceFails = 0; $('dictBtn').classList.remove('pulse'); handleText(txt); return; }
    if (!s0.retry && !s0.err && Date.now() - s0.t0 < 1500) { setTimeout(function () { startVoice(true); }, 300); return; }
    if (s0.err === 'aborted') { voiceTip('다시 눌러 말해 주세요.'); return; }
    var code = ' [' + (s0.log || '-') + ' ' + ((Date.now() - s0.t0) / 1000).toFixed(1) + 's' + (s0.err ? ' ' + s0.err : '') + ']';
    // 아이폰 WebKit 버그: 앱을 켠 뒤 음성 인식이 첫 번째만 되고 다음부터 글자가 안 옴(새로고침해도 그대로)
    // → 이번 실행 동안은 마이크 버튼을 키보드 받아쓰기로 연결
    if (IOS && voiceOk > 0 && ['not-allowed', 'service-not-allowed', 'network', 'aborted'].indexOf(s0.err) < 0) {
      speechBroken = true; setMic(false); try { sessionStorage.setItem('voiceBroken', '1'); } catch (e) {}
      voiceTip('아이폰 제한으로 음성 인식은 앱을 켠 뒤 한 번만 돼요. 마이크를 다시 누르면 키보드 받아쓰기로 이어서 기록할게요.');
      $('micBtn').classList.add('hint-pulse'); setTimeout(function () { $('micBtn').classList.remove('hint-pulse'); }, 4000); return;
    }
    voiceFails++;
    var why = {
      'not-allowed': '마이크 권한이 꺼져 있어요. 설정 › Safari › 마이크를 “허용”으로 바꿔 주세요.',
      'service-not-allowed': '음성 인식이 꺼져 있어요. 설정 › 일반 › 키보드 › “받아쓰기 활성화”를 켜 주세요.',
      'network': '음성 인식은 인터넷 연결이 필요해요.',
      'audio-capture': '마이크를 쓸 수 없어요. 통화 중이거나 다른 앱이 마이크를 쓰는지 확인해 주세요.'
    }[s0.err];
    voiceTip((why || (s0.err === 'stall' ? '말소리가 글자로 바뀌지 않았어요. 다시 눌러 말해 주세요.' : '잘 듣지 못했어요. 버튼을 누르고 “띵” 소리 뒤 또박또박 말해 주세요.')) +
      (voiceFails >= 2 ? ' 계속 안 되면 아래 ⌨️🎤 키보드 받아쓰기를 써 보세요.' : '') + code);
    if (voiceFails >= 2 || why) $('dictBtn').classList.add('pulse');
  }
  // 키보드 받아쓰기: 입력칸을 열어 주고, 받아쓰기로 글자가 한꺼번에 들어오면 말이 멈춘 뒤 2초 뒤 자동 기록
  var speechBroken = false, dictTimer = null, dictPrevLen = 0;
  // 아이폰은 웹 음성 인식이 앱 실행당 한 번만 되므로 처음부터 키보드 받아쓰기 사용
  // (localStorage 'baby-ios-webspeech' = '1'이면 예전처럼 첫 번째는 웹 음성 인식)
  try { speechBroken = IOS && (localStorage.getItem('baby-ios-webspeech') !== '1' || sessionStorage.getItem('voiceBroken') === '1'); } catch (e) { speechBroken = IOS; }
  function dictate() {
    var inp = $('textInput'); inp.focus(); dictPrevLen = inp.value.length;
    voiceTip('⌨️ 키보드 아래쪽 🎤를 누르고 말하세요. 말이 끝나면 2초 뒤 자동으로 기록해요.', true);
  }
  $('textInput').addEventListener('input', function (e) {
    var inp = $('textInput'), len = inp.value.length, jump = len - dictPrevLen; dictPrevLen = len;
    if (e.inputType === 'insertFromPaste') return;
    if (jump >= 2 || (dictTimer && jump !== 0)) {   // 한 번에 두 글자 이상 = 받아쓰기(손으로 치면 한 글자씩)
      clearTimeout(dictTimer); voiceTip(inp.value.trim() + '  ⏳', true);
      dictTimer = setTimeout(function () { dictTimer = null; if (!inp.value.trim()) return; inp.blur(); $('textForm').requestSubmit ? $('textForm').requestSubmit() : $('textForm').onsubmit({ preventDefault: function () {} }); }, 2000);
    }
  });
  $('textInput').addEventListener('keydown', function () { clearTimeout(dictTimer); dictTimer = null; });   // 손으로 고치는 중이면 자동 기록 취소
  $('micBtn').onclick = function () { if (listening) stopVoice(); else if (speechBroken || (IOS && !SR)) dictate(); else startVoice(false); };
  $('dictBtn').onclick = dictate;
  // 앱 안에서 Siri 단축어 실행: 단축어가 받아쓰기 → 수신함에 저장, 앱으로 돌아오면 수신함을 읽어 바로 기록됨
  $('scRunBtn').onclick = function () {
    voiceTip('단축어에서 말한 뒤 왼쪽 위 ◀로 돌아오면 기록이 들어와요.');
    location.href = 'shortcuts://run-shortcut?name=' + encodeURIComponent(inbox().scName || '아기 기록');
  };
  updateInboxStatus();
  if (speechBroken) { setMic(false); $('dictBtn').hidden = true; }   // 마이크 버튼이 곧 받아쓰기라 따로 둘 필요 없음
  document.addEventListener('visibilitychange', function () { if (document.hidden && sess) { var s0 = sess; s0.err = 'aborted'; killRecog(s0.r); finishVoice(s0); } });
  if (!SR && IOS) $('textInput').placeholder = '여기를 누르고 키보드 🎤로 말해도 돼요';
  $('textForm').onsubmit = function (e) { e.preventDefault(); clearTimeout(dictTimer); dictTimer = null; dictPrevLen = 0; var v = $('textInput').value.trim(); if (v) { $('textInput').value = ''; $('transcript').textContent = v; handleText(v); } };
  $('confirmYes').onclick = function () { commit(pending); pending = []; $('confirm').hidden = true; $('transcript').classList.remove('live'); $('transcript').textContent = '또 기록할 게 있나요?'; };
  $('confirmNo').onclick = function () { pending = []; $('confirm').hidden = true; };

  // ---------- 이벤트 ----------
  // 길게 누르기: 타이머·원터치 버튼도 직접 입력 화면으로 (지난 분유 기록, 대소변 양 선택 등)
  var LONG = { 'timer:formula': ['feed', { method: 'formula' }], 'timer:left': ['feed', { method: 'breast', side: 'left' }], 'timer:right': ['feed', { method: 'breast', side: 'right' }],
    'timer:sleep': ['sleep', {}], 'quick:pee': ['diaper', { kind: 'pee' }], 'quick:poop': ['diaper', { kind: 'poop' }], 'quick:both': ['diaper', { kind: 'both' }] };
  var lp = null, lpFired = false;
  $('grid').addEventListener('pointerdown', function (e) {
    var b = e.target.closest('button[data-act]'); lpFired = false; if (!b || !LONG[b.dataset.act]) return;
    var x = e.clientX, y = e.clientY; clearTimeout(lp);
    lp = setTimeout(function () { lpFired = true; var L = LONG[b.dataset.act]; openSheet(L[0], null, L[1]); }, 550);
    b.onpointermove = function (ev) { if (Math.abs(ev.clientX - x) > 10 || Math.abs(ev.clientY - y) > 10) clearTimeout(lp); };
  });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) { $('grid').addEventListener(ev, function () { clearTimeout(lp); }); });
  $('grid').addEventListener('contextmenu', function (e) { if (e.target.closest('button[data-act]')) e.preventDefault(); });
  $('grid').onclick = function (e) {
    var b = e.target.closest('button[data-act]'); if (!b) return;
    if (lpFired) { lpFired = false; return; }
    var a = b.dataset.act.split(':');
    if (a[0] === 'sheet') openSheet(a[1], null, a[2] ? { method: a[2] } : null);
    else if (a[0] === 'quick') commit([{ type: 'diaper', kind: a[1], time: new Date().toISOString() }]);
    else if (a[0] === 'timer') {
      var t = myTimers();
      if (t[a[1]]) finishTimer(a[1]);
      else if (a[1] === 'sleep') {
        var nm = a[1]; startTimer(nm); save(); render();
        toast(TIMER_LABEL[nm].replace(/^\S+\s/, '') + ' 시작', function () { delete myTimers()[nm]; save(); render(); });
      } else commit([{ type: 'feed_start', method: a[1] === 'formula' ? 'formula' : 'breast', side: a[1] === 'formula' ? undefined : a[1], time: new Date().toISOString() }]);
    }
  };
  $('timers').onclick = function (e) {
    var s = e.target.dataset.stop, c = e.target.dataset.cancel;
    if (s) finishTimer(s);
    if (c) { delete myTimers()[c]; save(); render(); toast('타이머를 취소했어요'); }
  };
  // 기록 목록: 왼쪽으로 밀면 수정·삭제 버튼, 누르면 수정 화면
  var ACT_W = 148, openSw = null, drag = null;
  function swClose(sw, anim) { if (!sw) return; var it = sw.querySelector('.item'); it.style.transition = anim === false ? 'none' : ''; it.style.transform = ''; sw.classList.remove('open'); if (openSw === sw) openSw = null; }
  function swOpen(sw) { if (openSw && openSw !== sw) swClose(openSw); var it = sw.querySelector('.item'); it.style.transition = ''; it.style.transform = 'translateX(' + -ACT_W + 'px)'; sw.classList.add('open'); openSw = sw; }
  function delRecord(id) {
    var gone = data.records.filter(function (r) { return r.id === id; })[0]; if (!gone) return;
    data.records = data.records.filter(function (r) { return r.id !== id; }); openSw = null; save(); render();
    toast('삭제했어요', function () { data.records.push(gone); save(); render(); });
  }
  $('timeline').addEventListener('pointerdown', function (e) {
    var sw = e.target.closest('.swipe'); if (!sw || e.target.closest('.acts') || e.pointerType === 'mouse' && e.button) return;
    drag = { sw: sw, x: e.clientX, y: e.clientY, base: sw.classList.contains('open') ? -ACT_W : 0, dx: 0, on: false, id: e.pointerId };
  });
  $('timeline').addEventListener('pointermove', function (e) {
    if (!drag || e.pointerId !== drag.id) return;
    var dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.on) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { drag = null; return; }   // 세로 스크롤
      if (Math.abs(dx) < 8) return;
      drag.on = true; if (openSw && openSw !== drag.sw) swClose(openSw);
      try { drag.sw.setPointerCapture(e.pointerId); } catch (x) {}
    }
    drag.dx = dx; var v = Math.min(0, Math.max(-ACT_W - 40, drag.base + dx)), it = drag.sw.querySelector('.item');
    it.style.transition = 'none'; it.style.transform = 'translateX(' + v + 'px)';
  });
  function endDrag(e) {
    if (!drag || e.pointerId !== drag.id) return; var d = drag; drag = null;
    if (!d.on) return;
    d.sw.dataset.dragged = '1'; setTimeout(function () { delete d.sw.dataset.dragged; }, 50);
    if (d.base + d.dx < -ACT_W / 2.5) swOpen(d.sw); else swClose(d.sw);
  }
  $('timeline').addEventListener('pointerup', endDrag);
  $('timeline').addEventListener('pointercancel', function (e) { if (drag && drag.on) endDrag(e); else drag = null; });
  document.addEventListener('pointerdown', function (e) { if (openSw && !openSw.contains(e.target)) swClose(openSw); }, true);
  $('timeline').onclick = function (e) {
    var dl = e.target.closest('[data-del]'), ed = e.target.closest('[data-edit]');
    if (dl) { delRecord(dl.dataset.del); return; }
    if (ed) { swClose(ed.closest('.swipe'), false); var rr = data.records.filter(function (x) { return x.id === ed.dataset.edit; })[0]; if (rr) openSheet(rr.type, rr); return; }
    var sw = e.target.closest('.swipe'); if (sw && sw.dataset.dragged) return;
    if (sw && sw.classList.contains('open')) { swClose(sw); return; }
    var it = e.target.closest('.item'); if (!it) return;
    var r = data.records.filter(function (x) { return x.id === it.dataset.id; })[0]; if (r) openSheet(r.type, r);
  };
  $('timeline').onkeydown = function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target.classList.contains('item')) { e.preventDefault(); e.target.click(); } };
  function shiftDay(n) { var d = new Date(viewDate); d.setDate(d.getDate() + n); return startOfDay(d); }
  $('dPrev').onclick = function () { viewDate = shiftDay(-1); renderDay(); };
  $('dNext').onclick = function () { if (viewDate < startOfDay(new Date())) { viewDate = shiftDay(1); renderDay(); } };
  $('dLabel').onclick = function () { viewDate = startOfDay(new Date()); renderDay(); };
  var vaxEditing = null;
  $('vaxList').onclick = function (e) {
    var id = e.target.dataset.vax; if (!id) return;
    var b = baby(), done = vaxDone(b), v = VACCINES.list.filter(function (x) { return x.id === id; })[0];
    if (done[id]) {
      var prev = done[id]; delete done[id]; save(); render();
      toast(v.name + ' ' + v.dose + ' 완료 취소', function () { done[id] = prev; save(); render(); });
      return;
    }
    vaxEditing = v; $('vaxDlgTitle').textContent = '💉 ' + v.name + ' ' + v.dose;
    $('vaxDate').value = dayKey(new Date()); $('vaxDate').max = dayKey(new Date()); $('vaxDate').min = b.birth || ''; $('vaxRec').checked = true;
    $('vaxDlg').showModal();
  };
  $('vaxDlg').addEventListener('close', function () {
    if ($('vaxDlg').returnValue !== 'ok' || !vaxEditing) return;
    var v = vaxEditing, b = baby(), done = vaxDone(b), dt = $('vaxDate').value || dayKey(new Date()), r = null;
    done[v.id] = dt;
    if ($('vaxRec').checked) { var t = new Date(dt + 'T12:00'); if (t > new Date()) t = new Date(); r = addRecord({ type: 'hospital', note: '예방접종 · ' + v.name + ' ' + v.dose, time: t.toISOString() }); }
    save(); render();
    toast(v.name + ' ' + v.dose + ' 완료', function () { delete done[v.id]; if (r) data.records = data.records.filter(function (x) { return x.id !== r.id; }); save(); render(); });
  });
  $('vaxSum').onclick = function (e) {
    if (e.target.id !== 'vaxBulk') return;
    var b = baby(), done = vaxDone(b), late = VACCINES.schedule(b.birth, done).filter(function (v) { return v.status === 'late'; });
    ask('접종 시기가 지난 ' + late.length + '개를 모두 완료로 표시할까요? (날짜는 권장 시작일로 기록돼요)', '모두 완료').then(function (yes) {
      if (!yes) return;
      late.forEach(function (v) { done[v.id] = dayKey(v.start); }); save(); render();
      toast(late.length + '개 완료로 표시', function () { late.forEach(function (v) { delete done[v.id]; }); save(); render(); });
    });
  };
  $('main').addEventListener('click', function (e) { if (e.target.id === 'newsReload') loadNews(true); });
  $('addGrowth').onclick = function () { openSheet('growth'); };
  $('addRem').onclick = function () { openSheet('reminder', null, { time: new Date(Date.now() + 3600000).toISOString() }); };
  $('reminders').onclick = function (e) { var id = e.target.dataset.rem; if (id) { data.reminders = data.reminders.filter(function (r) { return r.id !== id; }); save(); renderReminders(); toast('알림을 삭제했어요'); } };
  $('alerts').onclick = function (e) { var i = e.target.dataset.ack; if (i !== undefined) { alerts.splice(+i, 1); renderAlerts(); } };
  $('permBtn').onclick = function () {
    if (!window.Notification) { toast('이 브라우저는 알림을 지원하지 않아요. 앱 안 배너로 알려 드릴게요.'); return; }
    Notification.requestPermission().then(function (p) { updatePerm(); toast(p === 'granted' ? '알림이 허용됐어요' : '알림이 차단됐어요. 앱 안 배너로만 알려 드릴게요.'); }).catch(function () { toast('알림 권한을 요청할 수 없어요'); });
  };
  $('trOn').onchange = function () { if ($('trOn').checked && window.Notification && Notification.permission === 'default') $('permBtn').click(); };
  $('frOn').onchange = function () { if ($('frOn').checked && window.Notification && Notification.permission === 'default') $('permBtn').click(); };
  function updatePerm() {
    if (IOS && !STANDALONE) { $('permBtn').textContent = '홈 화면에 추가한 앱에서 허용할 수 있어요'; $('permBtn').disabled = true; return; }
    var p = window.Notification ? Notification.permission : 'unsupported'; $('permBtn').textContent = p === 'granted' ? '알림 허용됨 ✓' : p === 'denied' ? '알림 차단됨 (브라우저 설정에서 변경)' : p === 'unsupported' ? '시스템 알림 미지원' : '알림 권한 허용'; $('permBtn').disabled = p !== 'default'; }
  $('since').onclick = function (e) { var g = e.target.closest('[data-goto]'); if (g) document.querySelector('#tabs [data-tab="' + g.dataset.goto + '"]').click(); };
  $('tabs').onclick = function (e) {
    var b = e.target.closest('button[data-tab]'); if (!b) return; tab = b.dataset.tab;
    ['home', 'stats', 'growth', 'vax', 'info'].forEach(function (t) { $('tab-' + t).hidden = t !== tab; });
    Array.prototype.forEach.call($('tabs').children, function (x) { x.classList.toggle('on', x === b); });
    render(); window.scrollTo(0, 0);
  };

  // ---------- 아기 선택/설정 ----------
  function renderBabyList() {
    $('babyList').innerHTML = data.babies.map(function (b) {
      return '<div class="baby-opt"><button type="button" data-baby="' + b.id + '" class="' + (b.id === data.current ? 'on' : 'ghost') + '">' + esc(b.name) + ' <small>' + esc(ageText(b)) + '</small></button></div>';
    }).join('');
  }
  $('babyBtn').onclick = function () { renderBabyList(); $('babies').showModal(); };
  $('babyList').onclick = function (e) { var id = e.target.closest('button') && e.target.closest('button').dataset.baby; if (id) { data.current = id; save(); render(); $('babies').close(); } };
  $('addBaby').onclick = function () {
    var n = $('newName').value.trim(); if (!n) { toast('이름을 입력해 주세요'); return; }
    var b = { id: uid(), name: n, birth: $('newBirth').value, sex: $('newSex').value }; data.babies.push(b); data.current = b.id; $('newName').value = ''; $('newBirth').value = ''; $('newSex').value = '';
    save(); render(); $('babies').close(); toast(n + ' 추가됨');
  };
  $('menuBtn').onclick = function () { var b = baby(); $('siriUrl').value = inbox().url || ''; $('siriKey').value = inbox().key || ''; $('scName').value = inbox().scName || ''; updateInboxStatus(); $('nameInput').value = b.name; $('birthInput').value = b.birth || ''; $('sexInput').value = b.sex || '';
    $('frOn').checked = data.feedRemind.on; $('trOn').checked = data.timerRemind.on; $('trMin').value = data.timerRemind.minutes; $('frMode').value = data.feedRemind.mode; $('frHours').value = data.feedRemind.hours; updatePerm(); updateBackupHint(); $('autoSave').checked = !!data.autoSave; $('delBabyBtn').hidden = data.babies.length < 2; $('settings').showModal(); };
  function readInboxFields() {
    var c = inbox(), u = $('siriUrl').value.replace(/\s+/g, ''), k = $('siriKey').value.trim();
    c.scName = $('scName').value.trim();
    if (u !== c.url || k !== c.key) { c.url = u; c.key = k; c.cursor = 0; c.err = ''; c.last = ''; newsCache = null; try { localStorage.removeItem('baby-tracker:news'); } catch (e) {} }
  }
  $('siriTest').onclick = function () {
    readInboxFields(); save();
    var up = urlProblem(inbox().url); if (up) { inbox().err = up; save(); updateInboxStatus(); toast(up); return; }
    if (!inboxReady()) { toast('웹 앱 주소(https://script.google.com/…)와 비밀 키를 넣어 주세요'); updateInboxStatus(); return; }
    $('siriStatus').textContent = '확인 중…';
    inboxGet({ action: 'ping' }).then(function (r) { if (!r.ok) throw new Error(r.error); inbox().err = ''; inbox().last = new Date().toISOString(); save(); toast('Siri 수신함 연결 성공 ✓'); pullInbox(false); })
      .catch(function (e) { inbox().err = inboxErr(e); save(); toast('Siri 수신함 연결 실패'); })
      .then(updateInboxStatus);
  };
  // ----- 단축어 만들기 도우미 -----
  function copyText(t, label) {
    function fallback() { var ta = document.createElement('textarea'); ta.value = t; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.opacity = '0'; document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, t.length); var ok = false; try { ok = document.execCommand('copy'); } catch (e) {} ta.remove(); return ok; }
    var done = function () { toast((label || '') + ' 복사했어요. 단축어에서 붙여넣기 하세요'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, function () { if (fallback()) done(); else toast('복사하지 못했어요. 길게 눌러 직접 복사해 주세요'); });
    else if (fallback()) done(); else toast('복사하지 못했어요. 길게 눌러 직접 복사해 주세요');
  }
  function renderShortcutHelp() {
    readInboxFields(); var c = inbox(), url = c.url || '', key = c.key || '';
    function cp(v, label, ph) { return v ? '<span class="cpv">' + esc(v) + '</span><button type="button" class="small cp" data-copy="' + esc(v) + '" data-label="' + esc(label) + '">복사</button>' : '<span class="cpv miss">' + ph + '</span>'; }
    var steps = [
      ['단축어 만들기', '<b>단축어</b> 앱 → <b>단축어</b> 탭 → 오른쪽 위 <b>＋</b><br>맨 위 <b>“새로운 단축어”</b>를 누르고 <b>이름 변경</b> → <code>아기 기록</code><br><small>이 이름이 그대로 Siri를 부르는 말이 돼요.</small>'],
      ['① 입력 요청', '아래 <b>동작 검색</b>에 <code>입력 요청</code> → 눌러서 추가<br>파란 글씨 <b>프롬프트</b>를 누르고 입력: ' + cp('무엇을 기록할까요?', '질문 문장') + '<br><small>“텍스트”는 그대로 두세요. Siri로 실행하면 Siri가 이 질문을 소리 내어 묻고 대답을 받아 적어요.</small>' +
        '<br><small>💡 앱 버튼·액션 버튼으로 실행할 때도 키보드 없이 바로 말로 받으려면 <code>입력 요청</code> 대신 <code>텍스트 받아쓰기</code>(언어: 한국어)를 쓰세요. 그때 ②의 <code>text</code> 값은 <b>받아쓴 텍스트</b>예요.</small>'],
      ['② URL 콘텐츠 가져오기', '<b>동작 검색</b>에 <code>URL 콘텐츠 가져오기</code> → 추가<br>파란 글씨 <b>URL</b>을 누르고 웹 앱 주소 붙여넣기:<br>' + cp(url, '웹 앱 주소', '⚠ 먼저 설정에 웹 앱 주소를 넣어 주세요') +
        '<br>동작 카드 오른쪽의 <b>⌄ / ›</b>(더 보기)를 눌러 펼친 뒤:<ul class="tips"><li><b>방법</b>: GET → <b>POST</b></li><li><b>요청 본문</b>: <b>JSON</b> (기본값)</li>' +
        '<li><b>＋ 새로운 필드 추가</b> → <b>텍스트</b>를 3번 해서 아래처럼 채워요<table class="kv"><tr><th>키</th><th>값</th></tr>' +
        '<tr><td><code>key</code></td><td>' + cp(key, '비밀 키', '⚠ 비밀 키를 먼저 넣어 주세요') + '</td></tr>' +
        '<tr><td><code>text</code></td><td>값 칸을 누르면 키보드 위에 뜨는 <b>제공된 입력</b>(①의 결과)을 선택</td></tr>' +
        '<tr><td><code>who</code></td><td><code>아빠</code> 또는 <code>엄마</code></td></tr></table></li></ul>'],
      ['③ 텍스트 말하기', '<b>동작 검색</b>에 <code>텍스트 말하기</code> → 추가<br>자동으로 <b>“URL의 콘텐츠 말하기”</b>로 이어져요. 아니라면 파란 칸을 누르고 <b>URL의 콘텐츠</b>를 고르세요.'],
      ['시험 실행 (잠금 해제 상태에서)', '오른쪽 아래 <b>▶</b>를 눌러 실행 → “분유 120 먹었어” 입력 → <b>“분유 120ml, 기록했어요.”</b>라고 읽어주면 성공!<br>처음 실행 때 <b>“script.google.com에 연결 허용?”</b>이 나오면 <b>항상 허용</b>. (잠금 화면에서 막히지 않게 미리 허용)'],
      ['“네트워크 연결이 유실되었습니다”가 나오면', '먼저 ▶로 한 번 더 실행해 보세요(서버가 잠들어 있으면 첫 번째가 실패하기도 해요). 계속 나오면 <b>GET 방식</b>으로 바꾸세요. (서버 v1.3.1 이상, 새 버전으로 재배포 필요)' +
        '<ol class="tips"><li>①과 ② 사이에 <code>URL 인코딩</code> 동작 추가 → 입력은 <b>제공된 입력</b></li>' +
        '<li>②의 <b>방법</b>을 <b>GET</b>으로 되돌리고, 요청 본문 필드는 모두 지우기</li>' +
        '<li>②의 URL 칸을 지우고 아래 주소를 붙여넣은 뒤, 맨 끝 <code>text=</code> 바로 뒤에 <b>URL 인코딩된 텍스트</b> 변수를 넣기:<br>' + cp(url && key ? url + '?key=' + encodeURIComponent(key) + '&who=%EC%95%84%EB%B9%A0&text=' : '', 'GET 주소', '⚠ 웹 앱 주소와 비밀 키를 먼저 넣어 주세요') + '<br><small>엄마 폰은 <code>who=</code> 뒤를 <code>엄마</code>로 바꿔도 돼요.</small></li></ol>' +
        (url && key ? '서버 확인: <a href="' + esc(url + '?key=' + encodeURIComponent(key) + '&text=' + encodeURIComponent('메모 연결 시험')) + '" target="_blank" rel="noopener">사파리에서 시험 기록 보내기</a> → “메모…기록했어요”가 보이면 서버는 정상이에요.' : '')],
      ['Siri 설정', '<b>설정 → Siri</b>(또는 Apple Intelligence 및 Siri) → <b>“시리야” 듣기</b> 켜기, <b>잠겨 있을 때 Siri 허용</b> 켜기<br>이제 <b>“시리야, 아기 기록”</b>!'],
      ['한 번 눌러 말하기 (선택)', '<b>앱 안</b>: 마이크 아래 <b>🎙 Siri 단축어로 말하기</b> → 말하고 왼쪽 위 <b>◀</b>로 돌아오면 기록이 들어와요. (단축어 이름이 다르면 설정의 <b>단축어 이름</b>에 적기)<br><b>액션 버튼</b>(아이폰 15 Pro 왼쪽 위 버튼): <b>설정 → 액션 버튼 → 단축어 → 아기 기록</b> → 잠금 상태에서도 꾹 누르고 바로 말하기'],
      ['아내 폰에 보내기', '단축어 앱에서 <b>아기 기록</b>을 길게 누르기 → <b>공유</b> → <b>iCloud 링크 복사</b> → 카카오톡으로 보내기<br>아내 폰에서 링크 열기 → <b>단축어 추가</b> → 편집에서 <code>who</code>만 <code>엄마</code>로.<br><small>링크에 비밀 키가 들어 있으니 둘이서만 주고받으세요.</small>']
    ];
    $('scSteps').innerHTML = steps.map(function (st, i) { return '<div class="scstep"><div class="n">' + (i + 1) + '</div><div><b class="t">' + st[0] + '</b><div>' + st[1] + '</div></div></div>'; }).join('');
  }
  $('scHelpBtn').onclick = function () { renderShortcutHelp(); $('scHelp').showModal(); };
  $('scSteps').onclick = function (e) { var b = e.target.closest('[data-copy]'); if (b) copyText(b.dataset.copy, b.dataset.label); };

  var skipSettingsSave = false;
  $('settings').addEventListener('close', function () { if (skipSettingsSave) { skipSettingsSave = false; return; } var b = baby(); b.name = $('nameInput').value.trim() || b.name; b.birth = $('birthInput').value; b.sex = $('sexInput').value;
    readInboxFields();
    var h = parseFloat($('frHours').value); data.feedRemind = { on: $('frOn').checked, mode: $('frMode').value, hours: h >= 0.5 && h <= 12 ? h : 3 }; var tm = parseInt($('trMin').value, 10); data.timerRemind = { on: $('trOn').checked, minutes: tm >= 10 && tm <= 180 ? tm : 40 };
    data.autoSave = $('autoSave').checked; save(); render(); updateInboxStatus(); });
  $('delBabyBtn').onclick = function () {
    var b = baby(); if (data.babies.length < 2) return;
    ask(b.name + '의 모든 기록을 삭제할까요? 되돌릴 수 없어요.', '삭제').then(function (yes) {
      if (!yes) return;
      data.records = data.records.filter(function (r) { return r.babyId !== b.id; });
      data.reminders = data.reminders.filter(function (r) { return r.babyId !== b.id; });
      delete data.timers[b.id]; if (data.vaccines) delete data.vaccines[b.id];
      data.babies = data.babies.filter(function (x) { return x.id !== b.id; }); data.current = data.babies[0].id;
      save(); render(); skipSettingsSave = true; $('settings').close(); toast(b.name + ' 삭제됨');
    });
  };
  function updateBackupHint() {
    var lb = data.lastBackup, d = lb ? Math.floor((Date.now() - new Date(lb)) / 864e5) : null;
    $('backupHint').textContent = lb ? '마지막 백업: ' + (d === 0 ? '오늘' : d + '일 전') : '아직 백업하지 않았어요';
    $('backupHint').classList.toggle('warn', !lb || d >= 14);
  }
  function download(name, text, type) { var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: type })); a.download = name; document.body.appendChild(a); a.click(); a.remove(); }
  // 아이폰: 공유 시트(AirDrop·카카오톡·파일에 저장)로 보내기, 안 되면 다운로드
  function shareFile(name, text, type) {
    try {
      var f = new File([text], name, { type: type });
      if (navigator.canShare && navigator.canShare({ files: [f] })) {
        return navigator.share({ files: [f], title: name }).catch(function (e) { if (e && e.name !== 'AbortError') download(name, text, type); });
      }
    } catch (e) {}
    download(name, text, type);
  }
  $('exportBtn').onclick = function () {
    var rows = [['시간', '종류', '내용', '원문']].concat(myRecs().sort(function (a, b) { return new Date(b.time) - new Date(a.time); }).map(function (r) { return [r.time, TYPE_NAME[r.type] || r.type, BabyParser.describe(r), r.raw || '']; }));
    shareFile('baby-records-' + dayKey(new Date()) + '.csv', '﻿' + rows.map(function (r) { return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(','); }).join('\n'), 'text/csv');
  };
  $('backupBtn').onclick = function () { data.lastBackup = new Date().toISOString(); save(); updateBackupHint(); shareFile('baby-backup-' + dayKey(new Date()) + '.json', JSON.stringify(data), 'application/json'); };
  var importing = null;
  // 다른 폰의 백업을 합치기: 같은 아기(같은 ID 또는 같은 이름)로 묶고, 이미 있는 기록은 건너뜀
  function mergeData(d) {
    var map = {}, addedRecs = 0, addedBabies = 0;
    d.babies.forEach(function (ib) {
      var hit = data.babies.filter(function (b) { return b.id === ib.id; })[0] ||
        data.babies.filter(function (b) { return b.name.trim() === String(ib.name || '').trim(); })[0];
      if (!hit) { hit = { id: data.babies.some(function (b) { return b.id === ib.id; }) ? uid() : ib.id, name: ib.name || '아기', birth: ib.birth || '', sex: ib.sex || '' }; data.babies.push(hit); addedBabies++; }
      else { if (!hit.birth && ib.birth) hit.birth = ib.birth; if (!hit.sex && ib.sex) hit.sex = ib.sex; }
      map[ib.id] = hit.id;
    });
    var ids = {}, sig = {};
    data.records.forEach(function (r) { ids[r.id] = 1; sig[r.babyId + '|' + r.type + '|' + r.time] = 1; });
    d.records.forEach(function (r) {
      var bid = map[r.babyId]; if (!bid) return;
      var k = bid + '|' + r.type + '|' + r.time; if (ids[r.id] || sig[k]) return;
      var c = JSON.parse(JSON.stringify(r)); c.babyId = bid; if (!c.id) c.id = uid();
      data.records.push(c); ids[c.id] = 1; sig[k] = 1; addedRecs++;
    });
    Object.keys(d.vaccines || {}).forEach(function (ob) {
      var bid = map[ob]; if (!bid) return; data.vaccines = data.vaccines || {}; var mine = data.vaccines[bid] || (data.vaccines[bid] = {});
      Object.keys(d.vaccines[ob]).forEach(function (v) { if (!mine[v]) mine[v] = d.vaccines[ob][v]; });
    });
    if (d.inbox && d.inbox.url && !inboxReady()) { inbox().url = d.inbox.url; inbox().key = d.inbox.key; inbox().cursor = 0; }   // 배우자 폰의 Siri 수신함 설정도 가져옴
    return { recs: addedRecs, babies: addedBabies };
  }
  $('importDlg').addEventListener('close', function () {
    var d = importing, how = $('importDlg').returnValue; importing = null; if (!d || (how !== 'merge' && how !== 'replace')) return;
    if (how === 'merge') { var res = mergeData(d); save(); render(); skipSettingsSave = true; $('settings').close(); toast('합쳤어요: 새 기록 ' + res.recs + '건' + (res.babies ? ', 새 아기 ' + res.babies + '명' : '')); }
    else { if (!d.babies.some(function (b) { return b.id === d.current; })) d.current = d.babies[0].id; data = withDefaults(d); save(); render(); skipSettingsSave = true; $('settings').close(); toast('백업으로 바꿨어요'); }
  });
  $('restoreFile').onchange = function (e) {
    var f = e.target.files[0]; if (!f) return;
    var fr = new FileReader();
    fr.onload = function () {
      try {
        var d = JSON.parse(fr.result);
        if (!Array.isArray(d.babies) || !d.babies.length || !Array.isArray(d.records)) throw 0;
        d.records = d.records.filter(function (r) { return r && r.type && !isNaN(new Date(r.time)); });
        importing = d;
        $('importMsg').textContent = '백업 파일: 아기 ' + d.babies.map(function (b) { return b.name; }).join(', ') + ' · 기록 ' + d.records.length + '건';
        $('importDlg').showModal();
      } catch (x) { toast('올바른 백업 파일이 아니에요'); }
    };
    fr.readAsText(f); e.target.value = '';
  };

  // 아이폰 Safari: 홈 화면에 추가 안내 (알림·데이터 보관을 위해 필요)
  if (IOS && !STANDALONE && localStorage.getItem('baby-tracker:installTip') !== 'off') $('installTip').hidden = false;
  $('installTip').onclick = function (e) { if (e.target.id === 'installClose') { $('installTip').hidden = true; try { localStorage.setItem('baby-tracker:installTip', 'off'); } catch (x) {} } };

  render();
  setInterval(function () {   // 타이머·경과시간 갱신
    var t = myTimers();
    Object.keys(t).forEach(function (n) { var el = document.querySelector('[data-timer="' + n + '"]'); if (el) el.textContent = clock(Date.now() - new Date(t[n])); });
  }, 1000);
  var lastToday = dayKey(new Date());
  setInterval(function () {
    var td = dayKey(new Date());
    if (td !== lastToday) { if (dayKey(viewDate) === lastToday) viewDate = startOfDay(new Date()); lastToday = td; render(); }   // 자정이 지나면 '오늘'로 이동
    else if (tab === 'home') { renderSince(); renderReminders(); }
  }, 30000);
  setInterval(checkAlarms, 15000); checkAlarms();
  pullInbox(false); setInterval(function () { if (!document.hidden) pullInbox(false); }, 60000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) { checkAlarms(); render(); pullInbox(false); } });
  try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); } catch (e) {}   // 브라우저가 기록을 임의로 지우지 않도록 요청
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(function (reg) {
      function busy() { return listening || !!document.querySelector('dialog[open]') || !!$('textInput').value || !$('confirm').hidden; }
      function offer(w) {   // 새 버전이 준비되면: 쓰는 중이 아니면 바로 적용, 아니면 알려주고 탭하면 적용
        if (!w || !navigator.serviceWorker.controller) return;
        if (!busy()) { w.postMessage('skipWaiting'); return; }
        toast('새 버전이 있어요', function () { w.postMessage('skipWaiting'); }, '업데이트');
      }
      function check() { try { reg.update(); } catch (e) {} }
      // 홈 화면 앱은 다시 열 때 페이지를 새로 받지 않으므로, 앞으로 나올 때마다 새 버전 확인
      document.addEventListener('visibilitychange', function () { if (!document.hidden) check(); });
      setInterval(check, 30 * 60 * 1000);
      $('updBtn').onclick = function () {
        $('updBtn').disabled = true;
        reg.update().then(function () { setTimeout(function () { $('updBtn').disabled = false; if (reg.waiting) reg.waiting.postMessage('skipWaiting'); else if (!reg.installing) toast('최신 버전이에요 (' + $('appVer').textContent + ')'); }, 1500); })
          .catch(function () { $('updBtn').disabled = false; toast('확인하지 못했어요. 인터넷 연결을 확인해 주세요.'); });
      };
      offer(reg.waiting);
      reg.addEventListener('updatefound', function () { var w = reg.installing; w.addEventListener('statechange', function () { if (w.state === 'installed') offer(w); }); });
    }).catch(function () {});
    var reloaded = false, hadController = !!navigator.serviceWorker.controller;   // 첫 설치 때는 새로고침하지 않음
    navigator.serviceWorker.addEventListener('controllerchange', function () { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
  }
  // 홈 화면 바로가기(음성으로 기록)로 열었을 때 마이크 버튼 강조
  if (/[?&]voice=1/.test(location.search)) { $('micBtn').scrollIntoView({ block: 'center' }); $('micBtn').focus(); $('micBtn').classList.add('hint-pulse'); }
})();
