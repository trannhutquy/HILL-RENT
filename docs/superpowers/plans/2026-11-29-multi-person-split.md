# Hỗ trợ phòng 3 người, chọn chia 2 hoặc chia 3 — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cho phép mỗi khoản chi chọn chia 2 hoặc chia 3 người, tính nợ đúng cho 3 người, giữ nguyên dữ liệu 2 người cũ và vận hành offline như hiện tại.

**Architecture:** Đổi `payer` đơn lẻ thành `payer` + mảng `to` (người chịu phần) và `recv` (người nhận khi `pay`); thay số nợ `o[1]-o[0]` bằng số dư có dấu `bal[]` rồi suy ra danh sách lệnh chuyển tiền `settle()`. Cùng công thức được cài lại trong `Code.gs`, lưu cột mới vào Sheet nhưng vẫn đọc được cột cũ. Migration chạy khi load state, không viết lại quá khứ.

**Tech Stack:** HTML/CSS/JS thuần trong `index.html`, Google Apps Script (`Code.gs`), Google Sheet, service worker (`sw.js`), kiểm thử bằng `node --check`, Node `vm` và browser evaluate trên `python -m http.server`.

**Spec:** `docs/superpowers/specs/2026-11-29-multi-person-split-design.md`

## Global Constraints

- Không thêm thư viện, font CDN hay build step; app vẫn chạy offline.
- Giữ nguyên mọi `id`, `onclick` và tên hàm JS hiện có. `share()` và `calc()` phải tồn tại sau khi đổi nội bộ.
- Giữ nguyên localStorage keys: `ttt`, `tttq`, `tttcfg`, `tttdev`, `tttpush`, `tttsynced`. Không xoá `tttq`.
- Dữ liệu 2 người cũ (không có `schema`, `to`, `recv`, `cnt` độ dài 2, `hist.o` độ dài 2) phải cho kết quả y hệt bản v34. Không tính lại khoản cũ hay kỳ đã chốt.
- Phiên bản đích: `sw.js` `const V='ttt-v35';` và `index.html` `const APP_V='ttt-v35',APP_DATE='29/11/2026'`.
- `sw.js` dùng network-first; danh sách `FILES` đã có 11 file font, không được bỏ sót.
- Mỗi task kết thúc bằng `git add -A`, commit tiếng Việt, `git pull --rebase origin main`, `git push origin main`, rồi `git status -sb` phải là `## main...origin/main`.
- `Code.gs` trong repo chỉ là bản lưu; muốn có hiệu lực phải dán vào Apps Script và deploy phiên bản mới giữ nguyên link `/exec`. Không đưa script property `SA` vào repo.

## Review Focus

5 tình huống dễ hỏng mà spec không nêu hết; mỗi dòng có test tại task tương ứng:

1. Dữ liệu 2 người cũ thiếu `schema/to/recv` bị coi là 3 người hoặc tính sai nợ → Task 1 test `legacyDebt` / `legacy2` phải ra `bal` và `settle` y hệt v34.
2. Khoản `pay` chiều sai (`payer` là người nhận) làm đảo nợ; trả thừa phải đổi dấu số dư → Task 1 test `three` có `recv` và test overpay.
3. Chốt kỳ 3 người tạo khoản mang sang kiểu `pay` hoặc đảo `payer`/`to` → Task 4 test `close` giả lập với fixture 3 người, kỳ vọng item `mode:'full'`, `payer` = chủ nợ.
4. Job `settings`/`bulk` cũ trong `tttq` mang `names` 2 phần tử ghi đè phòng 3 người → Task 5 test khởi tạo `tttq` cũ rồi flush.
5. Bỏ người thứ 3 khi còn nợ/trực nhật → Task 2 test nút bỏ bị chặn và nêu lý do; kỳ đã chốt không được chặn.

---

### Task 1: Nền dữ liệu và công thức tiền trong `index.html`

**Files:**
- Modify: `index.html` (khởi tạo `S` ~dòng 428, `share()`/`calc()` ~dòng 554-558, hook load trước `render()` đầu tiên)
- Create: `tests/fixtures.json`

