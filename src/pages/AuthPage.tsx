import React, { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { AlertCircle, TrendingUp } from 'lucide-react';
import { toast } from 'sonner';

const USERNAME_RE = /^[a-zA-Z0-9_]{3,20}$/;
const INPUT_CLASS = 'h-11 text-sm bg-card border-white/10 focus-visible:ring-primary focus-visible:border-primary/60';

type Mode = 'login' | 'register';

export const AuthPage: React.FC = () => {
  const { signInWithUsername, signUpWithUsername, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from || '/';

  const [mode, setMode] = useState<Mode>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [agreed, setAgreed] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  React.useEffect(() => {
    if (user) navigate(from, { replace: true });
  }, [user, from, navigate]);

  const switchMode = (next: Mode) => {
    setMode(next);
    setErrorMsg('');
    setConfirmPassword('');
  };

  const handleLogin = async () => {
    const { error } = await signInWithUsername(username.trim(), password);
    if (error) {
      setErrorMsg(error.message === 'Invalid login credentials' ? '账号或密码错误，请检查' : error.message);
      toast.error('登录失败，请核对信息');
      return;
    }
    toast.success('登录成功');
    navigate(from, { replace: true });
  };

  const handleRegister = async () => {
    const { error } = await signUpWithUsername(username.trim(), password);
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    const { error: signInError } = await signInWithUsername(username.trim(), password);
    if (signInError) {
      toast.success('注册成功，请手动登录');
      setMode('login');
      setPassword('');
      setConfirmPassword('');
      return;
    }
    toast.success('注册成功，已为你开启投研空间');
    navigate('/', { replace: true });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');
    if (!username.trim()) { setErrorMsg('请输入用户名'); return; }
    if (!USERNAME_RE.test(username.trim())) { setErrorMsg('用户名仅支持 3-20 位字母、数字及下划线'); return; }
    if (password.length < 6) { setErrorMsg('密码长度不能少于 6 位'); return; }
    if (mode === 'register') {
      if (confirmPassword !== password) { setErrorMsg('两次输入的密码不一致'); return; }
      if (!agreed) { setErrorMsg('请先阅读并同意《用户服务协议》与《隐私政策》'); return; }
    }
    setLoading(true);
    try {
      if (mode === 'login') {
        await handleLogin();
      } else {
        await handleRegister();
      }
    } catch (err: any) {
      setErrorMsg(err?.message || '操作发生异常');
    } finally {
      setLoading(false);
    }
  };

  const formPanel = (
    <form onSubmit={handleSubmit} className="space-y-4">
      {errorMsg && (
        <div role="alert" className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive">
          <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
          <span className="break-words">{errorMsg}</span>
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="username" className="text-xs text-muted-foreground">用户名</Label>
        <Input
          id="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          autoComplete="username"
          disabled={loading}
          placeholder="请输入用户名"
          className={INPUT_CLASS}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="password" className="text-xs text-muted-foreground">密码</Label>
        <Input
          id="password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
          disabled={loading}
          placeholder="请输入密码"
          className={INPUT_CLASS}
        />
      </div>
      {mode === 'register' && (
        <>
          <div className="space-y-1.5">
            <Label htmlFor="confirmPassword" className="text-xs text-muted-foreground">确认密码</Label>
            <Input
              id="confirmPassword"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              disabled={loading}
              placeholder="请再次输入相同密码"
              className={INPUT_CLASS}
            />
          </div>
          <label htmlFor="agree" className="flex items-start gap-2 min-h-12 cursor-pointer">
            <Checkbox
              id="agree"
              checked={agreed}
              onCheckedChange={(v) => setAgreed(v === true)}
              disabled={loading}
              className="mt-0.5 shrink-0 border-white/20 data-[state=checked]:bg-primary data-[state=checked]:border-primary"
            />
            <span className="text-[11px] leading-relaxed text-muted-foreground text-pretty">
              我已阅读并同意《用户服务协议》与《隐私政策》，知晓 AI 分析仅供投研参考，不构成投资建议
            </span>
          </label>
        </>
      )}
      <Button type="submit" className="w-full h-11 text-sm font-medium" disabled={loading}>
        {mode === 'login'
          ? (loading ? '登录中…' : '登录')
          : (loading ? '注册中…' : '免费注册')}
      </Button>
      {mode === 'login' ? (
        <button
          type="button"
          onClick={() => { setUsername('ccc'); setPassword('12345678'); setErrorMsg(''); }}
          className="w-full text-center text-xs text-primary hover:text-primary/80 transition-colors py-1"
        >
          填入测试账号
        </button>
      ) : null}
      <div className="text-center pt-1">
        <button
          type="button"
          onClick={() => switchMode(mode === 'login' ? 'register' : 'login')}
          className="text-xs text-primary hover:text-primary/80 transition-colors"
        >
          {mode === 'login' ? '还没有账号？免费注册' : '已有账号？返回登录'}
        </button>
      </div>
    </form>
  );

  return (
    <div className="min-h-screen w-full bg-background text-foreground flex">
      {/* 左：品牌氛围区（桌面端） */}
      <div className="hidden md:flex md:w-[55%] relative overflow-hidden bg-background flex-col justify-between p-10 border-r border-white/[0.06]">
        <div
          className="absolute inset-0"
          style={{
            backgroundImage:
              'radial-gradient(680px 420px at 18% 12%, rgba(232,180,74,0.10), transparent 65%), radial-gradient(520px 360px at 78% 82%, rgba(74,168,232,0.06), transparent 70%), linear-gradient(rgba(255,255,255,0.02) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.02) 1px, transparent 1px)',
            backgroundSize: 'auto, auto, 32px 32px, 32px 32px',
          }}
        />
        <div className="relative flex items-center gap-2.5">
          <span className="w-7 h-7 rounded-md bg-primary/15 border border-primary/30 flex items-center justify-center text-primary">
            <TrendingUp className="w-4 h-4" />
          </span>
          <span className="text-[15px] font-semibold tracking-[-0.01em]">智衡投资</span>
        </div>

        <div className="relative space-y-6">
          <h1 className="text-3xl lg:text-4xl font-semibold tracking-tight leading-tight text-balance">{"你的 AI 投资研究与管理助手"}</h1>
          <svg viewBox="0 0 520 120" className="w-full max-w-md h-24 text-primary/40" aria-hidden="true">
            <path d="M0 92 L60 78 L110 84 L160 58 L210 66 L260 40 L310 52 L360 30 L410 44 L460 22 L520 34" fill="none" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </div>

        <p className="relative text-[11px] text-muted-foreground">投资有风险，数据仅供参考</p>
      </div>

      {/* 右：表单区 */}
      <div className="flex-1 md:w-[45%] bg-sidebar flex flex-col justify-center px-6 py-10">
        <div className="w-full max-w-sm mx-auto">
          <div className="md:hidden flex items-center gap-2 mb-8">
            <span className="w-7 h-7 rounded-md bg-primary/15 border border-primary/30 flex items-center justify-center text-primary">
              <TrendingUp className="w-4 h-4" />
            </span>
            <span className="text-[15px] font-semibold tracking-[-0.01em]">智衡投资</span>
          </div>

          <h2 className="text-[15px] font-semibold mb-6">{mode === 'login' ? '登录' : '创建账号'}</h2>
          {formPanel}
        </div>
      </div>
    </div>
  );
};

export default AuthPage;
