const assert = require('assert');
const P = require('../src/parser.js');
const now = new Date(2026, 11, 6, 15, 0, 0); // 로컬 15:00
let n = 0;
function t(name, fn) { fn(); n++; console.log('ok -', name); }
const mins = (r) => Math.round((now - new Date(r.time)) / 60000);

t('분유 ml', () => { const r = P.parse('분유 120ml 먹었어', now); assert.equal(r.type, 'feed'); assert.equal(r.method, 'formula'); assert.equal(r.amount, 120); });
t('한자어 수량', () => { assert.equal(P.parse('분유 백이십 밀리 먹었어', now).amount, 120); });
t('모유 시간', () => { const r = P.parse('모유 15분 먹었어', now); assert.equal(r.method, 'breast'); assert.equal(r.minutes, 15); });
t('N분 전', () => { assert.equal(mins(P.parse('30분 전에 분유 100ml 먹었어', now)), 30); });
t('한 시간 반 전', () => { assert.equal(mins(P.parse('한 시간 반 전에 분유 먹었어', now)), 90); });
t('오전 시각', () => { const d = new Date(P.parse('오전 7시 30분에 분유 먹였어 120ml', now).time); assert.equal(d.getHours(), 7); assert.equal(d.getMinutes(), 30); });
t('접두어 없는 시각은 과거', () => { assert.ok(new Date(P.parse('2시에 분유 먹었어', now).time) <= now); });
t('미래 시각은 어제로', () => { assert.ok(new Date(P.parse('오후 11시에 분유 먹었어', now).time) <= now); });
t('대변', () => { const r = P.parse('대변 봤어 묽어', now); assert.equal(r.kind, 'poop'); assert.equal(r.note, '묽음'); });
t('소변', () => { assert.equal(P.parse('기저귀 갈았어 쉬했어', now).kind, 'pee'); });
t('수면 시작/끝', () => { assert.equal(P.parse('잠들었어', now).type, 'sleep_start'); assert.equal(P.parse('방금 깼어', now).type, 'sleep_end'); });
t('수면 길이', () => { assert.equal(P.parse('낮잠 1시간 30분 잤어', now).minutes, 90); });
t('체온', () => { assert.equal(P.parse('체온 37.8도', now).value, 37.8); });
t('몸무게', () => { const r = P.parse('몸무게 7.5kg 키 65', now); assert.equal(r.weightKg, 7.5); assert.equal(r.heightCm, 65); });
t('투약', () => { assert.equal(P.parse('해열제 먹였어', now).type, 'medicine'); });
t('이유식', () => { assert.equal(P.parse('이유식 먹었어 80g', now).type, 'solid'); });
t('복수 기록', () => { const r = P.parseMany('분유 120ml 먹고 대변 봤어', now); assert.equal(r.length, 2); assert.equal(r[0].type, 'feed'); assert.equal(r[1].type, 'diaper'); });
t('알 수 없음', () => { assert.equal(P.parse('날씨 좋다', now).ok, false); });
console.log(n + ' tests passed');
t('메모', () => { const r = P.parse('메모 오늘 처음 뒤집었어', now); assert.equal(r.type, 'memo'); assert.equal(r.note, '오늘 처음 뒤집었어'); });
t('목욕', () => { assert.equal(P.parse('목욕 15분 했어', now).minutes, 15); });
t('터미타임', () => { assert.equal(P.parse('터미타임 10분 했어', now).type, 'play'); });
t('병원', () => { assert.equal(P.parse('예방접종 맞았어', now).type, 'hospital'); });
t('유축', () => { const r = P.parse('유축 100ml 했어', now); assert.equal(r.type, 'pump'); assert.equal(r.amount, 100); });
t('모유 좌우', () => { assert.equal(P.parse('왼쪽 모유 10분 먹었어', now).side, 'left'); });
t('머리둘레', () => { assert.equal(P.parse('몸무게 7kg 머리둘레 42', now).headCm, 42); });
console.log('extra tests passed');
t('알림 예약', () => { const r = P.parse('4시간 뒤에 해열제 알려줘', now); assert.equal(r.type, 'reminder'); assert.equal(r.note, '해열제'); assert.equal(Math.round((new Date(r.time) - now) / 60000), 240); });
t('알림 예약 분', () => { const r = P.parse('30분 후에 기저귀 확인 알려줘', now); assert.equal(Math.round((new Date(r.time) - now) / 60000), 30); assert.equal(r.note, '기저귀 확인'); });
t('알림 예약 한 시간 반', () => { assert.equal(Math.round((new Date(P.parse('한 시간 반 뒤 수유 알림', now).time) - now) / 60000), 90); });
console.log('reminder tests passed');
t('단위 없는 양', () => { assert.equal(P.parse('분유 120', now).amount, 120); assert.equal(P.parse('분유 백 먹었어', now).amount, 100); assert.equal(P.parse('새벽 3시에 분유 160 먹었어', now).amount, 160); });
t('시간 숫자는 양 아님', () => { assert.equal(P.parse('3시에 분유 먹었어', now).amount, undefined); assert.equal(P.parse('10분 전에 분유 먹었어', now).amount, undefined); });
t('유축 수유', () => { const r = P.parse('젖병으로 유축한 거 80 먹었어', now); assert.equal(r.type, 'feed'); assert.equal(r.method, 'pumped'); assert.equal(r.amount, 80); });
t('양쪽', () => { assert.equal(P.parse('모유 양쪽 20분', now).side, 'both'); });
t('배변 색', () => { const r = P.parse('배변 했어 초록색', now); assert.equal(r.kind, 'poop'); assert.equal(r.note, '초록색'); });
t('낮잠 분', () => { const r = P.parse('낮잠 40분', now); assert.equal(r.type, 'sleep'); assert.equal(r.minutes, 40); });
t('한 시간 반 잤어', () => { assert.equal(P.parse('한 시간 반 잤어', now).minutes, 90); });
t('해열제 용량', () => { assert.equal(P.parse('해열제 3ml 먹였어', now).note, '해열제 3ml'); });
t('이유식 메뉴', () => { const r = P.parse('이유식 쌀미음 50g 먹었어', now); assert.equal(r.note, '쌀미음'); assert.equal(P.describe(r), '이유식 쌀미음 50g'); });
t('모유 시간은 양 아님', () => { assert.equal(P.parse('모유 15분 먹었어', now).amount, undefined); });
console.log('robustness tests passed');
t('시각의 분은 수유 시간 아님', () => { const r = P.parse('오후 2시 40분에 분유 140 먹였어', now); assert.equal(r.minutes, undefined); assert.equal(r.amount, 140); });
t('잤어 → 시작 시각 역산', () => { const r = P.parse('2시간 잤어', now); assert.equal(mins(r), 120); assert.equal(r.minutes, 120); });
console.log('time tests passed');