**Interfaces:**
- Consumes: cấu trúc `S` hiện tại (`month`, `names`, `items`, `rem`, `hist`, `chores`).
- Produces: `migrate(state) -> state` (Mutate; chuẩn hoá `schema=2`, `names` tối thiểu 2, `to = [payer, 1-payer]` khi thiếu — bắt buộc để giữ `equal = total/2`, `recv = 1-payer` khi thiếu, `cnt` đủ dài); `participants(it) -> number[]`; `shares(it) -> {index: amount}` (không gồm `payer`; `pay` trả `{}`); `share(it) -> number` (tương thích: phần đầu tiên, `pay` trả `total`); `balances(state) -> number[]` (credit − debt); `settle(bal) -> {from,to,amount}[]`; `calc() -> number[]` (tổng nợ phải trả mỗi người, suy từ `settle`); `netInfo() -> {from,to,amt}|null` (lệnh đầu tiên, dùng để prefill `openPay`).

- [ ] **Step 1: Tạo fixture dùng chung**

```json
{
  "legacyDebt": {"month":"10/2026","names":["An","Bình"],"schema":1,
    "items":[{"id":1,"name":"Tiền trọ","total":100000,"payer":0,"mode":"equal","val":0,"date":"2026-10-01","note":""}],
    "rem":[],"hist":[],"chores":[]},
  "legacy2": {"month":"10/2026","names":["An","Bình"],"schema":1,
    "items":[
      {"id":1,"name":"Tiền trọ","total":100000,"payer":0,"mode":"equal","val":0,"date":"2026-10-01","note":""},
      {"id":2,"name":"Thanh toán","total":50000,"payer":1,"mode":"pay","val":0,"date":"2026-10-02","note":""}
    ],"rem":[],"hist":[],"chores":[]},
  "three": {"month":"11/2026","names":["An","Bình","Chi"],"schema":2,
    "items":[
      {"id":11,"name":"Tiền trọ","total":300000,"payer":0,"mode":"equal","val":0,"date":"2026-11-01","note":"","to":[0,1,2]},
      {"id":12,"name":"Nước","total":200000,"payer":0,"mode":"equal","val":0,"date":"2026-11-02","note":"","to":[0,2]},
      {"id":13,"name":"Thanh toán","total":50000,"payer":1,"mode":"pay","val":0,"date":"2026-11-03","note":"","recv":0}
    ],"rem":[],"hist":[],"chores":[]},
  "chain3": {"month":"11/2026","names":["An","Bình","Chi"],"schema":2,
    "items":[
      {"id":21,"name":"A trả cho B","total":100000,"payer":0,"mode":"equal","val":0,"date":"2026-11-01","note":"","to":[0,1]},
      {"id":22,"name":"B trả cho C","total":100000,"payer":1,"mode":"equal","val":0,"date":"2026-11-02","note":"","to":[1,2]}
    ],"rem":[],"hist":[],"chores":[]}
}
```

- [ ] **Step 2: Viết test browser failing**

Khởi động `python -m http.server 8765` từ thư mục repo, mở `http://localhost:8765/index.html`, rồi evaluate:

```js
(async()=>{
 const fx=await (await fetch('./tests/fixtures.json')).json();
 const r={};
 for(const k of ['legacyDebt','legacy2','three','chain3']){
  const s=migrate(JSON.parse(JSON.stringify(fx[k])));
  r[k]={schema:s.schema,bal:balances(s),settle:settle(balances(s)),to:s.items.map(i=>i.to||null),recv:s.items.map(i=>i.recv==null?null:i.recv)};
 }
 return r;
})()
```

Expected ban đầu: FAIL (`migrate is not defined`).

- [ ] **Step 3: Cài đặt hàm theo spec**

`shares(it)` với `k = participants(it).length`: `equal` → `total/k` mỗi người trừ `payer`; `pct` → `total*clamp(val,0,100)/100`; `fixed` → `min(val,total)`; `full` → `total/(k-1)`; `none` → `{}`; `pay` → `{}`. Làm tròn VND ở `balances()`, không làm tròn trong `shares()`. `balances()`: chi thường `bal[payer] += Σ shares`, `bal[j] -= shares[j]`; `pay` `bal[payer] += total; bal[recv] -= total`. `settle(bal)`: ghép nợ lớn nhất với chủ nợ lớn nhất, lệnh cuối hấp thụ phần lẻ. Gọi `migrate(S)` ngay trước lần `render()` đầu tiên; giữ `share()`/`calc()` là wrapper tương thích.

- [ ] **Step 4: Chạy lại test, kỳ vọng**

```
legacyDebt: schema 2, bal [50000,-50000], settle [{from:1,to:0,amount:50000}]
legacy2: schema 2, bal [0,0], settle []
three: bal [250000,-50000,-200000], settle [{from:2,to:0,amount:200000},{from:1,to:0,amount:50000}]
chain3: bal [50000,0,-50000], settle [{from:2,to:0,amount:50000}]
```

