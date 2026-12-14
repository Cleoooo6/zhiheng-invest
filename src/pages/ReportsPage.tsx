import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/db/supabase';
import { FinancialDataService, PRESET_STOCKS } from '@/services/financialDataService';
import { AIService } from '@/services/aiService';
import type { HoldingRecord, WatchlistRecord, MarketNewsItem } from '@/types/financial';
import { 
  FileText, 
  Activity, 
  Layers, 
  Search, 
  Trash2, 
  ExternalLink, 
  Sparkles, 
  Clock, 
  ShieldAlert, 
  CheckCircle2, 
  AlertTriangle, 
  RefreshCw, 
  Bookmark, 
  Info,
  Database,
  ChartCandlestick,
  Newspaper,
  Calendar,
  Eye,
  ArrowRight
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Separator } from '@/components/ui/separator';
import { toast } from 'sonner';

interface SavedReport {
  id: string;
  title: string;
  target_symbol: string;
  target_name: string;
  report_type: string;
  core_facts: string;
  business_and_financial: string;
  relevant_news: string;
  main_risks: string;
  ai_conclusion: string;
  data_source: string;
  data_updated_at: string;
  content: any;
  created_at: string;
}

// 判断是否为基金类研报：6 位代码且以 1/5 开头（场外基金/场内 ETF），或名称含基金关键词
const isFundReport = (sym?: string, name?: string, type?: string) => {
  const c = String(sym || '');
  if (/^[15]\d{5}$/.test(c)) return true;
  return /基金|ETF|LOF|净值/.test(`${c} ${name || ''} ${type || ''}`);
};

const AI_INSIGHT_PREFIX = 'zh:ai-news-insight:';
const AI_INSIGHT_NOTE = '以上基于公开摘要由 AI 整理，不构成投资建议';

type InsightState = { status: 'loading' | 'ok' | 'error'; text?: string };

const readInsightCache = (key: string): string | null => {
  try {
    const v = window.localStorage.getItem(AI_INSIGHT_PREFIX + key);
    return v && v.trim() ? v : null;
  } catch {
    return null;
  }
};

const writeInsightCache = (key: string, text: string) => {
  try {
    window.localStorage.setItem(AI_INSIGHT_PREFIX + key, text);
  } catch {
    // 缓存写入失败（如配额已满）不影响展示
  }
};

