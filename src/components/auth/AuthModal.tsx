import React, { useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Checkbox } from '@/components/ui/checkbox';
import { AlertCircle, Lock, User, ShieldCheck, CheckCircle2 } from 'lucide-react';
import { toast } from 'sonner';

interface AuthModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultMode?: 'login' | 'register';
  onSuccess?: () => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  onOpenChange,
  defaultMode = 'login',
  onSuccess
}) => {
  const { signInWithUsername, signUpWithUsername } = useAuth();
  const [mode, setMode] = useState<'login' | 'register'>(defaultMode);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [agreeTerms, setAgreeTerms] = useState(true);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!username.trim()) {
      setErrorMsg('请输入用户名');
      return;
    }
    if (!/^[a-zA-Z0-9_]{3,20}$/.test(username.trim())) {
      setErrorMsg('用户名仅支持 3-20 位字母、数字及下划线');
      return;
    }
    if (password.length < 6) {
      setErrorMsg('密码长度不能少于 6 位');
      return;
    }
    if (mode === 'register' && password !== confirmPassword) {
      setErrorMsg('两次输入的密码不一致');
      return;
    }
    if (!agreeTerms) {
      setErrorMsg('请勾选并同意《用户协议》与《隐私政策》');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'login') {
        const { error } = await signInWithUsername(username.trim(), password);
        if (error) {
          setErrorMsg(error.message === 'Invalid login credentials' ? '账号或密码错误，请检查' : error.message);
          toast.error('登录失败，请核对信息');
        } else {
          toast.success('登录成功，欢迎回到智衡投资！');
          onOpenChange(false);
          if (onSuccess) onSuccess();
        }
      } else {
        const { error } = await signUpWithUsername(username.trim(), password);
        if (error) {
          setErrorMsg(error.message);
          toast.error(`注册失败: ${error.message}`);
        } else {
          toast.success('注册成功！已为您完成安全建档');
          onOpenChange(false);
          if (onSuccess) onSuccess();
        }
      }
    } catch (err: any) {
      setErrorMsg(err.message || '操作发生异常');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-md p-6 bg-card border-border shadow-xl">
        <DialogHeader className="space-y-1">
          <div className="flex items-center space-x-2">
            <div className="w-8 h-8 rounded bg-primary/10 flex items-center justify-center text-primary">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <DialogTitle className="text-xl font-semibold text-foreground">
              {mode === 'login' ? '登录智衡投资账号' : '注册智衡投资新账号'}
            </DialogTitle>
          </div>
          <DialogDescription className="text-xs text-muted-foreground">
            智衡投资 AI · 个人持仓、自选标的与研报按账号严格加密隔离
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 mt-2">
          {errorMsg && (
            <div className="p-2.5 rounded bg-destructive/10 border border-destructive/20 text-destructive text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-foreground">用户名</Label>
            <div className="relative">
              <User className="absolute left-2.5 top-2.5 w-4 h-4 text-muted-foreground" />
              <Input
                type="text"
                placeholder="请输入用户名 (英文字母/数字/下划线)"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="pl-9 text-sm h-9"
                disabled={loading}
                autoComplete="username"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label className="text-xs font-medium text-foreground">账户密码</Label>
            <div className="relative">
              <Lock className="absolute left-2.5 top-2.5 w-4 h-4 text-muted-foreground" />
              <Input
                type="password"
                placeholder="请输入密码 (不少于6位)"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="pl-9 text-sm h-9"
                disabled={loading}
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              />
            </div>
          </div>

          {mode === 'register' && (
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-foreground">确认密码</Label>
              <div className="relative">
                <Lock className="absolute left-2.5 top-2.5 w-4 h-4 text-muted-foreground" />
                <Input
                  type="password"
                  placeholder="请再次输入相同密码"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="pl-9 text-sm h-9"
                  disabled={loading}
                  autoComplete="new-password"
                />
              </div>
            </div>
          )}

          <div className="flex items-start space-x-2 pt-1">
            <Checkbox
              id="terms"
              checked={agreeTerms}
              onCheckedChange={(checked) => setAgreeTerms(Boolean(checked))}
              className="mt-0.5"
            />
            <label htmlFor="terms" className="text-xs text-muted-foreground leading-snug cursor-pointer select-none">
              我已认真阅读并完全同意
              <span className="text-primary hover:underline mx-0.5">《用户服务协议》</span>
              与
              <span className="text-primary hover:underline mx-0.5">《隐私权保护政策》</span>
              ，知晓本平台所有AI分析仅供投研参考，不构成投资建议与买卖承诺。
            </label>
          </div>

          <Button type="submit" className="w-full h-9 font-medium" disabled={loading}>
            {loading ? '正在处理中...' : (mode === 'login' ? '立即登录' : '同意条款并注册')}
          </Button>

          <div className="flex items-center justify-between text-xs text-muted-foreground pt-1 border-t border-border">
            <span>
              {mode === 'login' ? '还没有智衡账号？' : '已经拥有账号？'}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="text-primary hover:text-primary/90 text-xs px-2 h-7"
              onClick={() => {
                setMode(mode === 'login' ? 'register' : 'login');
                setErrorMsg('');
              }}
            >
              {mode === 'login' ? '免费注册新用户' : '返回直接登录'}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};