Thêm assertion overpay: với `three`, đổi item `id:13` thành `payer:1, recv:0, total:600000` → `bal = [-300000, 500000, -200000]` (`bal[0]` vượt thành nợ ngược lại). Chạy `node --check` trên phần `<script>` trích từ `index.html`.

- [ ] **Step 5: Commit**

```bash
git add -A && git commit -m "feat: them schema 3 nguoi va cong thuc tinh no da chieu"
git pull --rebase origin main && git push origin main && git status -sb
```

---

### Task 2: Form chọn người chia, hero đa lệnh, cài đặt thành viên

**Files:**
- Modify: `index.html` (form ~394-408; `vis()/cur()/preview()/add()/edit()/clear()/quickFill()` ~585-626; hero render ~559-568; card "Kỳ và tên" ~363-368, ~606-608; CSS `.flow/.bar/.split-row/.stat` ~125-144)

**Interfaces:**
- Consumes: `migrate`, `participants`, `shares`, `balances`, `settle`, `netInfo` từ Task 1.
- Produces: DOM ids mới `plabel`, `pt2`, `pt3`, `recv`; `cur()` trả thêm `to:number[]`, `recv:number`; `renderParticipants()` cập nhật checkbox; `hero` render từ `settle()`; `hpay` mở form với `recv` được prefill từ lệnh đầu; `S.names` có thể dài 3.

- [ ] **Step 1: Viết test browser failing**

Với fixture `three` nạp vào localStorage rồi reload, evaluate kiểm tra: tồn tại `#pt2`, `#pt3`, `#recv`; `#hero` có 2 dòng chứa "Chi" và "Bình" cùng số `200.000 đ` / `50.000 đ`; bấm `Chia 2` thì `#pt2` checked, `#pt3` unchecked; `cur().to` dài 2; bấm `hpay` thì `#recv.value === '0'`.

- [ ] **Step 2: Implement form/hero/cài đặt**

Giữ nguyên id cũ. `payer` luôn nằm trong `to`; `mode='pay'` ẩn `plabel`, hiện `recv`. Nhãn mode đổi theo spec. `preview()` liệt kê từng người nợ. Hero: `.big` = tổng nợ; danh sách lệnh `settle`; `heroAnim` nhận `bal` và lệnh. Cài đặt sinh input `n0/n1/n2`; bỏ người chỉ index 2 và kiểm tra điều kiện Review Focus #5 (kể cả `doneBy === 2`), báo lý do nếu chặn.

- [ ] **Step 3: Chạy test và kiểm tra giao diện**

Test Step 1 PASS. Thêm assertion: state có `hist` chứa khoản dùng index 2 nhưng kỳ hiện tại/trực nhật không dùng thì nút Bỏ người vẫn bật. Ngoài ra evaluate ở 390px và 1280px: không phần tử nào `scrollWidth > clientWidth`, không lỗi console; light/dark đúng. Với dữ liệu 2 người, hero vẫn chỉ 1 dòng `Bình → An`.

- [ ] **Step 4: Commit**

```bash
git add -A && git commit -m "feat: chon chia 2 hoac chia 3 tren form va hero"
git pull --rebase origin main && git push origin main && git status -sb
```

---

### Task 3: Danh sách, lịch sử, thống kê, trực nhật, CSV và chia sẻ

**Files:**
- Modify: `index.html` (`recent()` ~475, `renderHist()/viewHist()` ~489-524, `renderChores()` ~506-551, `renderStats()` ~628-639, `csvText()/periodText()/shareCur()` ~641-666)

**Interfaces:**
- Consumes: `shares`, `settle`, `balances`, `S.names` từ Task 1-2.
- Produces: `csvText(items,names)` với header 11 cột; `periodText(label,names,items,bal)` đa dòng; `renderChores()` xoay `% names.length` và cho chọn người khi đổi lượt.

- [ ] **Step 1: Viết test browser failing**

Nạp `three`, evaluate: `#list` chứa "Bình nợ 100.000 đ" và "Chi nợ 100.000 đ"; `csvText(S.items,S.names).split('\n')[0]` bằng `Ngày,Nội dung,Số tiền,Người chi,Cách chia,Giá trị,Số mỗi người nợ,Người được chia,Người nhận,Chi tiết nợ,Ghi chú`; `periodText(...)` có dòng `Chi cần chuyển cho An 200.000 đ`. Với `legacyDebt`, lịch sử kỳ cũ vẫn hiện đúng tên và số.

