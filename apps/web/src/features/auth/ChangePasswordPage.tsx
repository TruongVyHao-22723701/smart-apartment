import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { ProblemNotice, problemOf, type UiProblem } from '../../app/problems';
import { Button, TextField } from '../../ui';
import { useSession } from './session';

/** The server decides the real minimum (`AUTH_MIN_PASSWORD_LENGTH`); this only saves a round trip. */
const MIN_LENGTH = 12;
const length = (value: string) => [...value.normalize('NFC')].length;

/**
 * Password change (ui-flows RS-01). Forced (CR-004, D-107): the only screen a flagged account can
 * reach, for every role, with no shell around it and a sign-out as the only other action.
 * Voluntary (C4C-06): the same screen, opened from the menu by any signed-in account, with a way back.
 */
export function ChangePasswordPage() {
  const session = useSession();
  const navigate = useNavigate();
  const forced = session.user?.must_change_password === true;
  const [done, setDone] = useState(false);
  const status = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (done) status.current?.focus();
  }, [done]);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [pending, setPending] = useState(false);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [errors, setErrors] = useState<{ next?: string; confirm?: string }>({});

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (pending) return;
    const found: typeof errors = {};
    if (length(next) < MIN_LENGTH) found.next = `Mật khẩu mới phải có ít nhất ${MIN_LENGTH} ký tự.`;
    else if (next.normalize('NFC') === current.normalize('NFC'))
      found.next = 'Mật khẩu mới phải khác mật khẩu hiện tại.';
    if (confirm !== next) found.confirm = 'Hai mật khẩu mới chưa trùng nhau.';
    setErrors(found);
    if (found.next || found.confirm) return;

    setPending(true);
    setProblem(null);
    try {
      // On success the session now holds the cleared flag and the router leaves this screen.
      await session.changePassword({ current_password: current, new_password: next });
      // Forced: the flag is cleared, so leave the screen that only mattered while it was set.
      if (forced) navigate('/', { replace: true });
      else {
        setDone(true);
        setCurrent('');
        setNext('');
        setConfirm('');
        setPending(false);
      }
    } catch (error) {
      setProblem(problemOf(error));
      setCurrent('');
      setPending(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-slate-50 px-6 py-12 text-slate-900">
      <section className="w-full max-w-md" aria-labelledby="change-password-title">
        <p className="text-sm font-semibold tracking-widest text-teal-900">SMART APARTMENT</p>
        <h1
          ref={heading}
          tabIndex={-1}
          id="change-password-title"
          className="mt-4 text-3xl font-semibold"
        >
          {forced ? 'Đặt mật khẩu mới' : 'Đổi mật khẩu'}
        </h1>
        <p className="mt-3 text-slate-700">
          {forced ? (
            <>
              Tài khoản <strong>{session.user?.login_id}</strong> đang dùng mật khẩu do quản trị
              viên cấp. Hãy đặt mật khẩu của riêng bạn để tiếp tục.
            </>
          ) : (
            <>
              Đổi mật khẩu của tài khoản <strong>{session.user?.login_id}</strong>.
            </>
          )}
        </p>
        {done && (
          <p
            ref={status}
            tabIndex={-1}
            role="status"
            className="mt-6 rounded-xl border border-teal-200 bg-teal-50 p-4 text-teal-950"
          >
            Đã đổi mật khẩu. Các phiên đăng nhập khác của tài khoản này đã bị đăng xuất.
          </p>
        )}
        <div className="mt-6">
          <ProblemNotice problem={problem} />
        </div>
        <form onSubmit={submit} className="mt-6 space-y-5" aria-busy={pending} noValidate>
          <TextField
            label="Mật khẩu hiện tại"
            hint={forced ? 'Mật khẩu tạm bạn vừa dùng để đăng nhập.' : 'Mật khẩu bạn đang dùng.'}
            name="current_password"
            type="password"
            autoComplete="current-password"
            required
            value={current}
            onChange={(e) => setCurrent(e.target.value)}
            disabled={pending}
          />
          <TextField
            label="Mật khẩu mới"
            hint={`Ít nhất ${MIN_LENGTH} ký tự, không dùng mật khẩu quá phổ biến. Có thể là một cụm từ dễ nhớ.`}
            error={errors.next}
            name="new_password"
            type="password"
            autoComplete="new-password"
            required
            value={next}
            onChange={(e) => setNext(e.target.value)}
            disabled={pending}
          />
          <TextField
            label="Nhập lại mật khẩu mới"
            error={errors.confirm}
            name="confirm_password"
            type="password"
            autoComplete="new-password"
            required
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            disabled={pending}
          />
          <Button type="submit" className="w-full" disabled={pending}>
            {pending ? 'Đang lưu…' : 'Đổi mật khẩu'}
          </Button>
        </form>
        <p className="mt-6 text-sm text-slate-600">
          Sau khi đổi, các phiên đăng nhập khác của tài khoản này sẽ bị đăng xuất.
        </p>
        {forced ? (
          <Button
            variant="secondary"
            className="mt-4"
            disabled={pending}
            onClick={() => void session.logout()}
          >
            Đăng xuất
          </Button>
        ) : (
          <Link className="mt-4 block min-h-12 py-3 text-teal-800 underline" to="/">
            Về trang chủ
          </Link>
        )}
      </section>
    </main>
  );
}
