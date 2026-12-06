# Review — PR #291 trợ lý: phân loại ý định học, Gemini mặc định bật, học từ sử dụng (Claude opus-architect, 06/12/2026)

**Scope:** bảo mật/riêng tư và rủi ro cao của PR #291. Đã đọc: `assistant.controller.ts` (endpoint mới), `assistant.dto.ts`,
`assistant.service.ts` (`ask`, `answer`, `classify`, `toolsOf`, `viaLlm`), `intent/intent-learning.service.ts`,
`intent/intent.classifier.ts`, `intent/lr.ts` (phần train async), `retrieval/hybrid-index.ts` (diff), `knowledge.service.ts`
(diff hàng chờ), `control/control.service.ts` (diff), `llm/masker.ts`, `tools.ts` (hình dạng `data`), migration
`20261206091247_ai_assistant_intent_learning.sql`, `grants.ts` (2 action), diff `AGENTS.md`, `.env.example`, D-178 trong decision log.
**Branch + commit SHA reviewed:** `claude/assistant-ai-upgrade@8b3f80f` (worktree `assistant-b-scratch-0dc774`).
**Not reviewed:** tệp sinh (`openapi.json`, `api/schema.ts`, `platform/db/schema.ts`, `base-set.ts`, `intent-weights.ts`),
`ml/**`, giao diện web (`KnowledgePage.tsx`, `AssistantEvaluation.tsx`) ngoài phạm vi bảo mật, nội dung số liệu eval. Không chạy test
(D-137: CI `checks` là cổng).
**Rule:** không sửa tài liệu APPROVED. Phát hiện ghi ở đây; tác giả trả lời; người dùng quyết.

## Tóm tắt kiểm chứng
- FACT: cả 3 endpoint mới có `@RequireAction` đúng (`ai.assistant.manage` cho sửa nhãn; `ai.faq.configure` cho xem/huấn luyện lại)
  và gọi lại `policy.authorizeAction` trong service (`intent-learning.service.ts:132,183,210`). `grants.ts:32,37` khớp
  ADMIN_CSKH, BQL_HEAD / SYSADMIN. PR không đổi grants.
- FACT: `correct()` chỉ nhận dòng `role='assistant' AND feedback='down' AND tools='[]'` (`intent-learning.service.ts:143-144`),
  nên không sửa được câu có kết quả công cụ cá nhân; câu hỏi lấy từ `assistant_message` đã che và được che lại trước khi lưu.
- FACT: chỉ trợ lý gọi `externalLlmOn()` (grep toàn `apps/api/src`); OCR/A1 không bị mặc định L1 kéo theo. Kill Switch vẫn chặn
  (`control.service.ts:168`), `viaLlm` kiểm `contentsAreClean`, kiểm lại cờ trước mỗi bước, `budget.take()` trước mỗi lời gọi,
  timeout 15 s; thiếu khóa/429/timeout/lỗi đều về trả lời cục bộ (fail closed về phía mạng ngoài).
- FACT: kết quả công cụ gửi cho Gemini chỉ gồm mã phiếu, trạng thái, ngày, số tiền (không mô tả phiếu, không tên/căn) — `tools.ts:167-173`.
- FACT: migration chỉ THÊM (cột nullable + 2 bảng), grants SELECT/INSERT, không DELETE/UPDATE; unique `message_id` chặn sửa trùng
  (409). `retrain()` đặt `this.training` đồng bộ ngay sau khi kiểm, không có await xen giữa → không đua trong một tiến trình.
- FACT: `trainSoftmaxAsync` nhường event loop mỗi epoch (`lr.ts:97`).

