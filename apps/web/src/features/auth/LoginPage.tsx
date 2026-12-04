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
    <main className="relative min-h-dvh bg-canvas text-ink lg:grid lg:grid-cols-[minmax(0,7fr)_minmax(26rem,5fr)]">
      {/* Photo with a diagonal ink fade (D-168: the one intended exception to "no decorative gradient"). */}
      <section className="relative isolate h-64 overflow-hidden bg-sidebar text-sidebar-text [clip-path:polygon(0_0,100%_0,100%_78%,0_100%)] sm:h-80 lg:h-auto lg:min-h-dvh lg:[clip-path:polygon(0_0,100%_0,84%_100%,0_100%)]">
        <img
          src="/img/login-building.webp"
          alt="Mặt tiền tòa chung cư nhiều tầng với các dãy ban công cong"
          className="absolute inset-0 -z-20 h-full w-full object-cover object-center sepia-[.35]"
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 -z-10 bg-[linear-gradient(115deg,rgb(43_33_24/0.94)_0%,rgb(43_33_24/0.78)_38%,rgb(43_33_24/0.25)_72%,rgb(43_33_24/0.05)_100%)]"
        />
        <div className="flex h-full flex-col justify-between p-6 pb-14 lg:p-14 lg:pr-[22%]">
          <p className="font-display text-2xl font-semibold italic">Smart Apartment</p>
          <div className="max-w-xl">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-sidebar-accent">
              Cổng thông tin chung cư
            </p>
            <h1 className="mt-3 text-4xl leading-[1.05] text-sidebar-text lg:mt-5 lg:text-6xl">
              Kết nối cộng đồng.
              <br />
              <em className="text-sidebar-accent">Quản lý mỗi ngày.</em>
            </h1>
            <p className="mt-6 hidden max-w-sm leading-relaxed text-sidebar-muted lg:block">
              Một nơi để cư dân và ban quản lý làm việc cùng nhau.
            </p>
          </div>
          <span aria-hidden="true" className="hidden lg:block" />
        </div>
      </section>
      <section
        className="flex items-start justify-center px-6 pb-12 pt-4 lg:items-center lg:p-14"
        aria-labelledby="login-title"
      >
        <div className="w-full max-w-sm motion-safe:animate-rise">
          <p className="kicker">Tài khoản được cấp</p>
          <h2 ref={heading} tabIndex={-1} id="login-title" className="mt-2 text-5xl">
            Đăng nhập
          </h2>
          <p className="mt-3 text-muted">Sử dụng tài khoản được cấp để tiếp tục.</p>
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
                className="mt-2 min-h-12 w-full rounded-control border border-line-strong bg-surface px-3 transition-colors duration-100 hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-strong"
              />
              {problem?.fields?.some((e) => e.field === 'login_id') && (
                <p id="login-id-error" className="mt-2 text-sm text-danger-text">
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
                className="mt-2 min-h-12 w-full rounded-control border border-line-strong bg-surface px-3 transition-colors duration-100 hover:border-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-strong"
              />
              {problem?.fields?.some((e) => e.field === 'password') && (
                <p id="password-error" className="mt-2 text-sm text-danger-text">
                  Vui lòng kiểm tra mật khẩu.
                </p>
              )}
            </div>
            <button
              type="submit"
              disabled={pending}
              className="min-h-12 w-full rounded-control bg-accent px-4 font-semibold tracking-wide text-white transition-colors duration-100 hover:bg-accent-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-strong disabled:opacity-60"
            >
              {pending ? 'Đang đăng nhập…' : 'Đăng nhập'}
            </button>
          </form>
          <p className="mt-8 border-t border-line pt-5 text-sm leading-relaxed text-muted">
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
