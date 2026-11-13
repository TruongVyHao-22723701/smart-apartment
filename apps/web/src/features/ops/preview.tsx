import { createRoot } from 'react-dom/client';
import { MemoryRouter, useRoutes } from 'react-router';
import { SessionProvider } from '../auth/session';
import { ReportsPage } from './ReportsPage';
import { opsRoutes } from './routes';

// Vite dev-only entry, like app/ui-sample.html. Uses the real session and API, no demo data.
function Preview() {
  return useRoutes([...opsRoutes, { path: '/', element: <ReportsPage /> }]);
}
createRoot(document.getElementById('root')!).render(
  <SessionProvider>
    <MemoryRouter initialEntries={['/reports']}>
      <Preview />
    </MemoryRouter>
  </SessionProvider>,
);
