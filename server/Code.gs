/* 자동 생성 파일: npm run build:gs (원본 server/inbox.js, src/parser.js) */
/* Siri 수신함 (Google Apps Script 웹 앱)
   - 단축어가 POST로 받아 적은 문장을 보내면 시트에 한 줄 저장하고, Siri가 읽어줄 확인 문장을 돌려줍니다.
   - 앱은 GET으로 새 문장을 가져가서 기록으로 만듭니다.
   설치 방법은 docs/SIRI.md 참고. 아래 SECRET만 바꾸면 됩니다. */

// ▼▼▼ 아무도 모르는 긴 문자열로 바꾸세요 (앱 설정과 단축어에 같은 값을 넣습니다) ▼▼▼
var SECRET = 'CHANGE-ME';
// ▲▲▲

var SHEET_NAME = 'inbox';
// 최신 육아 소식 검색어 (Google 뉴스)
var NEWS_TOPICS = [['육아', '육아'], ['건강', '영유아 건강'], ['정책', '부모급여 OR 육아휴직 OR 아동수당'], ['접종', '영유아 예방접종']];
var MAX_RETURN = 300;

function inboxCore(sheet, now, newId, fetchNews) {
  function rows() { var n = sheet.getLastRow(); return n < 2 ? [] : sheet.getRange(2, 1, n - 1, 5).getValues(); }
  return {
    post: function (body) {
      if (!body || body.key !== SECRET || SECRET === 'CHANGE-ME') return { ok: false, error: 'key', say: '비밀 키가 맞지 않아요. 단축어 설정을 확인해 주세요.' };
      var text = String(body.text || '').trim().slice(0, 500);
      if (!text) return { ok: false, error: 'empty', say: '아무 말도 듣지 못했어요.' };
      var who = String(body.who || '').slice(0, 40), id = newId();
      sheet.appendRow([id, now.toISOString(), who, text, '']);
      var say;
      try {
        var res = BabyParser.parseMany(text, now), ok = res.filter(function (r) { return r.ok; });
        say = ok.length === res.length
          ? ok.map(BabyParser.describe).join(', ') + ', 기록했어요.'
          : '"' + text + '" 라고 받아 적었어요. 앱에서 확인해 주세요.';
      } catch (e) { say = '받아 적었어요.'; }
      return { ok: true, id: id, say: say };
    },
    list: function (q) {
      if (!q || q.key !== SECRET || SECRET === 'CHANGE-ME') return { ok: false, error: 'key' };
      if (q.action === 'news') return { ok: true, topics: fetchNews ? fetchNews() : [] };
      if (q.action === 'ping') return { ok: true, pong: true };
      var all = rows(), since = Math.max(0, parseInt(q.since, 10) || 0);
      var items = all.slice(since).slice(-MAX_RETURN).map(function (r) {
        return { id: String(r[0]), at: r[1] instanceof Date ? r[1].toISOString() : String(r[1]), who: String(r[2]), text: String(r[3]) };
      });
      return { ok: true, items: items, cursor: all.length };
    }
  };
}

