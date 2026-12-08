/* Node 用の入口（ブラウザでは各ファイルを <script> で順に読む） */
require('./util.js'); require('./rules.js'); require('./model.js'); require('./solver.js'); require('./metrics.js'); require('./export.js'); require('./holidays-data.js'); require('./holidays.js'); require('./edit.js'); require('./demo.js');
module.exports = globalThis.Toban;
