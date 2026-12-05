import {
  useId,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';

export const controlClass =
  'min-h-12 w-full rounded-control border border-line-strong bg-surface px-3 py-2 text-base text-ink transition-colors duration-100 hover:border-ink disabled:bg-wash disabled:text-muted';

export function Button({
  variant = 'primary',
  className = '',
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' }) {
  const color =
    variant === 'primary'
      ? 'bg-accent text-white hover:bg-accent-strong'
      : variant === 'danger'
        ? 'bg-danger text-white hover:bg-danger-text'
        : 'border border-ink/70 bg-transparent text-ink hover:bg-wash';
  return (
    <button
      type={type}
      className={`min-h-12 min-w-12 rounded-control px-5 py-3 text-base font-semibold tracking-wide transition-colors duration-100 disabled:cursor-not-allowed disabled:opacity-60 ${color} ${className}`}
      {...props}
    />
  );
}

interface FieldProps {
  label: string;
  hint?: string;
  error?: string;
}
function Field({
  id,
  label,
  hint,
  error,
  children,
}: FieldProps & { id: string; children: ReactNode }) {
  return (
    <div className="space-y-2">
      <label htmlFor={id} className="block font-medium">
        {label}
      </label>
      {children}
      {hint && (
        <p id={`${id}-hint`} className="text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="font-medium text-danger-text">
          {error}
        </p>
      )}
    </div>
  );
}
function describedBy(id: string, hint?: string, error?: string, extra?: string) {
  return (
    [extra, hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined
  );
}

export function TextField({
  label,
  hint,
  error,
  id: givenId,
  className = '',
  ...props
}: FieldProps & InputHTMLAttributes<HTMLInputElement>) {
  const generatedId = useId();
  const id = givenId ?? generatedId;
  return (
    <Field {...{ id, label, hint, error }}>
      <input
        {...props}
        id={id}
        aria-invalid={error ? true : props['aria-invalid']}
        aria-describedby={describedBy(id, hint, error, props['aria-describedby'])}
        className={`${controlClass} ${className}`}
      />
    </Field>
  );
}

export function TextArea({
  label,
  hint,
  error,
  id: givenId,
  className = '',
  ...props
}: FieldProps & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const generatedId = useId();
  const id = givenId ?? generatedId;
  return (
    <Field {...{ id, label, hint, error }}>
      <textarea
        rows={3}
        {...props}
        id={id}
        aria-invalid={error ? true : props['aria-invalid']}
        aria-describedby={describedBy(id, hint, error, props['aria-describedby'])}
        className={`${controlClass} ${className}`}
      />
    </Field>
  );
}

export function SelectField({
  label,
  hint,
  error,
  id: givenId,
  className = '',
  children,
  ...props
}: FieldProps & SelectHTMLAttributes<HTMLSelectElement>) {
  const generatedId = useId();
  const id = givenId ?? generatedId;
  return (
    <Field {...{ id, label, hint, error }}>
      <select
        {...props}
        id={id}
        aria-invalid={error ? true : props['aria-invalid']}
        aria-describedby={describedBy(id, hint, error, props['aria-describedby'])}
        className={`${controlClass} ${className}`}
      >
        {children}
      </select>
    </Field>
  );
}
