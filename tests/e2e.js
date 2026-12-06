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

    for (const h of [9, 6, 3]) { await p.click('[data-act="sheet:feed:formula"]'); await p.fill('[name=_time]', local(new Date(Date.now() - h * 3600e3))); await p.fill('[name=amount]', '150'); await p.click('#sheetForm button[type=submit]'); }
    assert.match(await p.innerText('#since'), /다음 수유 예상[\s\S]*평균 3시간/); ok('다음 수유 예측');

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
    // 아이폰 15 Pro 화면 + Safari(홈 화면 추가 전): 설치 안내 표시
    const { devices } = require('playwright');
    const ctx = await b.newContext({ ...devices['iPhone 15 Pro'] }); const ip = await ctx.newPage();
    const ierrs = []; ip.on('pageerror', e => ierrs.push(e.message));
    await ip.goto(url); assert.ok(await ip.isVisible('#installTip')); ok('아이폰: 홈 화면 추가 안내');
    if (SHOTS) await ip.screenshot({ path: SHOTS + '/iphone.png' });
    await ip.click('#installClose'); await ip.reload(); assert.ok(!(await ip.isVisible('#installTip'))); ok('아이폰: 안내 닫기 기억');
    assert.deepEqual(ierrs, []); await ctx.close();
    console.log(n + ' e2e checks passed');
  } catch (e) { console.error(e); process.exitCode = 1; }
  finally { await b.close(); server.close(); }
});