// 수유 시작/끝, 대소변 양
t('모유 시작/끝', () => {
  let r = P.parse('왼쪽 모유수유 시작', now); assert.equal(r.type, 'feed_start'); assert.equal(r.method, 'breast'); assert.equal(r.side, 'left');
  r = P.parse('모유수유 왼쪽 끝', now); assert.equal(r.type, 'feed_end'); assert.equal(r.side, 'left');
  r = P.parse('오른쪽 젖 물렸어', now); assert.equal(r.type, 'feed_start'); assert.equal(r.side, 'right');
  assert.equal(P.parse('수유 끝', now).type, 'feed_end'); assert.equal(P.parse('수유 끝', now).method, undefined);
});
t('분유 시작/끝 + 양', () => {
  assert.equal(P.parse('분유 시작', now).method, 'formula');
  const r = P.parse('분유 끝 120', now); assert.equal(r.type, 'feed_end'); assert.equal(r.amount, 120);
  assert.equal(P.parse('분유 100 다 먹었어', now).amount, 100);
});
t('시작/끝 아닌 수유는 그대로', () => { assert.equal(P.parse('분유 120 먹었어', now).type, 'feed'); assert.equal(P.parse('모유 왼쪽 15분 동안 먹고 끝', now).type, 'feed'); assert.equal(P.parse('왼쪽 15분 먹였어', now).method, 'breast'); });
t('대소변 양', () => {
  assert.equal(P.parse('대변 많이 봤어', now).size, 'large'); assert.equal(P.parse('쉬 조금 했어', now).size, 'small');
  assert.equal(P.parse('기저귀 갈았어 소변 보통', now).size, 'normal'); assert.equal(P.parse('대변 봤어', now).size, undefined);
  const r = P.parse('똥 묽게 엄청 쌌어', now); assert.equal(r.size, 'large'); assert.equal(r.note, '묽음'); assert.equal(P.describe(r), '대변 많이 (묽음)');
});
console.log('feed/diaper tests passed');

