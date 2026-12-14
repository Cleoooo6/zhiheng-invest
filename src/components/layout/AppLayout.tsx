import React, { useEffect, useState } from 'react';
import { NavLink, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Briefcase, TrendingUp, ChartCandlestick, FileText, User, Menu, LogIn, LogOut, Plus, Bot } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { toast } from 'sonner';

interface AppLayoutProps {
  children: React.ReactNode;
}

const NAV_ITEMS = [
  { name: '智投 AI', path: '/', icon: Bot },
  { name: '我的投资', path: '/portfolio', icon: Briefcase },
  { name: '市场行情', path: '/markets', icon: ChartCandlestick },
  { name: '研究报告', path: '/reports', icon: FileText },
  { name: '个人中心', path: '/profile', icon: User },
];

const MOBILE_NAV = [NAV_ITEMS[0], NAV_ITEMS[2], NAV_ITEMS[1], NAV_ITEMS[3]];

export const AppLayout: React.FC<AppLayoutProps> = ({ children }) => {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // 路由变化后自动关闭手机抽屉
  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  const username = user?.email?.replace('@zhiheng.com', '') || '';
  const isChatPage = location.pathname === '/';
  const current = [...NAV_ITEMS].reverse().find((i) => i.path === '/' ? location.pathname === '/' : location.pathname.startsWith(i.path));

  const handleSignOut = async () => {
    try {
      await signOut();
      toast.success('已退出登录');
    } catch (err: any) {
      toast.error(`退出失败: ${err.message}`);
    }
  };

  const handleNewChat = () => {
    window.dispatchEvent(new CustomEvent('zh:new-chat'));
    if (location.pathname !== '/') navigate('/');
  };

  const navClass = (active: boolean) =>
    `group relative flex items-center gap-2.5 h-11 px-3 !rounded-[3px] text-[14px] font-medium transition-colors ${
      active
        ? 'bg-[rgba(232,180,74,0.10)] text-primary'
        : 'text-foreground/85 hover:bg-secondary hover:text-foreground'
    }`;

  return (
    <div className="flex h-full w-full overflow-hidden bg-background text-foreground">
      {/* 桌面端侧边栏 */}
      <aside className="hidden md:flex flex-col w-60 h-full shrink-0 bg-sidebar text-sidebar-foreground border-r border-white/[0.06] select-none">
        <div className="h-14 px-4 flex items-center gap-2.5 border-b border-white/[0.05] shrink-0">

          <span className="font-semibold tracking-[-0.01em] text-foreground text-[24px]">智衡投资</span>
        </div>

        <nav className="shrink-0 px-2.5 py-3 space-y-1.5">
          <button
            type="button"
            onClick={handleNewChat}
            className={`w-full h-10 mb-2 flex items-center justify-center gap-1.5 !rounded-[3px] border border-white/[0.12] text-[14px] font-medium text-foreground/85 hover:border-primary/60 hover:text-primary transition-colors ${isChatPage ? 'border-primary/60 text-primary bg-[rgba(232,180,74,0.10)]' : ''}`}
          >
            <span className="w-[18px] h-[18px] rounded-full border border-current flex items-center justify-center shrink-0">
              <Plus className="w-3 h-3" />
            </span>
            <span>新建对话</span>
          </button>
          {NAV_ITEMS.slice(1).map((item) => {
            const Icon = item.icon;
            return (
              <NavLink key={item.path} to={item.path} className={({ isActive }) => navClass(isActive)}>
                {({ isActive }) => (
                  <>
                    {isActive && <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-primary" />}
                    <Icon className="w-[18px] h-[18px] shrink-0" />
                    <span className="truncate">{item.name}</span>
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div
          id="ai-session-slot"
          className="flex-1 min-h-0 flex flex-col overflow-hidden"
        />

        <div className="h-[92px] px-3 border-t border-white/[0.05] shrink-0 flex items-center">
          {user ? (
            <div className="flex items-center gap-2.5 px-1">
              <span className="w-7 h-7 rounded-full bg-primary/15 border border-primary/30 flex items-center justify-center text-[11px] font-medium text-primary shrink-0">
                {(username || 'U').slice(0, 1).toUpperCase()}
              </span>
              <span className="flex-1 min-w-0 truncate text-[13px] text-foreground/90">{username || '投资者'}</span>
              <button
                onClick={handleSignOut}
                aria-label="退出登录"
                title="退出登录"
                className="w-7 h-7 rounded-md flex items-center justify-center text-muted-foreground hover:bg-secondary hover:text-foreground transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <Button className="w-full h-9 text-xs" onClick={() => navigate('/login')}>
              <LogIn className="w-3.5 h-3.5 mr-1.5" />
              登录
            </Button>
          )}
        </div>
      </aside>

      {/* 主列 */}
      <div className="flex-1 min-w-0 flex flex-col h-full overflow-hidden">
        {/* 移动端 header */}
        <header className="md:hidden h-[52px] shrink-0 flex items-center justify-between px-3 bg-sidebar border-b border-white/[0.06]">
          <button
            aria-label="打开菜单"
            className="w-9 h-9 -ml-1 rounded-lg flex items-center justify-center text-foreground/80 hover:bg-secondary"
            onClick={() => setMobileMenuOpen(true)}
          >
            <Menu className="w-5 h-5" />
          </button>
          <span className="text-sm font-semibold truncate">{current?.name || '智衡投资'}</span>
          {user ? (
            <button
              onClick={() => navigate('/profile')}
              aria-label="个人中心"
              className="w-8 h-8 rounded-full bg-primary/15 border border-primary/30 flex items-center justify-center text-[11px] font-medium text-primary"
            >
              {(username || 'U').slice(0, 1).toUpperCase()}
            </button>
          ) : (
            <button onClick={() => navigate('/login')} aria-label="登录" className="w-8 h-8 rounded-full border border-border flex items-center justify-center text-muted-foreground">
              <User className="w-4 h-4" />
            </button>
          )}
        </header>

        <main
          className={`flex-1 min-h-0 [scrollbar-gutter:stable] ${
            isChatPage
              ? 'overflow-hidden p-0'
              : 'overflow-y-auto px-3 md:px-5 py-3 md:py-5 pb-[calc(6rem+env(safe-area-inset-bottom))] md:pb-5'
          }`}
        >
          <div className={isChatPage ? 'max-w-none mx-auto w-full h-full' : 'max-w-7xl mx-auto w-full min-h-full md:h-full flex flex-col'}>{children}</div>
        </main>
      </div>

      {/* 移动端抽屉 */}
      <Sheet
        open={mobileMenuOpen}
        onOpenChange={(e) => {
          setMobileMenuOpen(e);
          window.setTimeout(() => window.dispatchEvent(new CustomEvent('zh:slot-refresh')), 120);
        }}
      >
        <SheetContent side="left" className="w-[260px] p-0 bg-sidebar border-r border-white/10 flex flex-col">
          <SheetTitle className="sr-only">导航菜单</SheetTitle>
          <div className="h-14 px-4 flex items-center gap-2.5 border-b border-white/[0.05]">
            <span className="w-6 h-6 rounded-md bg-primary/15 border border-primary/30 flex items-center justify-center text-primary">
              <TrendingUp className="w-3.5 h-3.5" />
            </span>
            <span className="text-[15px] font-semibold tracking-[-0.01em] text-foreground">智衡投资</span>
          </div>
          <nav className="p-2.5 space-y-1 shrink-0">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.path}
                  to={item.path}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) => navClass(isActive)}
                >
                  {({ isActive }) => (
                    <>
                      {isActive && <span className="absolute left-0 top-2 bottom-2 w-[3px] rounded-full bg-primary" />}
                      <Icon className="w-4 h-4 shrink-0" />
                      <span className="truncate">{item.name}</span>
                    </>
                  )}
                </NavLink>
              );
            })}
          </nav>
          <div
            id="ai-session-slot-mobile"
            className="flex-1 min-h-0 flex flex-col overflow-hidden border-t border-white/[0.05] mt-1"
          />
        </SheetContent>
      </Sheet>

      {/* 移动端底部导航 */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-sidebar border-t border-white/[0.06] flex items-stretch"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        {MOBILE_NAV.map((item) => {
          const Icon = item.icon;
          const active = item.path === '/' ? location.pathname === '/' : location.pathname.startsWith(item.path);
          return (
            <NavLink
              key={item.path}
              to={item.path}
              className={`flex-1 min-w-0 flex flex-col items-center justify-center gap-0.5 ${active ? 'text-primary' : 'text-muted-foreground'}`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[10px]">{item.name.replace('智投 ', '')}</span>
            </NavLink>
          );
        })}
      </nav>
    </div>
  );
};

export default AppLayout;
