import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { createSessionApi } from '../auth/session-api';

/** Fired after the page marks rows as read, so the badge refreshes without waiting for a navigation. */
export const NOTIFICATIONS_CHANGED = 'sa:notifications-changed';

/**
 * The bell of the shell (D-171). The count is read when the page changes, when the window is focused
 * again and after the user marks something read; there is no timer, so an idle session still expires.
 */
export function NotificationBell() {
  const api = useMemo(() => createSessionApi(() => window.location.assign('/login')), []);
  const { pathname } = useLocation();
  const [count, setCount] = useState(0);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const again = () => setRevision((n) => n + 1);
    window.addEventListener('focus', again);
    window.addEventListener(NOTIFICATIONS_CHANGED, again);
    return () => {
      window.removeEventListener('focus', again);
      window.removeEventListener(NOTIFICATIONS_CHANGED, again);
    };
  }, []);
  useEffect(() => {
    const abort = new AbortController();
    api.client
      .GET('/me/notifications/unread-count', { signal: abort.signal })
      .then(({ data }) => {
        if (!abort.signal.aborted && typeof data?.unread_count === 'number') {
          setCount(data.unread_count);
        }
      })
      // The badge is a hint: a failure keeps the last number and never interrupts the page.
      .catch(() => undefined);
    return () => abort.abort();
  }, [api, pathname, revision]);
  const label = count > 0 ? `Thông báo, ${count} chưa đọc` : 'Thông báo';
  return (
    <Link
      to="/notifications"
      aria-label={label}
      title={label}
      className="relative inline-flex size-12 shrink-0 items-center justify-center rounded-control border border-sidebar-muted/60 text-sidebar-text transition-colors duration-100 hover:bg-sidebar-text hover:text-sidebar"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="size-6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M6 9a6 6 0 1 1 12 0c0 5 2 6 2 7H4c0-1 2-2 2-7Z" />
        <path d="M10 20a2 2 0 0 0 4 0" />
      </svg>
      {count > 0 && (
        <span className="absolute -right-1.5 -top-1.5 min-w-6 rounded-full bg-sidebar-accent px-1 text-center text-xs font-bold leading-6 text-sidebar">
          {count > 99 ? '99+' : count}
        </span>
      )}
    </Link>
  );
}
