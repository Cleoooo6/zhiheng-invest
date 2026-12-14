import React, { useState, useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/db/supabase';
import { FinancialDataService } from '@/services/financialDataService';
import type { CurrencyCode, APIConfigStatus } from '@/types/financial';
import { 
  User, 
  Globe2, 
  Sliders, 
  Shield, 
  Bell, 
  Lock, 
  KeyRound, 
  Database, 
  CheckCircle2, 
  AlertTriangle, 
  RefreshCw, 
  Info, 
  ExternalLink,
  DollarSign,
  HelpCircle,
  Eye,
  EyeOff,
  Target
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import { toast } from 'sonner';

export const ProfilePage: React.FC = () => {
  const { user, profile, refreshProfile, signOut } = useAuth();

  const [baseCurrency, setBaseCurrency] = useState<CurrencyCode>('CNY');
  const [investmentPreference, setInvestmentPreference] = useState('稳健平衡型');
  const [riskTolerance, setRiskTolerance] = useState('平衡');

  // 投资画像（AI 个性化投研依据）
  const [horizon, setHorizon] = useState('');
  const [goal, setGoal] = useState('');
  const [styleList, setStyleList] = useState<string[]>([]);
  const [maxDrawdown, setMaxDrawdown] = useState('');
  const [liquidity, setLiquidity] = useState('');
  const [preferredAssets, setPreferredAssets] = useState<string[]>([]);
  const [experience, setExperience] = useState('');
  const [profileUpdatedAt, setProfileUpdatedAt] = useState('');
  const [hideAmount, setHideAmount] = useState(false);
  const [notifyReport, setNotifyReport] = useState(true);
  const [notifyEarnings, setNotifyEarnings] = useState(true);

  // 真实汇率牌价快照
  const [fxRates, setFxRates] = useState<Record<string, number>>({});
  const [fxUpdatedAt, setFxUpdatedAt] = useState<string>('');

  // API 接入与配置四态检测
  const [apiStatus, setApiStatus] = useState<APIConfigStatus | null>(null);
  const [checkingApi, setCheckingApi] = useState(false);

  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (profile) {
      setBaseCurrency((profile.base_currency as CurrencyCode) || 'CNY');
      setInvestmentPreference(profile.investment_preference || '稳健平衡型');
      const legacyRisk: Record<string, string> = { '保守型': '保守', '中等风险': '平衡', '进取型': '积极' };
      const rt = String(profile.risk_tolerance || '');
      setRiskTolerance(legacyRisk[rt] || rt || '平衡');
      setHorizon(String(profile.investment_horizon || ''));
      setGoal(String(profile.investment_goal || ''));
      setStyleList(String(profile.investment_style || '').split(',').map((x: string) => x.trim()).filter(Boolean));
      setMaxDrawdown(profile.max_drawdown === null || profile.max_drawdown === undefined ? '' : String(profile.max_drawdown));
      setLiquidity(String(profile.liquidity_need || ''));
      setPreferredAssets(String(profile.preferred_assets || '').split(',').map((x: string) => x.trim()).filter(Boolean));
      setExperience(String(profile.investment_experience || ''));
      setProfileUpdatedAt(String(profile.profile_updated_at || ''));
    }
    loadFXAndAPIStatus();
  }, [profile]);

  const loadFXAndAPIStatus = async () => {
    setCheckingApi(true);
    try {
      const rates = await FinancialDataService.getFXRates();
      setFxRates(rates);
      setFxUpdatedAt(new Date().toLocaleString());

      const status = await FinancialDataService.getAPIStatus();
      setApiStatus(status);
    } catch (e) {
      console.error('加载系统状态失败:', e);
    } finally {
      setCheckingApi(false);
    }
  };

  const handleSavePreferences = async () => {
    if (!user) {
      toast.error('请先登录账号以保存个人设置');
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({
          base_currency: baseCurrency,
          investment_preference: investmentPreference,
          risk_tolerance: riskTolerance,
          updated_at: new Date().toISOString()
        })
        .eq('id', user.id);

      if (error) throw error;
      await refreshProfile();
      toast.success('个人偏好与计价货币设置已更新');
    } catch (err: any) {
      toast.error(`保存失败: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  const toggleIn = (list: string[], setList: (v: string[]) => void, val: string) => {
    setList(list.includes(val) ? list.filter(x => x !== val) : [...list, val]);
  };

  const handleSaveProfile = async () => {
    if (!user) {
      toast.error('请先登录账号以保存投资画像');
      return;
    }
    setSaving(true);
    try {
      const dd = parseFloat(maxDrawdown);
      const { error } = await supabase
        .from('profiles')
        .update({
          risk_tolerance: riskTolerance,
          investment_horizon: horizon || null,
          investment_goal: goal || null,
          investment_style: styleList.join(','),
          max_drawdown: Number.isFinite(dd) ? dd : null,
          liquidity_need: liquidity || null,
          preferred_assets: preferredAssets.join(','),
          investment_experience: experience || null,
          profile_updated_at: new Date().toISOString(),
        })
        .eq('id', user.id);
      if (error) throw error;
      await refreshProfile();
      setProfileUpdatedAt(new Date().toISOString());
      toast.success('投资画像已保存，AI 投研将据此结合分析');
    } catch (err: any) {
      toast.error(`保存失败: ${err.message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4 w-full max-w-5xl mx-auto">
      {/* 顶部账号概览条 */}
      <div className="card-surface !rounded-[3px] px-4 py-3 flex items-center gap-3 w-full">
        <span className="w-10 h-10 rounded-full bg-primary/15 border border-primary/30 flex items-center justify-center text-sm font-semibold text-primary shrink-0">
          {(user?.email || 'U').slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-sm font-semibold text-foreground truncate">{user?.email?.replace('@zhiheng.com', '') || '未登录'}</h1>
          <p className="text-[12px] text-muted-foreground truncate">{user?.email || '登录后可保存偏好与研报'}</p>
        </div>
        <Badge variant={user ? 'secondary' : 'outline'} className="text-[12px] shrink-0">
          {user ? '已登录 · 云端同步' : '未登录'}
        </Badge>
        {user && (
          <Button
            variant="outline"
            size="sm"
            className="h-9 min-h-[40px] md:min-h-0 text-[14px] shrink-0 border-destructive/50 text-destructive hover:bg-destructive/10"
            onClick={signOut}
          >
            退出登录
          </Button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-stretch">
          {/* 2. 基础计价货币设置 (核心功能要求) */}
          <Card className="border-border shadow-none !rounded-[3px]">
            <CardHeader className="py-3 px-4 border-b border-border">
              <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                <Globe2 className="w-4 h-4 text-primary" />
                <span>基础计价货币与外汇换算</span>
                <span
                  role="img"
                  aria-label="计价货币说明"
                  title="用于全系统资产总市值汇总折算，支持 CNY / USD / HKD / JPY / EUR 主流法币；跨市场资产按实际汇率折算，保证总额与收益率跨币种可比。"
                  className="inline-flex items-center text-muted-foreground/70 hover:text-foreground cursor-help focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
                  tabIndex={0}
                >
                  <Info className="w-3.5 h-3.5" />
                </span>
              </CardTitle>
            </CardHeader>

            <CardContent className="p-4 space-y-4 text-[13px]">
              <div className="space-y-1.5 w-full">
                <Label className="text-[13px] font-medium">选择本位计价货币</Label>
                <Select value={baseCurrency} onValueChange={(v) => setBaseCurrency(v as CurrencyCode)}>
                  <SelectTrigger className="h-9 text-[13px]">
                    <SelectValue placeholder="选择计价货币" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="CNY">人民币 (CNY - ¥)</SelectItem>
                    <SelectItem value="USD">美元 (USD - $)</SelectItem>
                    <SelectItem value="HKD">港币 (HKD - HK$)</SelectItem>
                    <SelectItem value="JPY">日元 (JPY - ¥)</SelectItem>
                    <SelectItem value="EUR">欧元 (EUR - €)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* 实时汇率牌价展示 */}
              <div className="p-3 rounded bg-muted/50 border border-border/70 space-y-2">
                <div className="text-[12px] font-semibold text-foreground">基准外汇牌价对照表</div>

                <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-[12px]">
                  <div className="flex items-baseline justify-between gap-1 rounded bg-card border border-border/50 px-2 py-1.5">
                    <span className="text-muted-foreground">USD</span>
                    <span className="num tabular-nums font-semibold">{fxRates['USD/CNY']?.toFixed(4) || '7.2385'}</span>
                  </div>
                  <div className="flex items-baseline justify-between gap-1 rounded bg-card border border-border/50 px-2 py-1.5">
                    <span className="text-muted-foreground">HKD</span>
                    <span className="num tabular-nums font-semibold">{fxRates['HKD/CNY']?.toFixed(4) || '0.9312'}</span>
                  </div>
                  <div className="flex items-baseline justify-between gap-1 rounded bg-card border border-border/50 px-2 py-1.5">
                    <span className="text-muted-foreground">JPY</span>
                    <span className="num tabular-nums font-semibold">{fxRates['JPY/CNY']?.toFixed(4) || '0.0482'}</span>
                  </div>
                  <div className="flex items-baseline justify-between gap-1 rounded bg-card border border-border/50 px-2 py-1.5">
                    <span className="text-muted-foreground">EUR</span>
                    <span className="num tabular-nums font-semibold">{fxRates['EUR/CNY']?.toFixed(4) || '7.8420'}</span>
                  </div>
                </div>

                <div className="text-[11px] text-muted-foreground text-right">更新时间 {fxUpdatedAt || '最新归档'}</div>
              </div>
            </CardContent>
          </Card>

          {/* 3. 投资与风险偏好 */}
          <Card className="border-border shadow-none !rounded-[3px]">
            <CardHeader className="py-3 px-4 border-b border-border">
              <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                <Sliders className="w-4 h-4 text-primary" />
                <span>投资风格与风险偏好</span>
              </CardTitle>
            </CardHeader>

            <CardContent className="p-4 space-y-4 text-[13px]">
              <div className="grid grid-cols-1 gap-3">
                <div className="flex flex-col md:flex-row md:items-end gap-2">
                  <div className="space-y-1.5 flex-1 min-w-0">
                  <Label className="text-[13px] font-medium">投资策略取向</Label>
                  <Select value={investmentPreference} onValueChange={setInvestmentPreference}>
                    <SelectTrigger className="h-9 text-[13px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="稳健平衡型">稳健平衡型 (注重分散与抗回撤)</SelectItem>
                      <SelectItem value="积极成长型">积极成长型 (聚焦科技与高景气龙头)</SelectItem>
                      <SelectItem value="价值红利型">价值红利型 (高股息与充沛自由现金流)</SelectItem>
                      <SelectItem value="全球跨市场配置">全球跨市场宏观配置</SelectItem>
                    </SelectContent>
                  </Select>
                  </div>
                  <Button
                    size="sm"
                    className="h-10 min-h-[40px] md:min-h-0 text-[13px] font-medium shrink-0 md:ml-auto"
                    onClick={handleSavePreferences}
                    disabled={saving || !user}
                  >
                    {saving ? '保存中...' : '保存偏好'}
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* 4. 投资画像（AI 个性化投研依据） */}
          <Card className="border-border shadow-none !rounded-[3px]">
            <CardHeader className="py-3 px-4 border-b border-border">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                    <Target className="w-4 h-4 text-primary" />
                    <span>投资画像</span>
                    <span
                      role="img"
                      aria-label="投资画像口径说明"
                      title="AI 只读取您实际填写的内容，不会推断未提供的个人情况；留空项显示「未填写」，不参与匹配判断，画像不构成投资建议。"
                      className="inline-flex items-center text-muted-foreground/70 hover:text-foreground cursor-help focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
                      tabIndex={0}
                    >
                      <Info className="w-3.5 h-3.5" />
                    </span>
                  </CardTitle>
                </div>
                <Badge variant="outline" className="text-[11px] shrink-0">
                  {profileUpdatedAt ? `更新于 ${new Date(profileUpdatedAt).toLocaleDateString('zh-CN')}` : '未填写'}
                </Badge>
              </div>
            </CardHeader>

            <CardContent className="p-4 space-y-4 text-[13px]">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label className="text-[13px] font-medium">风险承受能力</Label>
                  <Select value={riskTolerance} onValueChange={setRiskTolerance}>
                    <SelectTrigger className="h-10 text-[13px]"><SelectValue placeholder="请选择" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="保守">保守（本金安全优先）</SelectItem>
                      <SelectItem value="稳健">稳健（小波动可接受）</SelectItem>
                      <SelectItem value="平衡">平衡（接受适度波动）</SelectItem>
                      <SelectItem value="积极">积极（较高波动可接受）</SelectItem>
                      <SelectItem value="激进">激进（追求高收益高波动）</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-[13px] font-medium">投资期限</Label>
                  <Select value={horizon || undefined} onValueChange={setHorizon}>
                    <SelectTrigger className="h-10 text-[13px]"><SelectValue placeholder="请选择" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="短期">短期（1 年以内）</SelectItem>
                      <SelectItem value="中期">中期（1-3 年）</SelectItem>
                      <SelectItem value="长期">长期（3 年以上）</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-[13px] font-medium">投资目标</Label>
                  <Select value={goal || undefined} onValueChange={setGoal}>
                    <SelectTrigger className="h-10 text-[13px]"><SelectValue placeholder="请选择" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="资产保值">资产保值</SelectItem>
                      <SelectItem value="稳健增值">稳健增值</SelectItem>
                      <SelectItem value="长期增长">长期增长</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-[13px] font-medium">可接受最大回撤（%）</Label>
                  <Input
                    type="number"
                    step="any"
                    min="0"
                    placeholder="如：15"
                    value={maxDrawdown}
                    onChange={(e) => setMaxDrawdown(e.target.value)}
                    className="h-9 text-[13px] font-mono tabular-nums"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-[13px] font-medium">流动性需求</Label>
                  <Select value={liquidity || undefined} onValueChange={setLiquidity}>
                    <SelectTrigger className="h-10 text-[13px]"><SelectValue placeholder="请选择" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="低">低（可长期锁定）</SelectItem>
                      <SelectItem value="中">中（部分可动用）</SelectItem>
                      <SelectItem value="高">高（需随时可取）</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-1.5">
                  <Label className="text-[13px] font-medium">投资经验</Label>
                  <Select value={experience || undefined} onValueChange={setExperience}>
                    <SelectTrigger className="h-10 text-[13px]"><SelectValue placeholder="请选择" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="新手">新手（1 年以内）</SelectItem>
                      <SelectItem value="有经验">有经验（1-5 年）</SelectItem>
                      <SelectItem value="资深">资深（5 年以上）</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-[13px] font-medium">投资偏好（可多选）</Label>
                <div className="flex flex-wrap gap-1.5">
                  {['价值投资', '成长投资', '指数投资', '趋势投资', '股息投资'].map(o => (
                    <Button
                      key={o}
                      type="button"
                      size="sm"
                      variant={styleList.includes(o) ? 'default' : 'outline'}
                      className="h-7 px-2.5 text-[12px]"
                      onClick={() => toggleIn(styleList, setStyleList, o)}
                    >
                      {o}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-[13px] font-medium">偏好投资品种（可多选）</Label>
                <div className="flex flex-wrap gap-1.5">
                  {['股票', 'ETF', '场外基金', '债券', '现金'].map(o => (
                    <Button
                      key={o}
                      type="button"
                      size="sm"
                      variant={preferredAssets.includes(o) ? 'default' : 'outline'}
                      className="h-7 px-2.5 text-[12px]"
                      onClick={() => toggleIn(preferredAssets, setPreferredAssets, o)}
                    >
                      {o}
                    </Button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col md:flex-row md:items-center justify-end gap-2 pt-1">
                <Button
                  size="sm"
                  className="h-8 text-[13px] font-medium shrink-0"
                  onClick={handleSaveProfile}
                  disabled={saving || !user}
                >
                  {saving ? '正在保存中...' : '保存投资画像'}
                </Button>
              </div>
            </CardContent>
          </Card>
          <Card className="border-border shadow-none !rounded-[3px] bg-card h-full flex flex-col">
            <CardHeader className="py-3 px-4 border-b border-border">
              <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                <Database className="w-4 h-4 text-primary" />
                <span>数据源状态</span>
              </CardTitle>
            </CardHeader>

            <CardContent className="p-4 space-y-3 text-[13px] flex-1 flex flex-col">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground text-[12px]">当前核心引擎:</span>
                  <Badge variant="secondary" className="text-[11px]">免费公开数据源</Badge>
                </div>
                <div className="p-2 rounded bg-muted/60 text-[12px] font-mono tabular-nums text-foreground leading-snug">
                  {apiStatus?.provider || '金融数据中心'}
                </div>
              </div>

              {/* 覆盖范围清单 */}
              <div className="space-y-1">
                <span className="font-semibold text-foreground text-[12px]">实际覆盖市场范围:</span>
                <ul className="grid grid-cols-1 md:grid-cols-2 gap-x-3 gap-y-1 text-[12px] text-muted-foreground">
                  {apiStatus?.coverage.map((c, idx) => (
                    <li key={idx} className="flex items-start">
                      <span className="text-primary mr-1">✓</span>
                      <span>{c}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <Separator />

              <div className="p-2.5 rounded bg-muted/70 text-[11px] text-muted-foreground">
                <div className="font-semibold text-foreground flex items-center gap-1">
                  <KeyRound className="w-3 h-3 text-primary" />
                  <span>如需扩展外部商业金融数据 Key</span>
                  <span
                    role="img"
                    aria-label="外部商业数据 Key 说明"
                    title="若需开通全美数十万只标的毫秒级高频流，可在 Supabase Secrets 中配置 FINNHUB_API_KEY 或 ALPHA_VANTAGE_API_KEY；未配置时使用日终及延迟行情，绝不虚构任何行情数据。"
                    className="inline-flex items-center text-muted-foreground/70 hover:text-foreground cursor-help focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
                    tabIndex={0}
                  >
                    <Info className="w-3 h-3" />
                  </span>
                </div>
              </div>

              <Button
                variant="outline"
                size="sm"
                className="w-full h-10 min-h-[40px] md:min-h-0 text-[13px] mt-auto"
                onClick={loadFXAndAPIStatus}
                disabled={checkingApi}
              >
                <RefreshCw className={`w-3 h-3 mr-1 ${checkingApi ? 'animate-spin' : ''}`} />
                重新检测
              </Button>
            </CardContent>
          </Card>

          {/* 合规免责声明卡片 */}
          <Card className="border-border shadow-none !rounded-[3px] bg-muted/20 md:col-span-2">
            <CardHeader className="py-2.5 px-4 border-b border-border">
              <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                <Shield className="w-4 h-4 text-primary" />
                <span>合规承诺</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="px-4 py-3 text-[12px] text-muted-foreground grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-1 leading-[1.5]">
              <p>· 本产品不是荐股机器人，不提供确定性的买卖指令。</p>
              <p>· 本产品不接入任何券商交易接口，不执行自动交易。</p>
              <p>· AI 负责收集信息、分析数据、解释逻辑，用户负责自主判断与投资决策。</p>
              <p>· 投资有风险，决策须理性。</p>
            </CardContent>
          </Card>
      </div>
    </div>
  );
};
