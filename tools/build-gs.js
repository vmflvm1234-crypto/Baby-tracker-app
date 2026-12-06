/* server/inbox.js + src/parser.js → server/Code.gs (Apps Script에 붙여넣을 한 파일) */
const fs = require('fs'), path = require('path'), R = p => fs.readFileSync(path.join(__dirname, '..', p), 'utf8');
const out = '/* 자동 생성 파일: npm run build:gs (원본 server/inbox.js, src/parser.js) */\n' +
  R('server/inbox.js').replace(/\nif \(typeof module[^\n]*\n?$/, '\n') + '\n/* ---- 문장 해석기 (src/parser.js) ---- */\n' + R('src/parser.js');
fs.writeFileSync(path.join(__dirname, '..', 'server', 'Code.gs'), out);
console.log('server/Code.gs ' + out.length + ' bytes');
