# Review — Re-check G3-RV-01: FIFO Dư có sau đảo (opus-architect thay Codex, 06/11/2026)

**Scope:** `docs/design/data-model-v0.1.md` §5.2 (dòng 159), §5.3.1 (dòng 172–214, 13 ca), §5.4 (dòng 225, ràng buộc dòng đảo);
`docs/design/puml/seq-04-payment-reversal-move.puml` dòng 44–47 (kiểm tư vấn) và 102–138 (bước duyệt cuối dưới khóa);
đối chiếu nhanh `docs/design/dbml/smart-apartment.dbml` (`payment_txn` 756–771, `payment_assignment` 774–785, `ledger_entry` 837–848),
seq-03 dòng 45, seq-06 dòng 93. Finding gốc: `docs/reviews/codex-task-007-gate3.md` (G3-RV-01, dòng 26/34/83/93).
**Branch + commit SHA reviewed:** `claude/gracious-margulis-cace07@9fd281a20ca7ed9a2bf2b7e9e4dd302dbf958904` (= `main` lúc bắt đầu).
**Not reviewed:** chưa chạy PostgreSQL (trigger, UNIQUE, advisory lock, sequence); chưa đọc seq-05 ngoài dòng 89; không rà các
finding khác của Gate 3 (SQ-RV-03, AF-023, G3-RV-02/03). Không sửa data-model/seq-04 theo lệnh.
**Rule:** do not edit APPROVED documents. Report findings here; the author responds; the user decides.

## Kết luận

**G3-RV-01: ĐÓNG (YES).** Công thức mới (FIFO trên nguồn còn hiệu lực, loại cặp gốc/đảo, lớp bảo vệ `B − C ≥ 0` dưới khóa căn)
bảo đảm Dư có của căn **không âm sau mọi lần đảo**, với điều kiện các giả định §5.4/§6 đúng (mọi đường ghi `unit_credit` giữ khóa
căn; dòng đảo đúng số tiền; `credit_apply`/`refund` không vượt Dư có). Phản ví dụ của Codex nay bị chặn; 13 ca tính tay đều đúng;
mô phỏng ngẫu nhiên không tìm được ca âm hay ca lệch so với FIFO phát lại theo thời gian.
Còn **một Medium mới** (RC-01: căn `u` của giao dịch đã gán FR-PAY-04 chưa định nghĩa, có thể làm cả hai lớp kiểm đọc sai căn) và
năm Low. Đây là finding mới, không mở lại G3-RV-01; nên sửa trước khi code S08 (PAY).

## 1. Chứng minh ngắn (FACT từ công thức, suy luận của reviewer)

Ký hiệu như §5.3.1. Với ràng buộc §5.4 (dòng đảo = −gốc, cùng `unit_id`/`account`, mỗi dòng gốc đảo tối đa một lần), các cặp gốc/đảo
triệt tiêu, nên `B = ΣN + O⁺ − U` (`O⁺` = dòng dương loại khác, không tính là nguồn). Đảo `T` giảm `unit_credit` đúng `C`
(các dòng `unit_credit` của một `receipt` chỉ là `credit_in`).

- **Lớp FIFO qua** (`U ≤ P`): `ΣN ≥ P + C` ⇒ `B − C ≥ P − U + O⁺ ≥ 0`. Lớp bảo vệ dư thừa trên dữ liệu đúng (khớp câu ở dòng 188).
- **Lớp bảo vệ** kiểm trực tiếp `B_sau = B − C ≥ 0` dưới khóa ⇒ Dư có không âm sau đảo **kể cả khi dữ liệu vi phạm giả định**,
  miễn `B` và `C` đọc đúng căn (xem RC-01).
- **FIFO gộp = FIFO phát lại theo thời gian.** Bỏ mọi cặp gốc/đảo rồi chạy FIFO theo `id`: mỗi lần tiêu lấy nguồn cũ nhất còn dư, nguồn
  mới chỉ nối vào cuối, nên phần đã tiêu luôn là tiền tố của `N` có tổng `U`. Đảo nguồn chỉ được khi nguồn chưa bị chạm (`U ≤ P`), đảo
  dòng tiêu chỉ giảm `U`, nên phát lại không bao giờ "rút quá". Kết luận: `U ≤ P` ⇔ phần FIFO của `T` đã tiêu = 0, và
  `consumed_vnd = min(C, U − P)` đúng bằng phần FIFO đã tiêu (khi `N_T` liền nhau theo `id`, như mọi đường ghi hiện có).
- Lưu ý ngữ nghĩa: "phát lại như thể cặp đảo chưa từng có" nghĩa là sau khi đảo một dòng tiêu, tiền được **gán lại** (fungible).
  Xem RC-06 (ASSUMPTION cần người dùng xác nhận).

## 2. Tính tay lại phản ví dụ và 13 ca (đơn vị đồng)

