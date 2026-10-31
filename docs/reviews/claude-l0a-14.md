# Review — T08-L0A-14 fixture kỳ vọng NT-A (Claude, 31/10/2026)

**Phạm vi:** PR #48, toàn bộ diff `origin/main...codex/l0a-14-authz-fixture`: `tests/authz/fixtures/*.json` (18 tệp, 1520 dòng),
`tests/authz/fixtures/README.md`, `tests/authz/compare_fixture.py`. Đối chiếu với SRS §3 (`docs/requirements/srs-v0.1.md`),
`docs/design/permission-matrix.json`, security §3/§5.2/§14.1, api-contract §3, brief `slice-00-l0a.md` mục T08-L0A-14, D-050, D-099.
**Nhánh + commit đã review:** `codex/l0a-14-authz-fixture@8df103eb84ade80e3d80d49bc501183928a82790` (tag gợi ý `review-l0a-14-r1`).
**Không review:** mã Policy và harness (`apps/api/src/auth/policy/**`, `tests/authz/harness/**`) — PR không sửa chúng, đã review ở L0A-6;
không chạy `npm run test:authz` cục bộ (đĩa còn ít, không checkout nhánh); dựa vào log CI.
**Quy tắc:** không sửa tài liệu APPROVED. Reviewer ghi phát hiện; tác giả trả lời; người dùng quyết định.

## Kết quả kiểm (FACT, đo ngày 31/10/2026)

| Mục kiểm | Kết quả |
|---|---|
| (1) Độc lập với Policy | Fixture là JSON thuần, `compare_fixture.py` chỉ đọc ma trận + fixture, không import Policy. Diff không chạm `apps/api/src/auth/policy/**` hay `tests/authz/harness/**`. Ngoại lệ nhỏ về nguồn: L14-01, L14-03. |
| (2) Độ phủ | 145 action × 9 vai trò = 1305 cặp, đủ cả 1305 (khớp security §5.2 dòng "Quy mô"). 216 dòng `allow` (= 216 cặp được cấp), 1089 cặp bị từ chối. Ca ngoài phạm vi: 184 `other-building` → 404, 21 `other-unit` → 404, 10 `building` → 403 (action chỉ cấp project) = 215 = 216 − 1. Thiếu duy nhất `RESIDENT × ai.faq.ask` ngoài phạm vi: chấp nhận (không có đối tượng căn; FR-AI-09 kiểm ở NT-G5, S17). |
| (3) Đối chiếu mẫu | 50 dòng (PII, phí/thanh toán, QR D-099, Kill Switch D-050, lịch sử, BQT, SYSADMIN): 50/50 khớp SRS §3 + ma trận. Bảng dưới. Không thấy mâu thuẫn SRS §3 ↔ ma trận ngoài SEC-08 (a)/(c) (đã gắn nhãn PROPOSAL ở 20 dòng). |
| (4) 404 / 403 | Ngoài phạm vi tòa/căn → 404 đúng security §3 bước 5–6 và api-contract §3 (dòng 58, 69). Cặp không được cấp: không ghi `status` (harness nhận 403 hoặc 404) — xem L14-02. 10 dòng 403 cho action cấp project — xem L14-01. |
| (5) CI | `gh pr checks 48`: **pass** (run 41168279649). Log: `NT-A pairs run: smoke 21, slips 0; fixture L0A-14 1520, slips 0`; 5/5 tệp, 58/58 test. CI vẫn đặt `AUTHZ_ALLOW_MISSING_FIXTURE=1` (`.github/workflows/ci.yml:80`), nhưng preflight tìm thấy 18 tệp nên cờ không có tác dụng; bộ test fixture thật đã chạy. Gỡ cờ ở PR riêng sau merge. |
| (6) Mã Policy bị sửa | Không. |

### Mẫu đối chiếu (FACT: giá trị fixture; nguồn: SRS §3 hàng tương ứng + ma trận)