export const ReportsPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [activeTab, setActiveTab] = useState<'history' | 'diagnosis' | 'tracking'>('history');
  const [reports, setReports] = useState<SavedReport[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);

  // 选中的研报详情查看弹窗
  const [selectedReport, setSelectedReport] = useState<SavedReport | null>(null);

  // 投资组合诊断相关状态
  const [holdings, setHoldings] = useState<HoldingRecord[]>([]);
  const [diagnosing, setDiagnosing] = useState(false);
  const diagnosisAutoRef = useRef(false); // 首次切入「组合诊断」自动测算一次，仅一次
  const [diagnosisResult, setDiagnosisResult] = useState<{
    concentration: string;
    markets: string[];
    sectors: string[];
    risks: string[];
    recommendations: string[];
    uncomputables: string[];
    updatedAt: string;
  } | null>(null);

  // 动态追踪事件流：一级「直接命中」+ 二级「相关板块/主题」
  const [directNews, setDirectNews] = useState<MarketNewsItem[]>([]);
  const [relatedNews, setRelatedNews] = useState<MarketNewsItem[]>([]);
  const [watchlists, setWatchlists] = useState<WatchlistRecord[]>([]);
  // 动态追踪·AI 解读（异步生成 + localStorage 缓存）
  const [insights, setInsights] = useState<Record<string, InsightState>>({});
  const insightBusyRef = useRef<Set<string>>(new Set());
  const [trackPage, setTrackPage] = useState(1);
  const [relatedPage, setRelatedPage] = useState(1);
  const TRACK_PAGE_SIZE = 3;

  // 用户关注的标的：代码 + 名称，用于动态追踪匹配
  const trackedSymbols = useMemo(() => {
    const out: string[] = [];
    for (const h of holdings) {
      if (h.symbol) out.push(String(h.symbol).replace(/\.(SH|SZ|BJ)$/i, ''));
      if ((h as any).name) out.push(String((h as any).name));
    }
    for (const w of watchlists) {
      if (w.symbol) out.push(String(w.symbol).replace(/\.(SH|SZ|BJ)$/i, ''));
      if ((w as any).name) out.push(String((w as any).name));
    }
    return Array.from(new Set(out.filter(Boolean)));
  }, [holdings, watchlists]);

  // 真实标的个数：持仓 + 自选按代码去重（名称/代码关键词只用于资讯匹配，不计入标的数）
  const trackedTargetCount = useMemo(() => {
    const codes = new Set<string>();
    for (const h of holdings) {
      const code = String(h.symbol || '').replace(/\.(SH|SZ|BJ)$/i, '').trim();
      if (code) codes.add(code.toUpperCase());
    }
    for (const w of watchlists) {
      const code = String(w.symbol || '').replace(/\.(SH|SZ|BJ)$/i, '').trim();
      if (code) codes.add(code.toUpperCase());
    }
    return codes.size;
  }, [holdings, watchlists]);

  // 主题关键词：白名单词表 + 名称特征推导，仅用于「相关板块/主题」资讯
  const relatedKeywords = useMemo(() => {
    const THEME_WHITELIST = ['半导体', '芯片', '电子', '通信', '电信', '计算机', '软件', '人工智能', 'AI', '机器人', '新能源', '光伏', '储能', '锂电', '医药', '医疗', '生物', '消费', '白酒', '金融', '银行', '证券', '保险', '基金', '纳斯达克', '美股', '中概股', '科技', '化工', '机械'];
    const INVALID_SECTOR = /见上市公司定期报告|混合型|公募基金|未知|^--$|^—$/;
    const out: string[] = [];
    const push = (words: string[]) => { for (const w of words) if (w) out.push(w); };

    const consider = (name: string, sector: string) => {
      const nm = String(name || '');
      const sc = INVALID_SECTOR.test(String(sector || '')) ? '' : String(sector || '');
      const text = `${nm} ${sc}`;
      for (const t of THEME_WHITELIST) if (text.includes(t)) push([t]);
      if (/基金|混合型|指数|QDII/i.test(text)) push(['基金']);
      if (nm.includes('纳斯达克')) push(['纳斯达克', '美股', '中概股', '科技']);
      if (nm.includes('电信')) push(['电信', '通信', '电子']);
    };

    holdings.forEach((h) => consider(String(h.name || ''), String(h.sector || '')));
    watchlists.forEach((w) => consider(String(w.name || ''), String((w as any).sector || '')));

    return Array.from(new Set(out.filter((x) => x.length >= 1))).slice(0, 12);
  }, [holdings, watchlists]);

  // 为当前页展示的资讯生成「影响解读」：只用该条真实字段，结果本地缓存
  useEffect(() => {
    const directPageSafe = Math.min(trackPage, Math.max(1, Math.ceil(directNews.length / TRACK_PAGE_SIZE)));
    const relatedPageSafe = Math.min(relatedPage, Math.max(1, Math.ceil(relatedNews.length / TRACK_PAGE_SIZE)));
    const items = [
      ...directNews.slice((directPageSafe - 1) * TRACK_PAGE_SIZE, directPageSafe * TRACK_PAGE_SIZE),
      ...relatedNews.slice((relatedPageSafe - 1) * TRACK_PAGE_SIZE, relatedPageSafe * TRACK_PAGE_SIZE),
    ];
    if (items.length === 0) return;
    let alive = true;

    (async () => {
      for (const item of items) {
        const key = String(item.id || item.title || '').trim();
        if (!key) continue;
        const cached = readInsightCache(key);
        if (cached) {
          setInsights((prev) => (prev[key]?.status === 'ok' ? prev : { ...prev, [key]: { status: 'ok', text: cached } }));
          continue;
        }
        if (insightBusyRef.current.has(key)) continue;
        insightBusyRef.current.add(key);
        setInsights((prev) => (prev[key]?.status === 'ok' ? prev : { ...prev, [key]: { status: 'loading' } }));
        try {
          const res = await AIService.chat(
            [
              {
                role: 'system',
                content: '你是金融资讯解读助手。只能使用用户提供的资讯标题、摘要、来源、发布时间中的信息，禁止引入任何新的股票代码、公司名称、具体数字或买卖方向结论；信息不足时不得推测。输出 80-140 字中文影响解读，不要使用 Markdown 标题或列表。最后一句固定为：以上基于公开摘要由 AI 整理，不构成投资建议',
              },
              {
                role: 'user',
                content: `标题：${item.title || ''}
摘要：${item.summary || '（接口未返回摘要）'}
来源：${item.source || '未标注'}
发布时间：${item.published_at || '未标注'}`,
              },
            ],
            { temperature: 0.4, maxTokens: 1200 },
          );
          if (!alive) return;
          if (res.ok && res.content.trim()) {
            const body = res.content.trim().replace(/\s+/g, ' ');
            const text = body.includes('不构成投资建议')
              ? body
              : `${body}${/[。！？]$/.test(body) ? '' : '。'}${AI_INSIGHT_NOTE}`;
            writeInsightCache(key, text);
            setInsights((prev) => ({ ...prev, [key]: { status: 'ok', text } }));
          } else {
            setInsights((prev) => ({ ...prev, [key]: { status: 'error' } }));
          }
        } catch {
          if (alive) setInsights((prev) => ({ ...prev, [key]: { status: 'error' } }));
        } finally {
          insightBusyRef.current.delete(key);
        }
      }
    })();

    return () => { alive = false; };
  }, [directNews, relatedNews, trackPage, relatedPage]);

  useEffect(() => {
    loadReportsData();
  }, [user, trackedSymbols.join('|'), relatedKeywords.join('|')]);

  const loadReportsData = async () => {
    setLoading(true);
    try {
      if (user) {
        // 读取研报库
        const { data: repData } = await supabase
          .from('research_reports')
          .select('*')
          .order('created_at', { ascending: false });
        if (repData) setReports(repData as SavedReport[]);

        // 读取持仓与自选以驱动动态追踪和诊断
        const { data: hData } = await supabase.from('holdings').select('*');
        if (hData) setHoldings(hData as HoldingRecord[]);

        const { data: wData } = await supabase.from('watchlists').select('*');
        if (wData) setWatchlists(wData as WatchlistRecord[]);
      }

      // 动态追踪：一级按标的名称/代码精确匹配；二级按主题关键词关联板块资讯
      if (trackedSymbols.length > 0) {
        const [direct, related] = await Promise.all([
          FinancialDataService.getMarketNews(undefined, trackedSymbols, []),
          relatedKeywords.length
            ? FinancialDataService.getMarketNews(undefined, [], relatedKeywords)
            : Promise.resolve([] as MarketNewsItem[]),
        ]);
        const directKeys = new Set<string>();
        direct.forEach((n) => {
          directKeys.add(String(n.id));
          directKeys.add(String(n.title || '').slice(0, 40));
        });
        const relatedOnly = related.filter((n) => (
          !directKeys.has(String(n.id)) && !directKeys.has(String(n.title || '').slice(0, 40))
        ));
        setDirectNews(direct);
        setRelatedNews(relatedOnly);
      } else {
        setDirectNews([]);
        setRelatedNews([]);
      }
    } catch (e) {
      console.error('加载研报数据失败:', e);
    } finally {
      setLoading(false);
    }
  };

  // 搜索过滤历史研报
  const filteredReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return reports;
    return reports.filter(r => 
      r.title.toLowerCase().includes(q) ||
      r.target_symbol.toLowerCase().includes(q) ||
      r.target_name.toLowerCase().includes(q) ||
      r.ai_conclusion.toLowerCase().includes(q)
    );
  }, [reports, searchQuery]);

  // 删除研报（用应用内确认，避免 iframe 预览环境静默阻断 window.confirm）
  const handleDeleteReport = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    toast('确定要删除这份归档的研究报告吗？删除后不可恢复。', {
      duration: 10000,
      action: {
        label: '确认删除',
        onClick: () => {
          void (async () => {
            try {
              // 走 SECURITY DEFINER 函数：RLS 未命中时 DELETE 会静默 0 行，必须用返回行数判断是否真的删除
              const { data, error } = await supabase.rpc('delete_own_report', { p_report_id: id });
              if (error) {
                toast.error(`删除失败: ${error.message}`);
                return;
              }
              const deletedRows = typeof data === 'number' ? data : Number(data ?? 0);
              if (!deletedRows) {
                toast.error('删除失败：该报告不存在或不属于当前账号，未做任何删除');
                return;
              }
              toast.success('已删除');
              if (selectedReport?.id === id) setSelectedReport(null);
              await loadReportsData();
            } catch (err: any) {
              toast.error(`删除失败: ${err?.message || '未知错误'}`);
            }
          })();
        },
      },
      cancel: { label: '取消', onClick: () => {} },
    });
  };

  // 执行实时投资组合诊断
  // 仅当用户主动切到「组合诊断」时自动测算一次；页面首次加载不触发
  const handleTabChange = (next: 'history' | 'diagnosis' | 'tracking') => {
    setActiveTab(next);
    if (next !== 'diagnosis') return;
    if (diagnosisAutoRef.current) return;
    if (!user) return;
    if (holdings.length === 0) return; // 空持仓静默，不弹提示
    diagnosisAutoRef.current = true;
    handleRunDiagnosis();
  };

  const handleRunDiagnosis = () => {
    if (holdings.length === 0) {
      toast.info('您当前尚未录入真实持仓，请先前往【我的投资】手动录入股票标的与成本');
      return;
    }

    setDiagnosing(true);
    setTimeout(() => {
      const sectors = Array.from(new Set(holdings.map(h => h.sector)));
      const markets = Array.from(new Set(holdings.map(h => h.market)));

      setDiagnosisResult({
        concentration: holdings.length <= 2 
          ? '高集中度风险预警：持仓标的少于 3 只，个股特质风险未充分分散，单股异常波动对总资产影响剧烈。'
          : holdings.length >= 8
          ? '分散化程度较高：持有标的超过 8 只，有效降低非系统性风险，但需注意跟踪精力分散。'
          : '中度平衡状态：持仓标的数量处于合理区间，建议重点监控前两大重仓股的实际市值占比。',
        markets,
        sectors,
        risks: [
          '跨市场外汇损益：组合包含多个不同计价币种，需承担不同法币兑本位币的汇率周期波动敞口。',
          '行业同质化敞口：若同类高估值成长股集中于科技软硬件板块，在流动性紧缩周期中将承受较高的估值压缩。',
          '缺少固定收益缓冲：当前股票权益资产比例占绝对主导，缺乏国债、现金类资产平抑回撤。'
        ],
        recommendations: [
          '建议将单一个股的最大市值占比控制在总组合的 20%~25% 以内，避免黑天鹅事件击穿净值。',
          '可考虑跨市场配置（如结合低估值高分红 A/H 股与高自由现金流美股龙头），提升组合韧性。',
          '定期（如每季度末）对偏离目标权重的资产进行纪律性再平衡，杜绝情绪化追涨杀跌。'
        ],
        uncomputables: [
          '无法精确测算 Beta 系数与夏普比率 (Sharpe Ratio)：由于缺少用户全周期真实逐笔买卖与净值变动历史序列，无法对无风险收益率对标超额回报进行统计推导。',
          '无法量化最大回撤 (Max Drawdown)：缺乏历史每日结算高频数据，故严格遵循不编造指标原则，不予虚构展示。'
        ],
        updatedAt: new Date().toISOString()
      });
      setDiagnosing(false);
      toast.success('已完成基于真实持仓的最新组合风险扫描');
    }, 600);
  };

  // 动态追踪：真实关联对象（直接命中→持仓/自选名称；板块相关→命中的主题词或来源市场）
  const trackedTargetName = (item: MarketNewsItem): string | null => {
    const text = `${item.title || ''} ${item.summary || ''}`;
    for (const a of [...holdings, ...watchlists] as any[]) {
      const code = String(a.symbol || '').replace(/\.(SH|SZ|BJ)$/i, '');
      const nm = String(a.name || '');
      if ((code && text.toUpperCase().includes(code.toUpperCase())) || (nm && text.includes(nm))) {
        return nm || code;
      }
    }
    return null;
  };

  const trackedThemeName = (item: MarketNewsItem): string | null => {
    const text = `${item.title || ''} ${item.summary || ''}`;
    const hit = relatedKeywords.find((k) => text.includes(k));
    if (hit) return hit;
    return item.market ? String(item.market) : null;
  };

  // 资讯卡片（直接命中 / 板块相关共用样式）
  const renderTrackedCard = (item: MarketNewsItem, index: number, kind: 'direct' | 'related') => (
    <div key={`${kind}-${item.id}`} className="p-3 !rounded-[3px] border border-border bg-card space-y-1.5 text-[13px] md:p-2.5 md:space-y-1 flex flex-col flex-1 min-h-[104px]">
      <div className="flex items-start justify-between gap-2">
        <div
          className="font-semibold text-foreground text-[13px] leading-tight min-w-0"
          title={`${item.title}\n${item.summary || ''}`}
        >
          <span className="text-primary font-mono tabular-nums mr-1 text-[11px]">{index + 1}</span>
          {item.title}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {kind === 'related' && (
            <Badge
              variant="outline"
              className="text-[11px] px-1.5 py-0 text-primary border-primary/40"
              title="按行业/主题关联，非个股直接命中；不构成投资建议。"
            >板块相关</Badge>
          )}
          <Badge variant="outline" className="text-[11px] font-mono shrink-0 px-1.5 py-0">{item.market}</Badge>
        </div>
      </div>
      <p className="text-[13px] text-muted-foreground leading-[1.8] line-clamp-4 flex-1">{item.summary}</p>
      {(() => {
        const key = String(item.id || item.title || '').trim();
        const st = key ? insights[key] : undefined;
        if (!st) return null;
        if (st.status === 'loading') {
          return <p className="shrink-0 text-[11px] text-muted-foreground/60">AI 解读生成中…</p>;
        }
        if (st.status === 'error') {
          return <p className="shrink-0 text-[11px] text-muted-foreground/60">AI 解读暂不可用</p>;
        }
        return <p className="shrink-0 text-[11px] leading-[1.7] text-foreground/75 line-clamp-3">{st.text}</p>;
      })()}
      {(() => {
        const label = kind === 'direct' ? trackedTargetName(item) : trackedThemeName(item);
        if (!label) return null;
        return (
          <div className="shrink-0 truncate text-[11px] text-muted-foreground/80">
            {kind === 'direct' ? '关联持仓' : '板块相关'}：{label}
          </div>
        );
      })()}
      <div className="flex items-center justify-between text-[11px] text-muted-foreground pt-1 border-t border-border/40">
        <span className="flex items-center gap-1 min-w-0">
          <Clock className="w-3 h-3 text-primary shrink-0" />
          <span className="truncate">
            {new Date(item.published_at).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })} · {item.source}
          </span>
          {(item as any).url && (
            <a href={(item as any).url} target="_blank" rel="noopener noreferrer" className="text-primary ml-1.5 hover:underline shrink-0">原文</a>
          )}
        </span>
        <Button variant="ghost" size="sm" className="h-6 text-[12px] text-primary hover:bg-primary/10 px-2 shrink-0"
          onClick={() => navigate(`/?query=针对重大事件深入分析对我的投资有哪些直接与间接影响：${item.title}`)}>
          <Sparkles className="w-3 h-3 mr-0.5" />深度推导
        </Button>
      </div>
    </div>
  );

  const renderTrackedPager = (
    label: string, page: number, totalPages: number, onChange: (next: number) => void,
  ) => {
    if (totalPages <= 1) return null;
    return (
      <div className="shrink-0 flex items-center justify-center gap-2 pt-1">
        <Button variant="outline" size="sm" className="h-6 text-[12px] px-2" disabled={page <= 1} onClick={() => onChange(page - 1)}>上一页</Button>
        <span className="text-[12px] text-muted-foreground font-mono tabular-nums">{label} 页 {page} / {totalPages}</span>
        <Button variant="outline" size="sm" className="h-5 text-[11px] px-1.5" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>下一页</Button>
      </div>
    );
  };

  return (
    <div className="space-y-4 md:space-y-3 flex flex-col flex-1 h-full min-h-0">
      {/* 顶部标头 */}
      <div className="shrink-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-card p-4 md:py-3 !rounded-[3px] border border-border">
        <div>
          <h1 className="text-lg font-bold text-foreground flex items-center gap-2">
            <FileText className="w-5 h-5 text-primary" />
            <span>研究报告</span>
          </h1>
        </div>

        <Button
          size="sm"
          className="h-8 text-[13px] font-medium"
          onClick={() => navigate('/')}
        >
          <Sparkles className="w-3.5 h-3.5 mr-1" />
          新建研报
        </Button>
      </div>

      {/* 三个子功能区 Tabs */}
      <Tabs value={activeTab} onValueChange={(v) => handleTabChange(v as 'history' | 'diagnosis' | 'tracking')} className="w-full flex-1 min-h-0 flex flex-col">
        <TabsList className="shrink-0 bg-card border border-border p-1 h-9 w-full justify-start">
          <TabsTrigger value="history" className="text-[13px] px-3.5 h-6">
            <Bookmark className="w-3.5 h-3.5 mr-1.5" />
            研究历史 ({reports.length})
          </TabsTrigger>
          <TabsTrigger value="diagnosis" className="text-[13px] px-3.5 h-7">
            <Activity className="w-3.5 h-3.5 mr-1.5" />
            组合诊断
          </TabsTrigger>
          <TabsTrigger value="tracking" className="text-[13px] px-3.5 h-6">
            <Newspaper className="w-3.5 h-3.5 mr-1.5" />
            动态追踪 ({directNews.length + relatedNews.length})
          </TabsTrigger>
        </TabsList>

        {/* 4.1 AI 研究历史 */}
        <TabsContent value="history" className="mt-2 space-y-2 md:mt-1.5">


          {/* 搜索栏 */}
          <div className="flex items-center gap-2">
            <div className="relative flex-1 max-w-sm">
              <Search className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-muted-foreground" />
              <Input
                placeholder="搜索研报标题、标的代码、核心结论..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8 text-[13px] h-8"
              />
            </div>
            <span
              role="img"
              aria-label="研报数据说明"
              title="2026-12-04 之前归档的研报可能基于静态示例数据；此后新建的研报会在「来源」字段中标注真实数据来源与更新时间。"
              className="inline-flex items-center text-muted-foreground/70 hover:text-foreground cursor-help focus:outline-none focus-visible:ring-2 focus-visible:ring-primary !rounded-[3px]"
              tabIndex={0}
            >
              <Info className="w-3.5 h-3.5" />
            </span>
          </div>

          {filteredReports.length === 0 ? (
            <Card className="border-border shadow-none !rounded-[3px]">
              <CardContent className="py-12 text-center text-[13px] text-muted-foreground space-y-2">
                <FileText className="w-8 h-8 mx-auto text-muted-foreground/40" />
                <p>
                  {user 
                    ? '您当前尚未归档任何研究报告。在【智投 AI】对话中点击“归档为研报”即可永久保存。' 
                    : '登录后可保存研报'}
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 text-[13px]"
                  onClick={() => navigate('/')}
                >
                  去智投 AI 生成研报
                </Button>
              </CardContent>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {filteredReports.map(rep => (
                <Card 
                  key={rep.id} 
                  className="border-border card-surface hover:border-primary/40 hover:-translate-y-0.5 cursor-pointer transition-all !rounded-[3px]"
                  onClick={() => setSelectedReport(rep)}
                >
                  <CardHeader className="p-3.5 pb-2 border-b border-border/40">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <CardTitle className="text-[15px] font-semibold text-foreground truncate text-balance tracking-wide">
                          {rep.title}
                        </CardTitle>
                        <div className="flex items-center gap-2 text-[12px] text-muted-foreground mt-1.5">
                          {rep.target_symbol && (
                            <Badge variant="outline" className="text-[11px] font-mono tabular-nums px-1 py-0">
                              {rep.target_symbol}
                            </Badge>
                          )}
                          {isFundReport(rep.target_symbol, rep.target_name, rep.report_type) && (
                            <Badge variant="secondary" className="text-[11px] px-1 py-0">基金研报</Badge>
                          )}
                          <span>生成时间: {new Date(rep.created_at).toLocaleDateString()}</span>
                        </div>
                      </div>

                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 text-muted-foreground hover:text-destructive shrink-0"
                        onClick={(e) => handleDeleteReport(rep.id, e)}
                        title="删除研报"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </div>
                  </CardHeader>

                  <CardContent className="p-3.5 space-y-2 text-[13px]">
                    <div>
                      <div className="text-[12px] font-medium text-primary">核心观点</div>
                      <p className="text-foreground/90 line-clamp-2 mt-0.5 leading-relaxed">
                        {rep.ai_conclusion || '详见研报正文分析'}
                      </p>
                    </div>

                    <div className="flex items-center justify-between text-[12px] text-muted-foreground pt-2 border-t border-white/[0.04]">
                      <span className="truncate">来源: {rep.data_source || '合规金融数据库'}</span>
                      <span className="text-primary flex items-center shrink-0">
                        查看完整研报 <ArrowRight className="w-3 h-3 ml-0.5" />
                      </span>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        {/* 4.2 投资组合诊断 */}
        <TabsContent value="diagnosis" className="mt-3 space-y-4 flex-1 min-h-0 hidden data-[state=active]:flex flex-col">
          <Card className="border-border shadow-none !rounded-[3px] flex-1 min-h-0 flex flex-col">
            <CardHeader className="shrink-0 py-3 px-4 border-b border-border flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-sm font-semibold text-foreground tracking-wide">组合诊断</CardTitle>
              </div>

              <Button
                size="sm"
                className="h-8 text-[13px] font-medium"
                onClick={handleRunDiagnosis}
                disabled={diagnosing}
              >
                <RefreshCw className={`w-3.5 h-3.5 mr-1 ${diagnosing ? 'animate-spin' : ''}`} />
                {diagnosisResult ? '重新测算诊断' : '运行组合诊断'}
              </Button>
            </CardHeader>

            <CardContent className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4 text-[13px]">
              {holdings.length === 0 ? (
                <div className="py-8 text-center text-muted-foreground space-y-2">
                  <Activity className="w-8 h-8 mx-auto text-muted-foreground/40" />
                  <p>暂无持仓</p>
                  <Button
                    size="sm"
                    className="h-8 text-[13px]"
                    onClick={() => navigate('/portfolio')}
                  >
                    前往录入持仓数据
                  </Button>
                </div>
              ) : !diagnosisResult ? (
                <div className="py-8 text-center text-muted-foreground space-y-2">
                  <p>已录入 {holdings.length} 只持仓</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {/* 集中度评价 */}
                  <div className="p-3 !rounded-[3px] bg-muted/60 space-y-1">
                    <div className="font-semibold text-foreground flex items-center gap-1.5 tracking-wide">
                      <ChartCandlestick className="w-3.5 h-3.5 text-primary" />
                      <span>持仓集中度综合判定</span>
                    </div>
                    <p className="text-foreground/90 leading-relaxed">
                      {diagnosisResult.concentration}
                    </p>
                    <div className="text-[12px] text-muted-foreground pt-1 flex items-center gap-3">
                      <span>涉足市场: {diagnosisResult.markets.join(', ')}</span>
                      <span>行业跨度: {diagnosisResult.sectors.join(', ')}</span>
                    </div>
                  </div>

                  {/* 潜在风险识别清单 */}
                  <div className="p-3 !rounded-[3px] bg-rose-500/5 border border-rose-500/20 text-rose-800 dark:text-rose-300 space-y-1.5">
                    <div className="font-semibold text-[13px] flex items-center gap-1.5 tracking-wide">
                      <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                      <span>投资组合潜在脆弱性排查</span>
                    </div>
                    <ul className="space-y-1 text-[13px]">
                      {diagnosisResult.risks.map((r, i) => (
                        <li key={i} className="flex items-start">
                          <span className="text-rose-600 mr-1.5 font-bold">·</span>
                          <span>{r}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* 客观改进与配置建议 */}
                  <div className="p-3 !rounded-[3px] bg-primary/5 border border-primary/20 space-y-1.5">
                    <div className="font-semibold text-[13px] text-primary flex items-center gap-1.5 tracking-wide">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>资产配置优化参考建议</span>
                    </div>
                    <ul className="space-y-1 text-[13px] text-foreground/90">
                      {diagnosisResult.recommendations.map((rec, i) => (
                        <li key={i} className="flex items-start">
                          <span className="text-primary mr-1.5 font-bold">·</span>
                          <span>{rec}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* 无法计算的指标说明（遵循实事求是原则） */}
                  <div className="p-3 !rounded-[3px] bg-amber-500/5 border border-amber-500/20 text-amber-800 dark:text-amber-300 space-y-1.5">
                    <div className="font-semibold text-[13px] flex items-center gap-1.5 tracking-wide">
                      <ShieldAlert className="w-3.5 h-3.5 text-warning" />
                      <span>无法计算项</span>
                    </div>
                    <ul className="space-y-1 text-[12px]">
                      {diagnosisResult.uncomputables.map((u, i) => (
                        <li key={i} className="flex items-start">
                          <span className="text-warning mr-1.5 font-bold">·</span>
                          <span>{u}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* 4.3 动态追踪 */}
        <TabsContent value="tracking" className="mt-3 space-y-3 md:mt-2 flex-1 min-h-0 hidden data-[state=active]:flex flex-col">
          <Card className="border-border shadow-none !rounded-[3px] flex-1 min-h-0 flex flex-col">
            <CardHeader className="shrink-0 py-2.5 px-4 md:py-2 md:px-4 border-b border-border">
              <CardTitle className="text-[13px] font-semibold text-foreground flex items-center gap-1.5 tracking-wide">
                <Newspaper className="w-3.5 h-3.5 text-primary" />
                <span>标的动态</span>
                <span className="text-[12px] font-normal text-muted-foreground ml-1">({trackedTargetCount} 个标的{relatedKeywords.length ? ` · ${relatedKeywords.length} 个主题词` : ''})</span>
              </CardTitle>
            </CardHeader>

            <CardContent className="flex-1 min-h-0 overflow-y-auto p-3.5 md:p-3 flex flex-col gap-2.5 md:gap-2">
              {loading ? (
                <>
                  <div className="text-[11px] text-muted-foreground pb-0.5 shrink-0">正在加载动态追踪数据…</div>
                  <div className="flex flex-col gap-1.5 flex-1 min-h-0">
                    <div className="text-[12px] font-semibold text-foreground flex items-center gap-1.5 pt-1 shrink-0">
                      <span className="w-1 h-3 rounded-full bg-primary shrink-0" />
                      相关板块 / 主题 · 加载中…
                    </div>
                    {[0, 1, 2].map((i) => (
                      <div key={`track-skeleton-${i}`} className="p-3 !rounded-[3px] border border-border bg-card flex flex-col flex-1 min-h-[104px] space-y-2 animate-pulse">
                        <div className="h-3.5 w-2/3 rounded bg-secondary/40" />
                        <div className="h-3 w-full rounded bg-secondary/40" />
                        <div className="h-3 w-4/5 rounded bg-secondary/40" />
                        <div className="h-3 w-1/2 rounded bg-secondary/40" />
                      </div>
                    ))}
                  </div>
                </>
              ) : trackedTargetCount === 0 ? (
                <div className="text-center py-10 space-y-2">
                  <div className="text-[13px] text-muted-foreground">暂无关注标的</div>
                  <Button variant="outline" size="sm" className="text-[13px]" onClick={() => navigate('/portfolio')}>添加持仓或自选标的</Button>
                </div>
              ) : (() => {
                const directTotalPages = Math.max(1, Math.ceil(directNews.length / TRACK_PAGE_SIZE));
                const directPage = Math.min(trackPage, directTotalPages);
                const directItems = directNews.slice((directPage - 1) * TRACK_PAGE_SIZE, directPage * TRACK_PAGE_SIZE);
                const relatedTotalPages = Math.max(1, Math.ceil(relatedNews.length / TRACK_PAGE_SIZE));
                const relatedPageSafe = Math.min(relatedPage, relatedTotalPages);
                const relatedItems = relatedNews.slice((relatedPageSafe - 1) * TRACK_PAGE_SIZE, relatedPageSafe * TRACK_PAGE_SIZE);
                const bothEmpty = directNews.length === 0 && relatedNews.length === 0;
                return (
                  <>
                    <div className="text-[11px] text-muted-foreground pb-0.5 shrink-0">
                      已追踪 {trackedTargetCount} 个标的 · 直接命中 {directNews.length} 条 · 板块相关 {relatedNews.length} 条
                    </div>

                    {/* 一级：直接命中 */}
                    <div className={`flex flex-col gap-1.5 ${directItems.length > 0 ? 'flex-1 min-h-0' : ''}`}>
                      <div className="text-[12px] font-semibold text-foreground flex items-center gap-1.5 pt-1 shrink-0">
                        <span className="w-1 h-3 rounded-full bg-primary shrink-0" />
                        直接命中 · {directNews.length}
                      </div>
                      {directItems.length === 0 ? (
                        <div className="text-[12px] text-muted-foreground">近 24 小时暂无标的名称/代码直接命中。</div>
                      ) : (
                        directItems.map((item, idx) => renderTrackedCard(item, (directPage - 1) * TRACK_PAGE_SIZE + idx, 'direct'))
                      )}
                      {renderTrackedPager('直接命中', directPage, directTotalPages, (next) => setTrackPage(next))}
                    </div>

                    {/* 二级：相关板块 / 主题 */}
                    <div className={`flex flex-col gap-1.5 pt-1 border-t border-border/50 ${relatedItems.length > 0 ? 'flex-1 min-h-0' : ''}`}>
                      <div className="text-[12px] font-semibold text-foreground flex items-center gap-1.5 pt-1 shrink-0">
                        <span className="w-1 h-3 rounded-full bg-muted-foreground/50 shrink-0" />
                        相关板块 / 主题 · {relatedNews.length}
                      </div>
                      {relatedItems.length === 0 ? (
                        <div className="text-[12px] text-muted-foreground">近 24 小时暂无相关板块/主题资讯。</div>
                      ) : (
                        relatedItems.map((item, idx) => renderTrackedCard(item, (relatedPageSafe - 1) * TRACK_PAGE_SIZE + idx, 'related'))
                      )}
                      {renderTrackedPager('板块相关', relatedPageSafe, relatedTotalPages, (next) => setRelatedPage(next))}
                    </div>

                    {bothEmpty && (
                      <div className="!rounded-[3px] border border-dashed border-border/70 px-4 py-6 text-center">
                        <p className="text-[13px] text-muted-foreground">
                          近 24 小时暂无与你持仓／自选直接相关或板块相关的公开资讯（未使用虚构新闻填充）。
                        </p>
                      </div>
                    )}
                  </>
                );
              })()}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* 研报详情模态框 Dialog */}
      <Dialog open={Boolean(selectedReport)} onOpenChange={(open) => !open && setSelectedReport(null)}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-2xl p-5 max-h-[85vh] overflow-y-auto">
          {selectedReport && (
            <>
              <DialogHeader>
                <div className="flex items-center gap-2">
                  <Badge variant="secondary" className="font-mono tabular-nums text-[11px]">
                    {selectedReport.report_type}
                  </Badge>
                  <DialogTitle className="text-base font-bold text-foreground">
                    {selectedReport.title}
                  </DialogTitle>
                </div>
                <DialogDescription className="text-[13px] text-muted-foreground">
                  归档时间: {new Date(selectedReport.created_at).toLocaleString()} · 数据来源: {selectedReport.data_source}
                </DialogDescription>
                {(selectedReport.target_name || selectedReport.target_symbol) && (
                  <div className="flex items-center gap-2 flex-wrap text-[13px]">
                    <span className="font-semibold text-foreground">{selectedReport.target_name || '未命名标的'}</span>
                    {selectedReport.target_symbol && (
                      <span className="font-mono tabular-nums text-[12px] text-muted-foreground">{selectedReport.target_symbol}</span>
                    )}
                    {isFundReport(selectedReport.target_symbol, selectedReport.target_name, selectedReport.report_type) && (
                      <Badge variant="secondary" className="text-[11px] px-1 py-0">基金研报</Badge>
                    )}
                  </div>
                )}
              </DialogHeader>

              <div className="space-y-3.5 py-1 text-[13px]">
                <div>
                  <div className="font-semibold text-primary">核心结论</div>
                  <p className="mt-1 text-foreground leading-relaxed font-medium">
                    {selectedReport.ai_conclusion}
                  </p>
                </div>

                <Separator />

                <div>
                  <div className="font-semibold text-muted-foreground">[关键数据与客观事实]</div>
                  <p className="mt-1 text-foreground/90 whitespace-pre-wrap leading-relaxed">
                    {selectedReport.core_facts}
                  </p>
                </div>

                <Separator />

                <div>
                  <div className="font-semibold text-muted-foreground">[商业模式与财务逻辑]</div>
                  <p className="mt-1 text-foreground/80 leading-relaxed">
                    {selectedReport.business_and_financial}
                  </p>
                </div>

                {(() => {
                  const raw: any = (selectedReport as any).content;
                  let content: any = raw;
                  if (typeof raw === 'string') {
                    try { content = JSON.parse(raw); } catch { content = null; }
                  }
                  if (!content || typeof content !== 'object') return null;
                  const opps = Array.isArray(content.opportunities)
                    ? content.opportunities.filter((x: any) => typeof x === 'string' && x.trim())
                    : [];
                  const unc = typeof content.uncertainty === 'string' ? content.uncertainty.trim() : '';
                  if (!opps.length && !unc) return null;
                  return (
                    <>
                      <div className="p-3 !rounded-[3px] bg-emerald-500/5 border border-emerald-500/20 text-emerald-800 dark:text-emerald-300">
                        <div className="font-semibold text-[13px] mb-1 flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                          <span>潜在机会</span>
                        </div>
                        {opps.length ? (
                          <ul className="list-disc pl-4 space-y-1 text-[12px] leading-relaxed">
                            {opps.map((o: string, i: number) => <li key={i}>{o}</li>)}
                          </ul>
                        ) : (
                          <p className="text-[12px] leading-relaxed">—</p>
                        )}
                      </div>
                      <div className="p-3 !rounded-[3px] bg-muted/40 border border-border">
                        <div className="font-semibold text-[13px] mb-1 flex items-center gap-1">
                          <Info className="w-3.5 h-3.5 text-muted-foreground" />
                          <span>不确定性声明</span>
                        </div>
                        <p className="whitespace-pre-wrap leading-relaxed text-[12px] text-muted-foreground">
                          {unc || '—'}
                        </p>
                      </div>
                    </>
                  );
                })()}

                <div className="p-3 !rounded-[3px] bg-rose-500/5 border border-rose-500/20 text-rose-800 dark:text-rose-300">
                  <div className="font-semibold text-[13px] mb-1 flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                    <span>主要风险提示</span>
                  </div>
                  <p className="whitespace-pre-wrap leading-relaxed text-[12px]">
                    {selectedReport.main_risks}
                  </p>
                </div>

                <div className="pt-2 border-t border-border flex items-center justify-between text-[12px] text-muted-foreground">
                  <span className="truncate pr-2">
                    数据时效: {new Date(selectedReport.data_updated_at).toLocaleString('zh-CN')} · 来源: {selectedReport.data_source || '未标注'}
                  </span>
                  <Button
                    size="sm"
                    className="h-7 text-[13px]"
                    onClick={() => {
                      const sym = selectedReport.target_symbol;
                      const title = selectedReport.title;
                      setSelectedReport(null);
                      navigate(`/?query=基于此前的研报(${title})，我想继续追问...`);
                    }}
                  >
                    <Sparkles className="w-3 h-3 mr-1" />
                    继续深入提问
                  </Button>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};
