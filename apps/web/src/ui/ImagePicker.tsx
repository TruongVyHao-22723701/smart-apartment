import { useEffect, useId, useState } from 'react';
import { Button, controlClass } from './controls';

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
/** UI validation only. Server must verify purpose, size, magic bytes and authorization. */
export function ImagePicker({
  label,
  maxBytes,
  onChange,
  disabled = false,
}: {
  label: string;
  maxBytes: number;
  onChange: (file: File | null) => void;
  disabled?: boolean;
}) {
  const id = useId();
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  const [inputKey, setInputKey] = useState(0);
  useEffect(() => {
    if (!file) {
      setPreview('');
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  function clear() {
    setFile(null);
    setError('');
    setInputKey((k) => k + 1);
    onChange(null);
  }
  return (
    <div className="space-y-3">
      <label htmlFor={id} className="block font-medium">
        {label}
      </label>
      <p id={`${id}-hint`} className="text-muted">
        JPEG, PNG hoặc WebP; tối đa {new Intl.NumberFormat('vi-VN').format(maxBytes / 1024 / 1024)}{' '}
        MB. Chọn ảnh từ camera hoặc thư viện.
      </p>
      <input
        key={inputKey}
        id={id}
        type="file"
        accept={IMAGE_TYPES.join(',')}
        disabled={disabled}
        aria-invalid={Boolean(error)}
        aria-describedby={`${id}-hint${error ? ` ${id}-error` : ''}`}
        className={controlClass}
        onChange={(e) => {
          const selected = e.target.files?.[0];
          if (!selected) return;
          const problem = !IMAGE_TYPES.includes(selected.type)
            ? 'Loại ảnh không hỗ trợ. Chọn JPEG, PNG hoặc WebP.'
            : selected.size === 0
              ? 'Ảnh rỗng. Vui lòng chọn ảnh khác.'
              : selected.size > maxBytes
                ? 'Ảnh vượt kích thước cho phép.'
                : '';
          setError(problem);
          setFile(problem ? null : selected);
          onChange(problem ? null : selected);
          if (problem) e.target.value = '';
        }}
      />
      {error && (
        <p id={`${id}-error`} role="alert" className="text-danger-text">
          {error}
        </p>
      )}
      {file && (
        <div className="space-y-3">
          <p className="break-all">{file.name}</p>
          {preview && (
            <img
              src={preview}
              alt="Ảnh đã chọn, chưa tải lên"
              className="max-h-52 max-w-full rounded-control object-contain"
              onError={() => {
                clear();
                setError('Không đọc được ảnh. Vui lòng chọn ảnh khác.');
              }}
            />
          )}
          <Button variant="secondary" disabled={disabled} onClick={clear}>
            Bỏ ảnh
          </Button>
        </div>
      )}
    </div>
  );
}
