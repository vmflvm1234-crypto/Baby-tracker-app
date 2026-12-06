(function () {
  'use strict';
  var KEY = 'baby-tracker:v2', OLD = 'baby-tracker:v1', OLDS = 'baby-tracker:settings';
  var $ = function (id) { return document.getElementById(id); };
  var ICON = { feed: '🍼', pump: '🥛', solid: '🥣', sleep: '😴', diaper: '🧷', bath: '🛁', play: '🧸', hospital: '🏥', memo: '📝', temp: '🌡️', growth: '📏', medicine: '💊' };
  var TYPE_NAME = { feed: '수유', pump: '유축', solid: '이유식', sleep: '수면', diaper: '기저귀', bath: '목욕', play: '놀이', hospital: '병원', memo: '메모', temp: '체온', growth: '성장', medicine: '투약' };

  // ---------- 저장소 ----------
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }
  function jget(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }
  function loadData() {
    var d = jget(KEY);
    if (d && d.babies && d.babies.length) { d.timers = d.timers || {}; d.records = d.records || []; return d; }
    var oldRecs = jget(OLD) || [], oldSet = jget(OLDS) || {}, id = uid();   // v1 → v2 이전
    oldRecs = oldRecs.filter(function (r) { return r.type !== 'sleep_start' && r.type !== 'sleep_end'; });
    oldRecs.forEach(function (r) { r.babyId = id; });
    return { babies: [{ id: id, name: oldSet.name || '아기', birth: '' }], current: id, records: oldRecs, timers: {}, autoSave: !!oldSet.autoSave };
  }
  var data = loadData();
  function save() { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { toast('저장 공간이 부족해요'); } }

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
  function toast(msg) { var t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(function () { t.classList.remove('show'); }, 2400); }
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
  function stopTimer(name, endIso) {
    var t = myTimers(), start = t[name]; if (!start) return null;
    delete t[name];
    var end = endIso ? new Date(endIso) : new Date(), min = Math.max(1, Math.round((end - new Date(start)) / 60000));
    if (name === 'sleep') return addRecord({ type: 'sleep', time: start, minutes: min });
    return addRecord({ type: 'feed', method: 'breast', side: name, time: start, minutes: min });
  }
  function commit(recs) {
    var msgs = [];
    recs.forEach(function (r) {
      if (r.type === 'sleep_start') { startTimer('sleep', r.time); msgs.push('수면 타이머 시작'); }
      else if (r.type === 'sleep_end') {
        if (stopTimer('sleep', r.time)) msgs.push('수면 기록 저장'); else msgs.push('진행 중인 수면이 없어요');
      } else { addRecord(r); msgs.push(BabyParser.describe(r)); }
    });
    save(); render(); toast(msgs.join(' · '));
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
      '<div><b>' + sleepTxt + '</b><span>' + (t.sleep ? '' : '깬 지') + '</span></div>';
  }

  var TIMER_LABEL = { sleep: '😴 수면', left: '🤱 모유 왼쪽', right: '🤱 모유 오른쪽' };
  function renderTimers() {
    var t = myTimers(), names = Object.keys(t);
    $('timers').hidden = !names.length;
    $('timers').innerHTML = names.map(function (n) {
      return '<div class="timer"><div class="t"><small>' + TIMER_LABEL[n] + ' · ' + fmtTime(t[n]) + ' 시작</small><b data-timer="' + n + '">' + clock(Date.now() - new Date(t[n])) + '</b></div>' +
        '<button data-stop="' + n + '">중지·저장</button><button class="ghost" data-cancel="' + n + '">취소</button></div>';
    }).join('');
    ['sleep', 'left', 'right'].forEach(function (n) { var b = document.querySelector('#grid [data-act="timer:' + n + '"]'); if (b) b.classList.toggle('run', !!t[n]); });
  }

  var GRID = [
    ['🍼', '분유', 'sheet:feed:formula'], ['🤱', '모유 왼', 'timer:left'], ['🤱', '모유 오른', 'timer:right'], ['🥣', '이유식', 'sheet:solid'],
    ['😴', '수면', 'timer:sleep'], ['💧', '소변', 'quick:pee'], ['💩', '대변', 'quick:poop'], ['🧷', '소변+대변', 'quick:both'],
    ['🛁', '목욕', 'sheet:bath'], ['🧸', '놀이', 'sheet:play'], ['💊', '투약', 'sheet:medicine'], ['🌡️', '체온', 'sheet:temp'],
    ['🥛', '유축', 'sheet:pump'], ['🏥', '병원', 'sheet:hospital'], ['📏', '성장', 'sheet:growth'], ['📝', '메모', 'sheet:memo']
  ];
  function renderGrid() {
    $('grid').innerHTML = GRID.map(function (g) { return '<button data-act="' + g[2] + '"><span>' + g[0] + '</span>' + g[1] + '</button>'; }).join('');
    renderTimers();
  }

  function dayRecs(date) {
    var a = startOfDay(date).getTime(), b = a + 864e5;
    return myRecs().filter(function (r) { var t = new Date(r.time).getTime(); return t >= a && t < b; });
  }
  function totals(list) {
    var o = { feeds: 0, ml: 0, sleep: 0, pee: 0, poop: 0 };
    list.forEach(function (r) {
      if (r.type === 'feed') { o.feeds++; o.ml += r.amount || 0; }
      if (r.type === 'sleep') o.sleep += r.minutes || 0;
      if (r.type === 'diaper') { if (r.kind !== 'poop') o.pee++; if (r.kind === 'poop' || r.kind === 'both') o.poop++; }
    });
    return o;
  }
  function renderDay() {
    $('dLabel').textContent = dayLabel(viewDate);
    $('dNext').disabled = startOfDay(viewDate) >= startOfDay(new Date());
    var list = dayRecs(viewDate).sort(function (a, b) { return new Date(b.time) - new Date(a.time); }), o = totals(list);
    $('summary').innerHTML = '<div class="sumgrid">' +
      '<div><b>' + o.feeds + '회</b><span>수유' + (o.ml ? ' · ' + o.ml + 'ml' : '') + '</span></div>' +
      '<div><b>' + (o.sleep ? (o.sleep / 60).toFixed(1) + 'h' : '-') + '</b><span>수면</span></div>' +
      '<div><b>' + o.pee + '</b><span>소변</span></div><div><b>' + o.poop + '</b><span>대변</span></div></div>';
    $('timeline').innerHTML = list.length ? list.map(function (r) {
      var endTxt = r.type === 'sleep' ? ' ~ ' + fmtTime(new Date(endTime(r))) : '';
      return '<div class="item" data-id="' + r.id + '"><span class="ic">' + (ICON[r.type] || '📝') + '</span><div class="tx">' + esc(BabyParser.describe(r)) +
        '<small>' + fmtTime(r.time) + endTxt + '</small></div><span class="chev">›</span></div>';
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
    var days = [], labels = [], feed = [], sleep = [], dia = [], today = startOfDay(new Date());
    for (var i = 6; i >= 0; i--) {
      var d = new Date(today.getTime() - i * 864e5), o = totals(dayRecs(d));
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
  function renderGrowth() {
    var g = myRecs().filter(function (r) { return r.type === 'growth'; });
    function pts(k) { return g.filter(function (r) { return r[k]; }).map(function (r) { return { t: new Date(r.time).getTime(), v: r[k] }; }).sort(function (a, b) { return a.t - b.t; }); }
    $('chW').innerHTML = lineChart(pts('weightKg'), '몸무게'); $('chH').innerHTML = lineChart(pts('heightCm'), '키'); $('chHead').innerHTML = lineChart(pts('headCm'), '머리둘레');
  }
  function render() {
    renderHeader(); renderSince(); renderGrid();
    if (tab === 'home') renderDay(); if (tab === 'stats') renderStats(); if (tab === 'growth') renderGrowth();
  }

  // ---------- 기록 입력/수정 시트 ----------
  var FIELDS = {
    feed: [['method', '종류', 'sel', [['formula', '분유'], ['breast', '모유'], ['pumped', '유축 수유']]], ['amount', '양 (ml)', 'num'], ['minutes', '시간 (분)', 'num'], ['side', '모유 방향', 'sel', [['', '-'], ['left', '왼쪽'], ['right', '오른쪽'], ['both', '양쪽']]]],
    pump: [['amount', '양 (ml)', 'num'], ['minutes', '시간 (분)', 'num'], ['side', '방향', 'sel', [['', '-'], ['left', '왼쪽'], ['right', '오른쪽'], ['both', '양쪽']]]],
    solid: [['note', '메뉴', 'text'], ['amount', '양 (g)', 'num']],
    sleep: [['minutes', '잔 시간 (분)', 'num', null, true]],
    diaper: [['kind', '종류', 'sel', [['pee', '소변'], ['poop', '대변'], ['both', '소변+대변']]], ['note', '상태 (묽음/단단함 등)', 'text']],
    bath: [['minutes', '시간 (분)', 'num']], play: [['note', '활동 (터미타임 등)', 'text'], ['minutes', '시간 (분)', 'num']],
    medicine: [['note', '약 이름', 'text', null, true]], hospital: [['note', '내용 (예방접종/검진 등)', 'text', null, true]],
    temp: [['value', '체온 (℃)', 'num', null, true]], growth: [['weightKg', '몸무게 (kg)', 'num'], ['heightCm', '키 (cm)', 'num'], ['headCm', '머리둘레 (cm)', 'num']],
    memo: [['note', '내용', 'text', null, true]]
  };
  var editing = null;
  function openSheet(type, rec, preset) {
    var r = rec || Object.assign({ type: type, time: new Date().toISOString() }, preset || {});
    editing = { rec: rec, type: r.type, preset: r };
    $('sheetTitle').textContent = (ICON[r.type] || '') + ' ' + TYPE_NAME[r.type] + (rec ? ' 수정' : ' 기록');
    var h = '<label>' + (r.type === 'sleep' ? '시작 시각' : '시각') + '<input type="datetime-local" name="_time" value="' + toLocalInput(new Date(r.time)) + '" required></label>';
    FIELDS[r.type].forEach(function (f) {
      var v = r[f[0]] === undefined ? '' : r[f[0]];
      if (f[2] === 'sel') h += '<label>' + f[1] + '<select name="' + f[0] + '">' + f[3].map(function (o) { return '<option value="' + o[0] + '"' + (String(v) === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') + '</select></label>';
      else h += '<label>' + f[1] + (f[4] ? ' *' : '') + '<input name="' + f[0] + '" ' + (f[2] === 'num' ? 'type="number" inputmode="decimal" step="any" min="0"' : 'type="text"') + ' value="' + esc(v) + '"></label>';
    });
    $('sheetFields').innerHTML = h; $('sheetDel').hidden = !rec; $('sheet').showModal();
  }
  $('sheetForm').onsubmit = function (e) {
    e.preventDefault();
    var fd = new FormData($('sheetForm')), out = { type: editing.type, time: new Date(fd.get('_time')).toISOString(), raw: editing.rec ? editing.rec.raw : undefined };
    var ok = true;
    FIELDS[editing.type].forEach(function (f) {
      var v = (fd.get(f[0]) || '').toString().trim();
      if (!v) { if (f[4]) ok = false; return; }
      out[f[0]] = f[2] === 'num' ? parseFloat(v) : v;
    });
    if (editing.type === 'growth' && !(out.weightKg || out.heightCm || out.headCm)) ok = false;
    if (!ok) { toast('필수 항목(*)을 입력해 주세요'); return; }
    if (editing.rec) { Object.keys(editing.rec).forEach(function (k) { if (['id', 'babyId'].indexOf(k) < 0) delete editing.rec[k]; }); Object.assign(editing.rec, out); save(); render(); toast('수정했어요'); }
    else commit([out]);
    $('sheet').close();
  };
  $('sheetCancel').onclick = function () { $('sheet').close(); };
  $('sheetDel').onclick = function () {
    if (!editing.rec) return;
    data.records = data.records.filter(function (r) { return r.id !== editing.rec.id; }); save(); render(); $('sheet').close(); toast('삭제했어요');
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
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition, rec = null, listening = false;
  function setMic(on) { listening = on; $('micBtn').classList.toggle('on', on); $('micBtn').setAttribute('aria-pressed', on); $('micLabel').textContent = on ? '듣는 중… (눌러서 끝내기)' : '눌러서 말하기'; }
  function startVoice() {
    if (!SR) { toast('이 브라우저는 음성 인식을 지원하지 않아요. 직접 입력해 주세요.'); $('textInput').focus(); return; }
    rec = new SR(); rec.lang = 'ko-KR'; rec.interimResults = true; rec.continuous = false;
    var finalText = '';
    rec.onresult = function (e) {
      var s = ''; for (var i = 0; i < e.results.length; i++) { s += e.results[i][0].transcript; if (e.results[i].isFinal) finalText = s; }
      $('transcript').textContent = s; $('transcript').classList.add('live');
    };
    rec.onerror = function (e) { toast({ 'not-allowed': '마이크 권한을 허용해 주세요.', 'no-speech': '말소리가 들리지 않았어요.', 'network': '음성 인식은 인터넷 연결이 필요해요.' }[e.error] || '음성 인식 오류: ' + e.error); };
    rec.onend = function () { setMic(false); var txt = (finalText || '').trim(); if (txt) handleText(txt); };
    try { rec.start(); setMic(true); $('transcript').textContent = '말씀하세요…'; $('transcript').classList.remove('live'); $('confirm').hidden = true; } catch (e) { setMic(false); }
  }
  $('micBtn').onclick = function () { if (listening && rec) rec.stop(); else startVoice(); };
  $('textForm').onsubmit = function (e) { e.preventDefault(); var v = $('textInput').value.trim(); if (v) { $('textInput').value = ''; $('transcript').textContent = v; handleText(v); } };
  $('confirmYes').onclick = function () { commit(pending); pending = []; $('confirm').hidden = true; $('transcript').classList.remove('live'); $('transcript').textContent = '또 기록할 게 있나요?'; };
  $('confirmNo').onclick = function () { pending = []; $('confirm').hidden = true; };

  // ---------- 이벤트 ----------
  $('grid').onclick = function (e) {
    var b = e.target.closest('button[data-act]'); if (!b) return;
    var a = b.dataset.act.split(':');
    if (a[0] === 'sheet') openSheet(a[1], null, a[2] ? { method: a[2] } : null);
    else if (a[0] === 'quick') commit([{ type: 'diaper', kind: a[1], time: new Date().toISOString() }]);
    else if (a[0] === 'timer') {
      var t = myTimers();
      if (t[a[1]]) { var r = stopTimer(a[1]); save(); render(); toast(BabyParser.describe(r) + ' 저장됨'); }
      else { startTimer(a[1]); save(); render(); toast(TIMER_LABEL[a[1]].replace(/^\S+\s/, '') + ' 시작'); }
    }
  };
  $('timers').onclick = function (e) {
    var s = e.target.dataset.stop, c = e.target.dataset.cancel;
    if (s) { var r = stopTimer(s); save(); render(); toast(BabyParser.describe(r) + ' 저장됨'); }
    if (c) { delete myTimers()[c]; save(); render(); toast('타이머를 취소했어요'); }
  };
  $('timeline').onclick = function (e) {
    var it = e.target.closest('.item'); if (!it) return;
    var r = data.records.filter(function (x) { return x.id === it.dataset.id; })[0]; if (r) openSheet(r.type, r);
  };
  $('dPrev').onclick = function () { viewDate = new Date(viewDate.getTime() - 864e5); renderDay(); };
  $('dNext').onclick = function () { if (startOfDay(viewDate) < startOfDay(new Date())) { viewDate = new Date(viewDate.getTime() + 864e5); renderDay(); } };
  $('addGrowth').onclick = function () { openSheet('growth'); };
  $('tabs').onclick = function (e) {
    var b = e.target.closest('button[data-tab]'); if (!b) return; tab = b.dataset.tab;
    ['home', 'stats', 'growth'].forEach(function (t) { $('tab-' + t).hidden = t !== tab; });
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
    var b = { id: uid(), name: n, birth: $('newBirth').value }; data.babies.push(b); data.current = b.id; $('newName').value = ''; $('newBirth').value = '';
    save(); render(); $('babies').close(); toast(n + ' 추가됨');
  };
  $('menuBtn').onclick = function () { var b = baby(); $('nameInput').value = b.name; $('birthInput').value = b.birth || ''; $('autoSave').checked = !!data.autoSave; $('delBabyBtn').hidden = data.babies.length < 2; $('settings').showModal(); };
  $('settings').addEventListener('close', function () { var b = baby(); b.name = $('nameInput').value.trim() || b.name; b.birth = $('birthInput').value; data.autoSave = $('autoSave').checked; save(); render(); });
  $('delBabyBtn').onclick = function () {
    var b = baby(); if (data.babies.length < 2 || !confirm(b.name + '의 모든 기록을 삭제할까요? 되돌릴 수 없어요.')) return;
    data.records = data.records.filter(function (r) { return r.babyId !== b.id; }); delete data.timers[b.id];
    data.babies = data.babies.filter(function (x) { return x.id !== b.id; }); data.current = data.babies[0].id; save(); render(); $('settings').close();
  };
  function download(name, text, type) { var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type: type })); a.download = name; a.click(); }
  $('exportBtn').onclick = function () {
    var rows = [['시간', '종류', '내용', '원문']].concat(myRecs().sort(function (a, b) { return new Date(b.time) - new Date(a.time); }).map(function (r) { return [r.time, TYPE_NAME[r.type] || r.type, BabyParser.describe(r), r.raw || '']; }));
    download('baby-records.csv', '﻿' + rows.map(function (r) { return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(','); }).join('\n'), 'text/csv');
  };
  $('backupBtn').onclick = function () { download('baby-backup-' + dayKey(new Date()) + '.json', JSON.stringify(data), 'application/json'); };
  $('restoreFile').onchange = function (e) {
    var f = e.target.files[0]; if (!f) return;
    var fr = new FileReader();
    fr.onload = function () {
      try {
        var d = JSON.parse(fr.result);
        if (!Array.isArray(d.babies) || !d.babies.length || !Array.isArray(d.records)) throw 0;
        if (!confirm('현재 기록을 모두 지우고 백업(' + d.records.length + '건)으로 복원할까요?')) return;
        d.timers = d.timers || {}; d.current = d.current || d.babies[0].id; data = d; save(); render(); $('settings').close(); toast('복원했어요');
      } catch (x) { toast('올바른 백업 파일이 아니에요'); }
    };
    fr.readAsText(f); e.target.value = '';
  };

  render();
  setInterval(function () {   // 타이머·경과시간 갱신
    var t = myTimers();
    Object.keys(t).forEach(function (n) { var el = document.querySelector('[data-timer="' + n + '"]'); if (el) el.textContent = clock(Date.now() - new Date(t[n])); });
  }, 1000);
  setInterval(function () { if (tab === 'home') renderSince(); }, 30000);
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});
})();
