const assert = require('assert'), W = require('../src/who.js');
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) <= e, m + ': ' + a + ' vs ' + b);
// WHO 표의 M(중앙값)은 50번째 백분위
near(W.percentile('w', 'm', 0, 3.3464), 50, 0.1, '남아 출생 중앙값');
near(W.percentile('w', 'f', 6, W.lms('w', 'f', 6)[1]), 50, 0.1, '여아 6개월 중앙값');
// WHO 표의 -2SD/+2SD → 약 2.3 / 97.7 백분위 (남아 1개월 몸무게: 3.4 / 5.8)
near(W.percentile('w', 'm', 1, 3.4), 2.3, 1.5, '-2SD');
near(W.percentile('w', 'm', 1, 5.8), 97.7, 1.5, '+2SD');
near(W.percentile('h', 'm', 0, 49.8842), 50, 0.1, '키 중앙값');
near(W.percentile('c', 'f', 12, W.lms('c', 'f', 12)[1]), 50, 0.1, '머리둘레 중앙값');
assert.ok(W.valueAt('w', 'm', 3, 97) > W.valueAt('w', 'm', 3, 50) && W.valueAt('w', 'm', 3, 50) > W.valueAt('w', 'm', 3, 3));
near(W.valueAt('w', 'm', 0, 50), 3.3464, 0.001, '역변환');
assert.equal(W.percentile('w', 'm', 70, 5), null);
console.log('who tests passed');