Mọi số dưới đây tính tay theo đúng định nghĩa `R, N, K, C, m, P, U, B` ở dòng 176–186, rồi chạy lại cùng dữ liệu bằng script
(cột "Script"). Cột "Cũ" = công thức trước sửa (`S ≤ I_T − C`, cộng mọi `credit_in`/`credit_apply`/`refund` thô).

| Ca | Tính lại | Kết quả mới | Khớp tài liệu | Cũ |
|---|---|---|---|---|
| Phản ví dụ Codex = ca 8 | `R={id1}`, `N={id3}`, `C=30.000`, `P=0`, `U=20.000`; `B=10.000`, `B−C=−20.000` | 409, `consumed=20.000` (cả hai lớp chặn) | Có | cho đảo ⇒ Dư có −20.000 |
| 1 | `C=20.000`, `P=0`, `U=20.000` | 409, consumed 20.000 | Có | chặn |
| 2 | `U=10.000 > 0` | 409, consumed 10.000 | Có | chặn |
| 3 | `U=0 ≤ 0`, `B−C=0` | đảo được, `B` 20.000 → 0 | Có | cho |
| 4 | `C=0` | đảo được (Dư có không đổi) | Có | — |
| 5 | `m=id2`, `P=30.000`, `U=25.000 ≤ P`; `B−C=5.000` | đảo được, `B` 25.000 → 5.000 | Có | cho |
| 6 | tuần tự hóa: seq-04:102 và seq-06:93 cùng `pg_advisory_xact_lock(unit)`; `credit_apply` đọc `B` sau khóa | không âm | Có (ASSUMPTION: chưa chạy PG) | — |
| 7 | seq-04:113–118 ROLLBACK trước mọi INSERT | không có `payment_txn` mới | Có | — |
| 9 | đảo A: `P=0`, `U=0` ⇒ được. Sau đó `B=55.000`. Đảo B: `N={id3,id5}`, `m=id3`, `P=0`, `U=10.000`. Đảo D: `m=id5`, `P=40.000`, `U=10.000` | B: 409 (consumed 10.000); D: đảo được, `B` 55.000 → 30.000 | Có | công thức cũ **cho đảo B** (`10.000 ≤ 90.000 − 40.000`): không âm (`B` còn 15.000) nhưng sai FIFO |
| 10 | `R={id2}`, `K=∅`, `U=0 ≤ P=0` | đảo được, `B` 20.000 → 0 | Có | chặn thừa |
| 11 | `U=10.000 > 0` (refund là dòng tiêu) | 409, consumed 10.000 | Có | chặn |
| 12 | `N={id1 (adj), id2 (T)}`, `m=id2`, `P=20.000`, `U=20.000` | đảo được, `B` 30.000 → 0 | Có | cho |
| 13 | `R={id1}`, `N={id3}`, `U=0` ⇒ FIFO qua; `B=30.000−40.000+20.000=10.000`, `B−C=−10.000` | 409 nhờ lớp bảo vệ, consumed `min(20.000, 10.000)=10.000` | Có | cho |

Ca 13 cần fixture tắt trigger §5.4 (trigger sẽ từ chối dòng đảo −40.000); tài liệu đã ghi "fixture bỏ qua ràng buộc §5.4".

## 3. Ca thêm do reviewer thử

| Ca | Dữ liệu | Kết quả | Nhận xét |
|---|---|---|---|
| X1 đảo dòng tiêu xen kẽ | id1 +10.000 (A), id2 apply −10.000, id3 +10.000 (T), id4 apply −10.000, id5 đảo id2 +10.000 | `U=10.000 ≤ P=10.000` ⇒ đảo T được, `B` 10.000 → 0 | Không âm. Truy theo từng dòng thì id4 đã tiêu T; FIFO gộp gán lại id4 vào A. RC-06 |
| X2 dữ liệu hỏng, `C=0` | id1 +10.000, id2 đảo id1 −20.000 (lệch), đảo `T` chỉ có allocation | data-model: "C = 0 ⇒ không chặn"; seq-04:116 vẫn vào nhánh `B − C < 0` ⇒ 409 | Hai tài liệu lệch. RC-02 |
| X3 giao dịch đã gán (FR-PAY-04) | `payment_txn.unit_id = NULL`, căn lấy từ `payment_assignment`; dòng sổ cái ở căn thật | nếu `u` lấy từ `payment_txn.unit_id`: đọc 0 dòng ⇒ `C=0`, `B=0` ⇒ qua cả hai lớp, ghi đảo vào căn thật ⇒ có thể âm | RC-01 |
| X4 tái phân loại sinh từ tiền của T | nợ 80.000, T gạch 80.000; giảm phí 20.000 ⇒ reclass `credit_in` +20.000 (adj); đảo T (`C=0`) | đảo được; khoản về 80.000, Dư có 20.000 (hoặc đã tiêu) | Tổng ròng đúng (80.000 − 20.000 = 60.000 = phí sau giảm), Dư có không âm. Chỉ là cách hiển thị theo khoản; không cần sửa cho G3-RV-01 |
| X5 đảo nguồn cũ → tạo/tiêu/đảo nguồn mới | = ca 9 và mô phỏng | đúng | — |

