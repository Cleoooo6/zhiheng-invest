import type { ReactNode } from 'react';
import { AIAssistantPage } from './pages/AIAssistantPage';
import { PortfolioPage } from './pages/PortfolioPage';
import { MarketsPage } from './pages/MarketsPage';
import { ReportsPage } from './pages/ReportsPage';
import { ProfilePage } from './pages/ProfilePage';

export interface RouteConfig {
  name: string;
  path: string;
  element: ReactNode;
  visible?: boolean;
  public?: boolean;
}

export const routes: RouteConfig[] = [
  {
    name: '智投 AI',
    path: '/',
    element: <AIAssistantPage />,
  },
  {
    name: '我的投资',
    path: '/portfolio',
    element: <PortfolioPage />,
  },
  {
    name: '市场行情',
    path: '/markets',
    element: <MarketsPage />,
  },
  {
    name: '研究报告',
    path: '/reports',
    element: <ReportsPage />,
  },
  {
    name: '个人中心',
    path: '/profile',
    element: <ProfilePage />,
  },
];
