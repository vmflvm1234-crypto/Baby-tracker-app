const assert = require('assert'), V = require('../src/vaccines.js');
const s = V.schedule('2026-08-01', { bcg: '2026-08-10' }, new Date(2026, 11, 6));  // 4개월 5일
const by = id => s.find(x => x.id === id);
assert.equal(by('bcg').status, 'done');
assert.equal(by('hepb2').status, 'late');          // 1~2개월 → 지남
assert.equal(by('dtap2').status, 'due');           // 4~5개월 → 지금
assert.equal(by('mmr1').status, 'soon');
assert.equal(V.addMonths('2026-01-31', 1).getDate(), 28);   // 말일 보정
assert.equal(new Set(V.list.map(v => v.id)).size, V.list.length);
console.log('vaccine tests passed');
