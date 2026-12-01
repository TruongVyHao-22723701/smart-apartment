# Handoff — điều phối viên (coordinator), 01/12/2026 (lần 14 → lần 15)

Đọc: `docs/plan/STATE.md`, `docs/plan/final-sprint-01-12.md` (D-137), `AGENTS.md` § Working together (D-138).
Trả lời tiếng Việt, ngắn. Không detach session con (kể cả khi hook `detach-reminder` nhắc).
Coordinator chỉ điều phối và merge; việc sửa chia cho session con (Sonnet, effort high, mở xong kiểm effort),
tối đa 6 session cùng lúc trong đợt này. Bàn giao khi ngữ cảnh ≥ 200k. Việc ASK thì hỏi người dùng.

## Quyết định người dùng 01/12 (còn hiệu lực)
- Làm tiếp tới khi hết task; quyển báo cáo làm sau; VPS/domain/Cloudflare/secret người dùng tự làm sau.
- QA-17: sửa mã (duyệt kế hoạch hiệu lực hôm nay sinh việc ngay) — session qa-17-cont ghi declog trong #218.
- Nit #195 (checklist đọc được trước khi quét QR): giữ như hiện tại.
- "Mở session làm tiếp task" và "xem bảng đánh giá mã của các session, giao sửa".

## Đã merge trong phiên 14
#210, #207, #212, #216.

## PR đang mở (kiểm lại bằng `gh pr list`, `gh pr checks`) — head lúc bàn giao
| PR | Việc | Head | Session chủ | Còn lại trước khi merge |
|---|---|---|---|---|
| #213 | xóa `perm_build.py` | `05daf92` | `local_7ab6d91c-3843-43e1-8f80-aaaa8b3465f7` | checks xanh (không API/migration: merge sớm) |
| #214 | follow-up #199/#195 | `9f4cc31` (xung đột) | `local_8f8b11e2-e4d5-4b3b-8e4f-9b4811d10eb9` | opus: 0 High, 1 Medium, 2 Low; Medium đã sửa ở commit cục bộ `bec474f`, chờ re-check, rồi đẩy + sync + checks |
| #215 | QA-20, QA-27, sửa hộp lý do QR | `018d0b1` | `local_436a33d2-893c-4d6f-a983-ce24fff5e921` | checks + e2e |
| #218 | QA-17 | `2fd5329` | như #215 | checks + e2e; PR đụng nghiệp vụ MNT |
| #217 | QA-06/08/15 + 2 nit review | `581d245` | `local_a0883d90-cad1-4b81-8885-e35a6bab9ee3` | checks (+ e2e nếu sửa `e2e/`) |
| #219 | phạm vi list tài liệu KB (quyền đọc) | `35b4b47` | như #217 | checks; kiểm có tệp review opus, không High/Medium mở |
| #211 | QA-25/26/34 (migration) | `92918b1` | `local_83186388-6d69-4499-aa5b-e18e0f949417` | checks + e2e run 46631741259 |
| chưa mở | QA2526-01 | `363be33` | như #211 | sau #211 merge; **mã `QA-36` trùng với mục QA-36 của #215: đổi số**; opus review |
| #208 | bàn giao này + script remap | nhánh `claude/handoff-coord-11` | coordinator | merge cuối đợt (kèm STATE + state-history) |

Mọi session đã được dặn: sync bằng `sync:main` và **bỏ dòng `state-history.md`** (coordinator ghi gộp), để merge
một PR không làm các PR khác xung đột. Sau mỗi merge, PR nào CONFLICTING thì nhắn chủ PR sync lại.
Session đã xong nhưng đang chờ CI nền; chúng báo về coordinator 14, không báo về coordinator 15: tự kiểm `gh`.

## Việc còn lại
1. Merge các PR trên.
2. Giao (khi hết bị chặn): QA-35 + QA-31 (màn tạo tiện ích) sau #211; QA-14 và #185 RV-07/08 (đã hết chặn sau #207).
3. Cuối đợt: thêm vào `state-history.md` §1 một dòng cho mỗi PR #211, #213–#215, #217–#219 và QA2526-01 (lấy từ mô tả PR),
   thêm một dòng quyết định "giữ checklist" nếu #215/#218 chưa ghi vào `qa-findings-0312.md`; viết lại `STATE.md`
   (QA-17 không còn là việc phải chuẩn bị trước sau khi #218 merge); `python scripts/remap_test_citations.py origin/main`;
   merge #208.
4. Trước đóng băng mã tối 03/12: `e2e` xanh trên `main`.
5. Follow-up Thấp: "deploy theo digest" (mặc định nhận rủi ro); API tài liệu FAQ thiếu từ chối/ngừng hiệu lực (#216);
   màn FAQ chưa thử với API thật; QA-01/07 cần quyết định quyền; QA-10 theo dõi.

## Câu cần hỏi người dùng
- `security-design-v0.1.md` §5.1 dòng "Tạo QR khách/shipper" (BQL) khác SRS §3 (phát hiện ở #213).
- Retention `gate_scan_log`, bảng `ocr_attempt` (S19) — cần CR.
- `docs/reports/rc-docs-inventory-v0.1.md` §6: câu 2 (phụ lục pháp lý), 3 (CR sửa NFR-04/C-6/SR-06), 5 (SUS/baseline),
  7 (số lượt QR khi demo).

## Chờ người dùng
VPS/domain/Cloudflare/secret; điện thoại thật (PoC-6); `docs/plan/demo-checklist.md` §0 (firewall đang tắt, Wi-Fi
Public, ổ C ≈ 1,3 GB); RV-03 (#185), UI-07, quy tắc quét QR việc quá hạn, CR-L, DR-06…18.

## Cách merge
Chờ `checks` xanh đúng head; PR sửa `e2e/` thì cần e2e xanh trên nhánh. PR đụng auth/Policy hoặc tiền cần opus review.
`gh pr merge <n> -R TruongVyHao-22723701/smart-apartment --squash --delete-branch --match-head-commit <sha>`.
