import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiProblem, ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import { useSession } from './session';

export function LoginPage() {
  const session = useSession();
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setProblem(null);
    try {
      await session.login({ login_id: loginId, password });
    } catch (error) {
      setProblem(
        error instanceof ApiProblem && error.status === 401
          ? {
              message:
                'Tên đăng nhập hoặc mật khẩu không đúng, hoặc tài khoản đang tạm khóa. Vui lòng thử lại sau hoặc liên hệ ban quản lý.',
              requestId: error.problem.requestId,
            }
          : problemOf(error),
      );
    } finally {
      setPassword('');
      setPending(false);
    }
  }

  return (
    <main className="min-h-dvh bg-slate-50 text-slate-900 lg:grid lg:grid-cols-2">
      <section className="bg-teal-950 px-6 py-10 text-white lg:flex lg:flex-col lg:justify-between lg:p-14">
        <p className="text-sm font-semibold tracking-widest">SMART APARTMENT</p>
        <div className="max-w-md lg:py-24">
          <p className="mt-10 text-sm text-teal-200">CỔNG THÔNG TIN CHUNG CƯ</p>
          <h1 className="mt-4 text-3xl font-semibold leading-tight lg:text-5xl">
            Kết nối cộng đồng.
            <br />
            Quản lý mỗi ngày.
          </h1>
          <p className="mt-5 leading-relaxed text-teal-100">
            Một nơi để cư dân và ban quản lý làm việc cùng nhau.
          </p>
        </div>
        <p className="mt-6 text-sm text-teal-200">
          Smart Apartment · Hệ thống thông tin quản lý chung cư
        </p>
      </section>
      <section
        className="flex items-center justify-center px-6 py-12 lg:p-14"
        aria-labelledby="login-title"
      >
        <div className="w-full max-w-sm">
          <h2 ref={heading} tabIndex={-1} id="login-title" className="text-3xl font-semibold">
            Đăng nhập
          </h2>
          <p className="mt-3 text-slate-600">Sử dụng tài khoản được cấp để tiếp tục.</p>
          <div className="mt-6">
            <ProblemNotice problem={problem ?? session.problem} />
          </div>
          <form onSubmit={submit} className="mt-6 space-y-5" aria-busy={pending}>
            <div>
              <label htmlFor="login-id" className="block font-medium">
                Tên đăng nhập
              </label>
              <input
                id="login-id"
                name="username"
                autoComplete="username"
                required
                value={loginId}
                onChange={(e) => setLoginId(e.target.value)}
                disabled={pending}
                aria-invalid={problem?.fields?.some((e) => e.field === 'login_id') || undefined}
                aria-describedby={
                  problem?.fields?.some((e) => e.field === 'login_id')
                    ? 'login-id-error'
                    : undefined
                }
                className="mt-2 min-h-12 w-full rounded-lg border border-slate-400 bg-white px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
              />
              {problem?.fields?.some((e) => e.field === 'login_id') && (
                <p id="login-id-error" className="mt-2 text-sm text-red-800">
                  Vui lòng kiểm tra tên đăng nhập.
                </p>
              )}
            </div>
            <div>
              <label htmlFor="password" className="block font-medium">
                Mật khẩu
              </label>
              <input
                id="password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                disabled={pending}
                aria-invalid={problem?.fields?.some((e) => e.field === 'password') || undefined}
                aria-describedby={
                  problem?.fields?.some((e) => e.field === 'password')
                    ? 'password-error'
                    : undefined
                }
                className="mt-2 min-h-12 w-full rounded-lg border border-slate-400 bg-white px-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700"
              />
              {problem?.fields?.some((e) => e.field === 'password') && (
                <p id="password-error" className="mt-2 text-sm text-red-800">
                  Vui lòng kiểm tra mật khẩu.
                </p>
              )}
            </div>
            <button
              type="submit"
              disabled={pending}
              className="min-h-12 w-full rounded-lg bg-teal-800 px-4 font-semibold text-white hover:bg-teal-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-700 disabled:opacity-60"
            >
              {pending ? 'Đang đăng nhập…' : 'Đăng nhập'}
            </button>
          </form>
          <p className="mt-6 text-sm leading-relaxed text-slate-600">
            Cần hỗ trợ tài khoản? Vui lòng liên hệ ban quản lý.
          </p>
          {session.problem?.retryConnection && (
            <button type="button" className="mt-3 min-h-12 underline" onClick={session.reload}>
              Kiểm tra lại kết nối
            </button>
          )}
        </div>
      </section>
    </main>
  );
}
