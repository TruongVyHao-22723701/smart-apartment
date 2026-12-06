# Bàn giao: trợ lý trò chuyện (P1-3 mở rộng, D-173), nhánh `claude/gvhd-assistant` từ `main`

Phiên trước đã khảo sát, CHƯA viết mã. Đọc: tệp này; `modules/ai/control/control.service.ts` (DEFAULTS, `snapshot`, `change`, `AiRunGate`);
`modules/ai/embedding/embedding.port.ts` (có trên main, #278); `modules/ai/kb/{kb.service.ts (ask/search),retrieval.ts}`; `docs/plan/handoff-gvhd-b.md` mục
"Chạy local" (DB riêng cổng 5601, `npm ci` trong worktree, `.env` chép từ worktree khác, rate limit đăng nhập nằm trong RAM: khởi động lại API để xóa).
Yêu cầu của coordinator (người dùng duyệt 06/12): xem tin nhắn "CẬP NHẬT việc LLM/trợ lý" (5 điểm dưới đây là bản tóm tắt).

## Yêu cầu
1. `modules/ai/llm/**` (fetch, không thêm gói): chuẩn OpenAI-compatible `/chat/completions`; env `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL`
   (gợi ý `gemini-3.8-flash`), `LLM_TIMEOUT_MS` (15000), `LLM_DAILY_CALL_CAP` (200). Lỗi/timeout/vượt trần → quay về AI cục bộ. Thêm biến vào
   `.env.example` (rỗng) và workflow deploy (secret từ GitHub Environments). Không đưa key vào repo.
2. Cờ `external_llm` L0/L1 (hiện khóa 'L0' ở `control.service.ts` dòng ~92, 98 và `change`): trạng thái lạ/hỏng → 503 `AI_STATE_INVALID` (giữ nguyên),
   chỉ SYSADMIN bật (action `ai.control.flags_write`), audit, kill switch giữ nguyên. Cập nhật `control.dto.ts` và test `control.test.ts`.
3. Che dữ liệu trước khi gửi LLM: tên, SĐT, số căn, CCCD, email (module riêng `llm/masker.ts`, test kỹ). Không gửi ảnh. Tool chạy ở backend bằng service sẵn có theo quyền
   người hỏi (nợ, phản ánh, phí); tham số LLM không được chọn căn/người: luôn lấy từ actor; kết quả tool cũng che trước khi gửi lại LLM.
4. Trợ lý nhiều lượt có nhớ ngữ cảnh: bảng mới (chỉ thêm), gợi ý `assistant_conversation`, `assistant_message` (role, content, mode local|llm, citations jsonb,
   tools jsonb, feedback up|down, feedback_at, resolved_knowledge_id), `assistant_knowledge` (kind rule|fee|faq, title, body, embedding bytea, embedding_version,
   active, source manual|feedback, created_by/updated_by), `ai_llm_call_day(day date pk, calls int)` (đếm lời gọi nguyên tử, `calls < cap`).
   Tên migration theo giờ UTC thật; `GRANT ... TO sa_app` như `20261205234755_ntf_user_notification.sql`.
5. RAG hybrid BM25 (cài tay, trong RAM theo kho nhỏ) + e5 qua `EmbeddingPort` (nếu `available()` sai thì chỉ BM25), hợp nhất RRF; gộp thêm `KbService.search` nếu tiện;
   trích nguồn bắt buộc (LLM phải trả `[n]`; không hợp lệ → rơi về đoạn truy xuất). Gọi `AiRunGate.assertCanRun('a2')` trước khi chạy.
   `external_llm=L0` hoặc LLM lỗi: trả đoạn truy xuất + trích nguồn. Câu hỏi dữ liệu cá nhân ở L0: nhận ý định bằng từ khóa và trả bằng service nội bộ.
6. "Học được": BQL/CSKH thêm/sửa mục tri thức → lập chỉ mục embedding ngay; 👍/👎 mỗi câu trả lời; 👎 vào hàng chờ cho BQL viết câu trả lời chuẩn → thành mục tri thức mới.
7. Đánh giá: bộ ≥150 câu diễn đạt lại (khoảng 30 mục × 5), so chatbot cũ (`kb/retrieval.ts` / keyword-baseline) / truy xuất cục bộ / có LLM (LLM: NOT RUN nếu không có key);
   Recall@k, MRR, đúng nguồn, từ chối đúng; xuất số liệu cho trang "Đánh giá mô hình" (tìm bằng grep trong `apps/web/src`).
8. Ghi D-173 bằng `declog.py` (người dùng cho phép dán key qua chat để cài; key không vào repo; adapter đa nhà cung cấp; trần 200 lời gọi/ngày).
9. opus-architect review BẮT BUỘC phần tool theo quyền + che dữ liệu + cờ. PR riêng, KHÔNG tự merge. Test chạy không cần key (mock fetch).

## Quyền (Policy)
`ai.faq.ask` chỉ RESIDENT, `ai.faq.configure` chỉ SYSADMIN (grants.ts dòng 34-35): không dùng cho quản trị tri thức. Thêm action mới (ví dụ `ai.assistant.ask` cho
RESIDENT/ADMIN_CSKH/BQL_HEAD, `ai.assistant.manage` cho ADMIN_CSKH/BQL_HEAD). Sửa đồng bộ: `docs/design/permission-matrix.json`, `apps/api/src/auth/policy/grants.ts`,
fixture `tests/authz/fixtures/*.json`, chạy `npm run test:authz` (mẫu: commit 28207c0 `git show --stat`: app.module.ts, grants.ts, pii.ts, matrix, schema.ts, openapi.json, web schema).
Quy tắc nhánh: `deps:check` cấm module ai đọc bảng của module khác; dùng service sẵn có (nợ: pay, phản ánh: tkt, phí: fee) qua export của module đó.

## Web
Trang `/assistant` (chat nhiều lượt, trích nguồn, 👍/👎, thông báo rõ khi AI tắt/kill switch), trang quản trị tri thức + hàng chờ 👎 cho BQL/CSKH. Chỉ THÊM dòng vào
`App.tsx`/`AppShell.tsx`; giữ `/faq` cũ làm baseline đánh giá. Tuân `apps/web/src/ui/README.md` và `docs/design/ui-motion-direction-v0.1.md` §8.

## Trạng thái PR khác của phiên này
PR #279 (khai báo hộ) đã sửa xong finding opus Medium 1-2, đã `sync:main`, chờ CI + coordinator merge. Còn mở: Low 5 (tự duyệt qua personId), Low 6 (thời hạn lưu ảnh CCCD hồ sơ bị từ chối), ca test bảo mật bổ sung.

## Cập nhật nhà cung cấp (coordinator, người dùng chốt 06/12/2026)
Google Gemini chính thức (key từ Google AI Studio). Mặc định trong `.env.example` và config: `LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai/`,
`LLM_MODEL=gemini-3.8-flash`, `LLM_API_KEY=` (rỗng). Adapter vẫn theo chuẩn OpenAI-compatible để đổi nhà cung cấp. Ghi các mặc định này vào D-173.
Việc cần làm trước khi code tool calling: đọc ai.google.dev/gemini-api/docs/openai (phần function calling) và ghi NGÀY KIỂM vào D-173 / tài liệu
(chưa kiểm ở phiên này).
Ghi chú từ coordinator: `gemini-3.8-flash` đã kiểm chạy được qua endpoint OpenAI-compatible (HTTP 200, tiếng Việt). Key nằm trong `E:\SmartApartment\.env`
(`LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY`); chép 3 dòng sang `.env` của worktree khi cần thử thật, không in ra log/PR, không commit. Response có
`extra_content.google.thought_signature`: nhiều lượt tool calling phải gửi lại NGUYÊN message assistant (kể cả trường này). Sandbox shell chặn mạng ra ngoài: thử thật cần tắt sandbox.
Sửa tên secret (coordinator): là `LLM_API_KEY` (KHÔNG phải `GEMINI_API_KEY`), người dùng đã đặt trong GitHub Environments `staging` và `prod`. Mục (e): workflow deploy
phải đưa `LLM_API_KEY` vào env của API trên VPS đúng cách các secret khác đang đi (xem `ops/deploy/README.md` và workflow deploy). `LLM_BASE_URL`/`LLM_MODEL` không bí mật:
đặt mặc định trong config hoặc compose.

## Tiến độ phiên B3 (06/12, nhánh làm việc `claude/gvhd-assistant-b3`, push lên `origin/claude/gvhd-assistant`)
Nhánh `claude/gvhd-assistant` đang bị worktree B2 giữ: tạo nhánh cục bộ khác từ `origin/claude/gvhd-assistant`, push `HEAD:claude/gvhd-assistant`. Worktree đã `npm ci`, `.env` chép từ `gvhd-b2-24e64c` (DB cổng 5702, `sa-b2-db`), đã merge origin/main (#279, #280).
XONG (commit ec96f97; `tsc`, `deps:check`, `scripts/check.ps1` qua; CHƯA chạy test nào):
- Quyền `ai.assistant.ask` (RES, HC, BQL) / `ai.assistant.manage` (HC, BQL): matrix, `grants.ts` (sinh bằng `node tests/authz/harness/gen-grants.mjs`), fixture `tests/authz/fixtures/ai.json` (+171 dòng), `grants.drift.test.ts` (157 action, 233 cặp).
- Cờ `external_llm` L0/L1 (control.service/dto/test), `AiRunGate.externalLlmOn()`.
- `modules/ai/assistant/`: `assistant.{dto,service,controller,module}.ts`, `knowledge.service.ts` (CRUD, nhúng ngay, chỉ mục, hàng chờ 👎, resolve), `tools.ts` (3 tool không tham số, lấy căn từ cư trú của người hỏi, qua `DebtService`/`TicketService`/`NoticeService` đã export), `guard.ts` (chặn pháp lý/người khác + ý định từ khóa), llm/* (B2). Route: `GET assistant/status`, `POST assistant/ask` (RateLimit ai_ask), `GET assistant/conversations[/:id]`, `POST assistant/messages/:id/feedback`, `GET|POST assistant/knowledge`, `PATCH assistant/knowledge/:id`, `GET assistant/feedback-queue`, `POST assistant/feedback-queue/:id/resolve`, `GET ai/llm-status` (SYSADMIN). `app.module.ts` đã nối `AiAssistantModule`.
- Lưu ý `deps:check`: literal đúng `'role'`/`'unit'` bị đọc là tên bảng → dùng `'assistant_message.role'`.
CÒN LẠI (theo thứ tự):
1. Test backend (không cần key, mock `LlmClient` bằng `overrideProvider`): `assistant.test.ts` (tích hợp DB, mẫu `kb/kb.test.ts` + `control.test.ts`): cư dân hỏi nợ/phản ánh/phí (L0 → tool cục bộ), L1 + mock LLM (tool-call, trích nguồn `[n]` sai → rơi về đoạn truy xuất, trần ngày, lỗi → local, PII bị chặn không gửi), người khác không đọc được hội thoại, 👎 → hàng chờ → resolve → ask tìm thấy ngay, tool answer không vào hàng chờ, kill switch 403; unit test `masker`, `bm25`, `hybrid-index`, `guard`. Chạy riêng từng tệp (`npx vitest run <tệp>` trong `apps/api`, `set -a; . ../../.env`).
2. `npm run openapi && npm run api:client`; `npm run test:authz` (fixture mới).
3. Web: `/assistant` (chat nhiều lượt, trích nguồn, 👍/👎, báo AI tắt), trang quản trị tri thức + hàng chờ 👎 (BQL/CSKH), `AiControlPage` thêm công tắc `external_llm` L0/L1 + `GET ai/llm-status`; chỉ THÊM dòng vào `App.tsx`/`AppShell.tsx`; đọc `apps/web/src/ui/README.md`, `docs/design/ui-motion-direction-v0.1.md` §8.
4. Bộ thử ≥150 câu (~30 mục × 5) + script ghi `ml/out/assistant-metrics.json` (baseline `kb/evaluation.ts`/retrieval cũ vs hybrid cục bộ vs LLM = NOT RUN nếu không key; Recall@k, MRR, đúng nguồn, từ chối đúng); đưa số vào trang "Đánh giá mô hình" (grep `apps/web/src`).
5. Deploy: `LLM_API_KEY` (secret Environments) vào env API trên VPS (xem `ops/deploy/README.md`, workflow deploy, compose); `LLM_BASE_URL`/`LLM_MODEL` mặc định trong compose; `.env.example` rỗng; kiểm tài liệu Gemini function calling ghi NGÀY KIỂM.
6. D-173 qua `declog.py` (kiểm `declog.py find LLM` trước), STATE/state-history, `session-retro`; `npm run sync:main -- --push`; PR đúng template; `opus-architect` review (PII/quyền/tool/che dữ liệu/cờ); chờ CI xanh, không High → nhắn coordinator `local_0db9f6b1-6676-49e8-8117-9f87100629ce` "PR #N sẵn sàng". Không tự merge. Không in/nhập key.

## Tiến độ phiên B4 (06/12, worktree cool-chaum-8dc8a8, nhánh cục bộ `claude/cool-chaum-8dc8a8`, push `git push origin HEAD:claude/gvhd-assistant`)
XONG: việc (1) phần tích hợp: `apps/api/test/ai/assistant.test.ts` (10/10 qua trên DB cổng 5702; chạy: `set -a; . ../../.env; cd apps/api; npx vitest run test/ai/assistant.test.ts`; `.env` chép từ `gvhd-b2-24e64c`, đã `npm ci` + `db:reset`). Lưu ý: guard chặn câu có SĐT/email/mã căn (`hasIdentifier`, `@`) trước khi gọi LLM; chỉ tên riêng mới đi qua masker.
CÒN LẠI: (1) unit test `masker`, `bm25`, `hybrid-index`, `guard` (đặt cạnh nguồn trong `modules/ai/assistant/**`, chạy bằng `npx vitest run --config src/modules/ai/kb/vitest.config.mts <tệp>` hoặc mẫu `kb/vitest.config.mts`), rồi (2)…(6) như mục B3 ở trên (không đổi).

## Tiến độ phiên B5 (06/12, nhánh `claude/gvhd-assistant-final`, PR #285)
XONG: bộ thử 150 câu chạy được (`test/ai/assistant-eval.*`, timeout 180 s), số liệu `ml/out/assistant-metrics.json` + bản sao web, phần "Trợ lý trò chuyện" trên trang Đánh giá mô hình; biến `LLM_*` trong `compose.app.yaml`, README §4, `.env.example`; D-173; lint/typecheck/authz/test liên quan xanh; sync:main (giữ cả AiAssistantModule và AiTriageModule); PR #285 mở. Đang chờ CI `checks` và review opus.
CÒN: sửa High/Medium của opus nếu có; coordinator merge. e5 và LLM thật là NOT RUN (cần tệp model / khóa). Kiểm lại tên model mặc định Gemini khi có khóa.