## Findings
| ID | Severity (High/Medium/Low) | Location (file:line or §) | Finding | Evidence (FACT / SOURCE CLAIM / ASSUMPTION) | Suggested change |
|---|---|---|---|---|---|
| RV-01 | High | `AGENTS.md` § Active constraints (Gate 2 + "Still NOT approved"); `research/decision-log.md` D-178; `control.service.ts:23` | Đổi mặc định LLM ngoài từ L0 sang L1 là sửa một điểm thuộc Gate 2 APPROVED (D-053 ghi "external LLM OFF (L0)") và D-122 ("mặc định vẫn tắt"). D-178 ghi loại USER DECISION nhưng cột bằng chứng tự ghi "do coordinator chuyển (chờ người dùng xác nhận trực tiếp trên PR #291)". Lời agent chuyển không phải sự đồng ý của người dùng; đây là mục ASK (riêng tư + chi phí). | FACT: văn bản D-178 và diff AGENTS.md. | Không merge cho tới khi người dùng xác nhận trực tiếp trên PR (comment hoặc tin nhắn). Nếu chưa xác nhận: giữ `external_llm: 'L0'` và hoàn lại hai dòng AGENTS.md; giữ phần A/C. Sau khi xác nhận: sửa cột bằng chứng D-178 bằng `declog.py` (không sửa tay). |
| RV-02 | Medium | `assistant.service.ts:273` (`maskText(text)`), `llm/masker.ts` `findPii`/`contentsAreClean` | Câu hỏi gửi Gemini được che không truyền tên đã biết của người hỏi, dù masker được thiết kế nhận `names`. Tên viết không kèm danh xưng/"tôi là" (vd. "Nguyễn Văn An tầng 5 ồn quá") lọt qua, và cổng cuối `findPii` không kiểm tên. Mã này có từ D-173 nhưng trước đây bị L0 chặn mặc định; PR biến nó thành đường mặc định cho mọi câu hỏi. Văn bản lưu (`assistant_message`, `assistant_intent_example`) cũng bị ảnh hưởng y hệt. | FACT: đọc mã. ASSUMPTION: rủi ro thực tế thấp vì online chỉ có dữ liệu tổng hợp (D-116), nhưng D-022 cấm gửi PII bất kể. | Truyền `actor` full name (và tên thành viên hộ nếu có sẵn rẻ) vào `maskText(text, names)`; thêm kiểm tên đã biết vào cổng cuối (`contentsAreClean(messages, names)`). Thêm 1 test: câu chứa họ tên người hỏi không danh xưng → không có lời gọi ngoài. |
| RV-03 | Medium | `intent.classifier.ts` `INTENT_KNN` + `classifyVector`; migration (không UPDATE/DELETE trên `assistant_intent_example`); `intent-learning.service.ts:165-168` | Một lần sửa nhãn ở cosine ≥ 0,95 ghi đè hoàn toàn softmax (a = 1) cho mọi câu gần giống, áp dụng ngay cho mọi cư dân, và không có cách thu hồi: bảng chỉ thêm, unique theo `message_id` nên không sửa lại được, huấn luyện lại vẫn giữ kNN. Sửa nhầm (hoặc cố ý) `other_people`/`legal` → `rule_question` sẽ gỡ câu từ chối chính sách; dữ liệu người khác vẫn không lộ vì công cụ không nhận tham số, nhưng câu hỏi đi tiếp tới retrieval/Gemini. | FACT: đọc mã. ASSUMPTION: chưa có giới hạn quy trình (maker ≠ approver) cho sửa nhãn. | Tối thiểu: cấm đổi SANG nhãn ít chặt hơn khi mô hình đoán `other_people`/`legal` (hoặc yêu cầu QTHT duyệt), và thêm đường vô hiệu một mẫu (cột `active` + UPDATE cột đó, có audit). Có thể làm follow-up theo D-137 nếu RV-01 xong. |
| RV-04 | Low | `intent-learning.service.ts:143` | `correct()` không lọc `resolved_knowledge_id is null` như hàng chờ (`knowledge.service.ts:296`), nên sửa được câu đã rời hàng chờ. Cùng loại dữ liệu (đã che, không công cụ) nên không phải IDOR thật. | FACT | Thêm `and m.resolved_knowledge_id is null` cho khớp hàng chờ. |
| RV-05 | Low | `knowledge.service.ts` `queue()`; `intent-learning.service.ts:137-145` | Hàng chờ và sửa nhãn không giới hạn theo tòa: BQL_HEAD tòa A thấy/sửa câu (đã che) của cư dân tòa B. Có từ trước PR; PR mở rộng thêm một thao tác trên cùng phạm vi. | FACT: không có điều kiện tòa trong truy vấn. ASSUMPTION: chấp nhận được cho 2 tòa dữ liệu tổng hợp. | Ghi nhận; nếu cần, lọc theo tòa của người hỏi qua `assistant_conversation.user_id` → cư trú. |
| RV-06 | Low | `intent-learning.service.ts:209-223, 230-249` | Huấn luyện lại: khóa chỉ trong tiến trình (nhiều tiến trình API có thể chạy song song, chỉ sinh thêm dòng, vô hại); lần đầu nhúng toàn bộ câu tổng hợp ×2 (bản bỏ dấu) từng câu một, `intraOpNumThreads: 2` → chiếm cả 2 vCPU của VPS dùng chung prod + staging + PostgreSQL trong vài chục giây. | FACT: `onnx-e5.embedding.ts:75`. ASSUMPTION: thời gian ước lượng, chưa đo trên VPS. | `pg_try_advisory_xact_lock` cho retrain; nhường event loop giữa các lần nhúng (`setImmediate` mỗi ~16 câu) hoặc ghi rõ trên UI là chỉ chạy ngoài giờ demo. |
| RV-07 | Low | `intent-learning.service.ts:185-192` | `state()` lấy metrics từ dòng `assistant_intent_model` mới nhất KHÔNG lọc `embedding_version`, trong khi trọng số đang dùng có lọc → số trước/sau có thể không ứng với mô hình đang chạy. | FACT | Lọc theo `this.loaded.modelId` (hoặc `embedding_version`). |
| RV-08 | Low | `intent-learning.service.ts:109` | Trọng số đọc từ jsonb được ép kiểu `as LrWeights` không kiểm hình dạng (số lớp, số chiều); dữ liệu hỏng làm mọi câu hỏi lỗi → 503 toàn trợ lý. | FACT | Kiểm `classes` ⊆ `INTENT_LABELS` và độ dài vector = `embedding.model.dim`; sai thì giữ `INTENT_WEIGHTS` và log. |
| RV-09 | Low | `assistant.service.ts:396, 424-431` | `toolsOf` thêm công cụ khi xác suất nhãn `my_*` ≥ 0,3 kể cả khi nhãn đứng đầu là `rule_question`: người không phải cư dân hỏi nội quy có thể bị từ chối "chỉ dành cho cư dân", và cư dân mất phần trả lời nội quy (retrieval bị bỏ khi có công cụ). | FACT: đọc mã. | Chỉ xét nhãn phụ khi nhãn chính cũng là `my_*`; hoặc khi nhãn chính là `rule_question` thì vẫn retrieval. |
| RV-10 | Low | `assistant.service.ts` `classify()` → `learning.sync()` | Mỗi câu hỏi thêm một truy vấn chữ ký (2 subquery count/max). Nhỏ với tải hiện tại. | FACT | Tùy chọn: chỉ sync khi đã quá ~10 s từ lần trước. |
| RV-11 | Low | `.env.example:70`; `db/migrations/20261106180000_ai_control.sql:18` (COMMENT) | `.env.example` trích "D-177" (là quyết định vòng đời cư dân) thay vì D-178; COMMENT bảng `ai_control_event` vẫn ghi mặc định `external_llm=off (L0)`. | FACT | Sửa thành D-178; nếu RV-01 được duyệt, thêm `COMMENT ON TABLE` mới trong migration của PR (không sửa migration cũ). |