| Nhóm | Dòng (vai trò · action · scope → kỳ vọng) | Khớp |
|---|---|---|
| PII | KT `person.read` building → deny; KT `person.read_min` → allow; BQT/BV `person.read` → deny; RES `person.read_own` other-unit → 404 | Có |
| Bảo vệ | BV `vehicle.lookup` → allow, other-building → 404; BV `receivable.read` → deny; BV `vehicle.approve` → deny | Có |
| Phí / công nợ | RES `receivable.read_own` unit → allow, other-unit → 404; BQT `fee_summary.read` → allow, `receivable.read` → deny; KY `fee_notice.read` → deny; KT `fee_notice.approve` → deny; SYSADMIN `fee_notice.read` project → deny | Có |
| Thanh toán | TQ `payment.record` → allow, other-building → 404; BQL/SYSADMIN `payment.record` → deny; KT `adjustment.approve` → deny; BQL `adjustment.request` → deny; BQL `payment.payer_verify` → allow, KT → deny; BQT `adjustment.approve_bqt` → allow, `adjustment.approve` → deny | Có |
| QR (D-099) | BQL `access_pass.revoke` building → allow (`qr.json#43`), other-building → 404 (`#44`); HC `revoke` → deny, `read` → allow; BV/RES `revoke` → deny; RES `revoke_own` → allow, other-unit → 404; BQL `revoke_own` → deny | Có |
| AI control (D-050) | BQL `killswitch_activate` project → allow, building → 403; SYSADMIN `activate`/`release`/`flags_write` project → allow; BQL `release` → deny; HC/BQT `activate` project → deny | Có (xem L14-01) |
| Khác | BQT `ticket_summary.read` → allow; KY `asset_qr.scan` → allow, other-building → 404; BQL `audit.correct` → allow; SYSADMIN `audit.read` → allow, BQT `audit.read` → deny; BQT `period_close_summary.read` project → allow; RES `history.read_own` other-unit → 404, BQL → deny; RES `ai.faq.ask` unit → allow | Có |

## Phát hiện

| ID | Mức độ | Vị trí | Phát hiện | Bằng chứng | Đề xuất sửa |
|---|---|---|---|---|---|
| L14-01 | Low | 10 dòng `status: 403`: `control.json` (4, ví dụ dòng 28, 71), `period.json:28,106,212`, `system.json` (3); `README.md:24` | 10 dòng "vai gắn tòa gọi action chỉ cấp project ⇒ 403" ghi nguồn "security §3 bước 5–6", nhưng bước 5 nói sai phạm vi ⇒ **404**. Cơ sở thật của 403 là api-contract §3 ("thiếu action trong phạm vi hợp lệ ⇒ 403") + phạm vi `project` trong ma trận + quy tắc L6-10/AF-013 của Policy (PROPOSAL). README:24 lại ghi nguồn là "harness L0A-6", tức lấy theo phía Policy. | FACT: `grants.ts:8-11` trên main ghi quy tắc này là PROPOSAL (L6-10); security §3 dòng 43; api-contract dòng 57, 69. | Sửa `note` của 10 dòng: trích api-contract §3 + phạm vi `project` của ma trận, gắn nhãn "PROPOSAL L6-10"; README:24 bỏ "(harness L0A-6)", ghi nguồn tài liệu. Giữ nguyên kỳ vọng. |
| L14-02 | Low | 1089 dòng deny của cặp không được cấp (mọi tệp) | Không ghi `status`, harness nhận cả 403 lẫn 404, nên fixture không ghim quy ước api-contract §3 "thấy đối tượng nhưng thiếu action ⇒ 403". Hiện chỉ `policy.test.ts` (phía Policy) ghim điều này. | FACT: đếm phân bố `status` trong fixture; `nt-a.test.ts` chỉ so `status` khi có. | Thêm `"status": 403` cho các dòng không được cấp có đối tượng trong phạm vi (sửa cơ học), hoặc DEFER có lý do ghi trong README. Không chặn merge. |
| L14-03 | Low | `README.md:8`, `README.md:36` | Fixture khớp ma trận + phạm vi đúng 100% (0 khác nhau), và `grants.ts` cũng sinh từ cùng ma trận. Vì vậy NT-A kiểm logic phạm vi/quan hệ của Policy và việc `grants.ts` khớp ma trận, nhưng **không tự phát hiện được lỗi ánh xạ SRS → ma trận**. Phần độc lập đó chỉ đến từ người rà (NT-A2). Bảng thủ công và script mở rộng nêu ở README:8 không có trong PR, nên không kiểm lại được nguồn gốc. | FACT: chạy lại phép so sánh độc lập (đếm theo cặp/phạm vi) cho cùng kết quả; tôi rà 49 hàng SRS §3 với ma trận, không thấy mâu thuẫn ngoài SEC-08 (a)/(c). ASSUMPTION: bảng thủ công khớp README. | README nêu rõ giới hạn này, kèm danh sách hàng người dùng cần nhìn (mục "Cần người dùng", ý 3). Không bắt buộc commit script sinh. |
| L14-04 | Low (ngoài PR) | `docs/design/security-design-v0.1.md:337` | Ví dụ NT-A1 "BQT `ticket.close` bị chặn" nêu một action không có trong ma trận; fixture không thể có dòng này (harness coi action lạ là lỗi). Không phải lỗi của fixture. | FACT: `ticket.close` không có trong `permission-matrix.json`. | Chủ tài liệu security (Claude) sửa ví dụ thành action có thật (ví dụ BQT `ticket.update`) trong một PR tài liệu sau. Không chặn PR #48. |

