import React, { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { PageShell } from './components/layout/PageShell';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { ROUTES } from './routes/paths';
import './styles/global.css';

// Route-level code-splitting for heavy visualization and math bundles
const DiscoverPage = lazy(() =>
  import('./pages/DiscoverPage').then((m) => ({ default: m.DiscoverPage }))
);
const PaperDetailsPage = lazy(() =>
  import('./pages/PaperDetailsPage').then((m) => ({ default: m.PaperDetailsPage }))
);
const LibraryPage = lazy(() =>
  import('./pages/LibraryPage').then((m) => ({ default: m.LibraryPage }))
);
const ConnectionsPage = lazy(() =>
  import('./pages/ConnectionsPage').then((m) => ({ default: m.ConnectionsPage }))
);
const ConnectionsLanding = lazy(() =>
  import('./pages/ConnectionsLanding').then((m) => ({ default: m.ConnectionsLanding }))
);
const TrendsPage = lazy(() =>
  import('./pages/TrendsPage').then((m) => ({ default: m.TrendsPage }))
);
const IntelligencePage = lazy(() =>
  import('./pages/IntelligencePage').then((m) => ({ default: m.IntelligencePage }))
);

const PageFallback: React.FC = () => (
  <div style={{ padding: '60px 0', textAlign: 'center', color: 'var(--ink-secondary)', fontSize: '13.5px' }}>
    Loading research view...
  </div>
);

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

export const App: React.FC = () => {
  return (
    <ErrorBoundary fallbackTitle="Application Error">
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <PageShell>
            <Suspense fallback={<PageFallback />}>
              <Routes>
                <Route path={ROUTES.HOME} element={<Navigate to={ROUTES.DISCOVER} replace />} />
                <Route path={ROUTES.DISCOVER} element={<DiscoverPage />} />
                <Route path="/papers/:id" element={<PaperDetailsPage />} />
                <Route path={ROUTES.LIBRARY} element={<LibraryPage />} />
                <Route path={ROUTES.CONNECTIONS} element={<ConnectionsLanding />} />
                <Route path="/connections/:id" element={<ConnectionsPage />} />
                <Route path={ROUTES.TRENDS} element={<TrendsPage />} />
                <Route path={ROUTES.INTELLIGENCE} element={<IntelligencePage />} />
                <Route path="*" element={<Navigate to={ROUTES.DISCOVER} replace />} />
              </Routes>
            </Suspense>
          </PageShell>
        </BrowserRouter>
      </QueryClientProvider>
    </ErrorBoundary>
  );
};

export default App;