## Author response (filled by the other agent, one row per finding)
| ID | Decision (ACCEPT / REJECT / DEFER) | Reason (verified how) | Action / follow-up |
|---|---|---|---|
| RV-01 | ACCEPT | Người dùng xác nhận trực tiếp 06/12/2026 (D-179, nguyên văn "đồng ý bật Gemini mặc định, tri thức chung dự án"). | D-179 ghi bằng `declog.py`; giữ `external_llm` mặc định L1, L0 = QTHT tắt khẩn. |
| RV-02 | ACCEPT | Đọc mã + test. | `assistant.service.ts` `askerNames()` lấy họ tên người hỏi qua `PersonNameReader` (cổng công khai của `res`), truyền vào `maskText(text, names)`, che kết quả công cụ và cổng cuối `contentsAreClean(messages, names)`. Test: `assistant-masker.test.ts` (tên không danh xưng) + `assistant.test.ts` "asker's own name is masked". |
| RV-03 | ACCEPT (phần tối thiểu) | Đọc mã + test. | `correct()` trả 422 khi mô hình đoán `legal`/`other_people` và nhãn mới khác; test trong "D-178 C". Đường vô hiệu một mẫu (cột `active`) DEFER: follow-up sau bảo vệ. |
| RV-04 | ACCEPT | Đọc mã. | Thêm `m.resolved_knowledge_id is null` vào `correct()`. |
| RV-05 | DEFER | Có từ trước PR; 2 tòa dữ liệu tổng hợp, phạm vi tri thức toàn dự án theo D-179. | Follow-up nếu cần lọc theo tòa. |
| RV-06 | DEFER | Low; chỉ QTHT bấm, chạy nền. | Follow-up: advisory lock + nhường event loop khi nhúng. |
| RV-07 | DEFER | Low; chỉ một mô hình nhúng đang dùng. | Follow-up. |
| RV-08 | DEFER | Low; trọng số chỉ do tiến trình huấn luyện ghi. | Follow-up: kiểm hình dạng trước khi dùng. |
| RV-09 | DEFER | Low; ảnh hưởng chất lượng trả lời, không phải quyền. | Follow-up. |
| RV-10 | DEFER | Low, tải nhỏ. | Không làm. |
| RV-11 | DEFER | Low, chỉ chú thích. | Follow-up. |

## Re-check (reviewer, after fixes)
| ID | Verified fixed? (YES / NO) | Note |
|---|---|---|
| RV-01 | | |
| RV-02 | | |
| RV-03 | | |

## Needs the user
1. **RV-01 (ASK, chặn merge):** xác nhận trực tiếp "Gemini bật mặc định khi có khóa" (sửa Gate 2/D-122). Mặc định nếu chưa trả lời:
   giữ L0, merge phần phân loại ý định + học từ sử dụng.
2. **RV-03:** có cần người thứ hai duyệt khi sửa nhãn từ `other_people`/`legal` sang nhãn khác không? Mặc định: cấm đổi hai nhãn đó
   bằng kNN (chỉ QTHT qua huấn luyện lại), làm follow-up.

## Checkpoint
Done: review r1 tại `8b3f80f`, 1 High, 2 Medium, 8 Low. Decisions: không. Open: RV-01 cần người dùng; RV-02 nên sửa trước merge
(PII, không được hạ thành follow-up theo D-137). Next: tác giả trả lời bảng trên, reviewer re-check RV-01…RV-03.