## 4. Mô phỏng ngẫu nhiên (scratch, không commit)

Script `fifo_sim.py` (thư mục scratchpad của phiên, không trong repo): một căn, chỉ dòng `unit_credit`; thao tác ngẫu nhiên: nguồn
mới (`receipt` hoặc tái phân loại, hiếm khi hai dòng `credit_in` cho một nguồn), `credit_apply`/`refund` ≤ `B`, đảo một dòng tiêu,
đảo một nguồn theo quy tắc mới. So với mô hình tham chiếu "FIFO phát lại theo thời gian trên dòng còn hiệu lực".
Chạy 20.000 hạt giống × 60 bước, hai chế độ (06/11/2026):

| Chế độ | Lần thử đảo nguồn | Cho đảo | Chặn FIFO | Chặn chỉ nhờ lớp bảo vệ | Lệch với FIFO phát lại | Dư có < 0 | Công thức cũ: cho đảo mà âm / chặn thừa |
|---|---|---|---|---|---|---|---|
| Chỉ `credit_in`/`credit_apply`/`refund`/đảo | 313.385 | 167.869 | 145.516 | 0 | 0 (cả quyết định và `consumed_vnd`) | 0 | 21.951 / 45.727 |
| Thêm dòng "loại khác" ±  | 326.316 | 102.158 | 224.158 | 0 | không so (tham chiếu bỏ qua nguồn loại khác, chỉ chặn thừa như tài liệu nói) | 0 | 10.815 / 25.630 |

`trace_diff` (cho đảo nhưng truy theo từng dòng sẽ nói tiền của `T` đã bị tiêu, kiểu ca X1): 7.403 và 4.044 lần; xem RC-06.
Giới hạn: mô hình số trong bộ nhớ, một căn, không chạy đồng thời/PG; không phải test hệ thống.

## Findings

