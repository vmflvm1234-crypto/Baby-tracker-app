/* 브라우저 통합 테스트: node tests/e2e.js  (Playwright 필요, 로컬 서버를 직접 띄움) */
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const ROOT = path.join(__dirname, '..'), SHOTS = process.env.SHOTS;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((q, r) => {
  let f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0])); if (f.endsWith('/')) f += 'index.html';
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
});
const pad = n => String(n).padStart(2, '0');
const local = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
let n = 0; const ok = m => { n++; console.log('ok -', m); };

server.listen(0, async () => {
  const url = `http://localhost:${server.address().port}/`;
  const b = await chromium.launch();
  try {
    const p = await b.newPage({ viewport: { width: 390, height: 844 } });
    const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
    await p.goto(url);
    const items = () => p.locator('#timeline .item').count();
    const say = async t => { await p.fill('#textInput', t); await p.press('#textInput', 'Enter'); };

    await say('분유 120 먹고 대변 봤어'); assert.match(await p.innerText('#confirmList'), /분유 120ml[\s\S]*대변/);
    await p.click('#confirmYes'); assert.equal(await items(), 2); ok('음성 문장 → 확인 → 2건 저장');

    await p.click('#toast button'); assert.equal(await items(), 0); ok('실행취소');

    await p.click('[data-act="quick:pee"]'); assert.equal(await items(), 1); ok('원터치 소변');

    await p.click('[data-act="timer:left"]'); assert.ok(await p.isVisible('#timers')); await p.click('[data-stop="left"]');
    assert.match(await p.innerText('#timeline'), /모유 왼쪽/); ok('모유 타이머');


    await say('잠들었어'); await p.click('#confirmYes'); await say('잠들었어'); await p.click('#confirmYes');
    assert.match(await p.innerText('#toast'), /이미 수면 중/); await say('깼어'); await p.click('#confirmYes');
    assert.match(await p.innerText('#timeline'), /수면/); ok('수면 시작/중복 방지/종료');

    await p.click('#timeline .item >> nth=0'); await p.click('#sheetDel'); ok('시트에서 삭제');
    await p.click('#toast button'); ok('삭제 실행취소');

    { // 왼쪽으로 밀어서 삭제
      const n0 = await items(), box = await p.locator('#timeline .item >> nth=0').boundingBox();
      await p.mouse.move(box.x + box.width - 20, box.y + box.height / 2); await p.mouse.down();
      for (let k = 1; k <= 8; k++) await p.mouse.move(box.x + box.width - 20 - k * 20, box.y + box.height / 2);
      await p.mouse.up(); await p.waitForTimeout(300);
      assert.ok(await p.isVisible('#timeline .swipe.open [data-del]')); assert.ok(!(await p.isVisible('#sheet')));
      await p.click('#timeline .swipe.open [data-del]'); assert.equal(await items(), n0 - 1);
      await p.click('#toast button'); assert.equal(await items(), n0); ok('밀어서 삭제 + 실행취소');
    }

    await p.click('[data-act="sheet:temp"]'); await p.fill('[name=value]', '50'); await p.click('#sheetForm button[type=submit]');
    assert.match(await p.innerText('#toast'), /34~43/); await p.click('#sheetCancel'); ok('체온 범위 검증');

    // 자정을 넘긴 수면 분할: 어제 22:00부터 10시간
    const y = new Date(); y.setDate(y.getDate() - 1); y.setHours(22, 0, 0, 0);
    await p.click('[data-act="sheet:memo"]'); await p.click('#sheetCancel');
    await p.evaluate(t => { const d = JSON.parse(localStorage.getItem('baby-tracker:v2')); d.records.push({ id: 'x1', babyId: d.current, type: 'sleep', time: t, minutes: 600 }); localStorage.setItem('baby-tracker:v2', JSON.stringify(d)); }, y.toISOString());
    await p.reload();
    const todaySleep = await p.locator('#summary .sumgrid div:nth-child(2) b').innerText();
    await p.click('#dPrev'); const ySleep = await p.locator('#summary .sumgrid div:nth-child(2) b').innerText(); await p.click('#dLabel');
    assert.equal(ySleep, '2.0h'); assert.ok(parseFloat(todaySleep) >= 8); ok('자정 넘긴 수면 날짜별 분할 (' + ySleep + ' / ' + todaySleep + ')');

    // 설정: 생일·성별, 수유 알림
    const birth = new Date(Date.now() - 130 * 864e5).toISOString().slice(0, 10);
    await p.click('#menuBtn'); await p.fill('#nameInput', '하늘'); await p.fill('#birthInput', birth); await p.selectOption('#sexInput', 'f'); await p.check('#frOn');
    await p.click('#settings button[value=close]'); await p.waitForFunction(() => document.getElementById('babyName').textContent === '하늘', null, { timeout: 3000 }); ok('설정 저장');

    for (const h of [9, 6, 3]) { await p.click('[data-act="timer:formula"]', { delay: 700 }); await p.fill('[name=_time]', local(new Date(Date.now() - h * 3600e3))); await p.fill('[name=amount]', '150'); await p.click('#sheetForm button[type=submit]'); }
    assert.match(await p.innerText('#since'), /다음 수유 예상[\s\S]*평균 3시간/); ok('다음 수유 예측');

    await say('20분 전에 왼쪽 모유수유 시작'); await p.click('#confirmYes'); assert.ok(await p.isVisible('[data-stop="left"]'));
    await say('10분 전에 오른쪽으로 바꿨어 오른쪽 모유 시작'); await p.click('#confirmYes'); assert.ok(!(await p.isVisible('[data-stop="left"]'))); assert.ok(await p.isVisible('[data-stop="right"]'));
    assert.match(await p.innerText('#timeline'), /모유 왼쪽 10분/);
    await say('모유수유 오른쪽 끝'); await p.click('#confirmYes'); assert.match(await p.innerText('#timeline'), /모유 오른쪽 10분/); assert.ok(!(await p.isVisible('#timers')));
    ok('음성 수유 시작/끝 → 사이 시간 계산, 반대쪽으로 바꾸면 이전 쪽 자동 종료');
    await say('30분 전 분유 시작'); await p.click('#confirmYes'); await say('분유 끝 120'); await p.click('#confirmYes');
    assert.match(await p.innerText('#timeline'), /분유 120ml 30분/); await p.click('#toast button'); assert.ok(await p.isVisible('[data-stop="formula"]'));
    await p.click('[data-cancel="formula"]'); ok('분유 시작/끝 + 양, 되돌리면 타이머 복구');
    await say('대변 많이 봤어'); await p.click('#confirmYes'); assert.match(await p.innerText('#timeline'), /대변 많이/);
    await p.click('[data-act="quick:pee"]', { delay: 700 }); await p.selectOption('[name=size]', 'small'); await p.click('#sheetForm button[type=submit]');
    assert.match(await p.innerText('#timeline'), /소변 조금/); ok('대소변 양 (음성 + 길게 눌러 입력)');

    await say('2시간 뒤에 비타민 알려줘'); await p.click('#confirmYes'); assert.match(await p.innerText('#reminders'), /비타민/); ok('알림 예약');
    await p.evaluate(() => { const d = JSON.parse(localStorage.getItem('baby-tracker:v2')); d.reminders[0].time = new Date(Date.now() - 1000).toISOString(); localStorage.setItem('baby-tracker:v2', JSON.stringify(d)); });
    await p.reload(); assert.match(await p.innerText('#alerts'), /비타민/); ok('알림 발생 배너');
    if (SHOTS) await p.screenshot({ path: SHOTS + '/home.png' });

    await p.click('[data-tab=growth]'); await p.click('#addGrowth'); await p.fill('[name=weightKg]', '6.4'); await p.fill('[name=heightCm]', '62'); await p.click('#sheetForm button[type=submit]');
    assert.match(await p.innerText('#tab-growth'), /백분위/); ok('성장 백분위');
    if (SHOTS) await p.screenshot({ path: SHOTS + '/growth.png', fullPage: true });

    await p.click('[data-tab=vax]'); assert.match(await p.innerText('#vaxList'), /DTaP/);
    await p.click('#vaxList button[data-vax="dtap1"]'); await p.fill('#vaxDate', new Date(Date.now() - 864e5).toISOString().slice(0, 10)); await p.click('#vaxDlg button[value=ok]'); await p.waitForTimeout(200); assert.match(await p.innerText('#vaxList'), /\d{4}\.\d{2}\.\d{2} 접종/); ok('예방접종 완료 체크(날짜 선택)');
    await p.click('#vaxBulk'); await p.click('#askOk'); await p.waitForTimeout(200);
    assert.equal(await p.locator('#vaxList .badge.late').count(), 0); ok('지난 접종 일괄 완료');
    if (SHOTS) await p.screenshot({ path: SHOTS + '/vax.png', fullPage: true });

    await p.click('[data-tab=stats]'); assert.ok(await p.locator('#chFeed svg').count()); ok('통계 차트');
    assert.ok(await p.locator('#pattern svg .pt-sleep').count()); assert.ok(await p.locator('#pattern svg .pt-feed').count());
    await p.click('#patSeg [data-days="14"]'); assert.match(await p.getAttribute('#pattern svg', 'aria-label'), /14일/); ok('하루 패턴');
    if (SHOTS) await p.screenshot({ path: SHOTS + '/stats.png', fullPage: true });

    // 아기 추가 → 삭제 시 이름이 덮어써지지 않는지(이전 버그)
    await p.click('#babyBtn'); await p.fill('#newName', '바다'); await p.click('#addBaby');
    await p.click('#menuBtn'); await p.click('#delBabyBtn'); await p.click('#askOk'); await p.waitForTimeout(200);
    assert.equal(await p.innerText('#babyName'), '하늘'); ok('아기 삭제 후 다른 아기 정보 유지');

    // 배우자 폰에서 백업 합치기: 같은 이름의 아기로 묶이고 중복 없이 추가
    const backup = await p.evaluate(() => localStorage.getItem('baby-tracker:v2'));
    const before = JSON.parse(backup).records.length;
    const p2 = await b.newPage({ viewport: { width: 393, height: 852 } }); await p2.goto(url);
    await p2.click('#menuBtn'); await p2.fill('#nameInput', '하늘'); await p2.click('#settings button[value=close]');
    await p2.waitForFunction(() => document.getElementById('babyName').textContent === '하늘');
    await p2.click('[data-act="quick:poop"]');
    const file = { name: 'baby-backup.json', mimeType: 'application/json', buffer: Buffer.from(backup) };
    for (let i = 0; i < 2; i++) {   // 두 번 합쳐도 중복 안 생김
      await p2.click('#menuBtn'); await p2.setInputFiles('#restoreFile', file); await p2.click('#importDlg button[value=merge]'); await p2.waitForTimeout(200);
    }
    const merged = await p2.evaluate(() => JSON.parse(localStorage.getItem('baby-tracker:v2')));
    assert.equal(merged.babies.length, 1); assert.equal(merged.records.length, before + 1); assert.equal(merged.babies[0].sex, 'f');
    ok('배우자 폰 백업 합치기 (중복 없음, ' + merged.records.length + '건)');
    await p2.close();

    await p.emulateMedia({ colorScheme: 'dark' }); await p.click('[data-tab=home]');
    if (SHOTS) await p.screenshot({ path: SHOTS + '/dark.png' });
    assert.deepEqual(errs, []); ok('콘솔 에러 없음');
    // Siri 수신함: 가짜 Google Apps Script 응답
    const GS = 'https://script.google.com/macros/s/TEST/exec';
    const inboxItems = [
      { id: 'a1', at: new Date(Date.now() - 20 * 60000).toISOString(), who: '아빠 iPhone', text: '분유 140 먹었어' },
      { id: 'a2', at: new Date(Date.now() - 10 * 60000).toISOString(), who: '엄마 iPhone', text: '하늘이 대변 봤어' },
      { id: 'a3', at: new Date().toISOString(), who: '아빠 iPhone', text: '음 그러니까' }
    ];
    let gets = 0;
    await p.route(GS + '**', route => {
      const q = new URL(route.request().url()).searchParams; gets++;
      if (q.get('key') !== 'k3y') return route.fulfill({ json: { ok: false, error: 'key' } });
      if (q.get('action') === 'ping') return route.fulfill({ json: { ok: true, pong: true } });
      if (q.get('action') === 'news') return route.fulfill({ json: { ok: true, topics: [{ topic: '육아', items: [{ title: '영아 수면 안전 수칙', link: 'https://news.example/x', date: new Date().toUTCString(), source: '테스트일보' }] }] } });
      const since = +q.get('since') || 0; return route.fulfill({ json: { ok: true, items: inboxItems.slice(since), cursor: inboxItems.length } });
    });
    await p.click('[data-tab=home]');
    const cnt0 = await p.evaluate(() => JSON.parse(localStorage.getItem('baby-tracker:v2')).records.length);
    await p.click('#menuBtn'); await p.fill('#siriUrl', GS); await p.fill('#siriKey', 'wrong'); await p.click('#siriTest');
    await p.waitForFunction(() => /비밀 키/.test(document.getElementById('siriStatus').textContent)); ok('Siri 수신함: 잘못된 키 안내');
    await p.fill('#siriKey', 'k3y'); await p.click('#siriTest');
    await p.waitForFunction(() => /연결됨/.test(document.getElementById('siriStatus').textContent));
    await p.click('#settings button[value=close]'); await p.waitForTimeout(300);
    const st = await p.evaluate(() => JSON.parse(localStorage.getItem('baby-tracker:v2')));
    assert.equal(st.records.length, cnt0 + 3, 'Siri 3건(1건은 확인 필요 메모)');
    assert.ok(st.records.some(r => r.via && /아빠/.test(r.via) && r.type === 'feed' && r.amount === 140));
    assert.ok(st.records.some(r => r.type === 'diaper' && r.kind === 'poop'));
    assert.ok(st.records.some(r => r.type === 'memo' && /확인 필요/.test(r.note)));
    const feedAt = st.records.find(r => r.via && r.type === 'feed').time; assert.ok(Math.abs(new Date(feedAt) - new Date(inboxItems[0].at)) < 60000, '말한 시각 기준');
    ok('Siri 수신함: 받아 적은 문장 → 기록 (말한 시각·누가 말했는지)');
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); await p.waitForTimeout(300);
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem('baby-tracker:v2')).records.length), cnt0 + 3); ok('Siri 수신함: 다시 가져와도 중복 없음');
    assert.match(await p.innerText('#timeline'), /🎙 Siri · 아빠 iPhone/); ok('Siri 출처 표시');

    // Safari처럼 일반 요청이 막히는 경우: fetch는 HTML(로그인/리디렉션) → JSONP로 연결
    const GS2 = 'https://script.google.com/macros/s/SAFARI/exec';
    await p.route(GS2 + '**', route => {
      const q = new URL(route.request().url()).searchParams, cb = q.get('callback');
      if (!cb) return route.fulfill({ status: 200, contentType: 'text/html', body: '<html>Google 로그인</html>' });
      return route.fulfill({ contentType: 'text/javascript', body: cb + '(' + JSON.stringify(q.get('action') === 'ping' ? { ok: true, pong: true } : { ok: true, items: [], cursor: 3 }) + ')' });
    });
    await p.click('#menuBtn'); await p.fill('#siriUrl', 'https://script.google.com/macros/s/SAFARI/dev'); await p.click('#siriTest');
    await p.waitForFunction(() => /\/dev/.test(document.getElementById('siriStatus').textContent)); ok('Siri 수신함: /dev 주소 안내');
    await p.fill('#siriUrl', ' ' + GS2 + ' '); await p.click('#siriTest');
    await p.waitForFunction(() => /연결됨/.test(document.getElementById('siriStatus').textContent)); ok('Siri 수신함: fetch 실패 시 JSONP로 연결');
    // 서버에 아예 닿지 않으면 원인 안내 + 진단 링크
    const GS3 = 'https://script.google.com/macros/s/DOWN/exec';
    await p.route(GS3 + '**', route => route.abort());
    await p.fill('#siriUrl', GS3); await p.click('#siriTest');
    await p.waitForFunction(() => /모든 사용자/.test(document.getElementById('siriStatus').textContent));
    assert.ok(await p.isVisible('#siriDiag')); assert.match(await p.getAttribute('#siriDiag', 'href'), /DOWN\/exec\?key=k3y&action=ping/); ok('Siri 수신함: 실패 원인 + 진단 링크');
    await p.fill('#siriUrl', GS); await p.click('#siriTest'); await p.waitForFunction(() => /연결됨/.test(document.getElementById('siriStatus').textContent));
    assert.ok(!(await p.isVisible('#siriDiag')));
    await p.click('#scHelpBtn'); const sc = await p.innerText('#scSteps');
    assert.match(sc, /입력 요청/); assert.match(sc, /URL 콘텐츠 가져오기/); assert.match(sc, /텍스트 말하기/); assert.ok(sc.includes(GS)); assert.ok(sc.includes('k3y'));
    await p.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: url.replace(/\/$/, '') });
    await p.click('#scSteps [data-label="웹 앱 주소"]'); assert.equal(await p.evaluate(() => navigator.clipboard.readText()), GS);
    if (SHOTS) await p.screenshot({ path: SHOTS + '/shortcut-help.png' });
    await p.click('#scHelp button[value=close]'); ok('단축어 만들기 도우미: 내 주소·키 + 복사');
    await p.click('#settings button[value=close]'); await p.waitForTimeout(300);

    await p.click('[data-tab=info]');
    assert.match(await p.innerText('#tab-info'), /지금 시기: 4~5개월/); assert.match(await p.innerText('#tab-info'), /바로 병원/);
    await p.waitForFunction(() => /영아 수면 안전 수칙/.test(document.getElementById('news').textContent)); ok('육아정보 탭: 월령 가이드 · 위험 신호 · 최신 소식');
    if (SHOTS) await p.screenshot({ path: SHOTS + '/info.png', fullPage: true });
    await p.click('[data-tab=home]');

    // 아이폰 15 Pro 화면 + Safari(홈 화면 추가 전): 설치 안내 표시
    const { devices } = require('playwright');
    const ctx = await b.newContext({ ...devices['iPhone 15 Pro'] }); const ip = await ctx.newPage();
    const ierrs = []; ip.on('pageerror', e => ierrs.push(e.message));
    await ip.goto(url); assert.ok(await ip.isVisible('#installTip')); ok('아이폰: 홈 화면 추가 안내');
    if (SHOTS) await ip.screenshot({ path: SHOTS + '/iphone.png' });
    await ip.click('#installClose'); await ip.reload(); assert.ok(!(await ip.isVisible('#installTip'))); ok('아이폰: 안내 닫기 기억');
    assert.deepEqual(ierrs, []); await ctx.close();

    // 아이폰 음성 인식 버그 재현: 첫 시도는 바로 끝남 / 같은 인식기를 다시 쓰면 바로 끝남 / '확정' 없음
    // / stop 뒤 onend가 안 옴 / 다음 세션 결과에 이전 문장이 앞에 붙음
    const ctx2 = await b.newContext({ ...devices['iPhone 15 Pro'] });
    await ctx2.addInitScript(() => {
      localStorage.setItem('baby-ios-webspeech', '1');
      window.__srMade = 0; window.__srStarts = 0; let prev = '';
      class FakeSR {
        constructor() { window.__srMade++; this.running = false; this.used = false; }
        start() {
          if (this.running) throw new DOMException('already started', 'InvalidStateError');
          const reused = this.used; this.used = true; this.running = true; const n = ++window.__srStarts;
          setTimeout(() => {
            if (n === 1 || reused) { this.running = false; this.onend && this.onend(); return; }   // 바로 끝나버림
            this.onaudiostart && this.onaudiostart();
            const say = n === 2 ? '분유 100 먹었어' : n === 3 ? '대변 봤어' : '목욕했어';
            this.onresult && this.onresult({ results: [Object.assign([{ transcript: prev + say }], { isFinal: false })] });
            prev += say;
          }, 50);
        }
        stop() { if (!this.running) return; this.running = false; if (window.__srStarts === 3) return; setTimeout(() => this.onend && this.onend(), 20); }   // 3번째는 onend 없음
        abort() { this.running = false; }
      }
      window.webkitSpeechRecognition = FakeSR; window.SpeechRecognition = FakeSR;
    });
    const vp = await ctx2.newPage(); await vp.goto(url);
    const said = async (re, not) => { await vp.click('#micBtn'); await vp.waitForFunction(() => !document.getElementById('confirm').hidden, null, { timeout: 6000 }); const t = await vp.innerText('#confirmList'); assert.match(t, re); if (not) assert.doesNotMatch(t, not); await vp.click('#confirmYes'); };
    await said(/분유 100ml/); ok('아이폰 음성: 바로 끝나면 자동 재시도 + 확정 없는 결과 사용');
    await said(/대변/, /분유/); ok('아이폰 음성: 두 번째도 동작, 이전 문장 잘라냄');
    await said(/목욕/); assert.equal(await vp.evaluate(() => document.getElementById('micBtn').classList.contains('on')), false);
    assert.ok(await vp.evaluate(() => window.__srMade) >= 3); ok('아이폰 음성: 종료 신호가 없어도 세 번째 동작, 매번 새 인식기');
    await ctx2.close();

    // 아이폰 홈 화면 앱 버그: 한 페이지에서 첫 번째만 되고 다음부터 소리를 못 받음 → 자동 새로고침 후 다시 됨
    const ctx3 = await b.newContext({ ...devices['iPhone 15 Pro'] });
    await ctx3.addInitScript(() => {
      localStorage.setItem('baby-ios-webspeech', '1');
      let pageOk = 0;
      class FakeSR {
        start() { this.running = true; setTimeout(() => {
          if (pageOk >= 1) { this.onaudiostart && this.onaudiostart(); return; }   // 마이크는 켜졌는데 글자가 안 옴(멈춤)
          this.onaudiostart && this.onaudiostart(); pageOk++;
          this.onresult && this.onresult({ results: [Object.assign([{ transcript: '분유 80 먹었어' }], { isFinal: true })] });
        }, 50); }
        stop() { if (!this.running) return; this.running = false; setTimeout(() => this.onend && this.onend(), 20); }
        abort() { this.running = false; }
      }
      window.webkitSpeechRecognition = FakeSR; window.SpeechRecognition = FakeSR;
    });
    const wp = await ctx3.newPage(); await wp.goto(url);
    const say3 = async () => { await wp.click('#micBtn'); await wp.waitForFunction(() => !document.getElementById('confirm').hidden, null, { timeout: 6000 }); await wp.click('#confirmYes'); };
    await say3();
    await wp.click('#micBtn'); await wp.waitForFunction(() => /키보드 받아쓰기로/.test(document.getElementById('transcript').textContent), null, { timeout: 9000 });
    ok('아이폰 음성: 두 번째에 글자가 안 오고 멈추면 키보드 받아쓰기로 안내');
    await wp.click('#micBtn'); assert.equal(await wp.evaluate(() => document.activeElement.id), 'textInput');
    await wp.evaluate(() => { const i = document.getElementById('textInput'); i.value = '분유 90'; i.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: '분유 90' })); });
    await wp.waitForTimeout(800);
    await wp.evaluate(() => { const i = document.getElementById('textInput'); i.value = '분유 90 먹었어'; i.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: ' 먹었어' })); });
    await wp.waitForFunction(() => !document.getElementById('confirm').hidden, null, { timeout: 5000 });
    assert.match(await wp.innerText('#confirmList'), /분유 90ml/); await wp.click('#confirmYes');
    assert.equal(await wp.evaluate(() => JSON.parse(localStorage.getItem('baby-tracker:v2')).records.filter(r => r.type === 'feed').length), 2);
    ok('아이폰 음성: 그다음엔 마이크 버튼 → 키보드 받아쓰기, 말이 멈추면 자동 기록');
    await ctx3.close();

    // 아이폰 기본: 처음부터 마이크 버튼 = 키보드 받아쓰기
    const ctx4 = await b.newContext({ ...devices['iPhone 15 Pro'] }); const kp = await ctx4.newPage(); await kp.goto(url);
    assert.match(await kp.innerText('#micLabel'), /받아쓰기/);
    await kp.click('#micBtn'); assert.equal(await kp.evaluate(() => document.activeElement.id), 'textInput');
    await kp.evaluate(() => { const i = document.getElementById('textInput'); i.value = '소변 봤어'; i.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: '소변 봤어' })); });
    await kp.waitForFunction(() => !document.getElementById('confirm').hidden || JSON.parse(localStorage.getItem('baby-tracker:v2') || '{"records":[]}').records.length > 0, null, { timeout: 5000 });
    ok('아이폰: 처음부터 마이크 버튼 → 키보드 받아쓰기 → 자동 기록');
    if (await kp.isVisible('#confirmYes')) await kp.click('#confirmYes');
    assert.equal(await kp.isVisible('#scRunBtn'), false);
    await kp.evaluate(() => { const d = JSON.parse(localStorage.getItem('baby-tracker:v2')); d.inbox = { url: 'https://script.google.com/macros/s/X/exec', key: 'k', cursor: 0, seen: {}, scName: '아기 기록' }; localStorage.setItem('baby-tracker:v2', JSON.stringify(d)); });
    await kp.route('https://script.google.com/**', r => r.fulfill({ contentType: 'application/json', body: '{"ok":true,"items":[],"cursor":0}' }));
    await kp.reload(); assert.ok(await kp.isVisible('#scRunBtn')); ok('아이폰: 수신함이 연결되면 Siri 단축어로 말하기 버튼');
    await ctx4.close();

    // 수유 타이머를 켜 둔 채 잊으면 알림 → 중지하면 실제 시간 고치기 화면
    const ctx5 = await b.newContext(); const fp = await ctx5.newPage();
    await fp.addInitScript(() => { if (!localStorage.getItem('baby-tracker:v2')) localStorage.setItem('baby-tracker:v2', JSON.stringify({ babies: [{ id: 'b1', name: '하늘', birth: '' }], current: 'b1', records: [], timers: { b1: { left: new Date(Date.now() - 50 * 60000).toISOString() } } })); });
    await fp.goto(url); await fp.waitForSelector('#alerts .alert', { timeout: 20000 });
    assert.match(await fp.innerText('#alerts'), /모유 왼쪽 타이머가 50분째/); assert.match(await fp.innerText('#timers'), /잊으셨나요/);
    await fp.click('[data-stop="left"]'); assert.ok(await fp.isVisible('#sheet')); assert.equal(await fp.inputValue('[name=minutes]'), '50');
    await fp.fill('[name=minutes]', '15'); await fp.click('#sheetForm button[type=submit]'); assert.match(await fp.innerText('#timeline'), /모유 왼쪽 15분/);
    ok('켜 둔 채 잊은 수유 타이머 알림 → 중지 후 실제 시간으로 고치기');
    await ctx5.close();
    console.log(n + ' e2e checks passed');
  } catch (e) { console.error(e); process.exitCode = 1; }
  finally { await b.close(); server.close(); }
});
