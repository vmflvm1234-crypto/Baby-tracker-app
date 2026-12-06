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
