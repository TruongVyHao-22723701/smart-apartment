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
- PR song song cùng ghi decision log/QA → lấy mã sau khi sync, merge PR có mã trước.
- Nhận backlog/bàn giao: grep `main`, `docs/reviews/`, `gh pr view` trước (mục có thể đã làm hoặc bằng chứng nằm trong PR).
- Đề bài nói API "đã có" → grep route trước khi ước lượng. Nhánh tạo từ `origin/main` → `--unset-upstream` rồi push `-u`; tạo nhánh PR trước khi sửa tệp (worktree_guard chặn đổi nhánh khi dirty).
- [lỗi] `format:check; git commit` đẩy lên mã chưa format (hook không chạy prettier) → nối bằng `&&`; sửa tệp CRLF dùng Edit.
- [scout] haiku-scout giao 4–5 câu hỏi một lượt thì chạm trần 12 lượt, không nộp → mỗi scout tối đa 2 câu, ghi "nộp sau ≤ 8 tool call"; tra pháp lý thì đọc `docs/reports/legal-appendix-v0.1.md` trước khi tìm web.
- [lỗi] Sửa tệp CRLF bằng Python `str.replace` có `\n` → khớp trượt im lặng (thiếu import seed, opus bắt High) → `assert s.count(old)==1` cho mọi thay thế, hoặc dùng Edit; nạp thử `node -e "import('./x.mjs')"`.
- [quy-trình] Seed thêm dữ liệu chỉ cho demo online (kỳ, công nợ) → để ở hàm riêng gọi từ `online.mjs`, không đụng seed dev/CI/e2e; mốc thời gian cố định.
- [quy-trình] Ảnh UI đã đăng nhập: spec tạm `e2e/zz-*.spec.ts` (không commit) + `npm run e2e -- --grep` dùng seed/mật khẩu của runner; Windows giữ cổng 55448 thì đổi cổng cục bộ. Đổi palette toàn app: ánh xạ lại thang `teal-*`/`slate-*` trong `@theme`.
- [token] Việc lớn (bộ sơ đồ, chương khóa luận): giao tác tử theo phần tệp rời, đừng tự đọc nguồn (đã tốn >220k ngữ cảnh); tác tử dừng ở trần 30 lượt chưa báo cáo thì gửi tiếp bằng `SendMessage`; chia lô, mở PR sớm.
- PlantUML activity: chuỗi `if ... stop endif` + `-> [guard];`, không `elseif` (ra lục giác, sai UML); bỏ `ConditionEndStyle hline` (vỡ nối giữa làn).
- [quy-trình] Nhánh song song cùng cần tệp dùng chung (`_style.iuml`) → merge tệp đó trước rồi mới tách session. "Lệch SRS" tra `declog.py find` trước khi ghi là còn mở. Nhánh đã mở ở worktree khác → tạo nhánh cục bộ tên khác từ `origin/<nhánh>`, push `HEAD:<nhánh>`; phiên con bàn giao dở việc cơ học (đổi nhãn/hình) → điều phối tự sửa bằng script `assert count==1`, nhanh hơn giao lại. Hook `worktree_guard` bắt cả chữ "checkout" trong heredoc.
- [lỗi] PlantUML component/deployment: `--co` trong nhãn thành chữ gạch ngang (viết `~--co`), dấu nháy trong nhãn cạnh bị hiểu là cardinality; sửa `.puml` bằng Python nhúng trong heredoc dễ trượt im lặng vì dấu gạch chéo ngược → dùng Edit và xem lại PNG.
- [lỗi] `build_docx.py` bảng nhiều cột sinh cột cuối bề rộng âm mà không WARN → sau khi dựng, kiểm `w:gridCol` trong `document.xml`; "không WARN" chưa chứng minh bảng đọc được.
- [token] Một session ôm cả khảo sát + backend đa module (bảng, quyền, tệp, sự kiện) đã hết ~235k trước khi tới web → chia sẵn session API và session web; thêm quyền phải kèm fixture `tests/authz` và số đếm trong `grants.drift.test.ts`.
- (06/12, STANDOUT-01) `git checkout -b X origin/main` đặt upstream = `main`: `git push` trơn nhắm thẳng `main` (lần này bị từ chối vì non-ff). Luôn `git push -u origin HEAD:refs/heads/<nhánh>`. Đừng nối `git reset --soft HEAD~1` sau một `git commit` có thể bị hook chặn: commit hỏng thì reset lùi luôn nhánh về cha của `origin/main`.
- (06/12, STANDOUT-01) Cổng dữ liệu mở NYC/Chicago/Boston/Zenodo trả 403 từ máy này; GitHub (kể cả LFS qua media.githubusercontent.com) và UCI vào được: kiểm khả năng tải trước khi chọn ứng viên dựa trên dữ liệu.
- [dữ liệu] Tập kiểm định cùng mẫu với train cho 1,0 và không chọn được gì: tách val theo mẫu/mệnh đề sự cố, và đừng chỉnh thiết kế val sau khi đã thấy số test (nếu lỡ, ghi trung thực vào README).
- [công cụ] Khi cổng bàn giao (context-guard) chặn mở phiên mới vì phiên chạy do phiên khác giao, tự làm nốt phần nhỏ còn lại thay vì dừng; ghi tiến độ vào `docs/plan/handoff-*.md` trước.
- [ml] Trước khi đăng một số "trước" (FP 71–82%), kiểm xem nó thuộc mô hình nào và ngưỡng nào; so sánh công bằng cần cùng bộ cặp và cùng ràng buộc precision.
- (06/12, flagship) Lặp lại lỗi upstream ở trên: `git worktree add -b X <dir> origin/main` rồi `git push -u origin X` đã đẩy thẳng 4 commit lên `main` (bảo vệ nhánh không chặn vì push nhanh-tiến). Tạo nhánh bằng `git switch -c claude/<tên> --no-track origin/main`, kiểm `git rev-parse --abbrev-ref @{u}` không ra `origin/main`, và chỉ push `git push origin HEAD:refs/heads/claude/<tên>`. Đọc lessons.md trước khi push lần đầu của một nhánh mới.
- (06/12, dự báo nước) Lỗi push lên `main` lặp lần 3 vì không đọc lessons.md trước khi tạo nhánh; tự nhắc thôi chưa đủ, cần chặn bằng máy (hook `pre-push` từ chối `refs/heads/main`). Kỳ đã chốt khi chưa nhập số sinh dòng `missing` cho mọi đồng hồ: báo cáo theo "kỳ chốt mới nhất" phải bỏ qua kỳ không có giá trị dùng được.
- [lỗi] Gõ thừa `cat > tệp 2>/dev/null` trước heredoc làm lệnh treo chờ stdin 120 s → script nhiều dòng thì Write ra scratchpad rồi `python <tệp> <thư-mục>`; script sửa tệp CRLF luôn `assert count==1`.
- [quy-trình] Worktree không có node_modules: chạy prettier bằng `/e/SmartApartment/node_modules/.bin/prettier --write <tệp>` (tsc/eslint để CI); `cd` trong Bash đổi cả thư mục làm việc của phiên → dùng đường dẫn tuyệt đối.
- [quy-trình] `sync:main` cần Postgres (`db:reset`) và dừng ở bước regenerate khi worktree không có DB: PR không đổi API/DB/migration thì `git merge origin/main` rồi `git push origin HEAD:refs/heads/claude/<tên>`, ghi lý do vào Validation. Commit phải hết lỗi prettier, subject chỉ dùng type hợp lệ (không `style`).
- 07/12 review-spec: đọc code notebook Kaggle được bằng trình duyệt trong app (lấy `src` của iframe `__results__.html` rồi mở thẳng, trích `.input_area`); WebFetch thì không. Schema phải đọc từ `origin/main` (máy nhóm có lúc cũ hơn 49 PR).
- [quy-trình] (07/12, CI) Từ PR #323: CI chia job song song, `checks` chỉ là job cổng; PR chỉ sửa `*.md`/hình trong `docs/` bỏ build+test (~30 s). Repo đã bật auto-merge → mở PR xong chạy `gh pr merge N --auto --merge` rồi làm tiếp, gộp task nhỏ vào một PR. Nút cổ chai còn lại là test API (~130 s); muốn nhanh hơn thì `--shard` nhưng kiểm test chung DB trước. Đừng dùng `paths-ignore` cho PR tài liệu: check bắt buộc treo pending.
- [lỗi] (07/12) Coi tệp sửa dở trên máy là của người dùng mà không kiểm: phần lớn do session khác để lại và đã có trên `main` → trước khi stash/hỏi, so từng tệp với `origin/main` (`git show origin/main:<tệp> | cmp`); giống hệt thì bỏ bản máy rồi `merge --ff-only`. Khôi phục một tệp dùng `git restore`, không `git checkout --` (worktree_guard chặn).
- [phân-tích] (07/12 pivot) Spec viết trước khi đọc code dễ giả định sai về quy mô và cấu trúc: app chỉ hỗ trợ một dự án (`project.reader.ts` lấy id nhỏ nhất), `jump` xét trước `zscore` nên căn trống nhảy lên bắn `jump`. Trước khi chốt dữ liệu giả lập, kiểm reader dự án, thứ tự luật và CHECK của bảng đích.
- [công-cụ] (07/12 docs CR-012) Viết script vá bằng heredoc `python - <<EOF` có tiếng Việt làm hỏng chữ khi script lại chứa chuỗi chứa `\n` lồng; ghi script ra tệp bằng công cụ Write rồi chạy. `cd` trong Bash đổi luôn thư mục làm việc của cả phiên: dùng `cd <gốc> &&` ở mỗi lệnh. `dbml_split.py` sinh lại cả v3/v5 và v3 hỏng (inline ref tới `file_object`): chỉ giữ hình v6 khi chỉ thêm module mới.
- [quy-trình] (07/12 docs CR-012) Jar PlantUML MIT 1.2026.9 tải từ GitHub releases vào thư mục tạm ngoài repo (~18 MB, Java 17 ở `C:\Program Files\Java\jdk-17`); nhớ không dùng `java` mặc định (1.8).
