# Bàn giao coordinator — chiều 05/12/2026 (sau deploy)

**Mốc:** code freeze 18h 05/12, trình bày GVHD 22h; phản biện 08–18/12.

## Đã xong (phiên coordinator này)
- Merge #235, #236 (QA-39 tổng nợ), #237, #245 (prompts + hướng dẫn deploy + handoff 04/12, 05/12), #246 (plan sơ đồ), #247 (biên bản kiểm thử online).
- **Staging** `https://staging.sa-chungcu.site` và **prod** `https://app.sa-chungcu.site` chạy `sha-ec2e4fa1114d`: prepare → edge → seed online → deploy ĐẠT,
  `/api/v1/ready` 200. Timer `sa-backup@prod|staging` bật; khôi phục thử prod ĐẠT 2 lần. Prod đi qua cổng D-098, có pre-deploy backup.
- Lỗi GHCR `denied` ở `images`: lỗi tạo package lần đầu, rerun là đạt (không phải quyền).
- Thanh toán cả 2 môi trường `PAYMENT_PROVIDER=mock`. Người dùng chọn SePay **Live** nhưng hoãn (tài khoản SePay Cá nhân, webhook
  `…/api/v1/payments/webhooks/sepay`, API Key, tiền tố `SA`, BIN MB `970422`; người dùng tự gõ số TK, khóa vào `staging.env`; README §11).
- Kiểm thử online (QA-ONLINE): 15 luồng, 9 Đạt, 6 Đạt có lưu ý, 0 Lỗi; phát hiện QA-45…QA-49 trong `docs/plan/qa-findings-0312.md`.

## Cách làm việc với VPS
Khóa admin `~/.ssh/sa_admin` (admin@163.227.231.120) không đọc `/srv/sa`, không dùng docker. Việc cần `sudo`: viết script vào scratchpad, `scp` lên
`/home/admin`, chạy trong tab terminal mới `ssh -t … "sudo sh …"` (người dùng gõ mật khẩu sudo). Script cho `sadeploy` phải chép ra `/tmp` trước
(`/home/admin` là 750). Deploy qua `gh workflow run deploy.yml -f environment=… -f action=… -f image_tag=sha-… [-f confirm="prod sha-…"]`.
Không đọc tab terminal của người dùng (có thể hiện mật khẩu seed).

## Đang mở
- **PR #248** (QA-ONLINE, sửa QA-45 câu giữ chỗ trang chủ nhân viên, 1 dòng web): CI xanh thì merge → `images` → deploy staging → deploy prod (trước 18h).
- **Lỗi mới UC-28 (DIAG-B phát hiện khi đọc code, chưa chạy thử):** giao ticket cho đơn vị ngoài chuyển phiếu sang "Đã phân công" nhưng không tạo
  work order; cập nhật tiến độ cần work order của người thao tác, kiểm bàn giao cần phiếu đang xử lý ⇒ phiếu kẹt. Xác minh trên staging, nếu đúng là mức Cao
  thì sửa trong PR nhỏ (module `tkt`) trước freeze hoặc ghi follow-up và tránh luồng này khi demo. Hỏi DIAG-B (`local_415d54d6-…`) chi tiết tệp/dòng.
- **Sơ đồ DIAG-01** (`docs/plan/plan-diagrams-full.md`), mỗi phiên tự mở PR docs, coordinator merge khi CI xanh:
  - diag-a `local_bf3397da-d9ee-4e1f-9006-c5580c850e8d`: UC-01…10 đã commit; còn UC-11…19, bp-01/02/03/15, `g1-g2.md`. Từng chạm hạn mức 5 giờ (mở lại 13:00).
  - diag-b `local_415d54d6-9d27-4207-8a50-cd88777ce791`: PAY-01, G4, G5 xong; chờ G3 rồi mở PR.
  - diag-c `local_bdb3bab2-38c5-4129-8485-c38c997f3d99`: UC-38…50, bp-11…14/16, Web Push/FAQ/kill switch, state, ERD theo module, component/deployment.
  - Ba PR cùng có thể tạo `docs/models/puml/detail/_style.iuml`: merge PR đầu, các PR sau `sync:main` lấy bản `main`.
- Không detach session con (memory người dùng), để báo cáo về coordinator.

## Người dùng còn làm
Xóa `/srv/sa/seed-prod.env`, `seed-staging.env` (sau khi cất mật khẩu) và `privatekey.txt`/`origincertificate.txt` trong Downloads; thử prod trên điện thoại
thật (PWA, QR); quay video dự phòng; slide PPT (chưa nháp, người dùng chưa trả lời có muốn Claude nháp không).

## Tiếp
1. #248 → deploy staging + prod. 2. Xác minh/sửa UC-28. 3. Merge 3 PR sơ đồ. 4. PR docs cập nhật `docs/plan/STATE.md` + 1 dòng `state-history.md` §1
(chưa làm cho đợt deploy 05/12) kèm tệp handoff này. 5. Nháp slide nếu người dùng đồng ý.