- [ ] **Step 2: Implement các surface còn lại**

Thay `N[1-it.payer]` bằng `N[recv]` hoặc danh sách `to`. CSV giữ 8 cột cũ, nối 3 cột mới, một khoản một dòng. `periodText` dùng `settle`. `Trung bình mỗi người/kỳ` chia cho `names.length`. Trực nhật: `cnt` mảng N phần tử, `who0` là index, "Đổi lượt" ghi `who0` người được chọn. Đổi text "Hai bên / cả hai / người kia".

- [ ] **Step 3: Chạy test**

Test Step 1 PASS. `node --check` sạch. Kiểm tra `chain3`: danh sách không hiện nợ giữa An và Bình (đã đối trừ), chỉ `Chi → An 50.000 đ`.

- [ ] **Step 4: Commit**

```bash
git add -A && git commit -m "feat: cap nhat danh sach, lich su, CSV va truc nhật 3 nguoi"
git pull --rebase origin main && git push origin main && git status -sb
```

---

### Task 4: Backend `Code.gs` và migration cột Sheet

**Files:**
- Modify: `Code.gs` (HEAD ~4, `dat_/his_/rom_/chr_` ~11-21, `cyc_/readChores_/shareOf_` ~24-37, `names_/setSet_/read_/toRow_/rowOf_/rowAny_` ~48-70, `create/upsert/settings/bulk/close/periodItems/chore*` ~97-162, `saveToken_` ~195-199, `balText_/kiemTraTrucNhat_` ~237-252)
- Create: `tests/backend-parity.js`

**Interfaces:**
- Consumes: công thức Task 1 (phải cho cùng số).
- Produces: `sharesOf_(it,n) -> number[]`, `balances_(d) -> number[]`, `settle_(bal) -> {from,to,amount}[]`, `carryItem_(cmd,label,today,seq) -> item` (item `{id,name,total,payer,mode:'full',val:0,date,note:'',to:[cmd.from],recv:cmd.to}`, id = `Date.now()+1+seq`); `names_(room)` đọc `namesJson`; `setSet_()` ghi B,C,D,F; `read_()` trả item có `to/recv`, hist có `namesJson/oJson`, chores có `cntJson`; `close()` gọi `settle_` rồi `cmds.map((c,i)=>carryItem_(c,label,today,i))`; `choreSwap` nhận `b.who`; `saveToken_` lọc room.

- [ ] **Step 1: Viết test parity failing**

`tests/backend-parity.js` dùng `vm.runInNewContext` với nội dung `Code.gs` (chỉ định nghĩa hằng/hàm, không gọi lúc load) rồi assert:

```js
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const ctx={};vm.createContext(ctx);vm.runInContext(fs.readFileSync('Code.gs','utf8'),ctx);
assert.deepEqual(ctx.sharesOf_({total:300000,payer:0,mode:'equal',to:[0,1,2]},3),[0,100000,100000]);
assert.deepEqual(ctx.settle_(ctx.balances_({names:['An','Bình','Chi'],items:[
 {total:300000,payer:0,mode:'equal',to:[0,1,2]},
 {total:200000,payer:0,mode:'equal',to:[0,2]},
 {total:50000,payer:1,mode:'pay',recv:0}
]})),[{from:2,to:0,amount:200000},{from:1,to:0,amount:50000}]);
 const c=ctx.carryItem_({from:2,to:0,amount:200000},'Kỳ 11/2026','2026-11-30',0);
 assert.equal(c.mode,'full'); assert.equal(c.payer,0); assert.deepEqual(c.to,[2]); assert.equal(c.total,200000);
```

Expected ban đầu: FAIL (`ctx.sharesOf_ is not a function` hoặc thiếu đối số).

- [ ] **Step 2: Implement backend**

Thêm cột: `Phong.F=namesJson`, `DuLieu.K=toJson`, `DuLieu.L=recv`, `LichSu.K=namesJson`, `LichSu.L=oJson`, `TrucNhat.N=cntJson`. Cập nhật mọi `getRange(...,10/13)` thành 12/14. `names_()` fallback C,D; `shareOf_` giữ wrapper; `close()` ghi `oJson = bal` và mỗi lệnh settle thành item `mode:'full', payer:to, to:[from]`; `balText_()` trả nhiều dòng; `choreSwap` ghi `who0`; `saveToken_` thêm điều kiện room. Không chạy `chuyenDuLieuCu()`.