/* ---- Apps Script 진입점 ---- */
// 시트에서 '확장 프로그램 → Apps Script'로 만들지 않고 따로 만든 스크립트여도 동작하도록,
// 연결된 시트가 없으면 '육아기록 수신함' 시트를 한 번 만들어 그 ID를 기억합니다.
function getSheet_() {
  var ss = null;
  try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch (e) {}
  if (!ss) {
    var props = PropertiesService.getScriptProperties(), id = props.getProperty('SHEET_ID');
    if (id) { try { ss = SpreadsheetApp.openById(id); } catch (e) { ss = null; } }
    if (!ss) { ss = SpreadsheetApp.create('육아기록 수신함'); props.setProperty('SHEET_ID', ss.getId()); }
  }
  var sh = ss.getSheetByName(SHEET_NAME);
  if (!sh) { sh = ss.insertSheet(SHEET_NAME); sh.appendRow(['id', 'at', 'who', 'text', 'memo']); }
  return sh;
}
// callback이 있으면 JSONP(<script>)로 응답 → 브라우저의 교차 출처 제한을 받지 않음
function out_(o, cb) {
  var t = JSON.stringify(o);
  if (cb && /^[A-Za-z_$][\w$]{0,40}$/.test(cb)) return ContentService.createTextOutput(cb + '(' + t + ')').setMimeType(ContentService.MimeType.JAVASCRIPT);
  return ContentService.createTextOutput(t).setMimeType(ContentService.MimeType.JSON);
}
function fail_(e) { return { ok: false, error: 'server', detail: String(e && e.message || e).slice(0, 200), say: '수신함에 문제가 있어요. 앱의 연결 확인을 눌러 주세요.' }; }
function say_(t) { return ContentService.createTextOutput(String(t || '')).setMimeType(ContentService.MimeType.TEXT); }
function add_(body) {
  var lock = LockService.getScriptLock();
  try { lock.waitLock(10000);
    var res = inboxCore(getSheet_(), new Date(), function () { return Utilities.getUuid(); }).post(body);
    return body.fmt === 'json' ? out_(res) : say_(res.say);
  } catch (err) { return body && body.fmt === 'json' ? out_(fail_(err)) : say_(fail_(err).say); }
  finally { try { lock.releaseLock(); } catch (x) {} }
}
function doPost(e) {
  var body = {};
  try { body = JSON.parse(e.postData.contents); } catch (x) { body = (e && e.parameter) || {}; }
  return add_(body);
}
function doGet(e) {
  var q = (e && e.parameter) || {};
  // 단축어가 POST에서 '네트워크 연결이 유실되었습니다'를 낼 때 쓰는 GET 기록: ?key=..&text=..&who=..
  if (q.text != null && !q.action) return add_(q);
  try { return out_(inboxCore(getSheet_(), new Date(), null, news_).list(q), q.callback); }
  catch (err) { return out_(fail_(err), q.callback); }
}

// Google 뉴스 RSS를 가져와 주제별 최신 기사 목록으로 (1시간 캐시)
function parseRss(xml, limit) {
  var items = [], re = /<item>([\s\S]*?)<\/item>/g, m;
  function tag(s, t) { var x = s.match(new RegExp('<' + t + '[^>]*>([\\s\\S]*?)<\\/' + t + '>')); return x ? x[1].replace(/<!\[CDATA\[|\]\]>/g, '').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim() : ''; }
  while ((m = re.exec(xml)) && items.length < (limit || 8)) {
    var title = tag(m[1], 'title'), src = tag(m[1], 'source');
    if (src && title.slice(-src.length - 3) === ' - ' + src) title = title.slice(0, -src.length - 3);
    items.push({ title: title, link: tag(m[1], 'link'), date: tag(m[1], 'pubDate'), source: src });
  }
  return items;
}
function news_() {
  var cache = CacheService.getScriptCache(), hit = cache.get('news');
  if (hit) return JSON.parse(hit);
  var out = NEWS_TOPICS.map(function (t) {
    try {
      var url = 'https://news.google.com/rss/search?q=' + encodeURIComponent(t[1] + ' when:14d') + '&hl=ko&gl=KR&ceid=KR:ko';
      return { topic: t[0], items: parseRss(UrlFetchApp.fetch(url, { muteHttpExceptions: true }).getContentText(), 8) };
    } catch (e) { return { topic: t[0], items: [] }; }
  });
  try { cache.put('news', JSON.stringify(out), 3600); } catch (e) {}
  return out;
}


