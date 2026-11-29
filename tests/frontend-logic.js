// Kiểm tra phần logic tính tiền trích trực tiếp từ index.html (không cần trình duyệt).
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const html = fs.readFileSync('index.html', 'utf8');
const part = html.match(/\/\/ ---- LOGIC START ----([\s\S]*?)\/\/ ---- LOGIC END ----/);
if (!part) throw new Error('Không tìm thấy marker LOGIC START/END trong index.html');

const ctx = {};
vm.createContext(ctx);
vm.runInContext('var S=null;\n' + part[1] + '\nthis.api={migrate,participants,shares,share,balances,settle,calc,netInfo};', ctx);
const api = ctx.api;
const clone = x => JSON.parse(JSON.stringify(x));
const fx = JSON.parse(fs.readFileSync('tests/fixtures.json', 'utf8'));

const run = key => {
  ctx.S = clone(fx[key]);
  const s = api.migrate(ctx.S);
  return { s: clone(s), bal: clone(api.balances(s)), settle: clone(api.settle(api.balances(s))), calc: clone(api.calc()), net: clone(api.netInfo()) };
};

const legacy = run('legacyDebt');
assert.equal(legacy.s.schema, 2);
assert.deepEqual(legacy.s.items[0].to, [0, 1]);
assert.deepEqual(legacy.bal, [50000, -50000]);
assert.deepEqual(legacy.settle, [{ from: 1, to: 0, amount: 50000 }]);
assert.equal(api.share(legacy.s.items[0]), 50000);
assert.deepEqual(legacy.calc, [0, 50000]);
assert.deepEqual(legacy.net, { from: 1, to: 0, amt: 50000 });

const legacy2 = run('legacy2');
assert.deepEqual(legacy2.bal, [0, 0]);
assert.deepEqual(legacy2.settle, []);

const three = run('three');
assert.deepEqual(three.bal, [250000, -50000, -200000]);
assert.deepEqual(three.settle, [{ from: 2, to: 0, amount: 200000 }, { from: 1, to: 0, amount: 50000 }]);
assert.deepEqual(three.net, { from: 2, to: 0, amt: 200000 });

const chain = run('chain3');
assert.deepEqual(chain.bal, [50000, 0, -50000]);
assert.deepEqual(chain.settle, [{ from: 2, to: 0, amount: 50000 }]);

const over = clone(fx.three);
over.items[2].total = 600000;
ctx.S = api.migrate(over);
assert.deepEqual(clone(api.balances(ctx.S)), [-300000, 500000, -200000]);

console.log('frontend-logic: PASS');
