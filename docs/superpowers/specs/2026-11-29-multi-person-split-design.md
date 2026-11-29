# Thiết kế: hỗ trợ phòng 3 người, mỗi khoản chọn chia 2 hoặc chia 3

Ngày: 29/11/2026 · Trạng thái: chờ duyệt

## 1. Ý định và lý do

Phòng thực tế đã tăng từ 2 lên 3 người. App hiện thiết kế cố định 2 người: mỗi khoản có một người trả và "người kia" chịu (`1 - payer`), chia đều là `tổng / 2`, tổng nợ kỳ là một cặp `A → B`, chốt kỳ chỉ mang sang một khoản nợ, trực nhật xoay `% 2`, Sheet có cột cố cho 2 tên.

Người dùng muốn: **giữ nguyên mọi khoản cũ đã chia 2 (kể cả kỳ đã chốt), còn khoản mới chọn được chia 2 hoặc chia 3.** Không tính lại quá khứ.

## 2. Mục tiêu / không làm / phải tránh

**Mục tiêu**
- Cấu hình phòng có 2 hoặc 3 tên; mỗi khoản chọn tập người được chia (đúng 2 hoặc cả 3).
- Tính nợ đúng với 3 người, hiển thị được nhiều lệnh chuyển tiền trong một kỳ.
- Dữ liệu 2 người cũ, kỳ đã chốt, hàng đợi offline và thông báo vẫn dùng được.
- Vẫn là PWA offline, không thêm thư viện/font CDN, giữ nguyên `id`/`onclick`/tên hàm cũ.

**Không làm (non-goals)**
- Không recompute nợ của kỳ cũ hay của các khoản đã ghi.
- Không làm đăng nhập hay gắn tên với từng máy/thiết bị; tên vẫn là cấu hình chung của phòng, thông báo vẫn gửi mọi máy trong phòng.
- Không đổi luồng tạo phòng / mời / token / Firebase / script property `SA`.
- Không đổi bản chất các mode chi hiện có, chỉ mở rộng ý nghĩa cho nhiều người.

**Phải tránh (anti-goals)**
- Máy còn chạy bản cũ (hoặc hàng đợi cũ) ghi đè danh sách 3 tên về 2.
- Biểu thức `1 - payer` trỏ sai người khi có index 2.
- Bắt người dùng xoá dữ liệu, tạo lại phòng, hay cài lại app.

## 3. Ràng buộc

- `index.html` là file duy nhất chứa UI/CSS/JS; `Code.gs` là bản lưu backend, phải dán lại vào Apps Script và deploy phiên bản mới (giữ nguyên link `/exec`) theo `AGENTS.md`.
- `localStorage`: `ttt`, `tttq`, `tttcfg`, `tttdev`, `tttpush`, `tttsynced` — giữ nguyên key, không xoá `tttq`.
- Các `id` bắt buộc giữ: `hero`, `hpay`, `hclose`, `scard`, `savg`, `slist`, `list`, `cnt`, `q`, `shcur`, `fab`, `sheet`, `msheet`, `qb`, `st`, `nav`, `toast`, `vcur`, `vcheck`, `vupd`, `diag`, `diagb`, `testb`, `inv`, `invbox`, `ic`, `iexp`, `rc`, `leave`, `notif`, `reset`, `n0`, `n1`, `payer`, `mode`, `val`, `prev`, `save`.
- Sau khi sửa: `sw.js` `V='ttt-v35'`, `index.html` `APP_V='ttt-v35'`, `APP_DATE='29/11/2026'`; commit + push; kiểm tra Pages serve bản mới.

## 4. Cách làm đã cân nhắc

| Cách | Mô tả | Đánh đổi | Chọn? |
|---|---|---|---|
| **1. Mỗi khoản chọn người được chia** | Item lưu `payer` + mảng `to` (2 hoặc 3 index). Form có ô "Chia 2 / Chia 3" + tick tên. | Sửa nhiều nhất (FE, Sheet, settle, hero), nhưng đúng ý "tuỳ chọn", chọn được cặp 2 bất kỳ, mở đường lên 4 người sau này. | **Có** |
| 2. Cờ `Chia 3` cố định | Mỗi khoản chỉ bật/tắt một cờ, tự chia cho cả 3 theo thứ tự tên. | Ít UI hơn nhưng không chia riêng được cặp bất kỳ; vẫn phải sửa nợ/hero/backend nên không tiết kiệm nhiều. | Không |
| 3. Tách 2 cặp nợ song song (A–B và A–C) | Giữ nguyên engine 2 người, chạy 2 lần. | Tận dụng code cũ nhưng không đối trừ được nợ chéo A→B→C, người dùng phải chọn "pair" trước khi ghi khoản, dễ nhầm. | Không |

