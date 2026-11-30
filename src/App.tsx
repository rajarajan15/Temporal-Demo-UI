import type { ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { Layout } from './components/Layout';
import { CardPage } from './pages/CardPage';
import { DemoPage } from './pages/DemoPage';
import { HomePage } from './pages/HomePage';
import { NewCardPage } from './pages/NewCardPage';
import { OpsQueuePage, ProductionPage, RenewalsPage } from './pages/OpsPages';
import { ReconPage } from './pages/ReconPage';
import { ReconRunPage } from './pages/ReconRunPage';
import { RequestDetailPage } from './pages/RequestDetailPage';
import { RequestsPage } from './pages/RequestsPage';
import { defaultTenant, isTenant } from './lib/tenant';

function TenantGuard({ children }: { children: ReactNode }) {
  const { tenant } = useParams();
  if (!isTenant(tenant)) return <Navigate to={`/${defaultTenant()}`} replace />;
  return <>{children}</>;
}

/** The form used to live at /new; links and bookmarks keep working. */
function OldNewRoute() {
  const { tenant } = useParams();
  const { search } = useLocation();
  return <Navigate to={`/${tenant}/apply${search}`} replace />;
}

export function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Navigate to={`/${defaultTenant()}`} replace />} />
        <Route
          path="/:tenant"
          element={
            <TenantGuard>
              <Layout />
            </TenantGuard>
          }
        >
          <Route index element={<HomePage />} />
          <Route path="apply" element={<NewCardPage />} />
          <Route path="new" element={<OldNewRoute />} />
          <Route path="requests" element={<RequestsPage />} />
          <Route path="requests/:id" element={<RequestDetailPage kind="card" />} />
          <Route path="cases/:id" element={<RequestDetailPage kind="case" />} />
          <Route path="cards/:cardId" element={<CardPage />} />
          <Route path="ops" element={<OpsQueuePage />} />
          <Route path="ops/production" element={<ProductionPage />} />
          <Route path="ops/renewals" element={<RenewalsPage />} />
          <Route path="reconciliation" element={<ReconPage />} />
          <Route path="reconciliation/:runId" element={<ReconRunPage />} />
          <Route path="demo" element={<DemoPage />} />
          <Route path="*" element={<Navigate to="." replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
