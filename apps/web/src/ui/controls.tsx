import {
  useId,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';

export const controlClass =
  'min-h-12 w-full rounded-control border border-slate-400 bg-surface px-3 py-2 text-base text-ink disabled:bg-slate-100 disabled:text-muted';

export function Button({
  variant = 'primary',
  className = '',
  type = 'button',
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'danger' }) {
  const color =
    variant === 'primary'
      ? 'bg-brand-900 text-white hover:bg-teal-950'
      : variant === 'danger'
        ? 'bg-red-900 text-white hover:bg-red-800'
        : 'border border-slate-400 bg-white text-ink hover:bg-slate-100';
  return (
    <button
      type={type}
      className={`min-h-12 min-w-12 rounded-control px-4 py-3 text-base font-semibold disabled:cursor-not-allowed disabled:opacity-60 ${color} ${className}`}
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
        <p id={`${id}-error`} className="font-medium text-red-800">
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
