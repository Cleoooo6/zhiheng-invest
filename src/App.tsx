import React from 'react';
import { HashRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import IntersectObserver from '@/components/common/IntersectObserver';
import { Toaster } from '@/components/ui/sonner';
import { AuthProvider } from '@/contexts/AuthContext';
import { AppLayout } from '@/components/layout/AppLayout';
import { RouteGuard } from '@/components/common/RouteGuard';
import { AuthPage } from '@/pages/AuthPage';
import { AIAssistantPage } from '@/pages/AIAssistantPage';
import { routes } from './routes';

/**
 * 常驻 AI 会话页：始终挂载，仅用 CSS 显隐切换，避免切页卸载导致进行中的回答中断。
 */
const PersistentAIPage: React.FC = () => {
  const { pathname } = useLocation();
  const active = pathname === '/';
  return (
    <div className={active ? 'h-full min-h-0' : 'hidden'} aria-hidden={!active}>
      <AIAssistantPage />
    </div>
  );
};

const App: React.FC = () => {
  return (
    <Router>
      <AuthProvider>
        <IntersectObserver />
        <Routes>
          <Route path="/login" element={<AuthPage />} />
          <Route
            path="/*"
            element={(
              <RouteGuard>
                <AppLayout>
                  <PersistentAIPage />
                  <Routes>
                    <Route path="/" element={null} />
                    {routes.filter((route) => route.path !== '/').map((route, index) => (
                      <Route key={index} path={route.path} element={route.element} />
                    ))}
                    <Route path="*" element={<Navigate to="/" replace />} />
                  </Routes>
                </AppLayout>
              </RouteGuard>
            )}
          />
        </Routes>
        <Toaster position="top-right" richColors />
      </AuthProvider>
    </Router>
  );
};

export default App;