/* ---- 문장 해석기 (src/parser.js) ---- */
/* 한국어 육아 음성 문장 → 기록 객체 파서 (브라우저/Node 공용) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BabyParser = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var KO_NUM = { 영: 0, 공: 0, 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9 };

  // "백이십" → 120, "이백오십" → 250 (분유량 위주의 간단한 한자어 수사)
  function sinoToNumber(s) {
    var total = 0, cur = 0, found = false;
    for (var i = 0; i < s.length; i++) {
      var c = s[i];
      if (c in KO_NUM) { cur = KO_NUM[c]; found = true; }
      else if (c === '십') { total += (cur || 1) * 10; cur = 0; found = true; }
      else if (c === '백') { total += (cur || 1) * 100; cur = 0; found = true; }
      else return null;
    }
    return found ? total + cur : null;
  }

  var NATIVE_HOUR = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10, 열한: 11, 열두: 12 };

  function normalize(text) {
    var t = String(text).trim().replace(/\s+/g, ' ');
    // 한자어 수사 → 숫자 (ml/밀리/cc/도/분 앞)
    t = t.replace(/([영공일이삼사오육칠팔구십백]+)\s*(?=ml|밀리|미리|cc|씨씨|도\b|분|킬로|kg|그램|g\b)/gi, function (m, s) {
      var n = sinoToNumber(s); return n === null ? m : String(n) + ' ';
    });
    return t;
  }

  function parseTime(t, now) {
    var d = new Date(now.getTime()), matched = false, m;

    if ((m = t.match(/(\d+(?:\.\d+)?)\s*시간\s*(?:(\d+)\s*분\s*)?전/))) {
      d = new Date(now.getTime() - (parseFloat(m[1]) * 60 + (m[2] ? +m[2] : 0)) * 60000); matched = true;
    } else if ((m = t.match(/(\d+)\s*분\s*전/))) {
      d = new Date(now.getTime() - (+m[1]) * 60000); matched = true;
    } else if ((m = t.match(/(한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s*시간\s*(반\s*)?전/))) {
      d = new Date(now.getTime() - (NATIVE_HOUR[m[1]] * 60 + (m[2] ? 30 : 0)) * 60000); matched = true;
    } else if (/방금|지금|아까/.test(t)) {
      matched = true;
    }

    // 절대 시각: 오전/오후/아침/저녁... N시 (M분|반)
    if ((m = t.match(/(오전|오후|아침|낮|저녁|밤|새벽)?\s*(\d{1,2}|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열|열한|열두)\s*시\s*(?:(\d{1,2})\s*분|(반))?(?!\s*간)/))) {
      var h = /^\d+$/.test(m[2]) ? +m[2] : NATIVE_HOUR[m[2]];
      var min = m[3] ? +m[3] : (m[4] ? 30 : 0), p = m[1];
      if (h <= 24 && h !== undefined) {
        if (p === '오후' || p === '저녁' || p === '밤') { if (h < 12) h += 12; }
        else if (p === '오전' || p === '아침' || p === '새벽') { if (h === 12) h = 0; }
        else if (!p && h <= 12) { // 접두어 없음: 미래가 되면 오후로 가정하지 않고 가장 가까운 과거로
          var cand = new Date(now); cand.setHours(h % 12, min, 0, 0);
          var cand2 = new Date(now); cand2.setHours((h % 12) + 12, min, 0, 0);
          var best = cand <= now ? cand : null;
          if (cand2 <= now && (!best || cand2 > best)) best = cand2;
          d = best || new Date(cand.getTime() - 86400000); matched = true; h = null;
        }
        if (h !== null) { d = new Date(now); d.setHours(h, min, 0, 0); matched = true; }
        if (/어제/.test(t)) d = new Date(d.getTime() - 86400000);
        else if (d > now && !/내일/.test(t)) d = new Date(d.getTime() - 86400000);
      }
    }
    return { date: d, matched: matched };
  }

  // 단위 없이 말한 양("분유 120", "분유 백이십", "유축한 거 80")
  function bareAmount(text) {
    var t = text.replace(/(\d+(?:\.\d+)?)\s*(?:시간|시|분|도|개월|일|kg|킬로|cm|센치|번|회|차)/g, ' ')
      .replace(/(오전|오후|아침|저녁|밤|새벽)\s*\d+/g, ' ');
    var m = t.match(/(\d{2,3})(?!\d)/);
    if (m && +m[1] >= 10 && +m[1] <= 400) return +m[1];
    var w = t.match(/(?:^|\s)([일이삼사오육칠팔구]?(?:백|십)[일이삼사오육칠팔구십]*)(?=\s|$|을|를|정도|먹|쯤)/);
    if (w) { var n = sinoToNumber(w[1]); if (n >= 10 && n <= 400) return n; }
    return null;
  }

  // 시각·동사·조사·숫자를 걷어내고 남은 말 (이유식 메뉴, 병원 사유 등)
  function leftover(text, kill) {
    var t = ' ' + text + ' ';
    t = t.replace(/(오전|오후|아침|점심|저녁|밤|새벽)?\s*\d+\s*시\s*(\d+\s*분|반)?\s*(에|쯤|경)?/g, ' ')
      .replace(/(\d+(?:\.\d+)?|한|두|세|네|다섯)\s*(시간|분)\s*(반\s*)?(전|뒤|후)(에|쯤)?/g, ' ')
      .replace(/(방금|아까|지금|어제|오늘|조금 전|좀 전)(에)?/g, ' ');
    (kill || []).forEach(function (re) { t = t.replace(re, ' '); });
    t = t.replace(/\s(먹었|먹였|먹음|먹어|먹이|했|했음|해써|다녀왔|갔다\s*왔|갔다왔|맞았|맞음|맞혔|받았|받음|마셨|마심|봤|줬|주었|발랐|있었)[가-힣]*/g, ' ')
      .replace(/\s(그리고|으로|로|을|를|은|는|이|가|도|만|요|어요|에서|에|정도|쯤|좀|잘|다|약간)(?=\s)/g, ' ')
      .replace(/([가-힣])(으로|를|을|은|는|도)(?=\s)/g, '$1');
    return t.replace(/[.,!?~]/g, ' ').replace(/\s+/g, ' ').trim();
  }

  // 대소변 양: 많이 / 보통 / 조금
  function diaperSize(text) {
    if (/많(?!지\s*않)/.test(text) || /(엄청|잔뜩|듬뿍|가득|폭탄|대량|왕창|한바가지|흥건|넘쳤|샜)/.test(text)) return 'large';
    if (/(조금|적(?!당)|살짝|찔끔|약간|쪼금|쬐끔|소량)/.test(text)) return 'small';
    if (/(보통|적당)/.test(text)) return 'normal';
    return null;
  }

  // "N분 동안" 같은 길이: 시각("2시 40분")과 "N분 전/뒤"는 제외
  function durMinutes(text) {
    var t = text.replace(/\d+\s*시\s*\d+\s*분/g, ' ').replace(/\d+\s*분\s*(?:전|뒤|후)/g, ' ');
    var m = t.match(/(\d+)\s*분/); return m ? +m[1] : null;
  }

  function parse(raw, now) {
    now = now || new Date();
    var text = normalize(raw);
    if (!text) return { ok: false, error: '내용이 비었어요.' };
    var time = parseTime(text, now);
    var rec = { time: time.date.toISOString(), raw: String(raw).trim() };
    var m;

    // 알림 예약: "4시간 뒤에 해열제 알려줘", "30분 후 알림"
    if (/(알려|알림)/.test(text) && (m = text.match(/(\d+(?:\.\d+)?|한|두|세|네|다섯|여섯)\s*(시간|분)\s*(반\s*)?(?:뒤|후)/))) {
      var q = /^\d/.test(m[1]) ? parseFloat(m[1]) : NATIVE_HOUR[m[1]];
      var addMin = m[2] === '시간' ? q * 60 + (m[3] ? 30 : 0) : q;
      rec.type = 'reminder';
      rec.time = new Date(now.getTime() + addMin * 60000).toISOString();
      rec.note = text.replace(m[0], '').replace(/(?:에|에는)?\s*(?:알려\s*줘|알려\s*주세요|알려|알림\s*(?:해\s*줘|설정)?)\s*$/, '').replace(/^\s*에\s*/, '').trim() || '알림';
      rec.ok = true; return rec;
    }
    if ((m = text.match(/^(?:메모|기록)\s*[:,]?\s*(.+)$/))) {
      rec.type = 'memo'; rec.note = m[1]; rec.ok = true; return rec;
    }
    if (/(목욕|샤워)/.test(text)) {
      rec.type = 'bath'; if ((m = durMinutes(text))) rec.minutes = m;
    } else if (/(터미타임|놀이|놀았|산책)/.test(text)) {
      rec.type = 'play'; rec.note = (text.match(/(터미타임|산책)/) || [''])[0] || undefined;
      if ((m = durMinutes(text))) rec.minutes = m;
    } else if (/(병원|접종|검진|진료)/.test(text)) {
      rec.type = 'hospital';
      var kw = (text.match(/(예방접종|접종|영유아\s*검진|검진|진료|입원|응급실)/) || [''])[0].replace(/^접종$/, '예방접종');
      var why = leftover(text, [/(예방\s*접종|접종|영유아\s*검진|검진|진료|병원|소아과|응급실|입원)/g]);
      rec.note = [kw, why].filter(Boolean).join(' · ') || '진료';
    } else if (/유축/.test(text) && !/(먹|젖병)/.test(text)) {
      rec.type = 'pump';
      if ((m = text.match(/(\d+)\s*(?:ml|밀리|미리|cc|씨씨)/i))) rec.amount = +m[1];
      else if ((m = bareAmount(text))) rec.amount = m;
      if ((m = durMinutes(text))) rec.minutes = m;
    } else
    // 수면 종료/시작
    if (/(깼|일어났|기상)/.test(text)) {
      rec.type = 'sleep_end';
    } else if (/(잠들|잠 들|재웠|재우|자기 시작|낮잠|밤잠|잠자|잤|자요|자고)/.test(text)) {
      rec.type = 'sleep';
      var napWord = /(낮잠|밤잠|잤)/.test(text);
      if ((m = text.match(/(\d+(?:\.\d+)?|한|두|세|네|다섯|여섯|일곱|여덟|아홉|열)\s*시간\s*(?:(\d+)\s*분|(반))?\s*(?:동안|정도|잤|잠|$)/)) && !/시간\s*(?:반\s*)?전/.test(text)) {
        var hh = /^\d/.test(m[1]) ? parseFloat(m[1]) : NATIVE_HOUR[m[1]];
        rec.minutes = Math.round(hh * 60 + (m[2] ? +m[2] : 0) + (m[3] ? 30 : 0));
      } else if ((m = text.match(/(\d+)\s*분\s*(?:동안|정도|잤|잠)/)) || (napWord && (m = text.match(/(\d+)\s*분(?!\s*전)/)))) {
        rec.minutes = +m[1];
      } else rec.type = 'sleep_start';
      // "2시간 잤어": 시각을 말하지 않았다면 방금 깬 것으로 보고 시작 시각을 거꾸로 계산
      if (rec.type === 'sleep' && !time.matched) rec.time = new Date(now.getTime() - rec.minutes * 60000).toISOString();
    } else if (/(대변|응가|똥|변을|배변|큰 거|큰거|설사)/.test(text)) {
      rec.type = 'diaper'; rec.kind = /(소변|쉬|오줌)/.test(text) ? 'both' : 'poop';
      var notes = [];
      if (/(묽|설사)/.test(text)) notes.push('묽음'); else if (/(단단|딱딱|된)/.test(text)) notes.push('단단함');
      if ((m = text.match(/(초록|녹색|노란|노랑|황금|갈색|검은|검정|까만|흰|하얀|빨간|피)/))) notes.push({ 초록: '초록색', 녹색: '초록색', 노란: '노란색', 노랑: '노란색', 황금: '황금색', 갈색: '갈색', 검은: '검은색', 검정: '검은색', 까만: '검은색', 흰: '흰색', 하얀: '흰색', 빨간: '붉은색', 피: '혈변 의심' }[m[1]]);
      if (notes.length) rec.note = notes.join(', ');
      if ((m = diaperSize(text))) rec.size = m;
      if (rec.kind === 'both') {   // "소변 많이 대변 조금": 각각의 양
        var pi = text.search(/(소변|쉬|오줌)/), qi = text.search(/(대변|응가|똥|변을|배변|큰 거|큰거|설사)/);
        var pSeg = pi < qi ? text.slice(pi, qi) : text.slice(pi), qSeg = qi < pi ? text.slice(qi, pi) : text.slice(qi);
        var ps = diaperSize(pSeg), qs = diaperSize(qSeg);
        if (ps && qs && ps !== qs) { rec.peeSize = ps; rec.poopSize = qs; rec.size = qs; }
      }
    } else if (/(소변|쉬|오줌|기저귀|쉬야)/.test(text)) {
      rec.type = 'diaper'; rec.kind = 'pee';
      if ((m = diaperSize(text))) rec.size = m;
    } else if (/(체온|열이?|열 )/.test(text) && /(\d{2}(?:\.\d)?)\s*도/.test(text)) {
      rec.type = 'temp';
      rec.value = parseFloat(text.match(/(\d{2}(?:\.\d)?)\s*도/)[1]);
    } else if (/(몸무게|체중|키가?\s*\d|머리\s*둘레|kg|킬로)/.test(text)) {
      rec.type = 'growth';
      if ((m = text.match(/(\d+(?:\.\d+)?)\s*(?:kg|킬로)/i))) rec.weightKg = parseFloat(m[1]);
      if ((m = text.match(/(?:키|신장)\s*(?:는|가)?\s*(\d+(?:\.\d+)?)/))) rec.heightCm = parseFloat(m[1]);
      if ((m = text.match(/머리\s*둘레\s*(?:는|가)?\s*(\d+(?:\.\d+)?)/))) rec.headCm = parseFloat(m[1]);
    } else if (/(약|해열제|시럽|타이레놀|부루펜|맥시부펜|챔프|비타민|유산균|철분제|항생제|연고)/.test(text)) {
      rec.type = 'medicine';
      var names = [], re = /(해열제|시럽|타이레놀|부루펜|맥시부펜|챔프|비타민\s*D|비타민|유산균|철분제|항생제|연고|[가-힣]{1,4}약)(?=$|[^가-힣]|이랑|랑|하고|이|을|를|은|는|도)/g, mm;
      while ((mm = re.exec(text))) { var nm = mm[1].replace(/\s+/g, ''); if (nm !== '약' && names.indexOf(nm) < 0) names.push(nm); }
      rec.note = names.join(' ') || '약';
      if ((m = text.match(/(\d+(?:\.\d+)?|한|두|세|네|다섯|반)\s*(ml|밀리|미리|cc|씨씨|방울|알|포|정|스푼|숟가락)/i))) {
        var q = /^\d/.test(m[1]) ? m[1] : { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 반: 0.5 }[m[1]];
        rec.note += ' ' + q + (/^(ml|밀리|미리|cc|씨씨)$/i.test(m[2]) ? 'ml' : m[2]);
      }
    } else if (/(이유식|미음|죽|퓌레|퓨레|밥|간식|떡뻥|과자|요거트|요구르트|치즈|바나나|사과|배즙|고구마|감자|단호박|과일)/.test(text) && !/(분유|모유|수유)/.test(text)) {
      rec.type = 'solid';
      if ((m = text.match(/(\d+(?:\.\d+)?)\s*(?:ml|밀리|미리|cc|씨씨)/i))) { rec.amount = +m[1]; rec.unit = 'ml'; }
      else if ((m = text.match(/(\d+(?:\.\d+)?)\s*(?:그램|그람|g\b)/i))) rec.amount = +m[1];
      else if ((m = bareAmount(text))) rec.amount = m;
      if ((m = text.match(/(반|한|두|세|네|다섯|\d+)\s*(그릇|공기|숟가락|숟갈|스푼|입|조각|개)/))) rec.portion = m[1] + ' ' + m[2];
      var menu = leftover(text, [/(\d+(?:\.\d+)?)\s*(ml|밀리|미리|cc|씨씨|그램|그람|g\b)/gi, /(반|한|두|세|네|다섯|\d+)\s*(그릇|공기|숟가락|숟갈|스푼|입|조각|개)/g,
        /(?:^|\s)\d{1,3}(?=\s|$)/g, /(이유식|간식|아침|점심|저녁|오전|오후|양은?|먹기|먹은|양)/g]);
      if (menu) rec.note = menu + (/간식/.test(text) && !/간식/.test(menu) ? ' (간식)' : '');
      else if (/간식/.test(text)) rec.note = '간식';
    } else if (/(?:^|\s)(물|보리차|주스|쥬스|생수|우유|두유)(?=\s|을|를|만|도|$|\d)/.test(text) && !/(분유|모유|수유|유축)/.test(text)) {
      rec.type = 'drink'; rec.note = text.match(/(보리차|주스|쥬스|생수|우유|두유|물)/)[1].replace('쥬스', '주스');
      if ((m = text.match(/(\d+)\s*(?:ml|밀리|미리|cc|씨씨)/i))) rec.amount = +m[1]; else if ((m = bareAmount(text))) rec.amount = m;
    } else if (/(모유|젖|직수|수유|분유|먹|ml|밀리|미리|cc)/i.test(text) && /(시작|물렸|물리기|먹이기\s*시작|먹기\s*시작|끝|종료|그만|마쳤|마침|뗐|떼었|다\s*먹)/.test(text) && !/(\d+)\s*분\s*(?:동안|간)/.test(text)) {
      // 수유 시작/끝: 시작하면 타이머, 끝나면 그 사이 시간을 계산해 기록 ("왼쪽 모유 시작" → "모유 왼쪽 끝")
      var ending = /(끝|종료|그만|마쳤|마침|뗐|떼었|다\s*먹)/.test(text);
      rec.type = ending ? 'feed_end' : 'feed_start';
      if (/(모유|직수|젖(?!병))/.test(text)) rec.method = 'breast'; else if (/(분유|젖병|유축)/.test(text)) rec.method = 'formula';
      if (/양쪽|양 쪽/.test(text)) rec.side = 'both';
      else if (/(왼쪽|왼|좌측)/.test(text)) { rec.side = 'left'; rec.method = 'breast'; }
      else if (/(오른쪽|오른|우측)/.test(text)) { rec.side = 'right'; rec.method = 'breast'; }
      if ((m = text.match(/(\d+)\s*(?:ml|밀리|미리|cc|씨씨)/i))) rec.amount = +m[1];
      else if (rec.method !== 'breast' && (m = bareAmount(text))) rec.amount = m;
    } else if (/(모유|젖|직수|수유|분유|먹|ml|밀리|미리|cc)/i.test(text)) {
      rec.type = 'feed';
      rec.method = /유축/.test(text) ? 'pumped' : /(모유|직수|젖(?!병))/.test(text) ? 'breast' : 'formula';
      if ((m = text.match(/(\d+)\s*(?:ml|밀리|미리|cc|씨씨)/i))) rec.amount = +m[1];
      else if (rec.method !== 'breast' && (m = bareAmount(text))) rec.amount = m;
      if ((m = durMinutes(text))) rec.minutes = m;
      var lm = text.match(/(?:왼쪽|왼|좌측)\s*(\d+)\s*분/), rm = text.match(/(?:오른쪽|오른|우측)\s*(\d+)\s*분/);
      if (lm && rm) { rec.leftMin = +lm[1]; rec.rightMin = +rm[1]; rec.minutes = rec.leftMin + rec.rightMin; }
      if (/양쪽|양 쪽/.test(text) || (/(왼쪽|왼|좌측)/.test(text) && /(오른쪽|오른|우측)/.test(text))) rec.side = 'both';
      else if (/(왼쪽|왼|좌측)/.test(text)) rec.side = 'left';
      else if (/(오른쪽|오른|우측)/.test(text)) rec.side = 'right';
      if (rec.method === 'formula' && !rec.amount && !rec.minutes && !/분유/.test(text) && /(모유|직수)/.test(text)) rec.method = 'breast';
      if (rec.side && rec.method === 'formula' && !/(분유|젖병)/.test(text)) rec.method = 'breast';
    } else {
      return { ok: false, error: '무슨 기록인지 모르겠어요: "' + String(raw).trim() + '"', time: rec.time };
    }
    rec.ok = true;
    return rec;
  }

  // 한 문장에 여러 기록: "분유 120 먹고 대변 봤어" → 접속 어미 기준 분리
  function parseMany(raw, now) {
    var parts = String(raw).split(/(?:하고|먹고|보고|봤고|했고|재우고|잤고|[,，]|그리고|그리고는|랑)\s+/)
      .map(function (s) { return s.trim(); }).filter(Boolean);
    if (parts.length < 2) return [parse(raw, now)];
    var whole = parse(raw, now), first = parse(parts[0], now);
    // 분리 조각이 모두 인식될 때만 분리, 아니면 통째로
    var out = parts.map(function (p) { return parse(p, now); });
    if (out.every(function (r) { return r.ok; })) return out;
    return [whole.ok ? whole : first];
  }

  var SIDE = { left: '왼쪽', right: '오른쪽', both: '양쪽' }, SIZE = { small: '조금', normal: '보통', large: '많이' };
  function describe(r) {
    if (!r.ok && r.ok !== undefined) return r.error;
    var bits;
    switch (r.type) {
      case 'feed':
        var base = r.method === 'breast' ? '모유' : r.method === 'pumped' ? '유축 수유' : '분유';
        return base + (r.side ? ' ' + SIDE[r.side] : '') + (r.amount ? ' ' + r.amount + 'ml' : '') + (r.minutes ? ' ' + r.minutes + '분' : '') +
          (r.leftMin && r.rightMin ? ' (왼 ' + r.leftMin + '·오 ' + r.rightMin + ')' : '');
      case 'pump': return '유축' + (r.amount ? ' ' + r.amount + 'ml' : '') + (r.minutes ? ' ' + r.minutes + '분' : '');
      case 'solid': return '이유식' + (r.note ? ' ' + r.note : '') + (r.amount ? ' ' + r.amount + (r.unit || 'g') : '') + (r.portion ? ' ' + r.portion : '');
      case 'drink': return (r.note || '음료') + (r.amount ? ' ' + r.amount + 'ml' : '');
      case 'sleep': return '수면 ' + (r.minutes >= 60 ? Math.floor(r.minutes / 60) + '시간' + (r.minutes % 60 ? ' ' + (r.minutes % 60) + '분' : '') : r.minutes + '분');
      case 'sleep_start': return '잠들었어요';
      case 'sleep_end': return '깼어요';
      case 'diaper': return (r.peeSize && r.poopSize ? '소변 ' + SIZE[r.peeSize] + '+대변 ' + SIZE[r.poopSize] :
        (r.kind === 'both' ? '소변+대변' : r.kind === 'poop' ? '대변' : '소변') + (r.size ? ' ' + SIZE[r.size] : '')) + (r.note ? ' (' + r.note + ')' : '');
      case 'feed_start': return (r.method === 'formula' ? '분유' : '모유') + (r.side ? ' ' + SIDE[r.side] : '') + ' 수유 시작';
      case 'feed_end': return (r.method === 'formula' ? '분유' : r.method === 'breast' ? '모유' : '') + (r.side ? ' ' + SIDE[r.side] : '') + (r.method ? ' ' : '') + '수유 끝' + (r.amount ? ' ' + r.amount + 'ml' : '');
      case 'bath': return '목욕' + (r.minutes ? ' ' + r.minutes + '분' : '');
      case 'play': return (r.note || '놀이') + (r.minutes ? ' ' + r.minutes + '분' : '');
      case 'hospital': return '병원 · ' + (r.note || '진료');
      case 'memo': return '메모: ' + r.note;
      case 'reminder': return '알림 예약: ' + r.note;
      case 'temp': return '체온 ' + r.value + '℃';
      case 'growth':
        bits = [r.weightKg && '몸무게 ' + r.weightKg + 'kg', r.heightCm && '키 ' + r.heightCm + 'cm', r.headCm && '머리둘레 ' + r.headCm + 'cm'];
        return bits.filter(Boolean).join(' · ');
      case 'medicine': return '투약' + (r.note ? ' (' + r.note + ')' : '');
    }
    return r.type;
  }

  return { parse: parse, parseMany: parseMany, describe: describe, normalize: normalize };
});
