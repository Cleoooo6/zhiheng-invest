import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/db/supabase';
import { FinancialDataService, PRESET_STOCKS, type HolderItem } from '@/services/financialDataService';
import { FundDataService, fundCategoryOf, type FundInfo, type FundCategory } from '@/services/fundDataService';
import { FundDetailDialog } from '@/components/fund/FundDetailDialog';
import type { 
  MarketIndexItem, 
  StockInfo, 
  MarketNewsItem, 
  MarketCode, 
  CompanyFundamental 
} from '@/types/financial';
import { 
  ChartCandlestick,
  TrendingDown, 
  Search, 
  Globe, 
  Clock, 
  ExternalLink, 
  ShieldAlert, 
  Sparkles, 
  Star, 
  Plus, 
  Check, 
  BarChart3, 
  Info, 
  RefreshCw, 
  Newspaper,
  Layers,
  Building2,
  Calendar,
  DollarSign
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { toast } from 'sonner';

const FUND_CATEGORY_TABS: Array<[FundCategory, string]> = [
  ['all', '全部'], ['etf', 'ETF'], ['equity', '股票型'], ['mixed', '混合型'],
  ['bond', '债券型'], ['index', '指数'], ['money', '货币'], ['qdii', 'QDII'],
];
const numFixed = (v: any, d = 2) => (typeof v === 'number' && Number.isFinite(v) ? v.toFixed(d) : '--');
const signedPercent = (v: any) => (typeof v === 'number' && Number.isFinite(v) ? `${v >= 0 ? '+' : ''}${v.toFixed(2)}%` : '--');

// 行情数据 60 秒内存缓存（按市场分 key），刷新按钮可强制绕过
const MARKET_CACHE_TTL = 60 * 1000;
const SKELETON_ROWS = Array.from({ length: 8 }, (_, i) => i);
type MarketSnapshot = {
  at: number;
  indices: MarketIndexItem[];
  news: MarketNewsItem[];
  hotStocks: StockInfo[];
  dataSources: any;
  overview: any;
};
const marketCache = new Map<string, MarketSnapshot>();

export const MarketsPage: React.FC = () => {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [indices, setIndices] = useState<MarketIndexItem[]>([]);
  const [news, setNews] = useState<MarketNewsItem[]>([]);
  const [selectedMarket, setSelectedMarket] = useState<MarketCode>('CN_A');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [aStocks, setAStocks] = useState<StockInfo[]>([]);
  const [searchResults, setSearchResults] = useState<StockInfo[] | null>(null);
  const [detailData, setDetailData] = useState<any>(null);
  const [dataSources, setDataSources] = useState<any>(null);
  // 市场总览：大盘情绪 / 板块排名 / 资金流向 / 热门题材
  const [overview, setOverview] = useState<any>(null);
  const [overviewTab, setOverviewTab] = useState<'gainers' | 'losers' | 'inflow' | 'outflow' | 'conceptGain' | 'conceptLoss'>('gainers');
  // A 股股东户数（公开季报口径）
  const [holders, setHolders] = useState<HolderItem[] | null>(null);
  const [holdersMeta, setHoldersMeta] = useState<{ available: boolean; dataSource?: string; reason?: string } | null>(null);
  // 资金榜板块轻量详情
  const [flowBoard, setFlowBoard] = useState<any | null>(null);
  const [conceptBoard, setConceptBoard] = useState<any | null>(null);
  // 新闻分页与板块刷新状态
  const [newsPage, setNewsPage] = useState(1);
  const NEWS_PAGE_SIZE = 6;

  // 基金检索与详情
  const [assetTab, setAssetTab] = useState<'stock' | 'fund'>('stock');
  const [fundResults, setFundResults] = useState<FundInfo[] | null>(null);
  const [fundCategory, setFundCategory] = useState<FundCategory>('all');
  const [selectedFund, setSelectedFund] = useState<FundInfo | null>(null);

  // 个股基本面详情弹窗
  const [selectedStock, setSelectedStock] = useState<StockInfo | null>(null);
  const [fundamentalData, setFundamentalData] = useState<CompanyFundamental | null>(null);
  const [loadingFundamental, setLoadingFundamental] = useState(false);

  // 用户自选股列表以呈现添加状态
  const [userWatchlistSymbols, setUserWatchlistSymbols] = useState<string[]>([]);

  useEffect(() => {
    loadMarketData();
  }, [selectedMarket]);

  // 板块与指数每 120 秒自动刷新一次（与服务端 3 分钟缓存对齐）
  useEffect(() => {
    const timer = setInterval(async () => {
      try {
        const [idxData, overviewData] = await Promise.all([
          FinancialDataService.getMarketIndices(),
          FinancialDataService.getMarketOverview(),
        ]);
        setIndices(idxData);
        setOverview(overviewData);
      } catch (_) { /* 静默失败，保留上一次数据 */ }
    }, 120000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const timer = window.setInterval(async () => {
      try {
        const [newsMeta, overviewData] = await Promise.all([
          FinancialDataService.getMarketNewsWithMeta(selectedMarket, 100),
          FinancialDataService.getMarketOverview(),
        ]);
        setNews(newsMeta.items);
        setOverview(overviewData);
      } catch (e) { console.warn('自动刷新失败:', e); }
    }, 180000);
    return () => window.clearInterval(timer);
  }, [selectedMarket]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (!q) { setSearchResults(null); setFundResults(null); return; }
    if (assetTab === 'fund') {
      let fundCancelled = false;
      const fundTimer = setTimeout(async () => {
        const res = await FundDataService.searchFunds(q);
        if (!fundCancelled) setFundResults(res);
      }, 300);
      return () => { fundCancelled = true; clearTimeout(fundTimer); };
    }
    const isA = selectedMarket === 'CN_A' || /^\d{6}$/.test(q) || /[\u4e00-\u9fa5]/.test(q);
    if (!isA) { setSearchResults(null); return; }
    let cancelled = false;
    const timer = setTimeout(async () => {
      const res = await FinancialDataService.searchStocks(q, selectedMarket === 'CN_A' ? 'CN_A' : undefined);
      if (!cancelled) setSearchResults(res);
    }, 350);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [searchQuery, selectedMarket, assetTab]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const res = await FinancialDataService.getHolders(10);
      if (cancelled) return;
      setHolders(res.items.slice(0, 10));
      setHoldersMeta({ available: res.available, dataSource: res.dataSource, reason: res.reason });
    })();
    return () => { cancelled = true; };
  }, []);

  const loadMarketData = async (force = false) => {
    const cacheKey = selectedMarket;
    const cached = marketCache.get(cacheKey);
    if (!force && cached && Date.now() - cached.at < MARKET_CACHE_TTL) {
      setIndices(cached.indices);
      setNews(cached.news);
      setAStocks(cached.hotStocks);
      setDataSources(cached.dataSources);
      setOverview(cached.overview);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const [idxData, newsMeta, hotData, statusData, overviewData] = await Promise.all([
        FinancialDataService.getMarketIndices(),
        FinancialDataService.getMarketNewsWithMeta(selectedMarket, 100),
        FinancialDataService.getHotAStocks(20),
        FinancialDataService.getAPIStatus(),
        FinancialDataService.getMarketOverview()
      ]);
      setIndices(idxData);
      setNews(newsMeta.items);
      setNewsPage(1);
      setAStocks(hotData);
      setDataSources(statusData);
      setOverview(overviewData);
      marketCache.set(cacheKey, {
        at: Date.now(),
        indices: idxData,
        news: newsMeta.items,
        hotStocks: hotData,
        dataSources: statusData,
        overview: overviewData,
      });

      if (user) {
        const { data } = await supabase.from('watchlists').select('symbol');
        if (data) {
          setUserWatchlistSymbols(data.map(d => d.symbol.toUpperCase()));
        }
      }
    } catch (e) {
      console.error('加载市场行情失败:', e);
    } finally {
      setLoading(false);
    }
  };

  // 标的行情过滤
  // 股东户数排名只覆盖 A 股；港股/美股/日本/欧洲仍展示行情列表（按成交额排序）
  const isAShareMarket = selectedMarket === 'CN_A';

  const filteredStocks = useMemo(() => {
    if (searchResults) return searchResults;
    if (selectedMarket === 'CN_A') return aStocks;
    return PRESET_STOCKS.filter(stock => {
      const matchMarket = stock.market === selectedMarket;
      const q = searchQuery.trim().toUpperCase();
      const matchSearch = !q || stock.symbol.toUpperCase().includes(q) || stock.name.toUpperCase().includes(q) || stock.sector.toUpperCase().includes(q);
      return matchMarket && matchSearch;
    });
  }, [selectedMarket, searchQuery, searchResults, aStocks]);

  // 基金分类过滤
  const filteredFunds = useMemo(() => {
    const list = fundResults || [];
    if (fundCategory === 'all') return list;
    return list.filter((f) => fundCategoryOf(f) === fundCategory);
  }, [fundResults, fundCategory]);

  // 打开基金详情
  const handleOpenFundDetail = (fund: FundInfo) => {
    if (!fund?.code) return;
    setSelectedFund(fund);
  };

  // 打开个股详情与基本面
  const handleOpenStockDetail = async (stock: StockInfo) => {
    setSelectedStock(stock);
    setLoadingFundamental(true);
    setDetailData(null);
    const code = stock.symbol.replace(/\.(SH|SZ|BJ)$/, '');
    if (/^\d{6}$/.test(code)) {
      const detail = await FinancialDataService.getStockDetail(code, 60);
      setDetailData(detail);
    } else {
      setDetailData(null);
    }
    try {
      const fund = await FinancialDataService.getCompanyFundamental(stock.symbol);
      setFundamentalData(fund);
    } catch (e) {
      console.error('加载基本面失败:', e);
    } finally {
      setLoadingFundamental(false);
    }
  };

  // 添加到自选
  const handleAddToWatchlist = async (stock: StockInfo) => {
    if (!user) {
      toast.error('请先登录账号以加入自选股');
      return;
    }

    try {
      const { error } = await supabase.from('watchlists').insert({
        symbol: stock.symbol,
        name: stock.name,
        market: stock.market,
        currency: stock.currency
      });

      if (error) {
        if (error.code === '23505') {
          toast.info('该标的已在您的自选列表中');
        } else {
          throw error;
        }
      } else {
        toast.success(`已添加 ${stock.name} 至自选股`);
        setUserWatchlistSymbols(prev => [...prev, stock.symbol.toUpperCase()]);
      }
    } catch (err: any) {
      toast.error(`添加失败: ${err.message}`);
    }
  };

  return (
    <div className="space-y-4 pb-6">
      {/* 顶部市场行情标题与搜索栏 */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-card p-4 !rounded-[3px] border border-border">
        <div>
          <h1 className="text-lg font-bold text-foreground flex items-center gap-2">
            <ChartCandlestick className="w-5 h-5 text-primary" />
            <span>行情</span>
          </h1>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-1">


          </div>
          <div className="relative w-64">


          </div>

          <Button
            variant="outline"
            size="sm"
            className="h-8 text-[13px] shrink-0"
            onClick={() => void loadMarketData(true)}
            disabled={loading}
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1 ${loading ? 'animate-spin' : ''}`} />
            刷新行情
          </Button>
        </div>
      </div>

      <div className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
        <span>公开渠道盘后/延迟数据，非交易所实时逐笔</span>
        <span
          role="img"
          aria-label="数据来源说明"
          title={'A 股数据：腾讯财经 / 新浪财经 / 东方财富数据中心 / 巨潮资讯网（免费公开接口，盘后或延迟数据）；基金数据：天天基金公开数据（基金检索 / 净值 / 档案）与腾讯 / 新浪（ETF 场内行情 / K 线）；每项数据均标注来源、类型与更新时间。'}
          className="inline-flex items-center justify-center text-muted-foreground/70 hover:text-foreground cursor-help focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
          tabIndex={0}
        >
          <Info className="w-3.5 h-3.5" />
        </span>
      </div>

      {/* 首批主要市场指数网格 */}
      <div className="grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-3">
        {indices.map(idx => {
          const hasIdxQuote = typeof idx.price === 'number' && Number.isFinite(idx.price);
          const isUp = Number(idx.changePercent ?? 0) >= 0;
          return (
            <Card key={idx.symbol} className="p-3.5 bg-card border-border shadow-none hover:border-primary/40 transition-colors !rounded-[3px]">
              <div className="flex items-center justify-between text-[12px] text-muted-foreground font-medium">
                <span className="break-words text-left tracking-wide">{idx.name.split(' ')[0]}</span>
                <Badge variant="outline" className="text-[12px] px-1 py-0 font-mono">
                  {idx.market}
                </Badge>
              </div>

              <div className="text-base font-bold font-mono text-foreground mt-1 tabular-nums">
                {hasIdxQuote ? idx.price.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '--'}
              </div>

              <div className={`text-[13px] font-mono tabular-nums font-semibold flex items-center gap-1 mt-0.5 ${isUp ? 'text-stock-up' : 'text-stock-down'}`}>
                <span>{hasIdxQuote ? `${isUp ? '+' : ''}${Number(idx.changeAmount ?? 0).toFixed(2)}` : '--'}</span>
                <span>{hasIdxQuote ? `(${isUp ? '+' : ''}${Number(idx.changePercent ?? 0).toFixed(2)}%)` : ''}</span>
              </div>

              <div className="text-[12px] text-muted-foreground/80 mt-1 flex items-center gap-1 truncate">
                <Clock className="w-2.5 h-2.5 shrink-0" />
                <span className="truncate">{idx.delayDescription || '日终归档'}</span>
              </div>
            </Card>
          );
        })}
      </div>

      {indices.length > 0 && (
        <div className="text-[12px] text-muted-foreground px-1">
          数据来源：{indices[0]?.dataSource || '腾讯财经公开行情接口'}
          {indices[0]?.updatedAt ? ` · 更新于 ${new Date(indices[0].updatedAt).toLocaleString('zh-CN')}` : ''}
        </div>
      )}

      {indices.length === 0 && (
        <Card className="p-4 bg-amber-500/5 border-amber-500/20 shadow-none !rounded-[3px]">
          <div className="text-[13px] text-amber-700 dark:text-amber-400">
            A 股指数数据暂不可用，未使用模拟数据填充
          </div>
        </Card>
      )}

      {/* ===== 投资决策看板：大盘情绪 → 板块排名 → 资金流向 → 热门题材 → 风险与关注 ===== */}
      {overview && (
      <Card className="border-border shadow-none overflow-hidden !rounded-[3px]">
        <CardHeader className="py-2.5 px-4 border-b border-border flex flex-row items-center justify-between gap-2 flex-wrap">
          <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-1.5">
            <BarChart3 className="w-4 h-4 text-primary" />
            投资决策看板
          </CardTitle>
          <div className="text-[12px] text-muted-foreground flex items-center gap-1">
            <Clock className="w-3 h-3" />
            {overview.updatedAt ? new Date(overview.updatedAt).toLocaleString('zh-CN') : '--'}
          </div>
        </CardHeader>

        <CardContent className="p-4 space-y-5">
          {!overview.available ? (
            <div className="text-[13px] text-amber-700 dark:text-amber-400 py-3">
              市场总览数据暂不可用：{overview.reason || '公开数据源本次未返回有效结果'}。未使用模拟数据填充。
            </div>
          ) : (
          <>
          {/* 第 1 层：大盘指数与整体情绪 */}
          <section className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-primary/10 text-primary text-[12px] font-bold">1</span>
              <h3 className="text-[13px] font-semibold text-foreground">大盘指数与整体情绪</h3>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="p-2.5 !rounded-[3px] border border-border bg-muted/30">
                <div className="text-[12px] text-muted-foreground tracking-wide">市场情绪档位</div>
                <div className={`text-base font-bold mt-0.5 ${overview.sentiment?.mood === '偏强' ? 'text-stock-up' : overview.sentiment?.mood === '偏弱' ? 'text-stock-down' : 'text-foreground'}`}>
                  {overview.sentiment?.mood || '--'}
                </div>
                <div className="text-[12px] text-muted-foreground mt-0.5">指数均值 {numFixed(overview.sentiment?.indexAvgChange)}%</div>
              </div>
              <div className="p-2.5 !rounded-[3px] border border-border bg-muted/30">
                <div className="text-[12px] text-muted-foreground tracking-wide">行业板块涨跌分布</div>
                <div className="text-base font-bold mt-0.5 font-mono tabular-nums">
                  <span className="text-stock-up">{overview.sentiment?.upSectors ?? '--'}</span>
                  <span className="text-muted-foreground text-[13px]"> 涨 / </span>
                  <span className="text-stock-down">{overview.sentiment?.downSectors ?? '--'}</span>
                  <span className="text-muted-foreground text-[13px]"> 跌</span>
                </div>
                <div className="text-[12px] text-muted-foreground mt-0.5">共 {overview.sentiment?.totalSectors ?? '--'} 个行业板块</div>
              </div>
              <div className="p-2.5 !rounded-[3px] border border-border bg-muted/30">
                <div className="text-[12px] text-muted-foreground tracking-wide">板块主力净流入</div>
                <div className="text-base font-bold mt-0.5 font-mono tabular-nums text-stock-up">
                  {overview.sentiment?.inflowYi != null ? `+${numFixed(overview.sentiment.inflowYi)}` : '--'}
                  <span className="text-[12px] text-muted-foreground font-normal"> 亿</span>
                </div>
                <div className="text-[12px] text-muted-foreground mt-0.5">净流出 {numFixed(overview.sentiment?.outflowYi)} 亿</div>
              </div>
              <div className="p-2.5 !rounded-[3px] border border-border bg-muted/30">
                <div className="text-[12px] text-muted-foreground tracking-wide">主要指数</div>
                <div className="text-base font-bold mt-0.5 font-mono tabular-nums">{overview.indices?.length ?? 0}<span className="text-[12px] text-muted-foreground font-normal"> 个</span></div>
                <div className="text-[12px] text-muted-foreground mt-0.5 truncate">上证 / 深成 / 创业板等</div>
              </div>
            </div>
          </section>

          <div className="text-[12px] text-muted-foreground">
            数据更新：{overview?.updatedAt ? new Date(overview.updatedAt).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' }) : '获取中'} · 服务端缓存 3 分钟 · 每 2 分钟自动刷新
          </div>
          {/* 第 2 层：主要板块涨跌排名及原因线索 */}
          <section className="space-y-2">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-primary/10 text-primary text-[12px] font-bold">2</span>
              <h3 className="text-[13px] font-semibold text-foreground">主要板块涨跌排名</h3>
            </div>
            <div className="flex items-stretch w-full overflow-x-auto md:overflow-visible [scrollbar-width:none] [&::-webkit-scrollbar]:hidden !rounded-[3px] border border-border bg-secondary/40 p-0.5 gap-0.5">
              {([['gainers', '涨幅居前'], ['losers', '跌幅居前'], ['inflow', '资金流入'], ['outflow', '资金流出'], ['conceptGain', '概念涨幅'], ['conceptLoss', '概念跌幅']] as const).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setOverviewTab(k)}
                  className={`shrink-0 min-w-[72px] px-2 md:flex-1 md:min-w-0 h-8 min-h-[40px] md:min-h-0 rounded-md text-[12px] whitespace-nowrap transition-colors ${
                    overviewTab === k ? 'bg-primary text-primary-foreground font-medium' : 'text-muted-foreground hover:text-foreground hover:bg-secondary'
                  }`}
                >{label}</button>
              ))}
            </div>
            {(() => {
              if (overviewTab === 'conceptGain' || overviewTab === 'conceptLoss') {
                const key = overviewTab === 'conceptGain' ? 'topGainers' : 'topLosers';
                const list: any[] = (overview?.conceptRankings?.[key] || []) as any[];
                if (!overview?.conceptRankings || !list.length) {
                  return (
                    <div className="text-[13px] text-muted-foreground py-2">
                      概念涨跌榜暂不可用{overview?.degraded?.concepts ? `（${overview.degraded.concepts}）` : ''}
                    </div>
                  );
                }
                const crSource: string = overview?.conceptRankings?.source || '';
                const conceptNote = crSource.includes('腾讯')
                  ? `数据来源：腾讯证券 · 实时 · 共 ${overview.conceptRankings?.total ?? list.length} 个概念`
                  : `${overview?.degraded?.concepts ? '数据来源：' + crSource + '（降级）· ' + overview.degraded.concepts : '数据来源：' + (crSource || '概念榜')}`;
                return (
                  <div className="space-y-1">
                    <div className="text-[12px] text-muted-foreground truncate">{conceptNote}</div>
                  <div className="hidden md:block w-full overflow-x-auto border border-border !rounded-[3px]">
                    <table className="w-full text-[13px] min-w-[360px]">
                      <thead className="bg-muted/50 text-muted-foreground">
                        <tr className="h-9">
                          <th className="text-left px-3 font-medium sticky left-0 bg-muted/50 z-10">概念</th>
                          <th className="text-right px-3 font-medium whitespace-nowrap">涨跌幅</th>
                          <th className="text-left px-3 font-medium whitespace-nowrap">领涨股</th>
                        </tr>
                      </thead>
                      <tbody>
                        {list.map((s: any, i: number) => {
                          const up = Number(s.changePercent) >= 0;
                          return (
                            <tr
                              key={`${s.code}-${i}`}
                              className="h-11 border-t border-white/[0.04] hover:bg-secondary cursor-pointer"
                              onClick={() => setConceptBoard(s)}
                            >
                              <td className="px-3 font-medium text-foreground sticky left-0 bg-card">
                                <span className="text-muted-foreground font-mono mr-1.5">{i + 1}</span>
                                <span className="underline-offset-2 hover:underline">{s.name}</span>
                                {s.indexCode ? <span className="ml-1.5 text-[12px] text-muted-foreground font-mono">{s.indexCode}</span> : null}
                              </td>
                              <td className={`px-3 text-right font-mono font-semibold tabular-nums ${up ? 'text-stock-up' : 'text-stock-down'}`}>
                                {signedPercent(s.changePercent)}
                              </td>
                              <td className="px-3 text-left text-muted-foreground truncate max-w-[140px]">
                                {s.leaderName || '—'}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>

                  {/* 移动端概念卡列表 */}
                  <div className="md:hidden space-y-2">
                    {list.map((s: any, i: number) => {
                      const up = Number(s.changePercent) >= 0;
                      return (
                        <button
                          key={`m-${s.code}-${i}`}
                          type="button"
                          onClick={() => setConceptBoard(s)}
                          className="w-full text-left !rounded-[3px] border border-border bg-card p-3 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-foreground truncate">{s.name}</div>
                            <div className="text-[12px] text-muted-foreground truncate mt-0.5">
                              {s.indexCode ? `${s.indexCode} · ` : ''}领涨 {s.leaderName || '—'}
                            </div>
                          </div>
                          <div className={`num text-base font-semibold shrink-0 ${up ? 'text-stock-up' : 'text-stock-down'}`}>
                            {signedPercent(s.changePercent)}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  </div>
                );
              }
              const rankKey = ({ gainers: 'topGainers', losers: 'topLosers', inflow: 'topInflow', outflow: 'topOutflow' } as const)[overviewTab];
              const list: any[] = overview.rankings?.[rankKey] || [];
              if (!list.length) return <div className="text-[12px] text-warning py-2">板块排名数据暂不可用（{overview.degraded?.sectors || '数据源未返回'}）</div>;
              return (
                <>
                <div className="hidden md:block w-full overflow-x-auto border border-border !rounded-[3px]">
                  <table className="w-full text-[13px] min-w-[560px]">
                    <thead className="bg-muted/50 text-muted-foreground">
                      <tr className="h-9">
                        <th className="text-left px-3 font-medium sticky left-0 bg-muted/50 z-10">板块</th>
                        <th className="text-right px-3 font-medium whitespace-nowrap">涨跌幅</th>
                        <th className="text-right px-3 font-medium whitespace-nowrap">主力净流入</th>
                        <th className="text-right px-3 font-medium whitespace-nowrap">涨/跌家数</th>
                        <th className="text-left px-3 font-medium whitespace-nowrap">领涨股（原因线索）</th>
                      </tr>
                    </thead>
                    <tbody>
                      {list.map((s: any, i: number) => {
                        const up = Number(s.changePercent) >= 0;
                        return (
                          <tr key={`${s.code}-${i}`} className="h-11 border-t border-white/[0.04] hover:bg-secondary">
                            <td className="px-3 font-medium text-foreground sticky left-0 bg-card">
                              <span className="text-muted-foreground font-mono mr-1.5">{i + 1}</span>
                              <button type="button" className="hover:underline underline-offset-2 cursor-pointer" onClick={() => setFlowBoard(s)}>{s.name}</button>
                            </td>
                            <td className={`px-3 text-right font-mono font-semibold tabular-nums ${up ? 'text-stock-up' : 'text-stock-down'}`}>
                              {signedPercent(s.changePercent)}
                            </td>
                            <td className={`px-3 text-right font-mono tabular-nums ${Number(s.netInflowYi) >= 0 ? 'text-stock-up' : 'text-stock-down'}`}>
                              {Number(s.netInflowYi) >= 0 ? '+' : ''}{numFixed(s.netInflowYi)} 亿
                            </td>
                            <td className="px-3 text-right font-mono tabular-nums text-muted-foreground">
                              <span className="text-stock-up">{s.upCount}</span>/<span className="text-stock-down">{s.downCount}</span>
                            </td>
                            <td className="px-3 text-muted-foreground whitespace-nowrap">
                              {s.leader ? `${s.leader}${Number.isFinite(s.leaderChange) ? ` (${signedPercent(s.leaderChange)})` : ''}` : '--'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* 移动端板块卡列表 */}
                <div className="md:hidden space-y-2">
                  {list.map((s: any, i: number) => {
                    const up = Number(s.changePercent) >= 0;
                    const inflowUp = Number(s.netInflowYi) >= 0;
                    return (
                      <button
                        key={`m-${s.code}-${i}`}
                        type="button"
                        onClick={() => setFlowBoard(s)}
                        className="w-full text-left !rounded-[3px] border border-border bg-card p-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-foreground truncate">{s.name}</div>
                          <div className="text-[12px] text-muted-foreground truncate mt-0.5">
                            <span className="text-stock-up num">{s.upCount}</span>/<span className="text-stock-down num">{s.downCount}</span> 家 · 主力
                            <span className={`num ml-0.5 ${inflowUp ? 'text-stock-up' : 'text-stock-down'}`}>
                              {inflowUp ? '+' : ''}{numFixed(s.netInflowYi)} 亿
                            </span>
                          </div>
                        </div>
                        <div className={`num text-base font-semibold shrink-0 ${up ? 'text-stock-up' : 'text-stock-down'}`}>
                          {signedPercent(s.changePercent)}
                        </div>
                      </button>
                    );
                  })}
                </div>
                </>
              );
            })()}
          </section>

          {/* 第 3 层：资金流向与热门题材 */}
          <section className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-primary/10 text-primary text-[12px] font-bold">3</span>
              <h3 className="text-[13px] font-semibold text-foreground">{"资金主要流向"}</h3>
            </div>
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
              <div className="space-y-2">
                <div className="text-[12px] font-medium text-foreground">主力资金净流入 TOP10</div>
                {(() => {
                  const list: any[] = (overview.rankings?.topInflow || []).slice(0, 10);
                  const max = Math.max(...list.map((x) => Math.abs(Number(x.netInflowYi) || 0)), 1);
                  if (!list.length) return <div className="text-[12px] text-warning">资金流向数据暂不可用</div>;
                  return list.map((s: any, i: number) => (
                    <button
                      key={`${s.code}-${i}`}
                      type="button"
                      onClick={() => setFlowBoard(s)}
                      className="w-full text-left space-y-0.5 rounded hover:bg-muted/40 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                    >
                      <div className="flex items-center justify-between text-[12px]">
                        <span className="text-foreground">{s.name}</span>
                        <span className="font-mono text-stock-up">+{numFixed(s.netInflowYi)} 亿</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                        <div className="h-full rounded-full bg-stock-up/70" style={{ width: `${Math.max(4, (Math.abs(Number(s.netInflowYi) || 0) / max) * 100)}%` }} />
                      </div>
                    </button>
                  ));
                })()}
              </div>
              <div className="space-y-2">
                <div className="text-[12px] font-medium text-foreground flex items-center gap-1">
                  当日热门题材
                  <span
                    role="img"
                    aria-label="当日热门题材口径说明"
                    title="当日板块涨幅 + 公开资讯，日期为交易日；非事件因果断言"
                    className="inline-flex items-center text-muted-foreground/70 hover:text-foreground cursor-help focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
                    tabIndex={0}
                  >
                    <Info className="w-3 h-3" />
                  </span>
                </div>
                {(() => {
                  const list: any[] = (overview.themes?.hot || []).slice(0, 6);
                  if (!list.length) return <div className="text-[12px] text-warning">题材数据暂不可用（{overview.degraded?.sectors || '数据源未返回'}）</div>;
                  return list.map((t: any, i: number) => (
                    <div key={`${t.code}-${i}`} className="p-2 rounded bg-muted/40 text-[12px] space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-foreground truncate">{t.name}</span>
                        <span className="font-mono tabular-nums shrink-0">
                          <span className={Number(t.changePercent) >= 0 ? 'text-stock-up' : 'text-stock-down'}>
                            {signedPercent(t.changePercent)}
                          </span>
                          <span className="text-muted-foreground ml-1.5">{Number(t.netInflowYi) >= 0 ? '+' : ''}{numFixed(t.netInflowYi)} 亿</span>
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-[12px] text-muted-foreground">
                        <span className="truncate">
                          {t.leader ? `领涨 ${t.leader}${Number.isFinite(t.leaderChange) ? ` ${signedPercent(t.leaderChange)}` : ''}` : '领涨股暂缺'}
                        </span>
                        <span className="shrink-0 font-mono">{t.date}</span>
                      </div>
                      {t.driver ? (
                        t.driverUrl ? (
                          <a href={t.driverUrl} target="_blank" rel="noopener noreferrer" className="block text-[12px] text-muted-foreground hover:text-primary leading-snug line-clamp-1">
                            {t.driver}
                          </a>
                        ) : (
                          <p className="text-[12px] text-muted-foreground leading-snug line-clamp-1">{t.driver}</p>
                        )
                      ) : null}
                    </div>
                  ));
                })()}
              </div>
            </div>

            {/* 新收录概念：视觉弱化，仅作分类补充 */}
            <div className="space-y-1.5">
              <div className="text-[12px] font-medium text-muted-foreground flex items-center gap-1">
                新收录概念
                <span
                  role="img"
                  aria-label="新收录概念口径说明"
                  title="概念收录日，非当日热度"
                  className="inline-flex items-center text-muted-foreground/60 hover:text-foreground cursor-help focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
                  tabIndex={0}
                >
                  <Info className="w-3 h-3" />
                </span>
              </div>
              {(() => {
                const list: any[] = (overview.themes?.newConcepts || []).slice(0, 6);
                if (!list.length) return <div className="text-[12px] text-muted-foreground">新收录概念数据暂不可用</div>;
                return (
                  <div className="flex flex-wrap gap-1.5">
                    {list.map((t: any, i: number) => (
                      <span key={`${t.code}-${i}`} className="inline-flex items-center gap-1 rounded border border-border/60 bg-muted/30 px-1.5 py-0.5 text-[12px] text-muted-foreground">
                        <span className="text-foreground/80">{t.name}</span>
                        <span className="font-mono">{t.date}</span>
                        <span>{t.constituents} 只</span>
                      </span>
                    ))}
                  </div>
                );
              })()}
            </div>
          </section>

          {/* 第 4 层：关键风险因素与后续关注方向 */}
          <section className="space-y-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-primary/10 text-primary text-[12px] font-bold">4</span>
              <h3 className="text-[13px] font-semibold text-foreground">关键风险因素</h3>
            </div>
            <div className="p-3 !rounded-[3px] border border-amber-500/20 bg-amber-500/5 space-y-1.5">
              <ul className="text-[12px] text-muted-foreground space-y-1 list-disc pl-4">
                <li>盘后/延迟数据，非实时逐笔，存在时滞。</li>
                <li>净流入为公开统计口径，单日数据不代表趋势。</li>
                <li>题材事件仅反映市场关注，不代表基本面改善。</li>
                <li>板块为公开分类，个股基本面以定期报告与公告为准。</li>
              </ul>
            </div>
          </section>

          <div className="pt-2 border-t border-border text-[12px] text-muted-foreground">
            来源：腾讯财经行情 + 同花顺板块页 · 盘后/延迟数据
          </div>
          </>
          )}
        </CardContent>
      </Card>
      )}

      <Dialog open={!!conceptBoard} onOpenChange={(o) => { if (!o) setConceptBoard(null); }}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold flex items-center gap-2 flex-wrap">
              <span className="text-balance">{conceptBoard?.name || '概念详情'}</span>
              {conceptBoard?.code ? <span className="font-mono text-[13px] text-muted-foreground">{conceptBoard.code}</span> : null}
            </DialogTitle>
          </DialogHeader>
          {conceptBoard && (
            <dl className="space-y-1.5 text-[13px]">
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">指数点位</dt>
                <dd className="font-mono tabular-nums">
                  {typeof conceptBoard.indexPrice === 'number' && Number.isFinite(conceptBoard.indexPrice) ? conceptBoard.indexPrice.toFixed(2) : '—'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">涨跌额</dt>
                <dd className={`font-mono tabular-nums ${Number(conceptBoard.changeAmount) >= 0 ? 'text-stock-up' : 'text-stock-down'}`}>
                  {typeof conceptBoard.changeAmount === 'number' && Number.isFinite(conceptBoard.changeAmount)
                    ? `${conceptBoard.changeAmount >= 0 ? '+' : ''}${conceptBoard.changeAmount.toFixed(2)}`
                    : '—'}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">涨跌幅</dt>
                <dd className={`font-mono tabular-nums ${Number(conceptBoard.changePercent) >= 0 ? 'text-stock-up' : 'text-stock-down'}`}>
                  {signedPercent(conceptBoard.changePercent)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">领涨股</dt>
                <dd className="text-foreground truncate">
                  {conceptBoard.leaderName
                    ? `${conceptBoard.leaderName}${conceptBoard.leaderCode ? ` (${conceptBoard.leaderCode})` : ''}`
                    : '—'}
                </dd>
              </div>
            </dl>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!flowBoard} onOpenChange={(o) => { if (!o) setFlowBoard(null); }}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-sm">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold">{flowBoard?.name || '板块详情'}</DialogTitle>
          </DialogHeader>
          {flowBoard && (
            <dl className="space-y-1.5 text-[13px]">
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">涨跌幅</dt>
                <dd className={`font-mono tabular-nums ${Number(flowBoard.changePercent) >= 0 ? 'text-stock-up' : 'text-stock-down'}`}>
                  {signedPercent(flowBoard.changePercent)}
                </dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">主力净流入</dt>
                <dd className="font-mono tabular-nums">{numFixed(flowBoard.netInflowYi)} 亿</dd>
              </div>
              <div className="flex justify-between gap-2">
                <dt className="text-muted-foreground">领涨股</dt>
                <dd className="text-foreground truncate">
                  {flowBoard.leader ? `${flowBoard.leader}${Number.isFinite(flowBoard.leaderChange) ? ` ${signedPercent(flowBoard.leaderChange)}` : ''}` : '—'}
                </dd>
              </div>
            </dl>
          )}
        </DialogContent>
      </Dialog>

      {/* 市场切换（移动端横向滚动，不换行） */}
      <div className="-mx-3 md:mx-0 px-3 md:px-0 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        <div className="flex items-center gap-1 min-w-max !rounded-[3px] border border-border bg-secondary/40 p-0.5">
          {([[ 'CN_A', 'A股'], [ 'HK', '港股'], [ 'US', '美股'], [ 'JP', '日股'], [ 'EU', '欧股']] as const).map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => setSelectedMarket(k as MarketCode)}
              className={`h-8 min-h-[40px] md:min-h-0 px-3.5 rounded-md text-[13px] whitespace-nowrap transition-colors ${
                selectedMarket === k ? 'bg-primary text-primary-foreground font-medium' : 'text-muted-foreground hover:text-foreground hover:bg-secondary'
              }`}
            >{label}</button>
          ))}
        </div>
      </div>

      {/* 核心标的行情表与热点行业双栏 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* 左侧两列：股票行情明细表 */}
        <div className="lg:col-span-2 space-y-4">
          {assetTab === 'fund' && (
            <Card className="border-border shadow-none !rounded-[3px]">
              <CardHeader className="py-2.5 px-4 border-b border-border flex flex-row items-center justify-between">
                <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                  <span>基金检索结果 ({filteredFunds.length})</span>
                  <span
                    role="img"
                    aria-label="基金规模口径说明"
                    title="规模数据暂未覆盖：后端暂无基金规模接口，列表按检索结果展示，未编造规模或持有人户数"
                    className="inline-flex items-center text-muted-foreground/70 hover:text-foreground cursor-help focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
                    tabIndex={0}
                  >
                    <Info className="w-3.5 h-3.5" />
                  </span>
                </CardTitle>
                <div className="text-[13px] text-muted-foreground font-mono">
                  点击行可查阅净值 / K 线 / 技术指标
                </div>
              </CardHeader>

              <CardContent className="p-0">
                {fundResults === null ? (
                  <div className="px-4 py-6 text-[13px] text-muted-foreground">
                    输入基金代码、名称或拼音开始检索（覆盖 ETF / 股票型 / 混合型 / 债券型 / 指数 / 货币 / QDII）
                  </div>
                ) : (
                  <>
                    <div className="flex flex-wrap items-center gap-1.5 px-3 py-2 border-b border-border">
                      {FUND_CATEGORY_TABS.map(([key, label]) => (
                        <Button
                          key={key}
                          variant={fundCategory === key ? 'default' : 'outline'}
                          size="sm"
                          className="h-7 min-h-[40px] md:min-h-0 text-[13px] px-2"
                          onClick={() => setFundCategory(key)}
                        >
                          {label}
                        </Button>
                      ))}
                    </div>

                    {filteredFunds.length === 0 ? (
                      <div className="px-4 py-6 text-[13px] text-muted-foreground">
                        未检索到匹配的基金，请更换关键词或调整分类筛选
                      </div>
                    ) : (
                      <div className="w-full max-w-full overflow-x-auto bg-card [&>div]:max-w-full">
                        <Table className="min-w-[820px] text-[13px]">
                          <TableHeader className="bg-muted/50">
                            <TableRow>
                              <TableHead className="whitespace-nowrap font-medium">基金名称 / 代码</TableHead>
                              <TableHead className="whitespace-nowrap font-medium">类型</TableHead>
                              <TableHead className="whitespace-nowrap font-medium">基金公司</TableHead>
                              <TableHead className="whitespace-nowrap font-medium">经理</TableHead>
                              <TableHead className="whitespace-nowrap font-medium text-right">最新净值 / 价格</TableHead>
                              <TableHead className="whitespace-nowrap font-medium text-right">涨跌幅</TableHead>
                              <TableHead className="whitespace-nowrap font-medium">来源 / 更新时间</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {filteredFunds.map((fund) => {
                              const priceValue = typeof fund.price === 'number' && Number.isFinite(fund.price)
                                ? fund.price
                                : (typeof fund.nav === 'number' && Number.isFinite(fund.nav) ? fund.nav : null);
                              const changeValue = fund.changePercent;
                              const changeUp = Number(changeValue ?? 0) >= 0;
                              return (
                                <TableRow
                                  key={fund.symbol || fund.code}
                                  className="hover:bg-muted/30 cursor-pointer"
                                  onClick={() => handleOpenFundDetail(fund)}
                                >
                                  <TableCell className="whitespace-nowrap font-medium">
                                    <div className="font-semibold text-foreground">{fund.name || '--'}</div>
                                    <div className="text-[12px] text-muted-foreground font-mono">{fund.code}</div>
                                  </TableCell>
                                  <TableCell className="whitespace-nowrap">
                                    <Badge variant="outline" className="text-[12px] px-1 py-0 mr-1 font-mono">
                                      {fund.fundMarket === 'exchange' ? '场内 ETF' : '场外'}
                                    </Badge>
                                    <span className="text-muted-foreground">{fund.fundType || '--'}</span>
                                  </TableCell>
                                  <TableCell className="whitespace-nowrap text-muted-foreground">{fund.company || '--'}</TableCell>
                                  <TableCell className="whitespace-nowrap text-muted-foreground">{fund.manager || '--'}</TableCell>
                                  <TableCell className="whitespace-nowrap text-right font-mono tabular-nums">
                                    {priceValue === null ? '--' : Number(priceValue).toFixed(3)}
                                    {fund.navDate ? <span className="ml-1 text-[12px] text-muted-foreground">{fund.navDate}</span> : null}
                                  </TableCell>
                                  <TableCell className={`whitespace-nowrap text-right font-mono font-semibold tabular-nums ${changeUp ? 'text-stock-up' : 'text-stock-down'}`}>
                                    {signedPercent(changeValue)}
                                  </TableCell>
                                  <TableCell className="whitespace-nowrap text-[12px] text-muted-foreground">
                                    {fund.dataSource || '--'}
                                    <span className="ml-1">
                                      {fund.updatedAt ? new Date(fund.updatedAt).toLocaleString('zh-CN') : ''}
                                    </span>
                                  </TableCell>
                                </TableRow>
                              );
                            })}
                          </TableBody>
                        </Table>
                      </div>
                    )}
                  </>
                )}
              </CardContent>
            </Card>
          )}

          {assetTab === 'stock' && (
            <Card className="border-border shadow-none !rounded-[3px]">
              <CardHeader className="py-2.5 px-4 border-b border-border flex flex-row items-center justify-between gap-2">
                <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-1.5 min-w-0">
                  <span className="truncate">{isAShareMarket ? 'A股股东户数 TOP10' : '标的行情（按成交额）'}</span>
                  <span
                    role="img"
                    aria-label={isAShareMarket ? '股东户数口径说明' : '行情口径说明'}
                    title={isAShareMarket
                      ? '东方财富数据中心 · 股东户数（公开季报口径），按股东户数降序；报告期为最近一期披露。'
                      : '港股/美股/日本/欧洲不参与 A 股股东户数排名，此处按成交额展示行情。'}
                    className="inline-flex items-center text-muted-foreground/70 hover:text-foreground cursor-help focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded shrink-0"
                    tabIndex={0}
                  >
                    <Info className="w-3.5 h-3.5" />
                  </span>
                </CardTitle>
                <span className="text-[12px] text-muted-foreground shrink-0">
                  {isAShareMarket ? (holdersMeta?.dataSource || '股东户数 · 公开季报口径') : '行情按成交额'}
                </span>
              </CardHeader>

              <CardContent className="p-0 flex-1 min-h-0 flex flex-col">
                {isAShareMarket ? (
                  loading || holders === null ? (
                    <div className="w-full max-w-full overflow-x-auto bg-card [&>div]:max-w-full">
                      <Table className="w-full min-w-[680px] table-fixed text-[13px]">
                        <TableHeader className="bg-muted/50">
                          <TableRow>
                            <TableHead className="font-medium w-10 px-3">序号</TableHead>
                            <TableHead className="font-medium w-[40%] px-3">名称（代码）</TableHead>
                            <TableHead className="font-medium text-right w-[20%] px-3 whitespace-nowrap">股东户数</TableHead>
                            <TableHead className="font-medium text-right w-[26%] px-3 whitespace-nowrap">较上期变化</TableHead>
                            <TableHead className="font-medium text-right w-[14%] px-3 whitespace-nowrap">报告期</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {SKELETON_ROWS.map((i) => (
                            <TableRow key={`holder-skeleton-${i}`} className="h-14">
                              <TableCell className="px-3"><div className="h-3.5 w-5 rounded bg-secondary/40 animate-pulse" /></TableCell>
                              <TableCell className="px-3">
                                <div className="h-3.5 w-28 rounded bg-secondary/40 animate-pulse" />
                                <div className="h-2.5 w-16 rounded bg-secondary/40 animate-pulse mt-1.5" />
                              </TableCell>
                              <TableCell className="px-3"><div className="ml-auto h-3.5 w-20 rounded bg-secondary/40 animate-pulse" /></TableCell>
                              <TableCell className="px-3"><div className="ml-auto h-3.5 w-24 rounded bg-secondary/40 animate-pulse" /></TableCell>
                              <TableCell className="px-3"><div className="ml-auto h-3.5 w-16 rounded bg-secondary/40 animate-pulse" /></TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </div>
                  ) : holdersMeta && !holdersMeta.available ? (
                    <div className="px-4 py-6 text-[13px] text-warning">
                      股东户数数据暂不可用（{holdersMeta.reason || '数据源未返回'}）
                    </div>
                  ) : holders.length === 0 ? (
                    <div className="px-4 py-6 text-[13px] text-muted-foreground">暂无股东户数数据</div>
                  ) : (
                    <div className="w-full max-w-full overflow-x-auto bg-card [&>div]:max-w-full">
                      <Table className="w-full min-w-[680px] table-fixed text-[13px]">
                        <TableHeader className="bg-muted/50">
                          <TableRow>
                            <TableHead className="font-medium w-10 px-3">序号</TableHead>
                            <TableHead className="font-medium w-[40%] px-3">名称（代码）</TableHead>
                            <TableHead className="font-medium text-right w-[20%] px-3 whitespace-nowrap">股东户数</TableHead>
                            <TableHead className="font-medium text-right w-[26%] px-3 whitespace-nowrap">较上期变化</TableHead>
                            <TableHead className="font-medium text-right w-[14%] px-3 whitespace-nowrap">报告期</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {holders.map((h, i) => {
                            const up = Number(h.holderNumChange) >= 0;
                            return (
                              <TableRow
                                key={h.code}
                                className="hover:bg-muted/30 cursor-pointer"
                                onClick={() => handleOpenStockDetail({ symbol: h.code, name: h.name, market: 'CN_A' } as any)}
                              >
                                <TableCell className="whitespace-nowrap font-mono text-muted-foreground tabular-nums px-3">{i + 1}</TableCell>
                                <TableCell className="whitespace-nowrap px-3">
                                  <div className="font-semibold text-foreground underline-offset-2 hover:underline">{h.name}</div>
                                  <div className="text-[12px] text-muted-foreground font-mono">{h.code}</div>
                                </TableCell>
                                <TableCell className="whitespace-nowrap text-right font-mono tabular-nums px-3">
                                  {Number(h.holderNum).toLocaleString('zh-CN')}
                                </TableCell>
                                <TableCell className={`whitespace-nowrap text-right font-mono tabular-nums pl-2 pr-3 ${up ? 'text-stock-up' : 'text-stock-down'}`}>
                                  {up ? '+' : ''}{Number(h.holderNumChange).toLocaleString('zh-CN')}
                                  <span className="ml-1 text-[12px]">({signedPercent(h.holderNumRatio)})</span>
                                </TableCell>
                                <TableCell className="whitespace-nowrap text-right font-mono text-muted-foreground tabular-nums px-3">
                                  {h.endDate || '--'}
                                </TableCell>
                              </TableRow>
                            );
                          })}
                        </TableBody>
                      </Table>
                    </div>
                  )
                ) : (
                  <div className="w-full max-w-full overflow-x-auto bg-card [&>div]:max-w-full">
                    <Table className="min-w-[620px] text-[13px]">
                      <TableHeader className="bg-muted/50">
                        <TableRow>
                          <TableHead className="whitespace-nowrap font-medium">标的</TableHead>
                          <TableHead className="whitespace-nowrap font-medium">市场 / 行业</TableHead>
                          <TableHead className="whitespace-nowrap font-medium text-right">最新价</TableHead>
                          <TableHead className="whitespace-nowrap font-medium text-right">涨跌</TableHead>
                          <TableHead className="whitespace-nowrap font-medium text-right">PE</TableHead>
                          <TableHead className="whitespace-nowrap font-medium text-center">操作</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {loading && SKELETON_ROWS.map((i) => (
                          <TableRow key={`stock-skeleton-${i}`} className="h-14">
                            <TableCell className="px-3">
                              <div className="h-3.5 w-24 rounded bg-secondary/40 animate-pulse" />
                              <div className="h-2.5 w-16 rounded bg-secondary/40 animate-pulse mt-1.5" />
                            </TableCell>
                            <TableCell className="px-3"><div className="h-3.5 w-20 rounded bg-secondary/40 animate-pulse" /></TableCell>
                            <TableCell className="px-3"><div className="ml-auto h-3.5 w-16 rounded bg-secondary/40 animate-pulse" /></TableCell>
                            <TableCell className="px-3"><div className="ml-auto h-3.5 w-14 rounded bg-secondary/40 animate-pulse" /></TableCell>
                            <TableCell className="px-3"><div className="ml-auto h-3.5 w-10 rounded bg-secondary/40 animate-pulse" /></TableCell>
                            <TableCell className="px-3"><div className="mx-auto h-3.5 w-12 rounded bg-secondary/40 animate-pulse" /></TableCell>
                          </TableRow>
                        ))}
                        {!loading && filteredStocks.map((stock) => {
                          const hasQuote = typeof (stock as any).price === 'number' && Number.isFinite((stock as any).price);
                          const isUp = Number(stock.changePercent ?? 0) >= 0;
                          const inWatchlist = userWatchlistSymbols.includes(stock.symbol.toUpperCase());
                          return (
                            <TableRow
                              key={stock.symbol}
                              className="hover:bg-muted/30 cursor-pointer"
                              onClick={() => handleOpenStockDetail(stock)}
                            >
                              <TableCell className="whitespace-nowrap font-medium">
                                <div className="font-semibold text-foreground">{stock.name}</div>
                                <div className="text-[12px] text-muted-foreground font-mono">{stock.symbol}</div>
                              </TableCell>
                              <TableCell className="whitespace-nowrap">
                                <Badge variant="outline" className="text-[12px] px-1 py-0 mr-1 font-mono">
                                  {stock.market}
                                </Badge>
                                <span className="text-muted-foreground">{stock.sector}</span>
                              </TableCell>
                              <TableCell className="whitespace-nowrap text-right font-mono font-medium tabular-nums">
                                {hasQuote ? `${stock.currency} ${Number(stock.price).toFixed(2)}` : '行情暂不可用'}
                              </TableCell>
                              <TableCell className={`whitespace-nowrap text-right font-mono font-semibold tabular-nums ${isUp ? 'text-stock-up' : 'text-stock-down'}`}>
                                {hasQuote ? `${isUp ? '+' : ''}${Number(stock.changeAmount ?? 0).toFixed(2)} (${isUp ? '+' : ''}${Number(stock.changePercent ?? 0).toFixed(2)}%)` : '--'}
                              </TableCell>
                              <TableCell className="whitespace-nowrap text-right font-mono text-muted-foreground tabular-nums">
                                {stock.peRatio ? `${stock.peRatio.toFixed(1)}x` : '--'}
                              </TableCell>
                              <TableCell className="whitespace-nowrap text-center" onClick={(e) => e.stopPropagation()}>
                                <div className="flex items-center justify-center space-x-1">
                                  <Button
                                    variant={inWatchlist ? 'secondary' : 'ghost'}
                                    size="sm"
                                    className="h-6 text-[12px] px-2"
                                    disabled={inWatchlist}
                                    onClick={() => handleAddToWatchlist(stock)}
                                    title={inWatchlist ? '已在自选' : '加自选'}
                                  >
                                    {inWatchlist ? <Check className="w-3 h-3 text-primary mr-1" /> : <Plus className="w-3 h-3 mr-1" />}
                                    {inWatchlist ? '已加' : '自选'}
                                  </Button>
                                  <Button
                                    variant="ghost"
                                    size="sm"
                                    className="h-6 text-[12px] text-primary hover:bg-primary/10 px-2"
                                    onClick={() => navigate(`/?query=分析${stock.name}(${stock.symbol})的经营模式、财务估值与核心风险`)}
                                  >
                                    <Sparkles className="w-3 h-3 mr-0.5" />
                                    投研
                                  </Button>
                                </div>
                              </TableCell>
                            </TableRow>
                          );
                        })}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </div>

        {/* 右侧一列：行业表现与重要市场新闻 */}
        <div className="space-y-4">
          {/* A 股免费数据源状态 */}


          {/* 重要市场新闻动态 */}
          <Card className="border-border shadow-none h-full flex flex-col !rounded-[3px]">
            <CardHeader className="py-2.5 px-4 border-b border-border shrink-0">
              <CardTitle className="text-[13px] font-semibold text-foreground flex items-center gap-1.5">
                <Newspaper className="w-3.5 h-3.5 text-primary" />
                <span>市场资讯</span>
              </CardTitle>
              <div className="text-[12px] text-muted-foreground pt-1">最近 24 小时 · 每 3 分钟刷新</div>
            </CardHeader>
            <CardContent className="p-3 flex-1 min-h-0 flex flex-col gap-2">
              {(() => {
                if (!news.length) {
                  return <div className="text-[12px] text-warning py-2">公开财经新闻暂不可用，未使用虚构新闻填充</div>;
                }
                const totalPages = Math.max(1, Math.ceil(news.length / NEWS_PAGE_SIZE));
                const page = Math.min(newsPage, totalPages);
                const pageItems = news.slice((page - 1) * NEWS_PAGE_SIZE, page * NEWS_PAGE_SIZE);
                return (
                  <>
                    <div className="text-[12px] text-muted-foreground pb-1">
                      {news.length} 条 · {page}/{totalPages} 页
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-stretch flex-1 min-h-0 overflow-y-auto overscroll-contain">
                      {pageItems.map((item, idx) => (
                        <div key={item.id} className="p-2.5 !rounded-[3px] border border-border bg-card/50 space-y-2 h-full flex flex-col">
                          <div className="flex items-start gap-2">
                            <span className="text-[12px] font-mono text-primary shrink-0 mt-0.5">{(page - 1) * NEWS_PAGE_SIZE + idx + 1}</span>
                            <div className="font-semibold text-foreground text-[14px] leading-[1.45] line-clamp-2">{item.title}</div>
                          </div>
                          <p className="text-[12px] text-muted-foreground leading-[1.5] line-clamp-2 pl-5 min-h-[33px]">{item.summary || '—'}</p>
                          <div className="flex items-center justify-between gap-2 text-[12px] text-muted-foreground pt-2 border-t border-border/40 mt-auto pl-5">
                            <span className="truncate">
                              <span title={new Date(item.published_at).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai' })} className="num">
                                {new Date(item.published_at).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit' }).replace('/', '-')}
                              </span>
                              <span className="truncate"> · {(item.source || '').replace(/（.*?）/g, '').replace(/\s*7×24\s*滚动/, '').trim()}</span>
                            </span>
                            <span className="flex items-center gap-2 shrink-0 w-[104px] justify-end">
                              {(item as any).url && (
                                <a href={(item as any).url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">原文</a>
                              )}
                              <button
                                className="text-primary hover:underline"
                                onClick={() => {
                                  const ctx = [
                                    `请解读这条新闻对相关股票/板块的影响，并给出需要核实的关键点。`,
                                    `标题：${item.title}`,
                                    `摘要：${item.summary ? String(item.summary).slice(0, 400) : '无摘要，仅标题，正文需点原文核实'}`,
                                    `来源：${item.source || '公开财经媒体'}`,
                                    `发布时间：${item.published_at || '未提供'}`,
                                    `原文链接：${(item as any).url || '未提供'}`,
                                    '要求：先判断事件性质，再列出涉及标的/板块、潜在影响（正反两面）与需要核实的关键点。',
                                    '免责声明：以上内容基于公开信息整理，不构成投资建议。',
                                  ].join('\n');
                                  navigate(`/?query=${encodeURIComponent(ctx)}`);
                                }}
                              >AI 解读</button>
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                    {totalPages > 1 && (
                      <div className="flex items-center justify-center gap-2 pt-3 shrink-0">
                        <Button variant="outline" size="sm" className="h-6 text-[12px] px-2" disabled={page <= 1} onClick={() => setNewsPage(p => Math.max(1, p - 1))}>上一页</Button>
                        <span className="text-[12px] text-muted-foreground font-mono">{page} / {totalPages}</span>
                        <Button variant="outline" size="sm" className="h-6 text-[12px] px-2" disabled={page >= totalPages} onClick={() => setNewsPage(p => Math.min(totalPages, p + 1))}>下一页</Button>
                      </div>
                    )}
                  </>
                );
              })()}
            </CardContent>
          </Card>
        </div>
      </div>

      {/* 个股基本面与财务详情 Dialog */}
      <Dialog open={Boolean(selectedStock)} onOpenChange={(open) => { if (!open) { setSelectedStock(null); setDetailData(null); } }}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-2xl p-5">
          {selectedStock && (
            <>
              <DialogHeader>
                <div className="flex items-center justify-between">
                  <DialogTitle className="text-base font-bold text-foreground flex items-center gap-2">
                    <span>{selectedStock.name}</span>
                    <span className="font-mono text-[13px] text-muted-foreground">({selectedStock.symbol})</span>
                    <Badge variant="outline" className="text-[12px] font-mono">{selectedStock.market}</Badge>
                  </DialogTitle>
                </div>
                <DialogDescription className="text-[13px] text-muted-foreground">
                  数据来源: {selectedStock.dataSource} · 时效: {selectedStock.delayDescription}
                </DialogDescription>
              </DialogHeader>

              {loadingFundamental ? (
                <div className="py-12 text-center text-[13px] text-muted-foreground flex items-center justify-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin text-primary" />
                  <span>正在调取该标的经审计财报与业务基本面...</span>
                </div>
              ) : fundamentalData ? (
                <div className="space-y-4 py-1 text-[13px]">
                  {/* 核心财务指标横向网格 */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <div className="p-2.5 rounded bg-muted/60">
                      <div className="text-[12px] text-muted-foreground">总市值规模</div>
                      <div className="text-[13px] font-bold font-mono text-foreground mt-0.5">{fundamentalData.marketCapText}</div>
                    </div>
                    <div className="p-2.5 rounded bg-muted/60">
                      <div className="text-[12px] text-muted-foreground">市盈率 (TTM)</div>
                      <div className="text-[13px] font-bold font-mono text-foreground mt-0.5">{fundamentalData.peRatio} 倍</div>
                    </div>
                    <div className="p-2.5 rounded bg-muted/60">
                      <div className="text-[12px] text-muted-foreground">营业收入规模</div>
                      <div className="text-[13px] font-bold font-mono text-foreground mt-0.5">{fundamentalData.revenueTtm}</div>
                    </div>
                    <div className="p-2.5 rounded bg-muted/60">
                      <div className="text-[12px] text-muted-foreground">销售毛利率</div>
                      <div className="text-[13px] font-bold font-mono text-foreground mt-0.5">{fundamentalData.grossMargin}</div>
                    </div>
                  </div>

                  {detailData?.kline?.available ? (
                    <div className="space-y-1">
                      <div className="font-semibold text-foreground">历史日 K 线（近 {detailData.kline.items.length} 个交易日）</div>
                      <div className="max-h-40 overflow-auto border border-border rounded">
                        <table className="w-full text-[12px]">
                          <thead className="bg-muted/50 sticky top-0"><tr><th className="text-left p-1">日期</th><th className="text-right p-1">开盘</th><th className="text-right p-1">收盘</th><th className="text-right p-1">最高</th><th className="text-right p-1">最低</th><th className="text-right p-1">涨跌幅</th></tr></thead>
                          <tbody>
                            {detailData.kline.items.slice(-30).reverse().map((k: any) => (
                              <tr key={k.date} className="border-t border-border/40">
                                <td className="p-1 font-mono">{k.date}</td>
                                <td className="p-1 text-right font-mono">{k.open.toFixed(2)}</td>
                                <td className="p-1 text-right font-mono">{k.close.toFixed(2)}</td>
                                <td className="p-1 text-right font-mono">{k.high.toFixed(2)}</td>
                                <td className="p-1 text-right font-mono">{k.low.toFixed(2)}</td>
                                <td className={`p-1 text-right font-mono ${k.changePercent >= 0 ? 'text-stock-up' : 'text-stock-down'}`}>{k.changePercent >= 0 ? '+' : ''}{Number(k.changePercent).toFixed(2)}%</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <div className="text-[12px] text-muted-foreground">来源: {detailData.kline.dataSource} · 类型: {detailData.kline.dataType} · 最新交易日: {detailData.kline.updatedAt}</div>
                    </div>
                  ) : (
                    <div className="text-[12px] text-warning">历史 K 线暂不可用：{detailData?.kline?.reason || '数据源未返回'}</div>
                  )}

                  {detailData?.announcements?.available ? (
                    <div className="space-y-1">
                      <div className="font-semibold text-foreground">近期上市公司公告（巨潮资讯网）</div>
                      <div className="space-y-1">
                        {detailData.announcements.items.slice(0, 6).map((a: any) => (
                          <div key={a.id} className="flex items-start justify-between gap-2 text-[12px]">
                            <span className="leading-snug">{a.title}</span>
                            <a href={a.url} target="_blank" rel="noopener noreferrer" className="text-primary shrink-0 hover:underline">原文</a>
                          </div>
                        ))}
                      </div>
                      <div className="text-[12px] text-muted-foreground">来源: {detailData.announcements.dataSource} · 类型: {detailData.announcements.dataType} · {new Date(detailData.announcements.updatedAt).toLocaleString('zh-CN')}</div>
                    </div>
                  ) : (
                    <div className="text-[12px] text-warning">上市公司公告暂不可用：{detailData?.announcements?.reason || '数据源未返回'}</div>
                  )}

                  {/* 主营业务描述 */}
                  <div className="space-y-1">
                    <div className="font-semibold text-foreground">商业模式与主营业务</div>
                    <p className="text-muted-foreground leading-relaxed">
                      {fundamentalData.businessDescription}
                    </p>
                  </div>

                  {/* 增长趋势 */}
                  <div className="space-y-1">
                    <div className="font-semibold text-foreground">核心增长动力与趋势</div>
                    <p className="text-muted-foreground leading-relaxed">
                      {fundamentalData.growthTrends}
                    </p>
                  </div>

                  {/* 核心投资风险 */}
                  <div className="space-y-1">
                    <div className="font-semibold text-rose-600 dark:text-rose-400">主要投资风险识别</div>
                    <ul className="space-y-1">
                      {fundamentalData.keyRisks.map((r, i) => (
                        <li key={i} className="flex items-start text-muted-foreground">
                          <span className="text-rose-600 mr-1.5 font-bold">·</span>
                          <span>{r}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* 底部快捷操作 */}
                  <div className="pt-3 border-t border-border flex items-center justify-between">
                    <span className="text-[12px] text-muted-foreground">
                      * 财务数据来源于定期审计报告，不代表未来股价确定性表现
                    </span>
                    <Button
                      size="sm"
                      className="h-8 min-h-[40px] md:min-h-0 text-[13px] font-medium"
                      onClick={() => {
                        const sym = selectedStock.symbol;
                        const name = selectedStock.name;
                        setSelectedStock(null);
                        navigate(`/?query=请详细解读${name}(${sym})的最新财报与估值水平`);
                      }}
                    >
                      <Sparkles className="w-3.5 h-3.5 mr-1" />
                      转入智投 AI 深度解读
                    </Button>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* 基金详情弹窗（新：基金档案视图） */}
      <FundDetailDialog
        code={selectedFund?.code || null}
        open={!!selectedFund}
        onOpenChange={(o: boolean) => { if (!o) setSelectedFund(null); }}
        onOpenStock={(c: string, n: string) => handleOpenStockDetail({ symbol: c, name: n, market: 'CN_A' } as any)}
      />
    </div>
  );
};
