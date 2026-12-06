-- Up Migration
-- D-171/D-173 (nhận xét GVHD P1-3): trợ lý trò chuyện nhiều lượt, tri thức học được, đếm lời gọi LLM theo ngày.
-- Chỉ THÊM bảng. Câu hỏi của người dùng được CHE (tên, SĐT, số căn, CCCD, email) trước khi lưu: nhân viên đọc hàng chờ
-- 👎 không thấy PII (D-022). Không lưu ảnh. Câu trả lời dùng dữ liệu cá nhân (tools != []) không vào hàng chờ.

CREATE TABLE assistant_knowledge (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  kind varchar(10) NOT NULL CONSTRAINT assistant_knowledge_kind_check CHECK (kind IN ('rule', 'fee', 'faq')),
  title varchar(200) NOT NULL CONSTRAINT assistant_knowledge_title_check CHECK (length(btrim(title)) > 0),
  body text NOT NULL CONSTRAINT assistant_knowledge_body_check CHECK (length(btrim(body)) > 0 AND length(body) <= 4000),
  -- float32 little-endian, chuẩn hóa L2; null khi chưa có mô hình nhúng (chỉ BM25).
  embedding bytea,
  embedding_version varchar(60),
  active boolean NOT NULL DEFAULT true,
  source varchar(10) NOT NULL DEFAULT 'manual' CONSTRAINT assistant_knowledge_source_check CHECK (source IN ('manual', 'feedback')),
  created_by bigint REFERENCES user_account (id),
  updated_by bigint REFERENCES user_account (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT assistant_knowledge_embedding_check CHECK ((embedding IS NULL) = (embedding_version IS NULL))
);
COMMENT ON TABLE assistant_knowledge IS 'D-173: mục tri thức do BQL/CSKH thêm hoặc sinh từ câu 👎; công khai trong dự án, không chứa PII. Không xóa dòng: tắt bằng active=false.';
CREATE INDEX assistant_knowledge_active_idx ON assistant_knowledge (active, id);

CREATE TABLE assistant_conversation (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES user_account (id),
  title varchar(120) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE assistant_conversation IS 'D-173: một cuộc trò chuyện của đúng một tài khoản; chỉ chủ tài khoản đọc.';
CREATE INDEX assistant_conversation_user_idx ON assistant_conversation (user_id, updated_at DESC);

CREATE TABLE assistant_message (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  conversation_id bigint NOT NULL REFERENCES assistant_conversation (id),
  user_id bigint NOT NULL REFERENCES user_account (id),
  role varchar(10) NOT NULL CONSTRAINT assistant_message_role_check CHECK (role IN ('user', 'assistant')),
  content text NOT NULL CONSTRAINT assistant_message_content_check CHECK (length(content) <= 8000),
  -- Chỉ dòng assistant: cách trả lời và kết quả.
  mode varchar(10) CONSTRAINT assistant_message_mode_check CHECK (mode IN ('local', 'llm')),
  outcome varchar(10) CONSTRAINT assistant_message_outcome_check CHECK (outcome IN ('answered', 'refused')),
  citations jsonb NOT NULL DEFAULT '[]'::jsonb,
  tools jsonb NOT NULL DEFAULT '[]'::jsonb,
  feedback varchar(4) CONSTRAINT assistant_message_feedback_check CHECK (feedback IN ('up', 'down')),
  feedback_at timestamptz,
  resolved_knowledge_id bigint REFERENCES assistant_knowledge (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT assistant_message_role_shape_check CHECK (
    (role = 'user' AND mode IS NULL AND outcome IS NULL AND feedback IS NULL)
    OR (role = 'assistant' AND mode IS NOT NULL AND outcome IS NOT NULL)
  ),
  CONSTRAINT assistant_message_feedback_pair_check CHECK ((feedback IS NULL) = (feedback_at IS NULL))
);
COMMENT ON TABLE assistant_message IS 'D-173: lượt hỏi (đã che PII) và lượt đáp; 👍/👎 trên dòng assistant; 👎 chờ BQL viết câu trả lời chuẩn (resolved_knowledge_id).';
CREATE INDEX assistant_message_conversation_idx ON assistant_message (conversation_id, id);
CREATE INDEX assistant_message_down_idx ON assistant_message (id) WHERE feedback = 'down' AND resolved_knowledge_id IS NULL;

CREATE TABLE ai_llm_call_day (
  day date PRIMARY KEY,
  calls integer NOT NULL DEFAULT 0 CONSTRAINT ai_llm_call_day_calls_check CHECK (calls >= 0)
);
COMMENT ON TABLE ai_llm_call_day IS 'D-173: số lời gọi LLM ngoài mỗi ngày (giờ Việt Nam); tăng nguyên tử, không vượt LLM_DAILY_CALL_CAP.';

-- Không DELETE. Tri thức chỉ đổi nội dung/trạng thái; tin nhắn chỉ đổi phản hồi.
GRANT SELECT, INSERT ON assistant_knowledge TO sa_app;
GRANT UPDATE (kind, title, body, embedding, embedding_version, active, updated_by, updated_at) ON assistant_knowledge TO sa_app;
GRANT SELECT, INSERT ON assistant_conversation TO sa_app;
GRANT UPDATE (title, updated_at) ON assistant_conversation TO sa_app;
GRANT SELECT, INSERT ON assistant_message TO sa_app;
GRANT UPDATE (feedback, feedback_at, resolved_knowledge_id) ON assistant_message TO sa_app;
GRANT SELECT, INSERT ON ai_llm_call_day TO sa_app;
GRANT UPDATE (calls) ON ai_llm_call_day TO sa_app;
