const assert = require('assert'), I = require('../src/info.js');
assert.equal(I.stageFor(0.5).from, 0); assert.equal(I.stageFor(4.2).from, 4); assert.equal(I.stageFor(13).from, 12); assert.equal(I.stageFor(100).from, 24);
for (let i = 1; i < I.STAGES.length; i++) assert.equal(I.STAGES[i].from, I.STAGES[i - 1].to, '구간 연속');
I.LINKS.forEach(l => assert.match(l[1], /^https:\/\//));
console.log('info tests passed');
