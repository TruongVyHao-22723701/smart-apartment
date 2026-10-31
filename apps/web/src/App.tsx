import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { RoleShell } from './app/RoleShell';
import { LoginPage } from './features/auth/LoginPage';
import { SessionProvider, useSession } from './features/auth/session';

function SessionRoutes() {
  const { user, loading } = useSession();
  if (loading)
    return (
      <main className="mx-auto max-w-xl p-6">
        <h1 className="text-2xl font-semibold">Smart Apartment</h1>
        <p role="status" className="mt-4">
          Đang kiểm tra kết nối và phiên đăng nhập…
        </p>
      </main>
    );
  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <LoginPage />} />
      <Route
        path="/"
        element={user ? <RoleShell key={user.id} /> : <Navigate to="/login" replace />}
      />
      <Route path="*" element={<Navigate to={user ? '/' : '/login'} replace />} />
    </Routes>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <SessionProvider>
        <SessionRoutes />
      </SessionProvider>
    </BrowserRouter>
  );
}
