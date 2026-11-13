# Phân tích usage 12–13/11/2026 và đề xuất tối ưu

Nguồn: `scripts/usage_ledger.py --top 25` (toàn thời gian) + quét transcript từ 12/11 00:00 UTC; `get_usage` lúc 13/11 ~09:45 giờ VN.
Số tiền quy đổi API không dùng; quota Pro: cửa sổ 5 giờ 16%, tuần 11% (reset 18/11). FACT trừ khi ghi ĐỀ XUẤT.

## 1. Số liệu chính (từ 12/11 00:00 UTC)
| Mục | Giá trị |
|---|---|
| Tổng call / cache-read / cache-write / output | Opus 460 / 71,0M / 2,1M / 353k; Sonnet 557 / 81,5M / 2,1M / 365k |
| Cache-read chiếm | >97% token; output chỉ ~0,7M → chi phí = số call × độ dài ngữ cảnh |
| Session lớn nhất | S08-5 (Opus, 270 call, 57M cache-read) = 37% của cả ngày |
| Coordinator #5 (session này) | 236 call, 37M; ngữ cảnh 75k → 224k |
| Bù đợt 1 (Sonnet) | 204 call, 31,5M |
| Tool | Bash 419 call (đa số), archive 20, Grep 18, Read 13; kết quả tool chỉ 1,4 MB ⇒ tốn do số lượt, không do log dài |
| Nền mỗi call | ~92k token: tools hệ thống 43k, MCP 31k, system prompt 11k, memory 7k, skills 7k |
Toàn thời gian: hai session Opus chính 1065 và 974 call (272M, 167M cache-read) gấp ~3 lần mỗi worker Sonnet (xem lessons).

## 2. Nguyên nhân tốn
1. Nền 92k × mọi call. MCP 31k (8%) gồm Chrome, browser pane, scheduled-tasks, registry, visualize mà worker lát nghiệp vụ không dùng.
2. Session Opus dài (S08-5) chạy ngữ cảnh 200k+ trong 270 call; Opus tính nặng hơn trong quota.
3. Coordinator nhiều call nhỏ: lặp `gh pr view` từng PR, gỡ xung đột tài liệu thủ công. Vòng này gỡ `state-history.md`/`lessons.md`/`decision-log.md` ≥6 lần, đổi migration trùng timestamp 5 lần (mỗi lần ~4–6 call).
4. Session coordinator vượt 200k trước khi bàn giao (hiện 224k).
5. Worktree: 30 cái × 257–425 MB (`node_modules` từng cái) làm đầy ổ (E: 4,5 GB trống) khiến hai session khởi động thất bại và phải làm lại.

## 3. Đề xuất (có mặc định; ◻ = chưa làm)
| # | Việc | Ước lượng | Quyền |
|---|---|---|---|
| 1 | Skill `implement-business-slice` đọc `lessons.md` (PR này) | tránh lỗi lặp; +9 KB/session | AUTO ✔ |
| 2 | ◻ `.gitattributes`: `docs/plan/state-history.md merge=union`, `docs/plan/lessons.md merge=union` | bỏ phần lớn xung đột tài liệu giữa PR song song (≈5–10 call/vòng) | AUTO |
| 3 | ◻ Kiểm thứ tự migration trong `check.ps1`/CI: timestamp mới phải > mới nhất trên `origin/main` | bắt lỗi trước CI; bỏ vòng đổi tên | PROPOSE (đổi CI) |
| 4 | ◻ Tắt MCP không dùng cho session lát nghiệp vụ (Chrome, scheduled-tasks, registry, visualize) | −15…30k token/call ≈ −15–30% nền | ASK (cấu hình người dùng) |
| 5 | ◻ Lát tiền (S06–S08, S12-2, S14-3, S16) chạy Sonnet high + `opus-architect` review thay vì session Opus dài; Opus chỉ cho thiết kế/review | Opus ≈ 47% cache-read hôm nay | PROPOSE (đổi bảng `orchestration` §3) |
| 6 | ◻ Coordinator bàn giao ở 200k (hiện 250k); gom `gh pr view` thành một lệnh | −20% call coordinator | AUTO |
| 7 | ◻ Bật `auto_archive_on_pr_close` và xóa `node_modules` worktree cũ | tránh đầy đĩa; ổ C: chỉ còn 278 MB | ASK (setting) |
Không đề nghị cắt: review opus cho lát tiền/auth (đã bắt 4 Medium ở #161, 1 Medium ở #159, RV-08 ở #164).

## 4. Chưa đo được
Quota theo từng session (app chỉ báo theo cửa sổ), chi phí mỗi tính năng, tỉ lệ call lỗi hôm nay (ledger toàn thời gian: ~5–25 lỗi/session).