- [ ] **Step 3: Chạy test parity và static**

`node --check Code.gs` sạch; `node tests/backend-parity.js` PASS. Thêm assert: `ctx.settle_(ctx.balances_({names:['An','Bình'],items:[{total:100000,payer:0,mode:'equal'},{total:50000,payer:1,mode:'pay'}]}))` bằng `[]`. Kiểm tra regex: `HEAD` chứa `'to'`, `his_` header chứa `'oJson'`, `chRow_` dùng `14`.

- [ ] **Step 4: Commit**

```bash
git add -A && git commit -m "feat: cap nhat Apps Script va schema Sheet cho 3 nguoi"
git pull --rebase origin main && git push origin main && git status -sb
```

---

### Task 5: Đồng bộ, hàng đợi, phiên bản và nghiệm thu

**Files:**
- Modify: `index.html` (`apply()` ~680-688, `diff()` ~736-752, `pushSet()` ~778, queue ~700-735, version ~794), `sw.js` (dòng 1)
- Modify: `docs/superpowers/specs/2026-11-29-multi-person-split-design.md` (nếu cần ghi chú deploy)

**Interfaces:**
- Consumes: `migrate` Task 1, backend Task 4.
- Produces: `apply()` gọi `migrate` và giữ names local nếu snapshot ngắn hơn; `diff()` so `names/chores`; `pushSet()` gửi `schema:2`; queue migrate job `settings/bulk`.

- [ ] **Step 1: Viết test failing cho queue cũ**

Seed localStorage `ttt` = fixture `three`, `tttq` chứa `{"settings":{"month":"10/2026","names":["An","Bình"]}}`; reload rồi evaluate: `S.names.length === 3` và job trong `tttq` đã được migrate lên 3 tên trước khi flush. Kỳ vọng ban đầu: FAIL.

- [ ] **Step 2: Implement đồng bộ và version**

`apply()` chạy `migrate()` sau khi nhận snapshot; nếu `names` về ngắn hơn local thì giữ local và xếp lại `settings`. `diff()` thêm `names`/`chores`. `pushSet()` gửi `schema`. Queue migration áp dụng cho `settings` và `bulk`. Đổi `APP_V='ttt-v35',APP_DATE='29/11/2026'` và `sw.js` `V='ttt-v35'`; giữ nguyên `FILES`.

- [ ] **Step 3: Nghiệm thu toàn cục**

Chạy lại Test Task 1-4. Kiểm tra browser desktop/mobile 390px, light/dark, `prefers-reduced-motion`, badge `#qb` khi có job, không lỗi console, không overflow. `git diff --check` sạch. Commit/push xong đợi ~1 phút rồi xác nhận `https://trannhutquy.github.io/HILL-RENT/sw.js` trả `ttt-v35` và `curl -o NUL -w "%{http_code}"` cho 2 file font đầu ra `200`.

- [ ] **Step 4: Checklist triển khai tay (không tự động được)**

Dán toàn bộ `Code.gs` vào Apps Script của Sheet → Triển khai > Quản lý bản triển khai > Chỉnh sửa > Phiên bản mới (giữ link `/exec`) → kiểm tra Sheet có cột `F/K/L/N` → báo tất cả máy mở app 2 lần để lấy v35 trước khi đổi tên/thêm người.

- [ ] **Step 5: Commit cuối**

```bash
git add -A && git commit -m "chore: hoan tat dong bo 3 nguoi va len phien ban v35"
git pull --rebase origin main && git push origin main && git status -sb
```

## Self-Review

- Spec §5.1-5.2 → Task 1; §5.3 → Task 2-3; §5.4 → Task 4; §5.5 → Task 5; §5.6 → Task 1-5; §8 → Task 1/3/4/5. Không có requirement nào thiếu task.
- Review Focus #1 → Task 1 Step 2/4; #2 → Task 1 Step 4; #3 → Task 4 Step 1 (assert `carryItem_` parity: `mode:'full'`, `payer` = chủ nợ, `to` = [người nợ]) và Step 3 (static); #4 → Task 5 Step 1; #5 → Task 2 Step 1/3.
- Tên hàm nhất quán: `shares`/`balances`/`settle` (FE) đối ứng `sharesOf_`/`balances_`/`settle_` (BE); `to`/`recv`/`schema` dùng cùng tên ở mọi task.
- `share()`/`calc()` được giữ wrapper nên mọi `onclick` và tên hàm cũ vẫn tồn tại.
