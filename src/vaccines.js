/* 국가 필수 예방접종 표준 일정 요약 (질병관리청 표준예방접종일정 기준, 만 6세까지)
   from/to: 권장 접종 시기(개월). 실제 일정은 예방접종도우미(nip.kdca.go.kr)와 소아과에서 확인하세요. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.VACCINES = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var V = [
    ['bcg', 'BCG (결핵)', '1회', 0, 1],
    ['hepb1', 'B형간염', '1차', 0, 0.5], ['hepb2', 'B형간염', '2차', 1, 2], ['hepb3', 'B형간염', '3차', 6, 7],
    ['dtap1', 'DTaP (디프테리아·파상풍·백일해)', '1차', 2, 3], ['dtap2', 'DTaP', '2차', 4, 5], ['dtap3', 'DTaP', '3차', 6, 7], ['dtap4', 'DTaP', '4차', 15, 18], ['dtap5', 'DTaP', '5차', 48, 72],
    ['ipv1', 'IPV (폴리오)', '1차', 2, 3], ['ipv2', 'IPV', '2차', 4, 5], ['ipv3', 'IPV', '3차', 6, 18], ['ipv4', 'IPV', '4차', 48, 72],
    ['hib1', 'Hib (b형 헤모필루스 인플루엔자)', '1차', 2, 3], ['hib2', 'Hib', '2차', 4, 5], ['hib3', 'Hib', '3차', 6, 7], ['hib4', 'Hib', '4차', 12, 15],
    ['pcv1', '폐렴구균', '1차', 2, 3], ['pcv2', '폐렴구균', '2차', 4, 5], ['pcv3', '폐렴구균', '3차', 6, 7], ['pcv4', '폐렴구균', '4차', 12, 15],
    ['rv1', '로타바이러스', '1차', 2, 3], ['rv2', '로타바이러스', '2차', 4, 5], ['rv3', '로타바이러스', '3차 (로타텍만)', 6, 7],
    ['flu', '인플루엔자', '매년 (첫해 2회)', 6, 12],
    ['mmr1', 'MMR (홍역·유행성이하선염·풍진)', '1차', 12, 15], ['mmr2', 'MMR', '2차', 48, 72],
    ['var', '수두', '1회', 12, 15],
    ['hepa1', 'A형간염', '1차', 12, 23], ['hepa2', 'A형간염', '2차 (1차 후 6~12개월)', 18, 35],
    ['je1', '일본뇌염 (불활성화)', '1차', 12, 23], ['je2', '일본뇌염 (불활성화)', '2차 (1차 후 7~30일)', 13, 24], ['je3', '일본뇌염 (불활성화)', '3차 (2차 후 12개월)', 24, 36], ['je4', '일본뇌염 (불활성화)', '4차', 72, 84]
  ].map(function (a) { return { id: a[0], name: a[1], dose: a[2], from: a[3], to: a[4] }; });

  function addMonths(birth, m) {   // birth: 'YYYY-MM-DD'
    var d = new Date(birth + 'T00:00'), whole = Math.floor(m), day = d.getDate();
    d.setDate(1); d.setMonth(d.getMonth() + whole);
    d.setDate(Math.min(day, new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()));
    if (m > whole) d.setDate(d.getDate() + Math.round((m - whole) * 30.4));
    return d;
  }
  // done: { id: 'YYYY-MM-DD' } → 상태가 붙은 일정
  function schedule(birth, done, now) {
    now = now || new Date(); done = done || {};
    return V.map(function (v) {
      var start = addMonths(birth, v.from), end = addMonths(birth, v.to), st;
      if (done[v.id]) st = 'done'; else if (now > end) st = 'late'; else if (now >= start) st = 'due'; else st = 'soon';
      return { id: v.id, name: v.name, dose: v.dose, start: start, end: end, status: st, doneAt: done[v.id] || null };
    }).sort(function (a, b) { return a.start - b.start || a.name.localeCompare(b.name); });
  }
  return { list: V, schedule: schedule, addMonths: addMonths };
});
