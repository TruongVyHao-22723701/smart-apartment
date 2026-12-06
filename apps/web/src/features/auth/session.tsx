import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { ApiProblem, problemOf, type UiProblem } from '../../app/problems';
import { releaseDevicePush } from '../ntf/push-device';
import {
  createSessionApi,
  type ChangePasswordInput,
  type CurrentUser,
  type LoginInput,
} from './session-api';

interface Session {
  user: CurrentUser | null;
  loading: boolean;
  problem: UiProblem | null;
  login: (input: LoginInput) => Promise<void>;
  changePassword: (input: ChangePasswordInput) => Promise<void>;
  logout: () => Promise<void>;
  reload: () => void;
}

/** LC-02: how often an open page reads the session again. */
const REFRESH_MS = 60_000;

const Context = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<CurrentUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState<UiProblem | null>(null);
  const [revision, setRevision] = useState(0);
  const expired = useCallback(() => {
    setUser(null);
    setProblem({ message: 'Phiên đăng nhập đã hết. Vui lòng đăng nhập lại.' });
  }, []);
  // A 403 PASSWORD_CHANGE_REQUIRED means the flag is set: read the session again and the router
  // sends the user to the change-password screen.
  const flagged = useCallback(() => setRevision((n) => n + 1), []);
  const api = useMemo(() => createSessionApi(expired, flagged), [expired, flagged]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    api
      .me(controller.signal)
      .then((me) => {
        if (active) {
          setUser(me);
          setProblem(null);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setProblem(
            error instanceof ApiProblem && error.status === 401 ? null : problemOf(error, 'GET'),
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
      controller.abort();
    };
  }, [api, revision]);

  // LC-02: rights follow the residency (approved, ended) and the server reads them again on every
  // request; the open page reads `/auth/me` again on focus and every minute, without the loading screen,
  // so a resident approved or ended mid-session sees the right menu without pressing F5. The state only
  // changes when the answer differs, so pages do not re-render for nothing.
  const signedIn = user !== null;
  useEffect(() => {
    if (!signedIn) return;
    let busy = false;
    const refresh = () => {
      if (busy || document.visibilityState === 'hidden') return;
      busy = true;
      api
        .me()
        .then((me) =>
          setUser((old) => (old && JSON.stringify(old) === JSON.stringify(me) ? old : me)),
        )
        .catch(() => undefined) // 401 is handled by `expired`; a network blip waits for the next try
        .finally(() => {
          busy = false;
        });
    };
    const timer = window.setInterval(refresh, REFRESH_MS);
    window.addEventListener('focus', refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [api, signedIn]);

  const login = async (input: LoginInput) => {
    await api.login(input);
    const me = await api.me();
    setUser(me);
    setProblem(null);
  };
  const changePassword = async (input: ChangePasswordInput) => {
    await api.changePassword(input);
    // The password is already changed: if reading the session fails, reload it instead of sending
    // the user back to a form whose temporary password no longer works (C4C-04).
    try {
      setUser(await api.me());
      setProblem(null);
    } catch {
      reload();
    }
  };
  const logout = async () => {
    if (!user) return;
    // While the session is still valid: this device stops receiving push (D-135). Never blocks.
    await releaseDevicePush(api);
    await api.logout(user.id);
    setUser(null);
    setProblem(null);
  };
  const reload = () => {
    setLoading(true);
    setRevision((n) => n + 1);
  };
  return (
    <Context.Provider value={{ user, loading, problem, login, changePassword, logout, reload }}>
      {children}
    </Context.Provider>
  );
}

export function useSession(): Session {
  const context = useContext(Context);
  if (!context) throw new Error('SessionProvider is required');
  return context;
}
