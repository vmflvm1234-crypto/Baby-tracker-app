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

if (typeof module === 'object' && module.exports) module.exports = { inboxCore: inboxCore, parseRss: parseRss, setSecret: function (s) { SECRET = s; } };