Quyết định: **cách 1**. Không tính lại quá khứ (câu trả lời của người dùng).

## 5. Quyết định thiết kế chi tiết

### 5.1 Dữ liệu

- `S.names`: mảng 2..N tên. Bản này UI cho phép tới **3 người**; code viết tổng quát theo `names.length`.
- Item mới: `{id, name, total, payer, mode, val, date, note, to, recv}`.
  - `to`: mảng index người **chịu phần**. Khoản chi thường có chứa `payer` (người trả tự chịu phần của mình); khoản nợ mang sang thì không chứa `payer`. `shares()` luôn bỏ qua index `payer`.
  - `recv`: index người nhận, **chỉ dùng cho** `mode:'pay'`.
- Tương thích cũ: item không có `to` → `to = [payer, 1 - payer]` (**phải gồm cả `payer`** để `k = 2`; nếu chỉ lấy `1 - payer` thì `equal` sẽ thu full `total` thay vì `total / 2`); item `pay` không có `recv` → `recv = 1 - payer`. Kết quả tính toán phải **y hệt hiện tại** cho dữ liệu 2 người.
- `S.schema = 2`; state cũ không có field này coi là `1`. Hàm `migrate()` chạy ngay trước `render()` đầu tiên và sau mỗi `apply()`: chuẩn hoá `names`, `to`, `recv`, `cnt`, `schema`. Không ghi đè `tttq`.

### 5.2 Công thức (quyết định của người thiết kế, có thể sửa khi duyệt)

Thay `share(it)` (trả "số người kia chịu") bằng `shares(it)` trả map `{index: số tiền người đó nợ payer}`:

| Mode | Ý nghĩa mới với `k = to.length` |
|---|---|
| `equal` | Mỗi người trong `to` (trừ `payer`) nợ `total / k`. |
| `pct` | Mỗi người trong `to` (trừ `payer`) nợ `total × clamp(val,0,100) / 100`. |
| `fixed` | Mỗi người trong `to` (trừ `payer`) nợ `min(val, total)`. |
| `full` | `payer` không chịu; mỗi người còn lại nợ `total / (k - 1)`. |
| `none` | Không ai nợ (`{}`). |
| `pay` | `{recv: total}` — `payer` đã chuyển tiền cho `recv`. |

**Số dư có dấu** thay cho mảng `o` hai phần tử: `bal[i] = (được nhận) - (phải trả)`.
- Khoản chi: `bal[payer] += Σ shares`; mỗi `j` trong shares: `bal[j] -= shares[j]`.
- Khoản `pay`: `payer` là **người chuyển tiền (người nợ)**, `recv` là người nhận — khớp `openPay()` hiện tại. `bal[payer] += total`; `bal[recv] -= total` (nợ giảm ở cả hai đầu).
- Với dữ liệu 2 người, kết quả đối trừ phải khớp `net = o[1] - o[0]` hiện tại.

**Thuật toán chốt/hiển thị nợ** `settle(bal)`: tách người nợ (`bal < 0`) và người được nhận (`bal > 0`), sắp xếp giảm theo trị tuyệt đối, ghép lớn-nhất với lớn-nhất, lượng `min(|nợ|, được nhận)`, đẩy `{from, to, amount}`. Tối đa `N-1` lệnh. Làm tròn VND; lệnh cuối hấp thụ phần lẻ để tổng khớp.

### 5.3 Giao diện