Không có phát hiện High hoặc Medium.

## Phản hồi của tác giả (tác giả điền, mỗi phát hiện một dòng)

| ID | Quyết định (ACCEPT / REJECT / DEFER) | Lý do (đã kiểm thế nào) | Hành động / theo dõi |
|---|---|---|---|
| L14-01 | ACCEPT | Đối chiếu api-contract §3 và security §3 bước 5–6: ngoài tòa/căn là 404, còn 10 ca đang xét là thiếu action cấp project khi chỉ có vai tòa. Giữ phân loại PROPOSAL L6-10, không lấy Policy/harness làm nguồn. | Sửa note của đúng 10 ca trong control/period/system và README; không đổi kỳ vọng. |
| L14-02 | ACCEPT | 1089 ca deny chuẩn đều có scope unit/building/project và đối tượng trong phạm vi; api-contract §3 quy định thiếu action là 403. Không áp cho 205 ca ngoài tòa/căn (404). | Thêm status 403 cho đúng 1089 dòng; compare_fixture kiểm thiếu/sai status để không mất ghim; harness gốc kiểm mã thực tế. |
| L14-03 | ACCEPT | Rà lại nguồn và tính phụ thuộc: fixture khớp ma trận không chứng minh ánh xạ SRS → ma trận vì grants cũng dùng ma trận. Script/bảng thủ công không commit không đủ làm bằng chứng tái lập. | README nói rõ giới hạn và danh sách cần người rà NT-A2 (216 allow, 20 SEC-08, 10 project 403, QR D-099, ngoại lệ FAQ); không tự ghi người dùng đã nghiệm thu. |
| L14-04 | DEFER | Xác minh ticket.close không có trong permission-matrix; security §14.1 vẫn dùng ví dụ đó (sau CR-003 hiện dòng 340). Đây là tài liệu APPROVED ngoài allowlist task. | Giao L0A-13 ghi lệch cần CR theo queue §3.4b; đề xuất ví dụ BQT ticket.update, chỉ sửa security sau khi người dùng duyệt CR. |

## Kiểm lại (reviewer, sau khi sửa)