| ID | Severity | Location | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| RC-01 | Medium | data-model:176 ("căn `u` (căn của giao dịch gốc `T`)"); seq-04:102, 105 ("căn cũ"); DBML 774–785 | Chưa định nghĩa `u` cho giao dịch chưa định danh đã gán. `payment_txn` chỉ-thêm nên `unit_id` vẫn NULL, căn nằm ở `payment_assignment.unit_id`. Nếu lấy `u` từ `payment_txn.unit_id`: khóa sai, đọc 0 dòng, `C=0`, `B=0`, cả hai lớp qua, dòng đảo ghi vào căn thật ⇒ Dư có có thể âm và khóa căn không tuần tự hóa. | FACT: DBML `payment_assignment` (txn_id unique, unit_id) và data-model:137 nói phạm vi lấy từ `payment_assignment`; §5.3.1 và seq-04 không nói. Lỗ hổng là suy luận, chưa chạy. | Định nghĩa `u = COALESCE(payment_txn.unit_id, payment_assignment.unit_id)` và khẳng định mọi dòng `ledger_entry` của `T` có `unit_id = u` (lệch ⇒ lỗi kỹ thuật, không ghi). Tính `C` từ dòng `unit_credit` có `txn_id = T` **không lọc theo `u`** rồi so khớp. Thêm ca 14 (giao dịch đã gán, căn có Dư có đã tiêu ⇒ 409). |
| RC-02 | Low | data-model:186 ("`C = 0` ⇒ không chặn") vs 188; seq-04:113–119 | Khi `C = 0` mà `B < 0` (dữ liệu hỏng), seq-04 chặn qua nhánh lớp bảo vệ còn data-model nói không chặn. | FACT: alt seq-04 xét `B − C < 0` sau khi nhánh FIFO sai, không loại `C = 0`. | Chọn một và ghi rõ. Mặc định: lớp bảo vệ áp cả khi `C = 0` (chặn + log; sổ hỏng cần điều tra trước khi ghi thêm); sửa câu dòng 186 thành "không chặn theo lớp FIFO". |
| RC-03 | Low | data-model:180 | "Dòng `unit_credit` loại khác: âm ⇒ tính như dòng tiêu" có thể bị đọc là gồm dòng `reversal` (âm khi đảo `credit_in`), trái với dòng 178. Đếm thêm ⇒ chặn thừa. | FACT từ câu chữ; dòng 178 nói không tính cặp. | Ghi "loại khác = không phải `credit_in`, `credit_apply`, `refund`, `reversal`, và không thuộc `R`". |
| RC-04 | Low | data-model:159 | "Đảo một tái phân loại = hai bút toán ngược dấu cùng `reverses_entry_id`" đọc theo chữ là hai dòng trỏ cùng một id, trái `UNIQUE (reverses_entry_id)` và trigger cùng `account` (dòng 225). | FACT từ câu chữ. | "mỗi bút toán đảo trỏ `reverses_entry_id` về chân gốc của nó (chân `receivable` và chân `unit_credit`)". Nêu rõ khóa `N_T` cho đường này: `entry_type='credit_in'`, `adjustment_id` = tái phân loại, `txn_id IS NULL`. |
| RC-05 | Low | data-model:176 | "Thứ tự `id` trong một căn là thứ tự ghi" đúng khi sequence/identity `ledger_entry.id` dùng `CACHE 1` (mặc định PostgreSQL) và mọi INSERT `unit_credit` diễn ra **sau** khi giữ khóa căn. `CACHE > 1` cho mỗi phiên một khối id ⇒ có thể nghịch thứ tự. | ASSUMPTION (kiến thức PostgreSQL, chưa chạy). Cùng giả định đó ca 6 dựa vào. | Ghi thành ASSUMPTION trong §5.3.1; migration không đặt `CACHE` cho sequence này; thêm vào đối chiếu bất biến. |
| RC-06 | Low | data-model:190 | FIFO gộp gán lại tiền sau khi đảo một dòng tiêu (ca X1): T được đảo dù dòng tiêu tạo lúc T là nguồn duy nhất còn dư. Không làm Dư có âm và tổng ròng đúng, nhưng là cách hiểu "phần đã tiêu" của D-081 chưa được người dùng xác nhận. | FACT (mô phỏng: ca X1 và đếm `trace_diff`); hệ quả nghiệp vụ là ASSUMPTION. | Ghi rõ ngữ nghĩa: "phát lại FIFO trên dòng còn hiệu lực, tiền là fungible". Phương án (b) DEFER (thu hồi Dư có) phải dùng cùng ngữ nghĩa. Xem "Needs the user". |
| RC-07 | Low (ngoài phạm vi G3-RV-01) | DBML 768, 837–848; data-model:225 | DBML mới có note, chưa có chỉ mục `UNIQUE (reverses_entry_id) WHERE reverses_entry_id IS NOT NULL`; `payment_txn.reverses_txn_id` không unique nên đảo hai lần một giao dịch không có dòng sổ cái (chưa gán) không bị DB chặn; đảo lần hai giao dịch có dòng sổ cái sẽ lỗi 23505 thay vì 409. | FACT từ DBML. | Thêm hai UNIQUE một phần (`ledger_entry.reverses_entry_id`, `payment_txn.reverses_txn_id WHERE kind='reversal'`) khi đồng bộ DBML/migration S08; ánh xạ 23505 ⇒ 409. |

Quan sát ngoài phạm vi (không tính finding): §5.3 hàng "Thông báo chưa có thu" chỉ nói đảo `receivable`; nếu bản cũ đã có
`credit_apply` thì phải đảo **cả hai chân** (kể cả chân `unit_credit`), nếu không Dư có bị mất (không âm, nhưng mất tiền). Nên ghi một câu
khi viết S06/S08.

## Author response (filled by the other agent, one row per finding)

| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| RC-01 | | | |
| RC-02 | | | |
| RC-03 | | | |
| RC-04 | | | |
| RC-05 | | | |
| RC-06 | | | |
| RC-07 | | | |

## Re-check (reviewer, after fixes)

| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| G3-RV-01 | YES | Công thức mới chặn phản ví dụ; 13/13 ca tính tay khớp; mô phỏng không có ca âm/lệch. Không mở lại; phần còn lại tách thành RC-01…07. |
| RC-01…07 | — | Chờ tác giả. |

## Needs the user

- **RC-06 (nghiệp vụ, D-081):** khi một dòng tiêu đã bị đảo, tiền được gán lại theo FIFO (fungible) hay giữ gán theo từng dòng?
  Mặc định: **fungible** (công thức hiện tại; đơn giản, không làm Dư có âm, tổng ròng đúng). Chọn truy theo dòng sẽ cần bảng gán nguồn–tiêu.
- **RC-02:** lớp bảo vệ có áp khi `C = 0`? Mặc định: **có** (chặn + log).

## Checkpoint

Done: tính tay phản ví dụ + 13 ca, 5 ca thêm, mô phỏng ngẫu nhiên; kết luận G3-RV-01 ĐÓNG. Decisions: không có (không sửa thiết kế).
Open: RC-01 (Medium) và RC-02…07 (Low) chờ tác giả; RC-06, RC-02 chờ người dùng. Next: tác giả sửa §5.3.1/seq-04 cho RC-01…04
trước khi code S08; thêm ca 14 (giao dịch đã gán) vào bảng ca kiểm.