- **Hero**: vẫn giữ `hero`, `hpay`, `hclose`. Khi có nợ: `.big` = tổng nợ đang tồn, bên dưới là danh sách dòng `avatar Tên → avatar Tên · số tiền` (từ `settle`), mỗi dòng là một lệnh chuyển. Thay `.bar`/`.split-row` 2 đầu bằng danh sách nhỏ từng người (phải trả / được nhận). `heroAnim` nhận `bal` + danh sách lệnh; reveal vẫn chỉ 1 lần. Khi hoà vốn: "Mọi người đã hoà vốn".
- **Form**: thêm ô "Chia cho ai" — nút `Chia 2` / `Chia 3`, danh sách tick tên (mặc định tick tất cả khi chọn Chia 3; khi Chia 2 tick `payer` + người được chia gần nhất). `payer` luôn nằm trong `to`. Khi `mode='pay'`, ẩn ô này, hiện select "Người nhận" (`recv`). Đổi nhãn: `% mỗi người chịu`, `Số cụ thể mỗi người`, `Người khác trả hết`, `Tự chịu`. `preview()` liệt kê "A chi X → B nợ Y, C nợ Z". `quickFill()` chép cả `to`/`recv`. Màu icon đổi theo `payer % palette` (tím, xanh mint, vàng, hồng).
- **Cài đặt**: card "Kỳ và tên" sinh input theo `names` (`n0`, `n1` giữ nguyên, thêm `n2`), nút Thêm người / Bỏ người (giới hạn 2–3). Chỉ cho bỏ **người cuối (index 2)** và chỉ khi: không khoản nào **kỳ hiện tại** dùng `payer/to/recv === 2`, và không trực nhật nào có `who0 === 2 || cnt[2] > 0 || doneBy === 2`. Kỳ đã chốt có snapshot tên riêng nên **không** chặn việc bỏ người. Nếu vi phạm, báo lý do cụ thể.
- **Danh sách chi / lịch sử / chi tiết kỳ / CSV / chia sẻ**: thay mọi `N[1-payer]` bằng `N[recv]` hoặc danh sách `to`; "người kia chịu" thành "mỗi người nợ"; `periodText` dùng danh sách `settle`. CSV giữ 8 cột cũ (cột 7 đổi nhãn thành "Số mỗi người nợ", vẫn là số, với dữ liệu 2 người giữ nguyên giá trị cũ), rồi nối thêm 3 cột: "Người được chia", "Người nhận", "Chi tiết nợ" (dạng `Tên: số; Tên: số`). Một khoản vẫn là một dòng.
- **Trực nhật**: `cnt` thành mảng độ dài `names.length`, `who` là index, lượt kế `who = (who + 1) % names.length`; nút "Đổi lượt" cho chọn người kế tiếp và **ghi vào `who0`** (dịch luôn chu kỳ về sau, giống toggle hiện tại), thay vì toggle 2 chiều.
- **Thống kê**: `Trung bình mỗi người/kỳ` chia cho `names.length`.
- **Text**: thay "Hai bên / cả hai máy / người kia" bằng "Mọi người / các máy trong phòng / người được chia".

### 5.4 Google Sheet / Apps Script (`Code.gs`)

Migration **bổ sung cột**, không xoá cột cũ:

| Sheet | Cột cũ giữ lại | Cột mới |
|---|---|---|
| `Phong` | A–E (`n0`, `n1` ở C,D) | `F = namesJson` (JSON mảng tên) |
| `DuLieu` | A–J | `K = toJson`, `L = recv` |
| `LichSu` | A–J (`n0,n1,o0,o1`) | `K = namesJson`, `L = oJson` |
| `TrucNhat` | A–M (`who0`, `cnt0`, `cnt1`) | `N = cntJson` |

- `names_()` ưu tiên `namesJson` nếu JSON hợp lệ độ dài ≥ 2; nếu không thì fallback C,D. `setSet_()` ghi cả B,C,D và F.
- `shareOf_()` giữ làm wrapper tương thích; thêm `sharesOf_()`, `balances_()`, `settle_()` **copy y hệt công thức frontend** (hai nơi phải cùng kết quả).
- `read_()`, `toRow_()`, `rowOf_()`, `rowAny_()`, `addItems_()`, `periodItems`, `close`, `balText_()`, `kiemTraTrucNhat_()` đọc/ghi cột mới với fallback cũ.
- `close`: ghi `oJson` = mảng `bal` có dấu (`credit − debt`); row cũ `o0,o1` quy đổi sang `bal = [o1 - o0, o0 - o1]`. Tạo **nhiều** khoản nợ mang sang theo `settle_`: mỗi lệnh `{from, to, amount}` thành một item `mode:'full'`, `payer = to` (người được nhận), `to = [from]` (người nợ), `total = amount`. Cách này khớp code cũ (`payer: net > 0 ? 0 : 1`) nên không đảo nợ.
- `choreSwap` nhận `b.who` và ghi vào `who0` (đổi người bắt đầu chu kỳ, các lượt về sau xoay theo người mới); client v34 gửi toggle thì fallback `1 - cũ`. `choreDone` dùng `cntJson`.
- `balText_()` trả nhiều dòng `A cần chuyển cho B X đ`.
- Sửa `saveToken_()` lọc thêm `String(d[i][3]) === room` (tránh máy cùng `dev` bị đổi phòng khi có 3 máy).
- Không chạy lại `chuyenDuLieuCu()` trên sheet đã có phòng.

