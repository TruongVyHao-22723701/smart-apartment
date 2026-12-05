# Bài học từ các session (rolling, ≤ 40 dòng, ≤ 5 KB)

Cập nhật bằng skill `session-retro`. Định dạng: `[tag] điều xảy ra → cách làm đúng`. Thêm dòng mới thì gộp hoặc bỏ
dòng cũ để giữ giới hạn. Bản đầy đủ đến 02/12/2026: `lessons-archive.md` (không nạp mặc định, chỉ `grep` khi cần).

## Token
- Mỗi lượt gọi mang ~80K token nền và gửi lại cả ngữ cảnh → ít lượt, ít đầu ra thừa; không `cat` nhiều tệp trong một lệnh.
- Log test/CI và diff dài → ghi ra tệp rồi `grep`/`tail`; diff xem `--stat` trước, bỏ tệp sinh.
- Review opus phải giới hạn số tool call và ghi tệp review trước khi trả lời; giao danh sách tệp và dòng cụ thể.
- Task lớn (API + web + test, hoặc tiền) → chia sẵn hai session hoặc giao web/test cho subagent ngay sau API.

## Tool và máy
- Read đúng đoạn trước khi Edit/Write. Script nhiều dòng hoặc có backtick → Write ra tệp rồi chạy; xem lại dấu `\`.
- Không `reset --hard`, force push, `--no-verify`, `taskkill node`; trong worktree dùng `git restore --source`, dừng bằng `TaskStop`.
- Worktree mới: DB riêng (`docker run` cổng riêng, sửa mọi URL trong `.env`), `npm run db:reset`, `set -a; . ../../.env` (thiếu thì test API bị skip im lặng).
- Một tiến trình test nặng tại một thời điểm, không hai vitest cùng DB; CI là cổng. `npx` hỏng vì `&` trong tên người dùng.

## Mã và test
- `deps:check` đọc chuỗi/JSDoc trùng tên bảng (kể cả `'ticket.triage'`) là truy cập chéo module → dùng hằng của module chủ; chạy ngay sau khi viết.
- Test song song chung DB: tự chèn dữ liệu riêng, không gọi job toàn cục, không dời `FixedClock` qua ngày (phiên hết hạn).
- Bảng mới: `sa_app` không DELETE ngoài allowlist → thu hồi mềm; thêm migration thì chạy `roles.test.ts`. Seed đổi → `db:reset` + `test/seed`.
- Migration đặt giờ UTC thật, sau migration mới nhất của main và nhánh đang mở (`ls db/migrations | tail -1`).
- Đổi nguồn vai trò hoặc thêm cổng nghiệp vụ → soát mọi nơi đọc `actor.assignments`, ai tạo được "bằng chứng", seed và e2e.
- Web: `headers` khai bắt buộc đặt ở `params.header`; không gọi API mà vai không có grant; hook test viết thân trong `{}`.
- Test web chập chờn: trạng thái do effect tạo thì `waitFor`; không reset cờ tải trong `onChange`; sibling không trùng `key`.

## Quy trình
- Merge chỉ khi `checks` xanh đúng `headRefOid` và không còn High/Medium; spec e2e mới phải chạy workflow `e2e` trên nhánh.
- Hai PR cần e2e: merge PR đã xanh trước, `sync:main` PR còn lại rồi chạy e2e một lần. Kết thúc PR: sync, retro, push một lần.
- PR song song cùng ghi decision log/QA → lấy mã sau khi sync, merge PR có mã trước.
- Nhận backlog/bàn giao: grep `main`, `docs/reviews/`, `gh pr view` trước (mục có thể đã làm hoặc bằng chứng nằm trong PR).
- Đề bài nói API "đã có" → grep route trước khi ước lượng. Nhánh tạo từ `origin/main` → `--unset-upstream` rồi push `-u`; tạo nhánh PR trước khi sửa tệp (worktree_guard chặn đổi nhánh khi dirty).
- [lỗi] `format:check; git commit` đẩy lên mã chưa format (hook không chạy prettier) → nối bằng `&&`; sửa tệp CRLF dùng Edit.
- [scout] haiku-scout giao 4–5 câu hỏi một lượt thì chạm trần 12 lượt, không nộp → mỗi scout tối đa 2 câu, ghi "nộp sau ≤ 8 tool call"; tra pháp lý thì đọc `docs/reports/legal-appendix-v0.1.md` trước khi tìm web.
- [lỗi] Sửa tệp CRLF bằng Python `str.replace` có `\n` → khớp trượt im lặng (thiếu import seed, opus bắt High) → `assert s.count(old)==1` cho mọi thay thế, hoặc dùng Edit; nạp thử `node -e "import('./x.mjs')"`.
- [quy-trình] Seed thêm dữ liệu chỉ cho demo online (kỳ, công nợ) → để ở hàm riêng gọi từ `online.mjs`, không đụng seed dev/CI/e2e; mốc thời gian cố định.
- [quy-trình] Ảnh UI đã đăng nhập: spec tạm `e2e/zz-*.spec.ts` (không commit) + `npm run e2e -- --grep` dùng seed/mật khẩu của runner; Windows giữ cổng 55448 thì đổi cổng cục bộ. Đổi palette toàn app: ánh xạ lại thang `teal-*`/`slate-*` trong `@theme`.
- Bộ sơ đồ lớn (05/12, DIAG-B): giao tác tử vẽ theo lô ngay sau khi chốt kiểu bằng 1 mẫu; tự đọc code trước khi giao đã tốn ~220k ngữ cảnh. Tác tử haiku/sonnet dừng ở giới hạn lượt, phải gửi tiếp.
- PlantUML activity: dùng chuỗi `if ... stop endif` + `-> [guard];` thay `elseif` dài; bỏ `ConditionEndStyle hline` vì làm vỡ nối giữa các làn.
- [quy-trình] 05/12 DIAG-A/B/C chạy song song đều tạo `_style.iuml` riêng → xung đột, phải render lại; tệp dùng chung thì merge trước rồi mới tách session. "Lệch SRS" tra `declog.py find` trước khi ghi là còn mở.
- [bỏ] Activity PlantUML: `elseif` ra lục giác (sai UML) → `if` nối tiếp; time event thêm hai ký hiệu xuống dòng sau nhãn. PR chỉ tài liệu: `sync:main` dừng ở `db:reset` khi worktree không có DB → `git merge origin/main` + `check.ps1`.
- [quy-trình] Ảnh UI đã đăng nhập: spec tạm `e2e/zz-*.spec.ts` (không commit) + `npm run e2e -- --grep` dùng seed/mật khẩu của runner; Windows giữ cổng 55448 thì đổi cổng cục bộ. Đổi palette toàn app: ánh xạ lại thang `teal-*`/`slate-*` trong `@theme`.
- [token] DIAG-A vẽ 46 sơ đồ trong một session thì vượt 250k trước khi mở PR → chia lô, mở PR nháp sau lô đầu rồi push tiếp; tệp kiểu dùng chung (`_style.iuml`) merge trước các nhánh song song.
- [lỗi] PlantUML component/deployment: `--co` trong nhãn thành chữ gạch ngang (viết `~--co`), dấu nháy trong nhãn cạnh bị hiểu là cardinality; sửa `.puml` bằng Python nhúng trong heredoc dễ trượt im lặng vì dấu gạch chéo ngược → dùng Edit và xem lại PNG.