**Kiểm lại tại:** `main@b26b3d95b56a397db3a1057d54c9646f8e3dac1d` (gồm PR #61 `codex/l0a-14-lows@2332f0d` và PR #62 D-104/D-105), ngày 31/10/2026.
Cách kiểm (FACT): đọc diff PR #61; script đọc 18 tệp fixture ở main và ở `69c2ec3` (main trước #61), so bộ (role, action, scope, expected);
đếm phân bố `status`; chạy `PYTHONIOENCODING=utf-8 python tests/authz/compare_fixture.py` (Python thường, không cần Node/DB).

| ID | Đã sửa? (YES / NO) | Ghi chú |
|---|---|---|
| L14-01 | YES — đã xác minh | Đúng 10 dòng `status: 403` scope `building` có `note` mới: "api-contract §3 (403 thiếu action trong phạm vi hợp lệ); permission-matrix: action cấp project; PROPOSAL L6-10" — `control.json:31,78,157,236`, `period.json:31,118,237`, `system.json:71,150,229`. Không dòng 403 nào còn dẫn "security §3 bước 5". README:26-29 ghi 404 theo security §3 bước 5–6, 403 theo api-contract §3 + phạm vi project, nhãn PROPOSAL L6-10, "không lấy harness/Policy làm nguồn"; cụm "(harness L0A-6)" đã bỏ. Kỳ vọng không đổi (1520/1520 bộ giống `69c2ec3`). |
| L14-02 | YES — đã xác minh | Phân bố ở main: `allow` 216 (không status); `deny`+403 trong phạm vi 1099 = 1089 cặp không được cấp + 10 ca project (L14-01); `deny`+404 = 184 `other-building` + 21 `other-unit`. Không còn dòng deny thiếu status. `compare_fixture.py:74-78` bắt buộc 404 ngoài tòa/căn, 403 trong phạm vi, cấm status trên `allow`; README:30-31, 66-68 ghi rõ. Chạy script: 1305/1305 cặp, 1520 dòng, "Khác nhau: 0; thiếu: 0; lỗi: 0", exit 0. Ba control âm (bỏ status, đổi 403↔404) do tác giả báo ở README:98-100: SOURCE CLAIM, reviewer không chạy lại; logic ở dòng 74-78 khớp. |
| L14-03 | YES — đã xác minh | README:8-11 nêu NT-A "không tự phát hiện lỗi ánh xạ SRS → ma trận" vì grants cũng dùng ma trận, và không dùng bảng/script ngoài repo làm bằng chứng; README:46-50 liệt kê phần NT-A2 cần rà (216 allow, 20 SEC-08(a)/(c), 10 ca 403 L6-10, QR D-099, ca FAQ). Nhận xét nhỏ (không mở lại): README:49-50 và :94-95 vẫn ghi người dùng chưa nghiệm thu NT-A2/seed BQL global; sau PR #62 đã có D-104/D-105 nên câu này lỗi thời — sửa khi chạm README lần sau. |
| L14-04 | DEFER chấp nhận | `ticket.close` vẫn ở `docs/design/security-design-v0.1.md:340` (APPROVED, ngoài phạm vi PR fixture). Theo dõi tại `docs/handoff/codex/queue-l0a.md:135` (L0A-13: ghi lệch cần CR, không sửa security-design). Tại main hiện tại poc-results chưa ghi nhận — còn mở cho L0A-13; cần CR + người dùng duyệt trước khi sửa ví dụ (đề xuất BQT `ticket.update`). |

**Kết luận kiểm lại:** L14-01…L14-03 đã sửa và xác minh; L14-04 DEFER hợp lệ, theo dõi ở L0A-13. Không còn phát hiện mở trong phạm vi PR #48/#61.

## Cần người dùng

1. **BQL cần vai `global` để kích hoạt Kill Switch và đóng sổ kỳ** (quy tắc L6-10, PROPOSAL, fixture `control.json`/`period.json`).
   Nếu Trưởng/phó BQL chỉ được gán theo tòa, họ không kích hoạt được Kill Switch (D-050). Đây là vấn đề an toàn vận hành, không phải lỗi fixture.
   **Mặc định:** giữ quy tắc; dữ liệu seed gán Trưởng/phó BQL vai `global` (một BQL cho cả 2 tòa); ghi PROPOSAL vào decision log ở PR seed.
2. **SEC-08 (a) `profile.approve` và (c) `ticket.confirm_handover` của BQL** (20 dòng gắn nhãn PROPOSAL). **Mặc định:** giữ như security §5.2 cho tới khi người dùng xác nhận.
3. **Phần người cần nhìn tận mắt (NT-A2).** Không cần đọc cả 1520 dòng. Cần nhìn: (a) 216 dòng `allow`, đối chiếu từng hàng SRS §3;
   (b) 20 dòng SEC-08; (c) 10 dòng 403 cấp project; (d) các dòng QR D-099 `qr.json#41-48`; (e) quyết định bỏ ca `RESIDENT × ai.faq.ask` other-unit.
   Phần còn lại đều là deny mặc định, harness đã kiểm. **Mặc định:** chấp nhận dựa trên phần đối chiếu mẫu của review này nếu người dùng không muốn rà thêm.

## Kết luận

**Cập nhật quyết định người dùng sau review (31/10/2026):** người dùng trả lời
“Duyệt cả hai mặc định” cho câu hỏi NT-A2 và seed BQL. D-104 chấp nhận nghiệm thu
NT-A2 dựa trên kiểm mẫu của review này; không tuyên bố người dùng đã rà từng hàng
hoặc NT-A tự phát hiện lỗi ánh xạ SRS → ma trận. D-105 chốt seed `BQL_HEAD` ở
phạm vi `global`, một BQL cho cả hai tòa; mã seed L0A-11 đã đúng, không cần sửa.
Hai mục chờ người dùng tương ứng ở trên đã được giải quyết; SEC-08(a)/(c) vẫn
giữ nhãn PROPOSAL. PR #61 trả lời các Low vẫn cần reviewer re-check, PR #60/#61
không được tự merge và L0A chưa đóng. Xem [decision log](../../research/decision-log.md).

**Có thể merge** sau khi tác giả trả lời L14-01…L14-04. Cả bốn đều Low, không chặn merge theo D-092. CI xanh, đủ 1305 cặp, 0 ca lọt.
Sau khi merge: PR riêng gỡ `AUTHZ_ALLOW_MISSING_FIXTURE` (`.github/workflows/ci.yml:80`) và cập nhật ghi chú tạm trong `AGENTS.md` § Tooling.

## Checkpoint

- **Đã xong:** review PR #48 @8df103e; kiểm độ phủ, kiểm độc lập, đối chiếu 50 dòng mẫu, xem CI.
- **Quyết định:** không có (reviewer không quyết định).
- **Câu hỏi mở:** ba mục ở "Cần người dùng".
- **Bước tiếp:** Codex/tác giả trả lời các phát hiện → re-check → merge → PR gỡ cờ CI.
- **Kiểm lại (31/10/2026, main@b26b3d9):** L14-01/02/03 verified, L14-04 DEFER chấp nhận (L0A-13 ghi lệch cần CR).
  Còn mở: L14-04 ở L0A-13; câu lỗi thời về NT-A2/seed BQL trong README fixture (sau D-104/D-105).
