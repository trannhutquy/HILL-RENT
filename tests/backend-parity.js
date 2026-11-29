// Kiểm tra công thức backend khớp frontend và migration Sheet cho phòng 3 người.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const ctx = {};
vm.createContext(ctx);
vm.runInContext(fs.readFileSync('Code.gs', 'utf8'), ctx);
const clone = x => JSON.parse(JSON.stringify(x));

const items3 = [
  {total:300000,payer:0,mode:'equal',to:[0,1,2]},
  {total:200000,payer:0,mode:'equal',to:[0,2]},
  {total:50000,payer:1,mode:'pay',recv:0}
];
assert.deepEqual(clone(ctx.sharesOf_({total:300000,payer:0,mode:'equal',to:[0,1,2]},3)),[0,100000,100000]);
assert.deepEqual(clone(ctx.settle_(ctx.balancesOf_(items3,3))),[
  {from:2,to:0,amount:200000},
  {from:1,to:0,amount:50000}
]);

const carry = clone(ctx.carryItem_({from:2,to:0,amount:200000},'Kỳ 11/2026','2026-11-30',0));
assert.equal(carry.mode,'full');
assert.equal(carry.payer,0);
assert.deepEqual(carry.to,[2]);
assert.equal(carry.total,200000);

assert.deepEqual(clone(ctx.settle_(ctx.balancesOf_([
  {total:100000,payer:0,mode:'equal'},
  {total:50000,payer:1,mode:'pay'}
],2))),[]);

const src = fs.readFileSync('Code.gs','utf8');
assert.match(src, /const HEAD = \[[^\]]*'to'[^\]]*'recv'/);
assert.match(src, /his_ = \(\) => sheet_\('LichSu'[^\n]*'oJson'/);
assert.match(src, /function chRow_\(s,id,room\)\{[\s\S]{0,200}getRange\(1,1,n,14\)/);

console.log('backend-parity: PASS');