### 5.5 Đồng bộ và an toàn dữ liệu

- `pushSet()` gửi `schema: 2` cùng `month`, `names`.
- `diff()` so sánh thêm `names` và `chores` (hiện chỉ so `items`) để người dùng thấy máy khác đổi thành viên.
- `apply()` vẫn server-wins, nhưng nếu state local `schema >= 2` mà snapshot về `names.length < 2` hoặc ngắn hơn local, thì **giữ names local** và xếp lại job `settings`.
- Khi đọc queue `tttq`, migrate job `settings`/`bulk` có `names` 2 phần tử theo schema mới trước khi gửi.
- Tất cả máy phải cập nhật bản v35 trước khi đổi tên/thêm người; thêm hint trong Cài đặt.

### 5.6 Kiểm thử

1. **Regression 2 người**: dữ liệu cũ (không có `to`/`recv`, `hist.o` độ dài 2, `cnt` độ dài 2) cho kết quả y hệt bản v34 — so sánh `net`, hero, CSV, nội dung thông báo.
2. 3 người: `equal`, `pct`, `fixed`, `full`, `none`, `pay`; kiểm tra tổng các `bal` bằng 0; settle đúng và ≤ 2 lệnh.
3. Chọn cặp 2 bất kỳ (A+C, không có B); sửa/xoá khoản có `to`; quick chip copy `to`.
4. Chốt kỳ 3 người → nhiều khoản mang sang; mở kỳ cũ vẫn hiện đúng.
5. Trực nhật 3 người: xoay vòng, "làm thay", "đổi lượt" chọn người.
6. Offline: thêm khoản khi mất mạng → `tttq` → flush → Sheet có `toJson`; hàng đợi cũ 2 người vẫn gửi được.
7. 3 máy/invite/token/phông báo; `balText_` nhiều dòng.
8. Mobile 390px, desktop, light/dark, `prefers-reduced-motion`; không lỗi console, không overflow.
9. `node --check`, `git diff --check`; bump v35; push; đợi Pages; xác nhận `sw.js` và font vẫn `200`.

## 6. Rủi ro đã biết

- Phải dán `Code.gs` mới và **deploy phiên bản mới** trong Apps Script; nếu quên, frontend v35 gửi `toJson` nhưng backend cũ bỏ qua → nợ sai.
- Máy còn dùng v34 có thể ghi đè `names`/`to` về 2 người; bắt tất cả máy cập nhật.
- Thêm cột làm tăng chiều rộng `getDataRange`; phải cập nhật mọi `getRange(..., 1, 10/13)` thành 12/14.
- Làm tròn VND có thể lệch vài đồng; quy ước lệnh cuối hấp thụ phần lẻ.

## 7. Phần để lại cho người lập kế hoạch

Chia công việc theo thứ tự: (1) migrate + công thức frontend, (2) UI form/hero/cài đặt, (3) backend + Sheet, (4) đồng bộ + text + export, (5) kiểm thử + version + deploy. Mọi thay đổi `index.html` và `Code.gs` phải giữ nguyên id/hàm cũ và logic 2 người.

## 8. Các câu reviewer hỏi và cách chốt

| Câu | Kết luận |
|---|---|
| Dấu khoản `pay`, `payer` là ai? | Code hiện tại xác nhận `payer` = người chuyển tiền. Sửa dấu thành `bal[payer] += t; bal[recv] -= t`; đây là bản đã hiệu đính ở §5.2. |
| Khoản mang sang lưu mode gì? | `mode:'full'`, `payer` = người được nhận, `to = [người nợ]` — khớp `payer: net > 0 ? 0 : 1` hiện tại. Mỗi lệnh settle là một item. |
| `oJson` lưu định dạng nào? | Mảng `bal` có dấu; row cũ quy đổi `bal = [o1-o0, o0-o1]`. |
| CSV với 2 người nợ? | Một khoản = một dòng; giữ 8 cột cũ + nối 3 cột chi tiết (§5.3). |
| "Đổi lượt" có dịch chu kỳ không? | Có: ghi `who0 = người chọn`, fallback toggle cho client v34. |
| Bỏ người thứ 3 khi nào? | Chỉ bỏ index 2, chỉ khi kỳ hiện tại và trực nhật không dùng index đó; kỳ đã chốt không chặn. |

Tất cả là quyết định của người thiết kế, không cần người dùng trả lời thêm. Nếu bạn thấy quy ước nào sai với thói quen dùng, sửa ngay trước khi duyệt bản này.
