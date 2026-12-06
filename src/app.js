(function () {
  'use strict';
  var KEY = 'baby-tracker:v1', SKEY = 'baby-tracker:settings';
  var $ = function (id) { return document.getElementById(id); };
  var ICON = { feed: '🍼', solid: '🥣', sleep: '😴', sleep_start: '🌙', sleep_end: '☀️', diaper: '🧷', temp: '🌡️', growth: '📏', medicine: '💊' };

  var records = load(KEY, []);
  var settings = Object.assign({ name: '아기', autoSave: false }, load(SKEY, {}));
  var pending = [];

  function load(k, def) { try { return JSON.parse(localStorage.getItem(k)) || def; } catch (e) { return def; } }
  function save() { localStorage.setItem(KEY, JSON.stringify(records)); localStorage.setItem(SKEY, JSON.stringify(settings)); }
  function toast(msg) { var t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.h); toast.h = setTimeout(function () { t.classList.remove('show'); }, 2200); }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function fmtTime(iso) { var d = new Date(iso); return (d.getHours() < 12 ? '오전 ' : '오후 ') + ((d.getHours() % 12) || 12) + ':' + String(d.getMinutes()).padStart(2, '0'); }
  function dayKey(d) { return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  function dayLabel(d) {
    var t = new Date(), y = new Date(Date.now() - 864e5);
    if (dayKey(d) === dayKey(t)) return '오늘'; if (dayKey(d) === dayKey(y)) return '어제';
    return (d.getMonth() + 1) + '월 ' + d.getDate() + '일';
  }
  function dur(m) { return Math.floor(m / 60) + '시간 ' + (m % 60) + '분'; }

  // 수면 시작-끝 짝짓기: 깼어요 기록에 직전 잠들었어요와의 간격 표시
  function sleepGap(r) {
    if (r.type !== 'sleep_end') return null;
    var t = new Date(r.time).getTime(), best = null;
    records.forEach(function (x) {
      var xt = new Date(x.time).getTime();
      if (x.type === 'sleep_start' && xt < t && (!best || xt > best)) best = xt;
    });
    return best && t - best < 20 * 3600e3 ? Math.round((t - best) / 60000) : null;
  }

  function sorted() { return records.slice().sort(function (a, b) { return new Date(b.time) - new Date(a.time); }); }

  function renderSummary() {
    var today = dayKey(new Date()), ml = 0, feeds = 0, sleep = 0, pee = 0, poop = 0;
    records.forEach(function (r) {
      if (dayKey(new Date(r.time)) !== today) return;
      if (r.type === 'feed') { feeds++; ml += r.amount || 0; }
      if (r.type === 'sleep') sleep += r.minutes;
      if (r.type === 'sleep_end') sleep += sleepGap(r) || 0;
      if (r.type === 'diaper') r.kind === 'poop' ? poop++ : pee++;
    });
    $('summary').innerHTML =
      '<div><b>' + feeds + '회</b><span>수유' + (ml ? ' · ' + ml + 'ml' : '') + '</span></div>' +
      '<div><b>' + (sleep ? (sleep / 60).toFixed(1) + 'h' : '-') + '</b><span>수면</span></div>' +
      '<div><b>' + pee + '</b><span>소변</span></div>' +
      '<div><b>' + poop + '</b><span>대변</span></div>';
  }

  function renderTimeline() {
    var list = sorted(), html = '', last = '';
    if (!list.length) { $('timeline').innerHTML = '<p class="empty">아직 기록이 없어요.<br>마이크를 눌러 말해보세요 👶</p>'; return; }
    list.forEach(function (r) {
      var d = new Date(r.time), k = dayKey(d);
      if (k !== last) { html += '<div class="day">' + dayLabel(d) + '</div>'; last = k; }
      var gap = sleepGap(r), desc = BabyParser.describe(r) + (gap ? ' (' + dur(gap) + ' 잤어요)' : '');
      html += '<div class="item"><span class="ic">' + (ICON[r.type] || '📝') + '</span><div class="tx">' + esc(desc) +
        '<small>' + fmtTime(r.time) + '</small></div><button class="del" data-id="' + r.id + '" aria-label="삭제">✕</button></div>';
    });
    $('timeline').innerHTML = html;
  }

  function render() { $('babyName').textContent = settings.name; renderSummary(); renderTimeline(); }

  function commit(recs) {
    recs.forEach(function (r) { r.id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6); records.push(r); });
    save(); render(); toast(recs.map(BabyParser.describe).join(' · ') + ' 저장됨');
  }

  function handleText(text) {
    var res = BabyParser.parseMany(text);
    var ok = res.filter(function (r) { return r.ok; });
    if (settings.autoSave && ok.length === res.length) { commit(ok); return; }
    pending = ok;
    $('confirmList').innerHTML = res.map(function (r) {
      return '<li class="' + (r.ok ? '' : 'bad') + '">' + (r.ok ? (ICON[r.type] || '') + ' ' + esc(BabyParser.describe(r)) + ' · ' + fmtTime(r.time) : esc(r.error)) + '</li>';
    }).join('');
    $('confirmYes').disabled = !ok.length;
    $('confirm').hidden = false;
  }

  // ---- 음성 인식 ----
  var SR = window.SpeechRecognition || window.webkitSpeechRecognition, rec = null, listening = false;
  function setMic(on) {
    listening = on; $('micBtn').classList.toggle('on', on); $('micBtn').setAttribute('aria-pressed', on);
    $('micLabel').textContent = on ? '듣는 중… (눌러서 끝내기)' : '눌러서 말하기';
  }
  function startVoice() {
    if (!SR) { toast('이 브라우저는 음성 인식을 지원하지 않아요. 아래에 직접 입력하세요.'); $('textInput').focus(); return; }
    rec = new SR(); rec.lang = 'ko-KR'; rec.interimResults = true; rec.continuous = false; rec.maxAlternatives = 1;
    var finalText = '';
    rec.onresult = function (e) {
      var s = '';
      for (var i = 0; i < e.results.length; i++) { s += e.results[i][0].transcript; if (e.results[i].isFinal) finalText = s; }
      $('transcript').textContent = s; $('transcript').classList.add('live');
    };
    rec.onerror = function (e) {
      var m = { 'not-allowed': '마이크 권한을 허용해 주세요.', 'no-speech': '말소리가 들리지 않았어요.', 'network': '음성 인식은 인터넷 연결이 필요해요.' };
      toast(m[e.error] || '음성 인식 오류: ' + e.error);
    };
    rec.onend = function () {
      setMic(false);
      var txt = (finalText || $('transcript').textContent || '').trim();
      if (finalText && txt) handleText(txt);
    };
    try { rec.start(); setMic(true); $('transcript').textContent = '말씀하세요…'; $('transcript').classList.remove('live'); $('confirm').hidden = true; }
    catch (e) { setMic(false); }
  }

  $('micBtn').onclick = function () { if (listening && rec) rec.stop(); else startVoice(); };
  $('textForm').onsubmit = function (e) { e.preventDefault(); var v = $('textInput').value.trim(); if (v) { $('textInput').value = ''; $('transcript').textContent = v; handleText(v); } };
  $('confirmYes').onclick = function () { commit(pending); pending = []; $('confirm').hidden = true; $('transcript').textContent = '또 기록할 게 있나요?'; $('transcript').classList.remove('live'); };
  $('confirmNo').onclick = function () { pending = []; $('confirm').hidden = true; };
  $('timeline').onclick = function (e) {
    var id = e.target.dataset && e.target.dataset.id; if (!id) return;
    records = records.filter(function (r) { return r.id !== id; }); save(); render(); toast('삭제했어요');
  };

  // 빠른 입력 버튼
  [['분유 120ml', '분유 120ml 먹었어'], ['모유', '모유 먹었어'], ['소변', '소변 봤어'], ['대변', '대변 봤어'], ['잠들었어', '잠들었어'], ['깼어', '깼어']].forEach(function (q) {
    var b = document.createElement('button'); b.type = 'button'; b.textContent = q[0];
    b.onclick = function () { $('transcript').textContent = q[1]; handleText(q[1]); };
    $('quick').appendChild(b);
  });

  // ---- 설정 ----
  $('menuBtn').onclick = function () { $('nameInput').value = settings.name; $('autoSave').checked = settings.autoSave; $('settings').showModal(); };
  $('settings').addEventListener('close', function () { settings.name = $('nameInput').value.trim() || '아기'; settings.autoSave = $('autoSave').checked; save(); render(); });
  $('exportBtn').onclick = function () {
    var rows = [['시간', '종류', '내용', '원문']].concat(sorted().map(function (r) { return [r.time, r.type, BabyParser.describe(r), r.raw]; }));
    var csv = '﻿' + rows.map(function (r) { return r.map(function (c) { return '"' + String(c).replace(/"/g, '""') + '"'; }).join(','); }).join('\n');
    var a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = 'baby-records.csv'; a.click();
  };
  $('clearBtn').onclick = function () { if (confirm('모든 기록을 삭제할까요? 되돌릴 수 없어요.')) { records = []; save(); render(); toast('전체 삭제됨'); } };

  render();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(function () {});
})();