// 음성으로 말한 세부 내용이 빠지지 않는지 (이유식 메뉴·양, 대소변 양, 약 이름, 병원 사유, 음료)
const D = (s) => P.describe(P.parseMany(s, now)[0]);
const all = (s) => P.parseMany(s, now).map(P.describe).join(' + ');
t('이유식 메뉴·양', () => {
  assert.equal(D('이유식 소고기 미음 80그램 먹었어'), '이유식 소고기 미음 80g');
  assert.equal(D('이유식 당근죽 50 먹었어'), '이유식 당근죽 50g');
  assert.equal(D('이유식 소고기 브로콜리 70 먹었어요'), '이유식 소고기 브로콜리 70g');
  assert.equal(D('오후 1시에 이유식 소고기 미음 80 먹었어요.'), '이유식 소고기 미음 80g');
  assert.equal(D('아침에 이유식 쌀죽 두 숟가락'), '이유식 쌀죽 두 숟가락');
  assert.equal(D('이유식 먹었어 양은 반 그릇'), '이유식 반 그릇');
  assert.equal(D('이유식 120ml'), '이유식 120ml');
  assert.equal(D('간식으로 바나나 먹었어'), '이유식 바나나 (간식)');
  assert.equal(D('이유식 잘 먹었어요'), '이유식');
});
t('대소변 양 표현', () => {
  assert.equal(D('대변 많음'), '대변 많이'); assert.equal(D('소변 양이 많다'), '소변 많이'); assert.equal(D('쉬 적음'), '소변 조금');
  assert.equal(D('설사했어 많이'), '대변 많이 (묽음)'); assert.equal(D('소변 많이 대변 조금'), '소변 많이+대변 조금');
  assert.equal(all('이유식 먹고 대변 많이 봤어'), '이유식 + 대변 많이');
});
t('양쪽 수유 시간 합산', () => { assert.equal(D('모유 왼쪽 10분 오른쪽 10분'), '모유 양쪽 20분 (왼 10·오 10)'); });
t('약 이름·용량', () => {
  assert.equal(D('해열제 챔프 3ml 먹였어'), '투약 (해열제 챔프 3ml)'); assert.equal(D('비타민D 한 방울'), '투약 (비타민D 1방울)');
  assert.equal(D('감기약 2ml 먹였어'), '투약 (감기약 2ml)');
});
t('병원 사유', () => {
  assert.equal(D('예방접종 맞았어 B형간염'), '병원 · 예방접종 · B형간염'); assert.equal(D('병원 다녀왔어 감기'), '병원 · 감기');
  assert.equal(D('영유아 검진 받았어'), '병원 · 영유아 검진'); assert.equal(D('병원 다녀왔어'), '병원 · 진료');
});
t('음료는 분유가 아님', () => { assert.equal(D('보리차 50ml 먹었어'), '보리차 50ml'); assert.equal(D('물 30 먹었어'), '물 30ml'); assert.equal(P.parse('분유 120 먹었어', now).type, 'feed'); });
t('수면 짧은 시간 표시', () => { assert.equal(D('낮잠 40분 잤어'), '수면 40분'); assert.equal(D('낮잠 1시간 30분 잤어'), '수면 1시간 30분'); });
console.log('detail tests passed');
