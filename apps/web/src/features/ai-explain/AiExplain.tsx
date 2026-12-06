import { useState } from 'react';
import type { components } from '../../api/schema';
import { Button } from '../../ui';

type Explanation = components['schemas']['AiExplanationDto'];

const WHY_LOCAL: Record<NonNullable<Explanation['local_reason']>, string> = {
  off: 'AI ngoài đang tắt',
  no_key: 'chưa cấu hình AI ngoài',
  cap: 'đã hết lượt gọi AI hôm nay',
  error: 'AI ngoài không trả lời',
  unsafe: 'dữ liệu chưa an toàn để gửi',
  emergency: 'có báo khẩn cấp, xử lý ngoài AI',
};

/**
 * D-182: "Giải thích bằng AI" asks the server only when clicked (each click may spend one of the daily LLM calls).
 * The server sends aggregate figures only; when the LLM is off or fails it returns the local sentence, labelled so.
 */
export function AiExplain({
  load,
  label = 'Giải thích bằng AI',
}: {
  load: () => Promise<{ data?: Explanation; error?: unknown }>;
  label?: string;
}) {
  const [state, setState] = useState<'idle' | 'busy' | 'error'>('idle');
  const [result, setResult] = useState<Explanation | null>(null);

  const ask = async () => {
    setState('busy');
    try {
      const { data, error } = await load();
      if (error || !data) setState('error');
      else {
        setResult(data);
        setState('idle');
      }
    } catch {
      setState('error');
    }
  };

  return (
    <div className="mt-2 space-y-2">
      {!result && (
        <Button variant="secondary" disabled={state === 'busy'} onClick={() => void ask()}>
          {state === 'busy' ? 'Đang giải thích…' : label}
        </Button>
      )}
      {state === 'error' && (
        <p role="alert" className="text-sm text-danger-text">
          Không lấy được giải thích. Thử lại sau.
        </p>
      )}
      {result && (
        <div
          role="status"
          className="rounded-control border border-line bg-canvas px-3 py-2 text-sm"
        >
          <p className="text-xs text-muted">
            {result.explanation_source === 'llm'
              ? 'AI viết từ số liệu tổng hợp (không gửi tên, mã căn hay nội dung phản ánh) · cần người kiểm lại'
              : `Giải thích cục bộ${result.local_reason ? ` (${WHY_LOCAL[result.local_reason]})` : ''}`}
          </p>
          <p className="mt-1">{result.text}</p>
        </div>
      )}
    </div>
  );
}
