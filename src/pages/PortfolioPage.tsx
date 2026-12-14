import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { AssetSearchBar } from '@/components/portfolio/AssetSearchBar';
import { FundDetailDialog } from '@/components/fund/FundDetailDialog';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/db/supabase';
import { FinancialDataService, PRESET_STOCKS } from '@/services/financialDataService';
import { FundDataService, type FundInfo } from '@/services/fundDataService';
import { AIService } from '@/services/aiService';
import {
  parseRecognizedJson,
  verifyRecognizedAssets,
  type RecognizedAsset,
} from '@/utils/screenshotImport';
import type { 
  HoldingRecord, 
  WatchlistRecord, 
  StockInfo, 
  MarketCode, 
  CurrencyCode 
} from '@/types/financial';
import { 
  Briefcase, 
  Star, 
  PieChart as PieIcon, 
  TrendingUp, 
  TrendingDown, 
  Plus, 
  Trash2, 
  Edit3, 
  Search, 
  ExternalLink, 
  RefreshCw, 
  AlertCircle, 
  Clock, 
  DollarSign, 
  ShieldAlert, 
  Check, 
  Layers, 
  Info,
  Sparkles,
  ReceiptText,
  History,
  CalendarClock,
  Repeat,
  Wallet,
  Camera,
  Loader2,
  LogOut,
  Upload
 , PauseCircle, PlayCircle } from 'lucide-react';
import { Checkbox } from '@/components/ui/checkbox';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription,
  AlertDialogFooter, AlertDialogCancel, AlertDialogAction,
} from '@/components/ui/alert-dialog';
import { Progress } from '@/components/ui/progress';
import { toast } from 'sonner';

export type AssetType = 'stock' | 'etf' | 'otc_fund' | 'cash';

interface TransactionRecord {
  id: string;
  asset_code: string;
  asset_name: string;
  asset_type: AssetType;
  operation: string;
  trade_date: string;
  price: number | null;
  quantity: number | null;
  amount: number;
  fee: number;
  note: string;
  related_id?: string | null;
}
interface SipPlanRecord {
  id: string;
  fund_code: string;
  fund_name: string;
  amount: number;
  frequency: string;
  execute_day: number | null;
  status: string;
  start_date: string;
  last_executed: string | null;
  total_invested: number;
  note: string;
}
interface ClosedPositionRecord {
  id: string;
  asset_code: string | null;
  asset_name: string | null;
  code?: string | null;
  name?: string | null;
  asset_type: 'stock' | 'etf' | 'fund';
  close_date: string;
  sell_price: number;
  sell_quantity: number;
  avg_cost: number;
  realized_pnl: number | null;
  realized_return_pct: number | null;
  note: string | null;
}

const ASSET_TYPE_LABEL: Record<AssetType, string> = { stock: '股票', etf: '场内 ETF', otc_fund: '场外基金', cash: '现金' };
const MARKET_OF_ASSET: Record<AssetType, string> = { stock: 'CN_A', etf: 'CN_EXCH', otc_fund: 'CN_OTC', cash: 'CASH' };
const ASSET_OF_MARKET = (market: string): AssetType =>
  market === 'CASH' ? 'cash' : market === 'CN_EXCH' ? 'etf' : market === 'CN_OTC' ? 'otc_fund' : 'stock';
const OP_LABEL: Record<string, string> = {
  buy: '买入', sell: '卖出', add: '加仓', reduce: '减仓', subscribe: '申购', redeem: '赎回',
  sip: '定投执行', conversion_out: '转换转出', conversion_in: '转换转入', dividend: '分红', dividend_reinvest: '红利再投',
};
const IN_OPS = ['buy', 'add', 'subscribe', 'sip', 'conversion_in', 'dividend_reinvest'];
const OUT_OPS = ['sell', 'reduce', 'redeem', 'conversion_out'];
const fundCodeOf = (symbol: string) => String(symbol || '').replace(/\.(OF|SH|SZ)$/, '').replace(/\D/g, '').slice(0, 6);
const money = (v: any) => (typeof v === 'number' && Number.isFinite(v) ? v.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '--');
const fixed = (v: any, d = 2) => (typeof v === 'number' && Number.isFinite(v) ? v.toFixed(d) : '--');
const todayISO = () => new Date().toISOString().slice(0, 10);

/** 按计划频率推算 start_date 至 today（不含今天）之间应执行的日期 */
const sipDueDates = (p: SipPlanRecord, today: string): string[] => {
  const start = String(p.start_date || '').slice(0, 10);
  if (!start) return [];
  const out: string[] = [];
  const day = Math.max(1, Number(p.execute_day || 1));
  const startD = new Date(`${start}T00:00:00`);
  const endD = new Date(`${today}T00:00:00`);
  if (Number.isNaN(startD.getTime()) || startD >= endD) return [];

  if (p.frequency === 'daily') {
    const d = new Date(startD);
    while (d < endD) {
      const w = d.getDay();
      if (w !== 0 && w !== 6) out.push(d.toISOString().slice(0, 10));
      d.setDate(d.getDate() + 1);
    }
    return out;
  }

  if (p.frequency === 'weekly') {
    const d = new Date(startD);
    const target = (((day - 1) % 7) + 7) % 7; // 1 = 周一
    while (d.getDay() !== target) d.setDate(d.getDate() + 1);
    while (d < endD) {
      out.push(d.toISOString().slice(0, 10));
      d.setDate(d.getDate() + 7);
    }
    return out;
  }

  // monthly
  let y = startD.getFullYear();
  let m = startD.getMonth();
  while (y < endD.getFullYear() || (y === endD.getFullYear() && m <= endD.getMonth())) {
    const dim = new Date(y, m + 1, 0).getDate();
    const dd = Math.min(day, dim);
    const cand = new Date(y, m, dd);
    if (cand >= startD && cand < endD) {
      out.push(`${y}-${String(m + 1).padStart(2, '0')}-${String(dd).padStart(2, '0')}`);
    }
    m += 1;
    if (m > 11) { m = 0; y += 1; }
  }
  return out;
};

// ===== 数据状态：盘中估算 / 官方确认净值 =====
type LiveState = 'estimated' | 'confirmed';

interface LiveQuote {
  state: LiveState;
  price: number | null;
  officialNav: number | null;
  navDate: string | null;
  estNav: number | null;
  estChangePct: number | null;
  navChangePct: number | null;
  dayChangePerShare: number | null;
  note: string;
  isQdii: boolean;
  estTradeDate?: string | null;
  navPending?: boolean;
}

const BJ_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit',
});

const bjDate = (d: Date = new Date()) => BJ_FORMATTER.format(d);

const bjClock = (d: Date = new Date()) => {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', weekday: 'short', hour12: false,
  }).formatToParts(d);
  const pick = (type: string) => parts.find((x) => x.type === type)?.value || '';
  const hour = Number(pick('hour'));
  const minute = Number(pick('minute'));
  const weekday = pick('weekday');
  return { minutes: hour * 60 + minute, weekend: weekday === 'Sat' || weekday === 'Sun' };
};

/** 最近交易日（仅按周末回退，法定节假日无法在纯前端判断） */
const lastTradingDate = (d: Date = new Date()) => {
  const [y, m, day] = bjDate(d).split('-').map(Number);
  let t = Date.UTC(y, m - 1, day);
  for (let i = 0; i < 10; i += 1) {
    const wd = new Date(t).getUTCDay();
    if (wd !== 0 && wd !== 6) break;
    t -= 86400000;
  }
  return new Date(t).toISOString().slice(0, 10);
};

// 上一个已收盘的美股交易日（北京时间）：美股 T+1 晚间披露的净值对应这一天
const lastUsTradingDate = () => {
  const [y, m, d] = bjDate().split('-').map(Number);
  let t = Date.UTC(y, m - 1, d) - 86400000;
  if (bjClock().minutes < 360) t -= 86400000; // 北京凌晨 6 点前，昨日美股尚未收盘
  for (let i = 0; i < 10; i += 1) {
    const wd = new Date(t).getUTCDay();
    if (wd !== 0 && wd !== 6) break;
    t -= 86400000;
  }
  return new Date(t).toISOString().slice(0, 10);
};

const inTradingSession = () => {
  const { minutes, weekend } = bjClock();
  if (weekend) return false;
  return (minutes >= 570 && minutes <= 690) || (minutes >= 780 && minutes <= 900);
};

const inNavDisclosureWindow = () => {
  const { minutes, weekend } = bjClock();
  if (weekend) return false;
  return minutes >= 18 * 60;
};

const isQdiiFund = (name: string, sector?: string) => /QDII|纳斯达克|标普|海外|全球|美元|美国/i.test(`${name} ${sector || ''}`);

// 场外基金确认日：以北京时间 15:00 为界，15:00 后顺延到下一工作日（周末跳过；节假日无法判断按下一工作日近似）
const beijingNow = () => new Date(Date.now() + 8 * 3600 * 1000);
const beijingToday = () => beijingNow().toISOString().slice(0, 10);
const nextWorkday = (dateStr: string) => {
  const d = new Date(`${dateStr}T00:00:00Z`);
  do { d.setUTCDate(d.getUTCDate() + 1); } while (d.getUTCDay() === 0 || d.getUTCDay() === 6);
  return d.toISOString().slice(0, 10);
};
const confirmDateOf = (tradeDate: string) => {
  const today = beijingToday();
  if (tradeDate < today) return tradeDate;
  if (tradeDate === today && beijingNow().getUTCHours() >= 15) return nextWorkday(tradeDate);
  return tradeDate;
};
const AssetPicker: React.FC<{
  kind: 'stock' | 'fund';
  placeholder?: string;
  onPick: (v: { code: string; name: string; assetType: AssetType; extra?: any }) => void;
}> = ({ kind, placeholder, onPick }) => {
  const [q, setQ] = useState('');
  const [rows, setRows] = useState<any[]>([]);
  const [picked, setPicked] = useState<{ name: string; code: string } | null>(null);
  useEffect(() => {
    const term = q.trim();
    if (!term) { setRows([]); return; }
    let alive = true;
    const timer = setTimeout(async () => {
      const res = kind === 'fund'
        ? await FundDataService.searchFunds(term)
        : await FinancialDataService.searchStocks(term);
      if (alive) setRows((res as any[]).slice(0, 8));
    }, 300);
    return () => { alive = false; clearTimeout(timer); };
  }, [q, kind]);
  return (
    <div className="space-y-1.5 relative">
      <div className="relative">
        <Search className="absolute left-2.5 top-2.5 w-3.5 h-3.5 text-muted-foreground" />
        <Input
          value={picked ? `${picked.name} ${picked.code}` : q}
          onFocus={() => { if (picked) { setPicked(null); setQ(''); setRows([]); } }}
          onChange={(e) => { if (picked) setPicked(null); setQ(e.target.value); }}
          placeholder={placeholder || (kind === 'fund' ? '搜索基金代码 / 名称 / 拼音' : '搜索股票代码 / 名称')}
          className="pl-8 text-[13px] h-8"
        />
      </div>
      {rows.length > 0 && (
        <div className="absolute z-50 left-0 right-0 top-9 bg-popover border border-border rounded-md shadow-lg max-h-48 overflow-y-auto p-1 text-[13px]">
          {rows.map((r: any) => (
            <div
              key={r.code || r.symbol}
              onClick={() => {
                onPick({
                  code: String(r.code || r.symbol),
                  name: String(r.name || ''),
                  assetType: kind === 'fund' ? (r.fundMarket === 'exchange' ? 'etf' : 'otc_fund') : 'stock',
                  extra: r,
                });
                setRows([]);
                setQ('');
                setPicked({ name: String(r.name || ''), code: String(r.code || r.symbol) });
              }}
              className="p-2 hover:bg-muted rounded cursor-pointer flex items-center justify-between gap-2"
            >
              <span className="min-w-0 truncate">
                <span className="font-semibold text-foreground">{r.name}</span>
                <span className="font-mono text-muted-foreground ml-1.5">{r.code || r.symbol}</span>
              </span>
              <span className="text-[12px] text-muted-foreground shrink-0">{r.fundType || r.market}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ===== 投资页模块级内存缓存（不写 localStorage/sessionStorage，刷新页面即失效）=====
const PORTFOLIO_CACHE_TTL = 5 * 60 * 1000;

type FundEstimateMap = Record<string, { estNav: number; estChangePct: number; baseNav: number; navDate: string | null; coverage: number; asOf: string; estTradeDate?: string | null }>;
type StockQuoteMap = Record<string, { price: number; changePercent: number; changeAmount: number }>;
type CpQuoteMap = Record<string, { price: number | null; date: string; source: string }>;

interface PortfolioCache {
  key: string;
  ts: number;
  holdingsSig: string;
  holdings: HoldingRecord[];
  watchlist: WatchlistRecord[];
  fx: Record<string, number>;
  transactions: TransactionRecord[];
  sipPlans: SipPlanRecord[];
  closedPositions: ClosedPositionRecord[];
  closedQuotes: CpQuoteMap;
  fundQuotes: Record<string, any>;
  stockQuotes: StockQuoteMap;
  navHistory: Record<string, Array<{ date: string; nav: number }>>;
  estimates: FundEstimateMap;
  lastRefresh: string | null;
  lastFetchMs: number;
}

let portfolioCache: PortfolioCache | null = null;

const readPortfolioCache = (key: string): PortfolioCache | null => {
  if (!portfolioCache || portfolioCache.key !== key) return null;
  if (Date.now() - portfolioCache.ts > PORTFOLIO_CACHE_TTL) return null;
  return portfolioCache;
};

// 合并写入：保留已有字段并刷新 ts
const mergePortfolioCache = (key: string, patch: Partial<PortfolioCache>) => {
  const base = portfolioCache && portfolioCache.key === key ? portfolioCache : ({ key, ts: 0 } as PortfolioCache);
  portfolioCache = { ...base, ...patch, key, ts: Date.now() };
};

const holdingsSignature = (rows: HoldingRecord[]) =>
  rows.map((h) => `${h.symbol}:${h.shares}:${h.cost_price}`).join('|');

// 首拉加载态数字占位块（同高 shimmer，布局不跳动）
const ShimmerNum: React.FC<{ className?: string }> = ({ className = '' }) => (
  <span className={`inline-block rounded-[3px] bg-white/10 ${className}`} style={{ animation: 'zh-shimmer 1.4s ease-in-out infinite' }} />
);

export const PortfolioPage: React.FC = () => {
  const { user, profile } = useAuth();
  const navigate = useNavigate();

  // 命中 5 分钟内缓存：key 按登录用户隔离（未登录 guest），直接用缓存值首屏渲染
  const cacheKey = user?.id || 'guest';
  const cachedInit = readPortfolioCache(cacheKey);
  const cacheHitRef = useRef<boolean>(!!cachedInit);

  const [activeTab, setActiveTab] = useState<'holdings' | 'watchlist' | 'pnl' | 'allocation'>('holdings');
  const [holdings, setHoldings] = useState<HoldingRecord[]>(() => cachedInit?.holdings ?? []);
  const [watchlist, setWatchlist] = useState<WatchlistRecord[]>(() => cachedInit?.watchlist ?? []);
  const [fxRates, setFxRates] = useState<Record<string, number>>(() => cachedInit?.fx ?? {});
  const [loading, setLoading] = useState<boolean>(() => !cachedInit);
  const [historyAsset, setHistoryAsset] = useState<{ symbol: string; name: string; assetType: AssetType; costPrice: number } | null>(null);
  const [pnlAiText, setPnlAiText] = useState('');
  const [pnlAiBusy, setPnlAiBusy] = useState(false);
  // 上述状态供后续「持仓历史弹窗 / 盈亏 AI 解读」UI 使用，显式引用避免未使用告警
  void historyAsset; void setPnlAiText; void pnlAiBusy; void setHistoryAsset;

  // 添加/编辑持仓弹窗
  const [holdingModalOpen, setHoldingModalOpen] = useState(false);
  const [editingHoldingId, setEditingHoldingId] = useState<string | null>(null);
  const [holdingForm, setHoldingForm] = useState({
    symbol: '',
    name: '',
    market: 'US' as MarketCode,
    sector: '信息技术',
    currency: 'USD' as CurrencyCode,
    shares: '',
    costPrice: '',
    notes: '',
    assetType: 'stock' as AssetType,
    tradeDate: todayISO(),
    inputMode: 'shares' as 'shares' | 'amount',
    amount: '',
  });
  const [holdingCalcMsg, setHoldingCalcMsg] = useState('');
  const [holdingCalcBusy, setHoldingCalcBusy] = useState(false);

  // 资产搜索选择（股票 / 基金）
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<StockInfo[]>([]);
  const [fundSearchResults, setFundSearchResults] = useState<FundInfo[]>([]);

  // 交易流水 / 定投 / 基金转换
  const [transactions, setTransactions] = useState<TransactionRecord[]>(() => cachedInit?.transactions ?? []);
  const [fundDetailCode, setFundDetailCode] = useState<string | null>(null);
  const [execHistoryPlan, setExecHistoryPlan] = useState<SipPlanRecord | null>(null);
  const [execHistoryRows, setExecHistoryRows] = useState<TransactionRecord[]>([]);
  const [execHistoryLoading, setExecHistoryLoading] = useState(false);
  const [sipPlans, setSipPlans] = useState<SipPlanRecord[]>(() => cachedInit?.sipPlans ?? []);
  const [txModalOpen, setTxModalOpen] = useState(false);
  const [editingTxId, setEditingTxId] = useState<string | null>(null);
  const [txForm, setTxForm] = useState({
    asset_code: '', asset_name: '', asset_type: 'stock' as AssetType, operation: 'buy',
    trade_date: todayISO(), price: '', quantity: '', amount: '', fee: '', note: '',
  });
  const [sipModalOpen, setSipModalOpen] = useState(false);
  const [editingSipId, setEditingSipId] = useState<string | null>(null);
  const [sipForm, setSipForm] = useState({
    fund_code: '', fund_name: '', amount: '', frequency: 'monthly', execute_day: '1',
    start_date: todayISO(), note: '',
  });
  // 清仓分析（closed_positions）
  const [closedPositions, setClosedPositions] = useState<ClosedPositionRecord[]>(() => cachedInit?.closedPositions ?? []);
  const [cpQuotes, setCpQuotes] = useState<Record<string, { price: number | null; date: string; source: string }>>(() => cachedInit?.closedQuotes ?? {});
  const [cpModalOpen, setCpModalOpen] = useState(false);
  // 从持仓行「记一笔」进入时锁定标的（顶部「添加持仓」不受影响）
  const [txAssetLocked, setTxAssetLocked] = useState(false);
  const [expandedSipId, setExpandedSipId] = useState<string | null>(null);
  const [cpBusy, setCpBusy] = useState(false);
  // 清仓弹窗：按日期查净值算份额
  const [cpCalcBusy, setCpCalcBusy] = useState(false);
  const [cpCalcMsg, setCpCalcMsg] = useState('');
  const [cpDeleteId, setCpDeleteId] = useState<string | null>(null);
  // 清仓弹窗：代码/名称搜索联想
  const [cpSuggest, setCpSuggest] = useState<Array<{ code: string; name: string; market: string; type: 'stock' | 'etf' | 'fund' }>>([]);
  const [cpSuggestOpen, setCpSuggestOpen] = useState(false);
  const [cpSuggestIdx, setCpSuggestIdx] = useState(-1);
  const cpBoxRef = useRef<HTMLDivElement | null>(null);
  // 用户手动编辑过的字段不再被自动折算覆盖
  const cpTouchedRef = useRef<Record<string, boolean>>({});
  const [cpForm, setCpForm] = useState({
    code: '',
    name: '',
    asset_type: 'stock' as 'stock' | 'etf' | 'fund',
    close_date: new Date().toISOString().slice(0, 10),
    close_price: '',
    shares: '',
    avg_cost: '',
    close_amount: '',
    total_cost: '',
    note: '',
  });

  // 场外基金/ETF 实时净值（用于持仓现价）
  const [fundQuotes, setFundQuotes] = useState<Record<string, any>>(() => cachedInit?.fundQuotes ?? {});

  // 数据状态：实时行情、净值序列、盘中估算
  const [stockQuotes, setStockQuotes] = useState<Record<string, { price: number; changePercent: number; changeAmount: number }>>(() => cachedInit?.stockQuotes ?? {});
  const [navSeries, setNavSeries] = useState<Record<string, Array<{ date: string; nav: number }>>>(() => cachedInit?.navHistory ?? {});
  const [fundEstimates, setFundEstimates] = useState<Record<string, { estNav: number; estChangePct: number; baseNav: number; navDate: string | null; coverage: number; asOf: string; estTradeDate?: string | null }>>(() => cachedInit?.estimates ?? {});
  const [liveRefreshedAt, setLiveRefreshedAt] = useState<string | null>(() => cachedInit?.lastRefresh ?? null);
  const [liveBusy, setLiveBusy] = useState(false);
  const liveBusyRef = useRef(false);
  const sipCatchUpRef = useRef(false);
  const lastLiveFetchRef = useRef(cachedInit?.lastFetchMs ?? 0);
  const [stockDetail, setStockDetail] = useState<{ code: string; name: string } | null>(null);
  const [stockDetailData, setStockDetailData] = useState<any>(null);
  const [stockDetailLoading, setStockDetailLoading] = useState(false);

  // 添加自选弹窗
  const [watchlistModalOpen, setWatchlistModalOpen] = useState(false);

  // 截图识别导入
  const [shotOpen, setShotOpen] = useState(false);
  const [shotImage, setShotImage] = useState('');
  const [shotBusy, setShotBusy] = useState(false);
  const [shotRows, setShotRows] = useState<RecognizedAsset[]>([]);
  const [shotErr, setShotErr] = useState('');
  const [shotImporting, setShotImporting] = useState(false);

  const baseCurrency = (profile?.base_currency as CurrencyCode) || 'CNY';

  // 加载数据：命中缓存则用缓存回填并跳过首拉（仅首次持仓/行情），否则正常拉取
  useEffect(() => {
    const c = readPortfolioCache(user?.id || 'guest');
    if (c) {
      setHoldings(c.holdings || []);
      setWatchlist(c.watchlist || []);
      setFxRates(c.fx || {});
      setTransactions(c.transactions || []);
      setSipPlans(c.sipPlans || []);
      setClosedPositions(c.closedPositions || []);
      setCpQuotes(c.closedQuotes || {});
      setFundQuotes(c.fundQuotes || {});
      setStockQuotes(c.stockQuotes || {});
      setNavSeries(c.navHistory || {});
      setFundEstimates(c.estimates || {});
      setLiveRefreshedAt(c.lastRefresh ?? null);
      lastLiveFetchRef.current = c.lastFetchMs || 0;
      cacheHitRef.current = true;
      setLoading(false);
      return;
    }
    cacheHitRef.current = false;
    void loadPortfolioData();
  }, [user]);

  // 清仓记录 + 清仓后涨跌幅（当前价 - 卖出价，不落库，渲染时算）
  const loadClosedPositions = async () => {
    if (!user) { setClosedPositions([]); setCpQuotes({}); return; }
    const { data } = await supabase.from('closed_positions').select('*').order('close_date', { ascending: false });
    const rows = (data || []) as ClosedPositionRecord[];
    setClosedPositions(rows);
    const codes = Array.from(new Set(rows.map((r) => String(r.asset_code || r.code || '')).filter(Boolean)));
    const entries = await Promise.all(codes.map(async (code) => {
      const row = rows.find((r) => String(r.asset_code || r.code || '') === code);
      const isFund = row?.asset_type === 'fund';
      try {
        if (isFund) {
          const q: any = await FundDataService.getQuote(fundCodeOf(code));
          const nav = Number(q?.nav ?? q?.price);
          return [code, { price: Number.isFinite(nav) ? nav : null, date: String(q?.navDate || q?.updatedAt || '').slice(0, 10), source: '基金净值（公开披露）' }] as const;
        }
        const detail: any = await FinancialDataService.getStockDetail(code.replace(/\D/g, '').slice(0, 6), 2);
        const item = detail?.quote?.available ? detail.quote.item : null;
        const price = Number(item?.price);
        return [code, { price: Number.isFinite(price) ? price : null, date: String(item?.time || detail?.updatedAt || '').slice(0, 10), source: '公开行情（盘后/延迟）' }] as const;
      } catch {
        return [code, { price: null, date: '', source: '' }] as const;
      }
    }));
    const quotesMap = Object.fromEntries(entries) as CpQuoteMap;
    setCpQuotes(quotesMap);
    mergePortfolioCache(cacheKey, { closedPositions: rows, closedQuotes: quotesMap });
  };

  // 执行历史：按计划查询该计划的 sip 流水
  useEffect(() => {
    if (!execHistoryPlan) { setExecHistoryRows([]); return; }
    let alive = true;
    setExecHistoryLoading(true);
    (async () => {
      const { data } = await supabase
        .from('transactions')
        .select('*')
        .eq('operation', 'sip')
        .eq('related_id', execHistoryPlan.id)
        .order('trade_date', { ascending: false });
      if (!alive) return;
      setExecHistoryRows((data || []) as TransactionRecord[]);
      setExecHistoryLoading(false);
    })();
    return () => { alive = false; };
  }, [execHistoryPlan]);

  // 清仓弹窗：字段实时联动折算（卖出价⇄卖出金额、平均成本⇄买入总金额）
  useEffect(() => {
    const touched = cpTouchedRef.current;
    setCpForm((f) => {
      const next = { ...f };
      let changed = false;
      const p = Number(f.close_price);
      const amt = Number(f.close_amount);
      const sh = Number(f.shares);
      const c = Number(f.avg_cost);
      const tc = Number(f.total_cost);
      if (!touched.close_amount && !(amt > 0) && p > 0 && sh > 0) { next.close_amount = (p * sh).toFixed(2); changed = true; }
      if (!touched.close_price && !(p > 0) && amt > 0 && sh > 0) { next.close_price = (amt / sh).toFixed(4); changed = true; }
      if (!touched.avg_cost && !(c > 0) && tc > 0 && sh > 0) { next.avg_cost = (tc / sh).toFixed(4); changed = true; }
      if (!touched.total_cost && !(tc > 0) && c > 0 && sh > 0) { next.total_cost = (c * sh).toFixed(2); changed = true; }
      return changed ? next : f;
    });
  }, [cpForm.close_price, cpForm.close_amount, cpForm.shares, cpForm.avg_cost, cpForm.total_cost]);

  // 清仓弹窗：代码/名称搜索联想（去抖 280ms）
  useEffect(() => {
    const q = (cpForm.code || cpForm.name).trim();
    if (!cpSuggestOpen || !q) { setCpSuggest([]); setCpSuggestIdx(-1); return; }
    const timer = setTimeout(async () => {
      try {
        if (cpForm.asset_type === 'fund') {
          const res = await FundDataService.searchFunds(q);
          setCpSuggest(res.slice(0, 6).map((f) => ({ code: f.code || f.symbol, name: f.name, market: '场外基金', type: 'fund' as const })));
        } else {
          const res = await FinancialDataService.searchStocks(q);
          setCpSuggest(res.slice(0, 6).map((s) => {
            const at = ASSET_OF_MARKET(String(s.market));
            return {
              code: s.symbol,
              name: s.name,
              market: s.market === 'CN_A' ? 'A股' : s.market === 'CN_EXCH' ? '场内' : '海外',
              type: (at === 'etf' ? 'etf' : 'stock') as 'stock' | 'etf' | 'fund',
            };
          }));
        }
        setCpSuggestIdx(-1);
      } catch {
        setCpSuggest([]);
      }
    }, 280);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cpForm.code, cpForm.name, cpForm.asset_type, cpSuggestOpen]);

  // 点击外部关闭联想下拉
  useEffect(() => {
    if (!cpSuggestOpen) return;
    const onDown = (e: MouseEvent) => {
      if (cpBoxRef.current && !cpBoxRef.current.contains(e.target as Node)) {
        setCpSuggestOpen(false);
        setCpSuggestIdx(-1);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [cpSuggestOpen]);

  // 定投到期自动补记：每期取真实净值，净值不可用则跳过
  const runSipCatchUp = async (plans: SipPlanRecord[], txns: TransactionRecord[]) => {
    if (!user || sipCatchUpRef.current) return;
    sipCatchUpRef.current = true;
    const today = todayISO();
    let filled = 0;
    try {
      for (const p0 of plans) {
        if (p0.status !== 'active') continue;
        const done = new Set(
          txns
            .filter((x) => x.operation === 'sip' && x.related_id === p0.id)
            .map((x) => String(x.trade_date || '').slice(0, 10))
        );
        const pending = sipDueDates(p0, today).filter((d) => !done.has(d));
        const batch = pending.slice(-3);
        for (const d of batch) {
          let nav: number | null = null;
          try {
            const q: any = await FundDataService.getQuote(p0.fund_code);
            const price = Number(q?.item?.price);
            if (q?.available && Number.isFinite(price) && price > 0) nav = price;
          } catch {
            nav = null;
          }
          if (nav === null) continue;
          const shares = Number(p0.amount) / nav;
          const { error } = await supabase.from('transactions').insert({
            asset_code: p0.fund_code,
            asset_name: p0.fund_name,
            asset_type: 'otc_fund',
            operation: 'sip',
            trade_date: d,
            price: nav,
            quantity: shares,
            amount: Number(p0.amount),
            fee: 0,
            note: `定投计划自动补记（${p0.frequency}）`,
            related_id: p0.id,
          });
          if (error) continue;
          const nextInvested = Number(p0.total_invested || 0) + Number(p0.amount);
          await supabase.from('sip_plans')
            .update({ last_executed: d, total_invested: nextInvested, updated_at: new Date().toISOString() })
            .eq('id', p0.id);
          p0.total_invested = nextInvested;
          filled += 1;
        }
      }
    } catch (e) {
      console.error('定投自动补记失败:', e);
    } finally {
      if (filled > 0) {
        toast.success(`已自动补记 ${filled} 期定投`);
        void loadPortfolioData();
      }
    }
  };

  const loadPortfolioData = async () => {
    setLoading(true);
    try {
      const rates = await FinancialDataService.getFXRates();
      setFxRates(rates);

      let nextHoldings: HoldingRecord[] = [];
      let nextWatchlist: WatchlistRecord[] = [];
      let nextTransactions: TransactionRecord[] = [];
      let nextSipPlans: SipPlanRecord[] = [];

      if (user) {
        // 读取持仓
        const { data: hData } = await supabase.from('holdings').select('*').order('created_at', { ascending: false });
        if (hData) {
          nextHoldings = hData as HoldingRecord[];
          setHoldings(nextHoldings);
        }

        await loadClosedPositions();

        // 读取交易流水
        const { data: tData } = await supabase.from('transactions').select('*').order('trade_date', { ascending: false });
        if (tData) { nextTransactions = tData as TransactionRecord[]; setTransactions(nextTransactions); }

        // 读取定投计划
        const { data: sData } = await supabase.from('sip_plans').select('*').order('created_at', { ascending: false });
        if (sData) {
          nextSipPlans = sData as SipPlanRecord[];
          setSipPlans(nextSipPlans);
          if (tData) void runSipCatchUp(nextSipPlans, nextTransactions);
        }

        // 读取自选
        const { data: wData } = await supabase.from('watchlists').select('*').order('created_at', { ascending: false });
        if (wData) {
          nextWatchlist = (wData as WatchlistRecord[]).map(w => {
            const quote = PRESET_STOCKS.find(s => s.symbol.toUpperCase() === w.symbol.toUpperCase());
            return { ...w, quote };
          });
          setWatchlist(nextWatchlist);
        }
      }

      // 合并写入缓存（保留 closedPositions / closedQuotes 等已写入字段）
      mergePortfolioCache(cacheKey, {
        holdings: nextHoldings,
        holdingsSig: holdingsSignature(nextHoldings),
        watchlist: nextWatchlist,
        fx: rates,
        transactions: nextTransactions,
        sipPlans: nextSipPlans,
      });
    } catch (e) {
      console.error('加载投资数据失败:', e);
    } finally {
      setLoading(false);
    }
  };

  // 搜索股票标的
  const handleSearchStocks = async (q: string) => {
    setSearchQuery(q);
    if (!q.trim()) {
      setSearchResults([]);
      setFundSearchResults([]);
      return;
    }
    if (holdingForm.assetType === 'etf' || holdingForm.assetType === 'otc_fund') {
      const res = await FundDataService.searchFunds(q);
      setFundSearchResults(res);
      setSearchResults([]);
      return;
    }
    const res = await FinancialDataService.searchStocks(q);
    setSearchResults(res);
    setFundSearchResults([]);
  };

  const selectFundForHolding = (fund: FundInfo) => {
    const assetType: AssetType = fund.fundMarket === 'exchange' ? 'etf' : 'otc_fund';
    setHoldingForm({
      ...holdingForm,
      assetType,
      symbol: fund.code,
      name: fund.name,
      market: (fund.fundMarket === 'exchange' ? 'CN_EXCH' : 'CN_OTC') as MarketCode,
      sector: fund.fundType || '公募基金',
      currency: 'CNY' as CurrencyCode,
    });
    setFundSearchResults([]);
    setSearchQuery(`${fund.name} (${fund.code})`);
  };

  const selectStockForHolding = (stock: StockInfo) => {
    setHoldingForm({
      ...holdingForm,
      symbol: stock.symbol,
      name: stock.name,
      market: stock.market,
      sector: stock.sector,
      currency: stock.currency
    });
    setSearchResults([]);
    setSearchQuery(`${stock.name} (${stock.symbol})`);
  };

  // 保存持仓
  // ===== 截图识别导入：上传 → 真实多模态识别 → 真实基础数据校验 → 预览确认 → 入库 =====
  const resetShotState = () => {
    setShotImage('');
    setShotRows([]);
    setShotErr('');
    setShotBusy(false);
    setShotImporting(false);
  };

  const handleShotFile = (file?: File | null) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      toast.error('请选择图片文件（JPG / PNG / WEBP）');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      toast.error('图片超过 10MB，请压缩后重试');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setShotImage(String(reader.result || ''));
      setShotRows([]);
      setShotErr('');
    };
    reader.onerror = () => toast.error('图片读取失败，请重试');
    reader.readAsDataURL(file);
  };

  const SHOT_PROMPT = [
    '请从这张投资持仓/交易截图里抽取资产信息，输出 JSON 数组，数组每个元素包含这些字段：',
    'name(资产名称,字符串)、code(证券/基金代码,字符串)、assetTypeHint(股票/ETF/基金/现金等文字提示,字符串)、',
    'quantity(数量或份额,数字)、costPrice(买入价或申购确认净值,数字)、currentPrice(当前价或单位净值,数字)、',
    'marketValue(市值,数字)、profit(盈亏金额,数字)、profitRate(收益率,数字，例如1.89表示1.89%)、',
    'tradeDate(交易日期,YYYY-MM-DD)、operation(操作类型文字，如 买入/卖出/申购/赎回/定投)、fee(手续费,数字)。',
    '规则：1) 无法确定的字段输出 null，禁止猜测；2) 不要把市值当作成本价；3) 只输出 JSON 数组本身，不要任何解释文字或代码块标记。',
  ].join('\n');

  const handleShotRecognize = async () => {
    if (!shotImage) { toast.error('请先选择一张截图'); return; }
    setShotBusy(true);
    setShotErr('');
    setShotRows([]);
    try {
      const res = await AIService.recognizeImage(shotImage, SHOT_PROMPT);
      if (!res.ok) {
        setShotErr(`识别失败：${res.error}`);
        toast.error(`识别失败：${res.error}`);
        return;
      }
      const parsed = parseRecognizedJson(res.content);
      if (!parsed || parsed.length === 0) {
        setShotErr('识别结果格式异常，请重试或手动录入');
        toast.error('识别结果格式异常，请重试或手动录入');
        return;
      }
      const verified = await verifyRecognizedAssets(parsed);
      setShotRows(verified);
      const okCount = verified.filter((r) => r.matched).length;
      toast.success(`已识别 ${verified.length} 条，其中 ${okCount} 条匹配到真实标的`);
    } catch (e: any) {
      const msg = e?.message || '识别过程异常';
      setShotErr(msg);
      toast.error(msg);
    } finally {
      setShotBusy(false);
    }
  };

  const patchShotRow = (key: string, patch: Partial<RecognizedAsset>) => {
    setShotRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  };

  const handleShotImport = async () => {
    if (!user) { toast.error('请先登录账号'); return; }
    const chosen = shotRows.filter((r) => r.checked && r.code);
    if (chosen.length === 0) {
      toast.error('没有可导入的条目：请勾选已匹配真实标的的行');
      return;
    }
    setShotImporting(true);
    let inserted = 0;
    let skipped = 0;
    let failed = 0;
    try {
      const [hAll, tAll] = await Promise.all([
        supabase.from('holdings').select('id, symbol'),
        supabase.from('transactions').select('id, asset_code, trade_date, operation, quantity'),
      ]);
      const holdingCodes = new Set<string>(((hAll.data as any[]) || []).map((h) => fundCodeOf(h.symbol)));
      const txKeys = new Set<string>(((tAll.data as any[]) || []).map((t) => `${fundCodeOf(t.asset_code)}|${t.trade_date}|${t.operation}|${Number(t.quantity)}`));

      for (const r of chosen) {
        const qty = Number(r.quantity);
        const cost = Number(r.costPrice);
        if (!Number.isFinite(qty) || qty <= 0 || !Number.isFinite(cost) || cost < 0) { skipped += 1; continue; }

        if (r.mode === 'transaction') {
          const op = r.operation || 'buy';
          const tradeDate = r.tradeDate || todayISO();
          const key = `${fundCodeOf(r.code)}|${tradeDate}|${op}|${qty}`;
          if (txKeys.has(key)) { skipped += 1; continue; }
          const amount = Math.round(qty * cost * 100) / 100;
          const { error } = await supabase.from('transactions').insert({
            asset_code: r.code,
            asset_name: r.name,
            asset_type: r.assetType,
            operation: op,
            trade_date: tradeDate,
            price: cost,
            quantity: qty,
            amount,
            fee: Number.isFinite(Number(r.fee)) ? Number(r.fee) : 0,
            note: '截图识别导入',
            updated_at: new Date().toISOString(),
          });
          if (error) { failed += 1; continue; }
          txKeys.add(key);
          await recomputeHoldingForAsset(r.code, { name: r.name, assetType: r.assetType });
          inserted += 1;
        } else {
          if (holdingCodes.has(fundCodeOf(r.code))) { skipped += 1; continue; }
          const { error } = await supabase.from('holdings').insert({
            symbol: r.code,
            name: r.name,
            market: MARKET_OF_ASSET[r.assetType],
            sector: r.assetType === 'otc_fund' ? '场外基金' : r.assetType === 'etf' ? '场内基金' : r.assetType === 'cash' ? '现金' : 'A股',
            currency: 'CNY',
            shares: qty,
            cost_price: cost,
            last_price: r.currentPrice !== null && Number.isFinite(r.currentPrice) ? r.currentPrice : cost,
            last_price_updated_at: new Date().toISOString(),
            is_delayed: r.assetType !== 'stock',
            notes: '截图识别导入',
          });
          if (error) { failed += 1; continue; }
          holdingCodes.add(fundCodeOf(r.code));
          inserted += 1;
        }
      }

      toast.success(`成功导入 ${inserted} 条，跳过 ${skipped} 条${failed ? `，失败 ${failed} 条` : ''}`);
      if (inserted > 0) {
        setShotOpen(false);
        resetShotState();
        await loadPortfolioData();
      }
    } catch (e: any) {
      toast.error(`导入失败：${e?.message || '未知错误'}`);
    } finally {
      setShotImporting(false);
    }
  };

  // 按指定日期（或此前最近交易日）解析单位净值；取不到就返回 null，绝不拿最新净值冒充历史成本
  const resolveNavOnDate = async (symbol: string, date: string): Promise<{ nav: number; navDate: string } | null> => {
    const r: any = await FundDataService.getNav(symbol, 400);
    const items: any[] = Array.isArray(r?.items) ? r.items : [];
    const valid = items.filter((x: any) => x && Number(x.nav) > 0 && x.date);
    if (valid.length) {
      const sorted = [...valid].sort((a, b) => String(a.date).localeCompare(String(b.date)));
      const target = date || todayISO();
      const hit = [...sorted].reverse().find((x) => String(x.date) <= target);
      if (hit) return { nav: Number(hit.nav), navDate: String(hit.date) };
      return null;
    }
    const q: any = await FundDataService.getQuote(symbol);
    const px = Number(q?.item?.nav ?? q?.item?.price);
    if (Number.isFinite(px) && px > 0) return { nav: px, navDate: String(q?.item?.navDate || '') };
    return null;
  };

  // 买入金额 ÷ 净值 = 持有份额（取不到净值时由用户手动填写，不做「待确认」挂起）
  const handleCalcSharesByAmount = async () => {
    if (!holdingForm.symbol) { toast.error('请先搜索并选择基金 / ETF'); return; }
    const amountNum = Number(holdingForm.amount);
    if (!Number.isFinite(amountNum) || amountNum <= 0) { toast.error('请输入大于 0 的买入金额'); return; }
    setHoldingCalcBusy(true);
    setHoldingCalcMsg('');
    const confirmDate = confirmDateOf(holdingForm.tradeDate || todayISO());
    try {
      const res: any = await FundDataService.getNav(holdingForm.symbol, 120);
      const items: any[] = res?.available && Array.isArray(res.items) ? res.items : [];
      const exact = items.find((it) => String(it.date) === confirmDate);
      const latest = items.length ? items[items.length - 1] : null;
      const navSrc = exact && Number(exact.nav) > 0
        ? exact
        : (latest && Number(latest.nav) > 0 ? latest : null);
      if (!navSrc) {
        setHoldingCalcMsg(`确认日 ${confirmDate} 净值暂未获取到 · 请稍后重试或手动填写确认净值`);
        toast.error('未获取到净值，请手动填写确认净值');
        return;
      }
      const nav = Number(navSrc.nav);
      setHoldingForm((f) => ({ ...f, costPrice: nav.toFixed(4), shares: (amountNum / nav).toFixed(2) }));
      setHoldingCalcMsg(`${navSrc === exact ? '确认日' : '最近净值'} ${navSrc.date} 净值 ${nav.toFixed(4)} · 份额 ${(amountNum / nav).toFixed(2)} 份`);
      toast.success('已按净值计算份额');
    } catch {
      setHoldingCalcMsg(`确认日 ${confirmDate} 净值获取失败 · 请稍后重试或手动填写确认净值`);
    } finally {
      setHoldingCalcBusy(false);
    }
  };

  const handleSaveHolding = async () => {
    if (!user) {
      toast.error('请先登录账号以持久化保存您的个人持仓');
      return;
    }

    const isCash = holdingForm.assetType === 'cash';
    if (!isCash && (!holdingForm.symbol || !holdingForm.name)) {
      toast.error('请先搜索并选择有效的标的');
      return;
    }
    if (isCash && !holdingForm.name.trim()) {
      toast.error('请输入现金账户名称');
      return;
    }

    let sharesNum = isCash ? 1 : parseFloat(holdingForm.shares);
    let costNum = parseFloat(holdingForm.costPrice);
    const amountNum = Number(holdingForm.amount) > 0 ? Number(holdingForm.amount) : 0;

    // 基金 / ETF 按金额录入：金额 ÷ 确认净值 = 份额；确认净值缺失时先按日期取真实净值
    if (!isCash && holdingForm.inputMode === 'amount' && amountNum > 0) {
      if (!Number.isFinite(costNum) || costNum <= 0) {
        const nav = await resolveNavOnDate(holdingForm.symbol, holdingForm.tradeDate || todayISO());
        if (!nav) {
          toast.error('未获取到确认净值，请点击「按日期算份额」或手动填写确认净值');
          return;
        }
        costNum = nav.nav;
      }
      sharesNum = Number((amountNum / costNum).toFixed(2));
    }

    if (isNaN(sharesNum) || sharesNum <= 0) {
      toast.error('数量 / 份额必须为大于 0 的正数');
      return;
    }
    if (isNaN(costNum) || costNum < 0) {
      toast.error('成本价 / 确认净值不能为负数');
      return;
    }

    const openedAt = holdingForm.tradeDate || todayISO();
    const pendingNotes = holdingForm.notes;

    try {
      // 匹配当前标的最新可用基准价格
      let lastPrice = costNum;
      let isDelayed = false;
      if (!isCash) {
        const matched = PRESET_STOCKS.find(s => s.symbol.toUpperCase() === holdingForm.symbol.toUpperCase());
        if (matched) { lastPrice = matched.price; isDelayed = matched.isDelayed; }
        if (holdingForm.assetType === 'etf' || holdingForm.assetType === 'otc_fund') {
          const q: any = await FundDataService.getQuote(holdingForm.symbol);
          if (q?.available && q?.item && typeof q.item.price === 'number' && Number.isFinite(q.item.price)) {
            lastPrice = q.item.price;
            isDelayed = true;
          }
        }
      }

      if (editingHoldingId) {
        const { error } = await supabase
          .from('holdings')
          .update({
            shares: sharesNum,
            cost_price: costNum,
            last_price: lastPrice,
            last_price_updated_at: new Date().toISOString(),
            is_delayed: isDelayed,
            notes: pendingNotes,
            opened_at: openedAt,
            updated_at: new Date().toISOString()
          })
          .eq('id', editingHoldingId);

        if (error) throw error;
        toast.success('持仓记录已更新');
      } else {
        const { error } = await supabase
          .from('holdings')
          .insert({
            symbol: holdingForm.symbol,
            name: holdingForm.name,
            market: isCash ? 'CASH' : holdingForm.market,
            sector: isCash ? '现金' : holdingForm.sector,
            currency: holdingForm.currency,
            shares: sharesNum,
            cost_price: costNum,
            last_price: lastPrice,
            last_price_updated_at: new Date().toISOString(),
            is_delayed: isDelayed,
            notes: pendingNotes,
            opened_at: openedAt
          });

        if (error) throw error;

        // 填了买入金额时，同步生成一条交易流水，便于在「我的自选 · 交易历史」中追溯与删除
        if (!isCash && amountNum > 0) {
          try {
            await supabase.from('transactions').insert({
              asset_code: holdingForm.symbol,
              asset_name: holdingForm.name,
              asset_type: holdingForm.assetType,
              operation: holdingForm.assetType === 'otc_fund' ? 'subscribe' : 'buy',
              trade_date: openedAt,
              price: costNum,
              quantity: sharesNum,
              amount: amountNum,
              fee: 0,
              note: '由录入持仓自动生成',
            });
          } catch {
            /* 流水写入失败不影响持仓本身的保存 */
          }
        }
        toast.success('成功添加新持仓记录');
      }

      setHoldingModalOpen(false);
      resetHoldingForm();
      loadPortfolioData();
    } catch (err: any) {
      toast.error(`保存失败: ${err.message}`);
    }
  };

  // 应用内确认：iframe 预览环境会静默阻断 window.confirm，导致删除按钮点了没反应
  const confirmAction = (message: string, run: () => Promise<void>) => {
    toast(message, {
      duration: 10000,
      action: {
        label: '确认删除',
        onClick: () => { void run(); },
      },
      cancel: { label: '取消', onClick: () => {} },
    });
  };

  const handleDeleteHolding = (id: string) => {
    const target = holdings.find((h) => h.id === id);
    confirmAction(`确定删除持仓「${target?.name || target?.symbol || '该记录'}」？此操作不可恢复，对应资产及其市值将从组合中永久移除。`, async () => {
      try {
        const { data, error } = await supabase.rpc('delete_own_holding', { p_id: id });
        if (error) throw error;
        if (!Number(data)) throw new Error('数据库未删除任何行（记录可能不属于当前账号）');
        toast.success('已删除该持仓');
        setHoldings((prev) => prev.filter((h) => h.id !== id));
        loadPortfolioData();
      } catch (err: any) {
        toast.error(`删除失败：${err.message}`);
      }
    });
  };

  const openEditHolding = (h: HoldingRecord) => {
    setEditingHoldingId(h.id);
    setHoldingForm({
      symbol: h.symbol,
      name: h.name,
      market: h.market,
      sector: h.sector,
      currency: h.currency,
      shares: h.shares.toString(),
      costPrice: h.cost_price.toString(),
      notes: h.notes || '',
      assetType: ASSET_OF_MARKET(h.market),
      tradeDate: h.opened_at || todayISO(),
      inputMode: 'amount',
      amount: '',
    });
    setHoldingCalcMsg('');
    setSearchQuery(`${h.name} (${h.symbol})`);
    setHoldingModalOpen(true);
  };

  const resetHoldingForm = () => {
    setEditingHoldingId(null);
    setHoldingCalcMsg('');
    setHoldingForm({
      symbol: '',
      name: '',
      market: 'US',
      sector: '信息技术',
      currency: 'USD',
      shares: '',
      costPrice: '',
      notes: '',
      assetType: 'stock',
      tradeDate: todayISO(),
      inputMode: 'shares',
      amount: '',
    });
    setSearchQuery('');
    setSearchResults([]);
    setFundSearchResults([]);
  };

  // 添加自选股
  const handleAddToWatchlist = async (stock: StockInfo) => {
    if (!user) {
      toast.error('请先登录账号以保存您的自选股列表');
      return;
    }

    try {
      const { error } = await supabase.from('watchlists').insert({
        symbol: stock.symbol,
        name: stock.name,
        market: stock.market,
        currency: stock.currency,
        notes: ''
      });

      if (error) {
        if (error.code === '23505') {
          toast.info('该标的已在您的自选列表中');
        } else {
          throw error;
        }
      } else {
        toast.success(`已将 ${stock.name} 加入自选股`);
        setWatchlistModalOpen(false);
        loadPortfolioData();
      }
    } catch (err: any) {
      toast.error(`添加失败: ${err.message}`);
    }
  };

  const handleDeleteWatchlist = (id: string) => {
    const target = watchlist.find((w) => w.id === id);
    confirmAction(`将「${target?.name || target?.symbol || '该标的'}」移出自选？`, async () => {
      try {
        const { data, error } = await supabase.rpc('delete_own_watchlist', { p_id: id });
        if (error) throw error;
        if (!Number(data)) throw new Error('数据库未删除任何行（记录可能不属于当前账号）');
        toast.success('已从自选股移除');
        setWatchlist((prev) => prev.filter((w) => w.id !== id));
      } catch (err: any) {
        toast.error(`移除失败：${err.message}`);
      }
    });
  };

  // 基金净值：为场外基金 / 场内 ETF 持仓补充真实净值与行情
  useEffect(() => {
    const codes = Array.from(new Set(
      holdings
        .filter((h) => h.market === 'CN_OTC' || h.market === 'CN_EXCH')
        .map((h) => fundCodeOf(h.symbol))
        .filter(Boolean),
    ));
    if (!codes.length) { setFundQuotes({}); return; }
    let alive = true;
    (async () => {
      const entries = await Promise.all(codes.map(async (code) => {
        const r: any = await FundDataService.getQuote(code);
        return [code, r?.available && r?.item ? r.item : null] as [string, any];
      }));
      if (alive) {
        const fqMap = Object.fromEntries(entries);
        setFundQuotes(fqMap);
        mergePortfolioCache(cacheKey, { fundQuotes: fqMap });
      }
    })();
    return () => { alive = false; };
  }, [holdings]);

  // 根据交易流水重算单只标的持仓（不触碰其他持仓）
  const recomputeHoldingForAsset = async (code: string, fallback?: { name?: string; assetType?: AssetType }) => {
    if (!user) return;
    // 必须按交易日期升序逐笔回放，否则补录历史日期的流水会被当成最新一笔，导致份额/成本错乱
    const { data } = await supabase.from('transactions').select('*').eq('asset_code', code).order('trade_date', { ascending: true });
    const rows = ((data || []) as TransactionRecord[]).slice().sort(
      (a, b) => String(a.trade_date).localeCompare(String(b.trade_date))
    );
    let shares = 0;
    let cost = 0;
    let name = fallback?.name || '';
    let assetType = fallback?.assetType;
    rows.forEach((t) => {
      const qty = Number(t.quantity) || 0;
      const amt = Number(t.amount) || 0;
      if (!name) name = t.asset_name;
      if (!assetType) assetType = t.asset_type;
      if (IN_OPS.includes(t.operation)) {
        shares += qty;
        cost += amt;
      } else if (OUT_OPS.includes(t.operation)) {
        const avg = shares > 0 ? cost / shares : 0;
        shares = Math.max(0, shares - qty);
        cost = Math.max(0, cost - avg * qty);
      }
    });
    const { data: existing } = await supabase.from('holdings').select('*').eq('symbol', code).limit(1);
    const row = existing && existing[0];
    if (shares <= 0.000001) {
      if (row) await supabase.rpc('delete_own_holding', { p_id: row.id });
      return;
    }
    const costPrice = cost / shares;
    if (row) {
      await supabase.from('holdings')
        .update({ shares, cost_price: costPrice, last_price: row.last_price || costPrice, updated_at: new Date().toISOString() })
        .eq('id', row.id);
    } else {
      const at = assetType || 'stock';
      await supabase.from('holdings').insert({
        symbol: code,
        name: name || code,
        market: MARKET_OF_ASSET[at],
        sector: at === 'cash' ? '现金' : at === 'stock' ? '见上市公司定期报告' : '公募基金',
        currency: 'CNY',
        shares,
        cost_price: costPrice,
        last_price: costPrice,
        last_price_updated_at: new Date().toISOString(),
        is_delayed: true,
        notes: '由交易流水自动同步',
      });
    }
  };

  // 从持仓行/历史弹窗直接进入「记一笔」，预填当前标的与成本
  const openTxForHolding = (h: { symbol: string; name: string; assetType: AssetType; costPrice?: number }) => {
    resetTxForm();
    setTxAssetLocked(true);
    setTxForm({
      asset_code: h.symbol,
      asset_name: h.name,
      asset_type: h.assetType,
      operation: 'buy',
      trade_date: todayISO(),
      price: h.costPrice ? String(h.costPrice) : '',
      quantity: '', amount: '', fee: '',
      note: '由持仓「记一笔」生成',
    });
    setTxModalOpen(true);
  };

  // 名称点击：场外基金 → 基金档案弹窗；股票/场内 ETF → 个股详情弹窗
  const openHoldingDetail = (h: any) => {
    const digits = String(h.symbol || '').replace(/\D/g, '').slice(0, 6);
    if (h.assetType === 'otc_fund') {
      if (digits.length !== 6) {
        toast.error('该持仓缺少有效基金代码');
        return;
      }
      setFundDetailCode(digits);
      return;
    }
    if (digits.length !== 6) {
      toast.error('该持仓代码不适用于个股详情');
      return;
    }
    setStockDetail({ code: digits, name: String(h.name || '') });
  };

  const openHoldingHistory = (h: { symbol: string; name: string; market: string; cost_price: number | string }) => {
    setHistoryAsset({
      symbol: h.symbol,
      name: h.name,
      assetType: ASSET_OF_MARKET(h.market as MarketCode),
      costPrice: Number(h.cost_price) || 0,
    });
  };

  // ===== 交易流水 =====
  const resetTxForm = () => {
    setTxAssetLocked(false);
    setEditingTxId(null);
    setTxForm({
      asset_code: '', asset_name: '', asset_type: 'stock', operation: 'buy',
      trade_date: todayISO(), price: '', quantity: '', amount: '', fee: '', note: '',
    });
  };

  const openEditTx = (t: TransactionRecord) => {
    setEditingTxId(t.id);
    setTxForm({
      asset_code: t.asset_code,
      asset_name: t.asset_name,
      asset_type: t.asset_type || 'stock',
      operation: t.operation,
      trade_date: t.trade_date,
      price: t.price != null ? String(t.price) : '',
      quantity: t.quantity != null ? String(t.quantity) : '',
      amount: String(t.amount ?? ''),
      fee: String(t.fee ?? ''),
      note: t.note || '',
    });
    setTxModalOpen(true);
  };

  // 清仓弹窗：选中搜索结果，带出持仓成本与份额
  const applyCpHit = (hit: { code: string; name: string; type: 'stock' | 'etf' | 'fund' }) => {
    const h = holdings.find((x) => String(x.symbol || '').toUpperCase() === hit.code.toUpperCase());
    setCpForm((f) => ({
      ...f,
      code: hit.code,
      name: hit.name,
      asset_type: hit.type,
      avg_cost: h && Number(h.cost_price) > 0 ? String(h.cost_price) : f.avg_cost,
      shares: h && Number(h.shares) > 0 ? String(h.shares) : f.shares,
    }));
    setCpSuggestOpen(false);
    setCpSuggestIdx(-1);
  };

  const handleCpHitKey = (e: React.KeyboardEvent) => {
    if (!cpSuggestOpen || cpSuggest.length === 0) {
      if (e.key === 'Escape') setCpSuggestOpen(false);
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setCpSuggestIdx((i) => Math.min(i + 1, cpSuggest.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setCpSuggestIdx((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter') {
      if (cpSuggestIdx >= 0) {
        e.preventDefault();
        applyCpHit(cpSuggest[cpSuggestIdx]);
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      setCpSuggestOpen(false);
      setCpSuggestIdx(-1);
    }
  };

  // 流水录入：按交易日期取真实净值/价格，自动算份额（与「添加持仓」同一口径）
  // 按卖出日期查确认净值，反算份额并回填卖出价（对齐「记一笔」弹窗的同名按钮）
  const handleCalcCpSharesByDate = async () => {
    const code = cpForm.code.trim();
    const date = cpForm.close_date;
    const amount = Number(cpForm.close_amount);
    if (!code) { toast.error('请先搜索并选择标的代码'); return; }
    if (!date) { toast.error('请选择卖出日期'); return; }
    if (!(amount > 0)) { toast.error('请输入大于 0 的卖出金额'); return; }
    setCpCalcBusy(true);
    setCpCalcMsg('');
    try {
      let px: number | null = null;
      let pxDate = '';
      let mode: 'exact' | 'latest' | 'quote' = 'quote';
      if (cpForm.asset_type === 'fund') {
        const r: any = await FundDataService.getNav(code, 120);
        const items: any[] = Array.isArray(r?.items) ? r.items : [];
        const valid = items.filter((it: any) => it && Number(it.nav) > 0 && it.date);
        const exact = valid.find((it: any) => String(it.date) === date);
        if (exact) {
          px = Number(exact.nav); pxDate = String(exact.date); mode = 'exact';
        } else if (valid.length) {
          const sorted = [...valid].sort((a: any, b: any) => String(a.date).localeCompare(String(b.date)));
          const hit = sorted[sorted.length - 1];
          px = Number(hit.nav); pxDate = String(hit.date); mode = 'latest';
        }
      }
      if (px === null) {
        // 股票 / 场内 ETF：用当日行情价
        const digits = code.replace(/\D/g, '').slice(0, 6);
        if (digits.length === 6 && cpForm.asset_type !== 'fund') {
          const rows = await FinancialDataService.batchQuotes([digits]);
          const q = rows.find((x) => x.code === digits) || rows[0];
          if (q && typeof q.price === 'number' && q.price > 0) { px = q.price; mode = 'quote'; }
        }
        if (px === null) {
          const q: any = await FundDataService.getQuote(code);
          const v = Number(q?.item?.nav ?? q?.item?.price);
          if (Number.isFinite(v) && v > 0) { px = v; pxDate = String(q?.item?.navDate || ''); mode = 'quote'; }
        }
      }
      if (px === null || !(px > 0)) {
        setCpCalcMsg('净值获取失败，请手动填写份额或卖出价');
        toast.error('净值获取失败，请手动填写');
        return;
      }
      const navVal = px;
      const sharesVal = Number((amount / navVal).toFixed(2));
      cpTouchedRef.current.shares = true;
      cpTouchedRef.current.close_price = true;
      setCpForm((f) => ({ ...f, shares: sharesVal.toFixed(2), close_price: navVal.toFixed(4) }));
      if (mode === 'exact') {
        setCpCalcMsg(`已按 ${pxDate || date} 的确认净值 ${navVal.toFixed(4)} 自动算出 ${sharesVal.toFixed(2)} 份/股`);
        toast.success('已按确认净值计算份额');
      } else if (mode === 'latest') {
        setCpCalcMsg(`确认日 ${date} 净值未公布 · 当前按最近一期 ${navVal.toFixed(4)} 预估，公布后重算`);
        toast('已按最近一期净值预估');
      } else {
        setCpCalcMsg(`按当日行情价 ${navVal.toFixed(4)} 折算份额`);
        toast.success('已按当日行情价折算份额');
      }
    } catch {
      setCpCalcMsg('净值获取失败，请手动填写份额或卖出价');
      toast.error('净值获取失败，请手动填写');
    } finally {
      setCpCalcBusy(false);
    }
  };

  // 从持仓行直接发起清仓：带出该持仓的成本价与份额
  const openCpForHolding = (h: any) => {
    const at = String(h.assetType || '');
    const sharesNum = Number(h.shares);
    const costNum = Number(h.cost_price);
    cpTouchedRef.current = { avg_cost: true, shares: true };
    setCpCalcMsg('');
    setCpForm({
      code: fundCodeOf(String(h.symbol || '')),
      name: String(h.name || ''),
      asset_type: at === 'otc_fund' ? 'fund' : at === 'etf' ? 'etf' : 'stock',
      close_date: todayISO(),
      close_price: '',
      shares: Number.isFinite(sharesNum) && sharesNum > 0 ? String(sharesNum) : '',
      avg_cost: Number.isFinite(costNum) && costNum >= 0 ? String(costNum) : '',
      close_amount: '',
      total_cost: '',
      note: '',
    });
    setCpModalOpen(true);
  };

  const handleSaveClosed = async () => {
    const avgCostIn = Number(cpForm.avg_cost);
    const shares = Number(cpForm.shares);
    const typedPrice = Number(cpForm.close_price);
    const amountIn = Number(cpForm.close_amount);
    const totalCostIn = Number(cpForm.total_cost);
    // 卖出金额 / 买入总金额：填了就用，否则按 价格×份额、成本×份额 折算
    const sellAmount = amountIn > 0 ? amountIn : (typedPrice > 0 && shares > 0 ? typedPrice * shares : 0);
    const buyAmount = totalCostIn > 0 ? totalCostIn : (avgCostIn > 0 && shares > 0 ? avgCostIn * shares : 0);
    if (!cpForm.code.trim() || !cpForm.name.trim()) { toast.error('请填写标的名称与代码'); return; }
    if (!cpForm.close_date) { toast.error('请选择卖出日期'); return; }
    if (!(sellAmount > 0) || !(buyAmount > 0)) {
      toast.error('请补填买入总金额或平均成本（用于计算清仓盈亏）');
      return;
    }
    const closePrice = typedPrice > 0 ? typedPrice : (shares > 0 ? sellAmount / shares : 0);
    const avgCostVal = avgCostIn > 0 ? avgCostIn : (shares > 0 ? buyAmount / shares : 0);
    setCpBusy(true);
    try {
      const realizedPnl = sellAmount - buyAmount;
      const realizedReturn = buyAmount > 0 ? (realizedPnl / buyAmount) * 100 : null;
      const baseNote = cpForm.note.trim();
      const noteText = totalCostIn > 0
        ? [`买入总金额 ¥${totalCostIn.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, baseNote].filter(Boolean).join(' · ')
        : baseNote;
      const { error } = await supabase.from('closed_positions').insert({
        asset_code: cpForm.code.trim(),
        asset_name: cpForm.name.trim(),
        asset_type: cpForm.asset_type,
        close_date: cpForm.close_date,
        sell_price: closePrice,
        sell_quantity: shares,
        avg_cost: avgCostVal,
        realized_pnl: realizedPnl,
        realized_return_pct: realizedReturn,
        note: noteText || null,
      });
      if (error) throw error;
      // 清仓后持仓清零（保留持仓行与历史流水）
      await supabase.from('holdings')
        .update({ shares: 0, updated_at: new Date().toISOString() })
        .eq('symbol', cpForm.code.trim());
      const { data: hData } = await supabase.from('holdings').select('*').order('created_at', { ascending: false });
      if (hData) setHoldings(hData as HoldingRecord[]);
      toast.success('清仓记录已保存');
      setCpModalOpen(false);
      cpTouchedRef.current = {};
      setCpForm({ code: '', name: '', asset_type: 'stock', close_date: new Date().toISOString().slice(0, 10), close_price: '', shares: '', avg_cost: '', close_amount: '', total_cost: '', note: '' });
      await loadClosedPositions();
    } catch (e: any) {
      toast.error(e?.message || '保存失败，请稍后重试');
    } finally {
      setCpBusy(false);
    }
  };

  const handleDeleteClosed = async () => {
    if (!cpDeleteId) return;
    try {
      const { error } = await supabase.from('closed_positions').delete().eq('id', cpDeleteId);
      if (error) throw error;
      setClosedPositions((prev) => prev.filter((r) => r.id !== cpDeleteId));
      toast.success('清仓记录已删除');
    } catch (e: any) {
      toast.error(e?.message || '删除失败，请稍后重试');
    } finally {
      setCpDeleteId(null);
    }
  };

  const [txCalcBusy, setTxCalcBusy] = useState(false);
  const [txCalcMsg, setTxCalcMsg] = useState('');
  const handleCalcTxSharesByAmount = async () => {
    const amt = Number(txForm.amount);
    if (!txForm.asset_code || !Number.isFinite(amt) || amt <= 0) {
      toast.error('请先选择标的并填写大于 0 的金额');
      return;
    }
    setTxCalcBusy(true);
    setTxCalcMsg('');
    try {
      let price = Number(txForm.price) || 0;
      let priceDate = txForm.trade_date;
      if (!(price > 0)) {
        const nav = await resolveNavOnDate(txForm.asset_code, txForm.trade_date);
        if (!nav) { toast.error('未获取到该日期的净值/价格，请手动填写成交价'); return; }
        price = nav.nav;
        priceDate = nav.navDate;
      }
      const qty = Number((amt / price).toFixed(2));
      setTxForm(prev => ({ ...prev, price: String(price), quantity: String(qty) }));
      setTxCalcMsg(`已按 ${priceDate} 的${txForm.asset_type === 'otc_fund' ? '确认净值' : '价格'} ${price} 自动算出 ${qty} 份/股`);
    } finally {
      setTxCalcBusy(false);
    }
  };

  const handleSaveTransaction = async () => {
    if (!user) { toast.error('请先登录账号'); return; }
    const amountNum = Number(txForm.amount);
    if (!txForm.asset_code || !txForm.asset_name) { toast.error('请选择标的（代码与名称）'); return; }
    if (!Number.isFinite(amountNum) || amountNum < 0) { toast.error('金额必须为非负数字'); return; }
    let qtyNum = txForm.quantity === '' ? null : Number(txForm.quantity);
    let priceNum = txForm.price === '' ? null : Number(txForm.price);
    if ((qtyNum === null || !Number.isFinite(qtyNum) || qtyNum <= 0) && amountNum > 0) {
      if (!(priceNum && priceNum > 0)) {
        const nav = await resolveNavOnDate(txForm.asset_code, txForm.trade_date || todayISO());
        if (!nav) { toast.error('未获取到该日期的净值/价格，请手动填写成交价或数量'); return; }
        priceNum = nav.nav;
      }
      qtyNum = Number((amountNum / priceNum).toFixed(2));
    }
    const payload = {
      asset_code: txForm.asset_code,
      asset_name: txForm.asset_name,
      asset_type: txForm.asset_type,
      operation: txForm.operation,
      trade_date: txForm.trade_date || todayISO(),
      price: priceNum,
      quantity: qtyNum,
      amount: amountNum,
      fee: txForm.fee === '' ? 0 : Number(txForm.fee),
      note: txForm.note || '',
      updated_at: new Date().toISOString(),
    };
    try {
      if (editingTxId) {
        const { error } = await supabase.from('transactions').update(payload).eq('id', editingTxId);
        if (error) throw error;
        toast.success('流水已更新，持仓已同步重算');
      } else {
        const { error } = await supabase.from('transactions').insert(payload);
        if (error) throw error;
        toast.success('流水已记录，持仓已同步重算');
      }
      await recomputeHoldingForAsset(payload.asset_code, { name: payload.asset_name, assetType: payload.asset_type });
      setTxModalOpen(false);
      resetTxForm();
      loadPortfolioData();
    } catch (err: any) {
      toast.error(`保存失败: ${err.message}`);
    }
  };

  const handleDeleteTransaction = (t: TransactionRecord) => {
    confirmAction(`确定删除 ${t.trade_date} 的「${t.asset_name} ${OP_LABEL[t.operation] || t.operation}」交易？此操作不可恢复，系统将同步回滚并重新计算持仓数量与成本。`, async () => {
      try {
        const { data, error } = await supabase.rpc('delete_own_transaction', { p_id: t.id });
        if (error) throw error;
        if (!Number(data)) throw new Error('数据库未删除任何行（记录可能不属于当前账号）');
        await recomputeHoldingForAsset(t.asset_code);
        toast.success('流水已删除，持仓已同步重算');
        loadPortfolioData();
      } catch (err: any) {
        toast.error(`删除失败：${err.message}`);
      }
    });
  };

  // ===== 定投计划 =====
  const resetSipForm = () => {
    setEditingSipId(null);
    setSipForm({ fund_code: '', fund_name: '', amount: '', frequency: 'monthly', execute_day: '1', start_date: todayISO(), note: '' });
  };

  const openEditSip = (p0: SipPlanRecord) => {
    setEditingSipId(p0.id);
    setSipForm({
      fund_code: p0.fund_code,
      fund_name: p0.fund_name,
      amount: String(p0.amount ?? ''),
      frequency: p0.frequency || 'monthly',
      execute_day: p0.execute_day != null ? String(p0.execute_day) : '1',
      start_date: p0.start_date || todayISO(),
      note: p0.note || '',
    });
    setSipModalOpen(true);
  };

  const handleSaveSip = async () => {
    if (!user) { toast.error('请先登录账号'); return; }
    if (!sipForm.fund_code || !sipForm.fund_name) { toast.error('请选择基金'); return; }
    const amountNum = Number(sipForm.amount);
    if (!Number.isFinite(amountNum) || amountNum <= 0) { toast.error('每期金额必须大于 0'); return; }
    const payload = {
      fund_code: sipForm.fund_code,
      fund_name: sipForm.fund_name,
      amount: amountNum,
      frequency: sipForm.frequency,
      execute_day: sipForm.execute_day === '' ? null : Number(sipForm.execute_day),
      start_date: sipForm.start_date || todayISO(),
      note: sipForm.note || '',
      updated_at: new Date().toISOString(),
    };
    try {
      if (editingSipId) {
        const { error } = await supabase.from('sip_plans').update(payload).eq('id', editingSipId);
        if (error) throw error;
        toast.success('定投计划已更新');
      } else {
        const { error } = await supabase.from('sip_plans').insert({ ...payload, status: 'active' });
        if (error) throw error;
        toast.success('定投计划已创建（未执行不计入持仓）');
      }
      setSipModalOpen(false);
      resetSipForm();
      loadPortfolioData();
    } catch (err: any) {
      toast.error(`保存失败: ${err.message}`);
    }
  };

  const handleToggleSip = async (p0: SipPlanRecord) => {
    const next = p0.status === 'active' ? 'paused' : 'active';
    try {
      const { error } = await supabase.from('sip_plans').update({ status: next, updated_at: new Date().toISOString() }).eq('id', p0.id);
      if (error) throw error;
      toast.success(next === 'active' ? '计划已恢复' : '计划已暂停');
      loadPortfolioData();
    } catch (err: any) {
      toast.error(`操作失败: ${err.message}`);
    }
  };

  const handleDeleteSip = (id: string) => {
    confirmAction('删除该定投计划？（已执行生成的交易记录不会被删除）', async () => {
      try {
        const { error } = await supabase.from('sip_plans').delete().eq('id', id);
        if (error) throw error;
        toast.success('定投计划已删除');
        loadPortfolioData();
      } catch (err: any) {
        toast.error(`删除失败：${err.message}`);
      }
    });
  };

  const handleExecuteSip = async (p0: SipPlanRecord) => {
    if (!user) { toast.error('请先登录账号'); return; }
    const q: any = await FundDataService.getQuote(p0.fund_code);
    const nav = q?.available && q?.item && typeof q.item.price === 'number' && Number.isFinite(q.item.price) ? q.item.price : null;
    if (nav === null) { toast.error('该基金净值暂不可用，无法记录本次定投执行'); return; }
    const shares = nav > 0 ? Number(p0.amount) / nav : 0;
    const today = todayISO();
    try {
      const { error } = await supabase.from('transactions').insert({
        asset_code: p0.fund_code,
        asset_name: p0.fund_name,
        asset_type: 'otc_fund',
        operation: 'sip',
        trade_date: today,
        price: nav,
        quantity: shares,
        amount: Number(p0.amount),
        fee: 0,
        note: `定投计划执行（${p0.frequency}）`,
        related_id: p0.id,
      });
      if (error) throw error;
      await supabase.from('sip_plans')
        .update({ last_executed: today, total_invested: Number(p0.total_invested || 0) + Number(p0.amount), updated_at: new Date().toISOString() })
        .eq('id', p0.id);
      await recomputeHoldingForAsset(p0.fund_code, { name: p0.fund_name, assetType: 'otc_fund' });
      toast.success(`已按净值 ${nav.toFixed(4)} 记录本次定投执行`);
      loadPortfolioData();
    } catch (err: any) {
      toast.error(`执行记录失败: ${err.message}`);
    }
  };

  // ===== 数据状态刷新：实时行情 + 净值序列 + 盘中估算 =====
  const refreshLiveData = async () => {
    if (liveBusyRef.current) return;
    liveBusyRef.current = true;
    setLiveBusy(true);
    try {
      const otcHoldings = holdings.filter((h) => h.market === 'CN_OTC');
      const tradedHoldings = holdings.filter((h) => h.market === 'CN_A' || h.market === 'CN_EXCH');

      // 1) 基金净值序列（400 天）：每次刷新重拉，净值日后移即自动推进到确认态
      const navEntries = await Promise.all(otcHoldings.map(async (h) => {
        const code = fundCodeOf(h.symbol);
        if (code.length !== 6) return [code, []] as const;
        const r: any = await FundDataService.getNav(code, 400);
        const items = (Array.isArray(r?.items) ? r.items : [])
          .filter((x: any) => typeof x?.date === 'string' && Number(x?.nav) > 0)
          .map((x: any) => ({ date: String(x.date), nav: Number(x.nav) }))
          .sort((a: any, b: any) => b.date.localeCompare(a.date));
        return [code, items] as const;
      }));
      const navMap: Record<string, Array<{ date: string; nav: number }>> = {};
      navEntries.forEach(([code, items]) => { if (code) navMap[code] = items; });
      setNavSeries(navMap);

      // 2) 股票 / 场内 ETF 实时行情（腾讯批量，一次请求）
      const tradeCodes = tradedHoldings
        .map((h) => String(h.symbol || '').replace(/\D/g, '').slice(0, 6))
        .filter((x) => x.length === 6);
      const quoteRows = tradeCodes.length ? await FinancialDataService.batchQuotes(tradeCodes) : [];
      const quoteMap: Record<string, { price: number; changePercent: number; changeAmount: number }> = {};
      quoteRows.forEach((q) => {
        if (typeof q.price !== 'number' || !(q.price > 0)) return;
        const pct = typeof q.changePercent === 'number' && Number.isFinite(q.changePercent) ? q.changePercent : 0;
        const prevClose = pct > -100 ? q.price / (1 + pct / 100) : q.price;
        quoteMap[q.code] = { price: q.price, changePercent: pct, changeAmount: q.price - prevClose };
      });
      setStockQuotes(quoteMap);

      // 3) A 股基金盘中估算（仅估算态、非 QDII）：Σ(涨跌幅×占净值比) / Σ占比
      const today = bjDate();
      const expectedDate = today === lastTradingDate() ? today : lastTradingDate();
      const pending = otcHoldings.filter((h) => {
        const code = fundCodeOf(h.symbol);
        const latest = navMap[code]?.[0];
        const confirmed = !!latest && latest.date >= expectedDate;
        return !confirmed && !isQdiiFund(String(h.name || ''), String(h.sector || '')) && code.length === 6;
      });
      const estMap: Record<string, { estNav: number; estChangePct: number; baseNav: number; navDate: string | null; coverage: number; asOf: string; estTradeDate?: string | null }> = {};
      await Promise.all(pending.map(async (h) => {
        const code = fundCodeOf(h.symbol);
        try {
          const profile: any = await FundDataService.getFundProfile(code);
          // 后端 fund-profile 返回 { available, data: { stocks } }，兼容旧结构回退顶层 stocks
          const profileStocks = Array.isArray(profile?.data?.stocks)
            ? profile.data.stocks
            : (Array.isArray(profile?.stocks) ? profile.stocks : []);
          const stocks = profileStocks
            .map((s: any) => ({ code: String(s?.code || '').replace(/\D/g, '').slice(0, 6), weight: Number(s?.weight) }))
            .filter((s: any) => s.code.length === 6 && Number.isFinite(s.weight) && s.weight > 0);
          if (!stocks.length) return;
          const rows = await FinancialDataService.batchQuotes(stocks.map((s: any) => s.code));
          const pctMap: Record<string, number> = {};
          rows.forEach((q) => { if (typeof q.changePercent === 'number' && Number.isFinite(q.changePercent)) pctMap[q.code] = q.changePercent; });
          let sumWeight = 0;
          let sumPct = 0;
          stocks.forEach((s: any) => {
            const pct = pctMap[s.code];
            if (typeof pct === 'number') { sumWeight += s.weight; sumPct += pct * s.weight; }
          });
          const base = navMap[code]?.[0];
          if (!(sumWeight > 0) || !base) return;
          const estChangePct = sumPct / sumWeight;
          estMap[code] = {
            estNav: base.nav * (1 + estChangePct / 100),
            estChangePct,
            baseNav: base.nav,
            navDate: base.date,
            coverage: sumWeight,
            asOf: new Date().toISOString(),
          };
        } catch {
          // 估算不可用则保持确认净值，不做任何编造
        }
      }));
      // 3.5) QDII 隔夜估值（养基宝口径）：取纳斯达克100 最近已收盘交易日涨跌幅，仅代码/名称含「纳斯达克」的 QDII
      const qdiiNasdaqPending = otcHoldings.filter((h) => {
        const code = fundCodeOf(h.symbol);
        const latest = navMap[code]?.[0];
        const confirmed = !!latest && latest.date >= expectedDate;
        const isNasdaq = /纳斯达克|nasdaq/i.test(`${String(h.name || '')} ${String(h.symbol || '')}`);
        return !confirmed && isNasdaq && isQdiiFund(String(h.name || ''), String(h.sector || '')) && code.length === 6;
      });
      if (qdiiNasdaqPending.length) {
        const idxClose = await FinancialDataService.getUSIndexCloseChange();
        if (idxClose && Number.isFinite(idxClose.changePct)) {
          const idxPct = idxClose.changePct;
          qdiiNasdaqPending.forEach((h) => {
            const code = fundCodeOf(h.symbol);
            const base = navMap[code]?.[0];
            if (!base) return;
            estMap[code] = {
              estNav: base.nav * (1 + idxPct / 100),
              estChangePct: idxPct,
              baseNav: base.nav,
              navDate: base.date,
              coverage: 0,
              asOf: new Date().toISOString(),
              estTradeDate: idxClose.tradeDate,
            };
          });
        }
      }
      setFundEstimates(estMap);
      const refreshedAt = new Date().toISOString();
      setLiveRefreshedAt(refreshedAt);
      lastLiveFetchRef.current = Date.now();
      mergePortfolioCache(cacheKey, {
        stockQuotes: quoteMap,
        navHistory: navMap,
        estimates: estMap,
        lastRefresh: refreshedAt,
        lastFetchMs: Date.now(),
      });
    } finally {
      liveBusyRef.current = false;
      setLiveBusy(false);
    }
  };

  // 刷新机制：交易时段 60s；净值披露高峰 10min；后台切回立即刷新；卸载清理
  const liveKey = holdings.map((h) => `${h.symbol}:${h.shares}:${h.cost_price}`).join('|');
  useEffect(() => {
    if (holdings.length === 0) return;
    // 命中缓存时跳过首次行情刷新（后台静默刷新已由「后台更新中」指示）；定时器与可见性监听保留
    if (!cacheHitRef.current) void refreshLiveData();
    const timer = window.setInterval(() => {
      if (inTradingSession()) {
        if (Date.now() - lastLiveFetchRef.current >= 55000) void refreshLiveData();
      } else if (inNavDisclosureWindow()) {
        if (Date.now() - lastLiveFetchRef.current >= 600000) void refreshLiveData();
      }
    }, 15000);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refreshLiveData();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveKey]);

  // 个股详情弹窗数据
  useEffect(() => {
    if (!stockDetail) { setStockDetailData(null); return; }
    let alive = true;
    setStockDetailLoading(true);
    setStockDetailData(null);
    FinancialDataService.getStockDetail(stockDetail.code, 60)
      .then((d: any) => { if (alive) setStockDetailData(d); })
      .catch(() => { if (alive) setStockDetailData({ available: false }); })
      .finally(() => { if (alive) setStockDetailLoading(false); });
    return () => { alive = false; };
  }, [stockDetail]);

  // 单只标的的数据状态与当前态价格
  const liveQuoteOfRaw = (h: HoldingRecord): LiveQuote => {
    const code = fundCodeOf(h.symbol);
    const digits = String(h.symbol || '').replace(/\D/g, '').slice(0, 6);
    const isOtc = h.market === 'CN_OTC';
    const series = navSeries[code] || [];
    const latest = series[0] || null;
    const prev = series[1] || null;
    const qdii = isQdiiFund(String(h.name || ''), String(h.sector || ''));

    if (!isOtc) {
      const q = stockQuotes[digits];
      if (q) {
        return {
          state: 'confirmed', price: q.price, officialNav: null, navDate: null,
          estNav: null, estChangePct: null, navChangePct: q.changePercent,
          dayChangePerShare: q.changeAmount, note: '', isQdii: false,
        };
      }
      const fq = fundQuotes[code];
      const fqPrice = fq && typeof fq.price === 'number' && Number.isFinite(fq.price) && fq.price > 0 ? fq.price : null;
      const fallback = Number(h.last_price);
      const cost = Number(h.cost_price);
      const price = fqPrice ?? (Number.isFinite(fallback) && fallback > 0 ? fallback : (Number.isFinite(cost) && cost > 0 ? cost : null));
      return {
        state: 'confirmed', price, officialNav: fqPrice, navDate: fq?.navDate ?? null,
        estNav: null, estChangePct: null, navChangePct: null,
        dayChangePerShare: null, note: '行情延迟／盘后', isQdii: false,
      };
    }

    // QDII 纳指类场外基金：一律使用已披露的官方净值，不做盘中/隔夜估算
    const isNasdaqQdii = qdii && /纳斯达克|nasdaq/i.test(`${String(h.name || '')} ${String(h.symbol || '')}`);
    if (isNasdaqQdii) {
      if (latest) {
        const navDiff = prev && latest.date !== prev.date ? latest.nav - prev.nav : null;
        return {
          state: 'confirmed', price: latest.nav, officialNav: latest.nav, navDate: latest.date,
          estNav: null, estChangePct: null,
          navChangePct: prev && prev.nav > 0 ? ((latest.nav - prev.nav) / prev.nav) * 100 : null,
          dayChangePerShare: navDiff, note: '官方净值', isQdii: true,
        };
      }
      return {
        state: 'confirmed', price: Number(h.last_price) || null, officialNav: null, navDate: null,
        estNav: null, estChangePct: null, navChangePct: null,
        dayChangePerShare: null, note: '待披露净值', isQdii: true,
      };
    }

    const today = bjDate();
    const expectedDate = today === lastTradingDate() ? today : lastTradingDate();
    // 最近已披露交易日：工作日且上海时间 >= 09:30 取今天（盘中不退回昨天，A 股基金可走盘中估算），否则向前找最近工作日（跳过周末）
    const lastDisclosed = (() => {
      const [yy, mm, dd] = bjDate().split('-').map(Number);
      const { minutes, weekend } = bjClock();
      let t = Date.UTC(yy, mm - 1, dd);
      if (weekend || minutes < 570) t -= 86400000;
      for (let i = 0; i < 10; i += 1) {
        const wd = new Date(t).getUTCDay();
        if (wd !== 0 && wd !== 6) break;
        t -= 86400000;
      }
      return new Date(t).toISOString().slice(0, 10);
    })();
    // 跨零点后的盘前，最新净值往往已于前一交易日披露，按「最近已披露交易日」判断
    const confirmed = !!latest && latest.date >= lastDisclosed;
    const preMarket = bjClock().minutes < 570;
    if (confirmed && latest) {
      const diff = prev && latest.date !== prev.date ? latest.nav - prev.nav : null;
      return {
        state: 'confirmed', price: latest.nav, officialNav: latest.nav, navDate: latest.date,
        estNav: null, estChangePct: null,
        navChangePct: prev && prev.nav > 0 ? ((latest.nav - prev.nav) / prev.nav) * 100 : null,
        dayChangePerShare: diff, note: qdii ? 'QDII · 官方净值' : '', isQdii: qdii,
      };
    }

    if (preMarket) {
      // 盘前：QDII 纳斯达克基金的隔夜估值不被盘前 confirmed 吃掉（参考交易日早于最新净值日则不重复计算）
      const estPre = fundEstimates[code];
      const isNasdaqFund = /纳斯达克|nasdaq/i.test(`${String(h.name || '')} ${String(h.symbol || '')}`);
      const shouldUseOvernight = qdii && isNasdaqFund && !!estPre
        && !(estPre.estTradeDate && latest?.date && estPre.estTradeDate < latest.date);
      if (shouldUseOvernight && estPre) {
        return {
          state: 'estimated', price: estPre.estNav, officialNav: latest?.nav ?? null, navDate: latest?.date ?? null,
          estNav: estPre.estNav, estChangePct: estPre.estChangePct, navChangePct: estPre.estChangePct,
          dayChangePerShare: latest ? (latest.nav * estPre.estChangePct) / 100 : null,
          note: '隔夜纳指', isQdii: qdii, estTradeDate: estPre.estTradeDate ?? null,
        };
      }
      return {
        state: 'confirmed', price: latest?.nav ?? (Number(h.last_price) || null), officialNav: latest?.nav ?? null,
        navDate: latest?.date ?? null, estNav: null, estChangePct: null, navChangePct: null,
        dayChangePerShare: null, note: '', isQdii: qdii,
      };
    }

    const est = fundEstimates[code];
    if (est) {
      return {
        state: 'estimated', price: est.estNav, officialNav: latest?.nav ?? null, navDate: latest?.date ?? null,
        estNav: est.estNav, estChangePct: est.estChangePct, navChangePct: est.estChangePct,
        dayChangePerShare: latest ? (latest.nav * est.estChangePct) / 100 : null,
        note: qdii ? '隔夜纳指' : '', isQdii: qdii, estTradeDate: est.estTradeDate ?? null,
      };
    }

    return {
      state: 'estimated', price: latest?.nav ?? (Number(h.last_price) || null), officialNav: latest?.nav ?? null,
      navDate: latest?.date ?? null, estNav: latest?.nav ?? (Number(h.last_price) || null), estChangePct: null, navChangePct: null,
      dayChangePerShare: null, note: qdii ? '待披露净值' : '待确认净值', isQdii: qdii,
    };
  };

  // 净值是否已更新到「上一美股交易日」：仅 QDII 场外基金适用
  const liveQuoteOf = (h: HoldingRecord): LiveQuote => {
    const q = liveQuoteOfRaw(h);
    const isOtc = h.market === 'CN_OTC';
    const isNasdaqQdii = /纳斯达克|nasdaq/i.test(`${String(h.name || '')} ${String(h.symbol || '')}`);
    const qdiiOtc = isOtc && (q.isQdii || (isNasdaqQdii && isQdiiFund(String(h.name || ''), String(h.sector || ''))));
    if (!qdiiOtc) return { ...q, navPending: false };
    const latest = (navSeries[fundCodeOf(h.symbol)] || [])[0] || null;
    const expected = lastUsTradingDate();
    return { ...q, navPending: !latest || latest.date < expected };
  };

  // 持仓计算模型 (严谨数学换算与折算)
  const calculatedHoldings = useMemo(() => {
    if (holdings.length === 0) return [];

    // 第一步：计算每项的原币与基准币金额
    const items = holdings.map(h => {
      const shares = Number(h.shares);
      const costPrice = Number(h.cost_price);
      const live = liveQuoteOf(h);
      const fallbackPrice = Number(h.last_price || costPrice);
      const lastPrice = live.price !== null && Number.isFinite(live.price) && live.price > 0 ? live.price : fallbackPrice;
      const assetType = ASSET_OF_MARKET(h.market);

      const marketValueRaw = shares * lastPrice;
      const totalCostRaw = shares * costPrice;

      // 换算为基准计价币种
      const marketValueInBase = FinancialDataService.convertCurrency(marketValueRaw, h.currency, baseCurrency, fxRates);
      const totalCostInBase = FinancialDataService.convertCurrency(totalCostRaw, h.currency, baseCurrency, fxRates);
      const totalProfitInBase = marketValueInBase - totalCostInBase;
      const returnRate = totalCostInBase > 0 ? (totalProfitInBase / totalCostInBase) * 100 : 0;

      // 今日盈亏：股票/ETF 用涨跌额；基金用确认净值差额或盘中估算
      const todayProfitRaw = shares * (live.dayChangePerShare ?? 0);
      const todayProfitInBase = FinancialDataService.convertCurrency(todayProfitRaw, h.currency, baseCurrency, fxRates);

      return {
        ...h,
        assetType,
        live,
        livePrice: lastPrice,
        isFundNav: live.state === 'confirmed' && live.officialNav !== null,
        fundNavDate: live.navDate,
        marketValue: marketValueRaw,
        marketValueInBase,
        totalCostInBase,
        totalProfitInBase,
        todayProfitInBase,
        returnRate
      };
    });

    // 第二步：计算各自在组合中的权重占比
    const totalPortfolioValue = items.reduce((sum, it) => sum + (it.marketValueInBase || 0), 0);

    return items.map(it => ({
      ...it,
      weightPercent: totalPortfolioValue > 0 ? ((it.marketValueInBase || 0) / totalPortfolioValue) * 100 : 0
    }));
  }, [holdings, baseCurrency, fxRates, stockQuotes, navSeries, fundEstimates, fundQuotes]);

  // 估算态标的数量（顶部标题已固定为「今日盈亏」，此处保留供其它逻辑使用）
  const estimatedCount = useMemo(
    () => calculatedHoldings.filter((h) => h.live?.state === 'estimated').length,
    [calculatedHoldings],
  );

  // QDII 官方净值未披露的标的数量（用于净值口径提示条判定）
  const pendingNavCount = useMemo(
    () => calculatedHoldings.filter((h) => h.live?.navPending).length,
    [calculatedHoldings],
  );

  // 组合总体统计指标
  const summaryMetrics = useMemo(() => {
    const totalCost = calculatedHoldings.reduce((sum, h) => sum + (h.totalCostInBase || 0), 0);
    const totalValue = calculatedHoldings.reduce((sum, h) => sum + (h.marketValueInBase || 0), 0);
    const totalProfit = totalValue - totalCost;
    const totalReturnRate = totalCost > 0 ? (totalProfit / totalCost) * 100 : 0;
    const totalTodayProfit = calculatedHoldings.reduce((sum, h) => sum + (h.todayProfitInBase || 0), 0);

    const winningCount = calculatedHoldings.filter(h => (h.totalProfitInBase || 0) > 0).length;
    const losingCount = calculatedHoldings.filter(h => (h.totalProfitInBase || 0) < 0).length;
    const flatCount = calculatedHoldings.length - winningCount - losingCount;

    return {
      totalCost,
      totalValue,
      totalProfit,
      totalReturnRate,
      totalTodayProfit,
      winningCount,
      losingCount,
      flatCount
    };
  }, [calculatedHoldings]);

  // 盈亏分析：以真实持仓统计为证据调用大模型，不再只给本地图表
  const runPnlAi = async () => {
    if (calculatedHoldings.length === 0) { toast.error('请先录入真实持仓'); return; }
    setPnlAiBusy(true);
    setPnlAiText('');
    const rows = [...calculatedHoldings]
      .sort((a, b) => (b.totalProfitInBase || 0) - (a.totalProfitInBase || 0))
      .slice(0, 12)
      .map(h => `${h.name}(${h.symbol})：市值 ${money(h.marketValueInBase)} ${baseCurrency}，成本 ${money(h.totalCostInBase)}，盈亏 ${money(h.totalProfitInBase)}，收益率 ${(h.returnRate || 0).toFixed(2)}%，占比 ${(h.weightPercent || 0).toFixed(2)}%`);
    const evidence = [
      `基准币种：${baseCurrency}`,
      `持仓数量：${calculatedHoldings.length} 项`,
      `总成本 ${money(summaryMetrics.totalCost)}，总市值 ${money(summaryMetrics.totalValue)}，累计盈亏 ${money(summaryMetrics.totalProfit)}（${summaryMetrics.totalReturnRate.toFixed(2)}%）`,
      `当日盈亏：${money(summaryMetrics.totalTodayProfit)}`,
      `盈利 ${summaryMetrics.winningCount} 只 / 亏损 ${summaryMetrics.losingCount} 只 / 持平 ${summaryMetrics.flatCount} 只`,
      `交易流水 ${transactions.length} 笔，定投计划 ${sipPlans.length} 个`,
      ...rows,
    ].join('\n');
    try {
      const res = await AIService.chat([
        { role: 'system', content: '你是「智衡投资 AI」投研助手。只依据提供的真实持仓数据做盈亏归因，禁止编造未给出的数字或新闻。输出四段：① 组合盈亏结论 ② 主要贡献与拖累来源 ③ 集中度与结构风险 ④ 可考虑的调整方向及利弊（条件式，不给确定性买卖指令）。全文 350 字以内，结尾一句风险提示。' },
        { role: 'user', content: `请分析以下真实持仓数据：\n${evidence}` },
      ], { maxTokens: 3000 });
      setPnlAiText(res.ok ? res.content : `AI 解读暂不可用（${res.error || '服务繁忙'}）。以上统计仍为真实数据计算所得。`);
    } finally {
      setPnlAiBusy(false);
    }
  };

  // 资产配置多维度分布
  const allocationDistribution = useMemo(() => {
    if (calculatedHoldings.length === 0) return { byMarket: [], bySector: [] };

    const totalVal = summaryMetrics.totalValue || 1;

    // 按市场分布
    const marketMap: Record<string, number> = {};
    calculatedHoldings.forEach(h => {
      marketMap[h.market] = (marketMap[h.market] || 0) + (h.marketValueInBase || 0);
    });
    const byMarket = Object.entries(marketMap).map(([market, val]) => ({
      market,
      marketName: market === 'US' ? '美股市场' : market === 'CN_A' ? '中国A股' : market === 'HK' ? '港股市场' : market === 'JP' ? '日本市场' : '欧洲主要市场',
      value: val,
      percent: (val / totalVal) * 100
    })).sort((a, b) => b.value - a.value);

    // 按行业分布
    const sectorMap: Record<string, number> = {};
    calculatedHoldings.forEach(h => {
      sectorMap[h.sector] = (sectorMap[h.sector] || 0) + (h.marketValueInBase || 0);
    });
    const bySector = Object.entries(sectorMap).map(([sector, val]) => ({
      sector,
      value: val,
      percent: (val / totalVal) * 100
    })).sort((a, b) => b.value - a.value);

    return { byMarket, bySector };
  }, [calculatedHoldings, summaryMetrics.totalValue]);

  // 统一口径统计：持仓（股票/ETF/场外基金/现金）+ 已执行流水；未执行定投不计入
  const unifiedStats = useMemo(() => {
    const byType: Record<AssetType, number> = { stock: 0, etf: 0, otc_fund: 0, cash: 0 };
    let total = 0;
    calculatedHoldings.forEach((h) => {
      const v = h.marketValueInBase || 0;
      byType[h.assetType] = (byType[h.assetType] || 0) + v;
      total += v;
    });
    const sorted = [...calculatedHoldings].sort((a, b) => (b.marketValueInBase || 0) - (a.marketValueInBase || 0));
    const top3 = sorted.slice(0, 3);
    const top3Percent = total > 0 ? (top3.reduce((sum, h) => sum + (h.marketValueInBase || 0), 0) / total) * 100 : 0;

    let realized = 0;
    transactions.forEach((t) => {
      if (!OUT_OPS.includes(t.operation)) return;
      const holding = calculatedHoldings.find((h) => fundCodeOf(h.symbol) === fundCodeOf(t.asset_code));
      const costBasis = holding ? Number(holding.cost_price) : null;
      const qty = Number(t.quantity) || 0;
      const price = Number(t.price) || 0;
      if (costBasis !== null && qty > 0) realized += (price - costBasis) * qty - (Number(t.fee) || 0);
    });

    const fundTypeMap: Record<string, number> = {};
    calculatedHoldings.filter((h) => h.assetType === 'otc_fund' || h.assetType === 'etf').forEach((h) => {
      const key = h.sector || '公募基金';
      fundTypeMap[key] = (fundTypeMap[key] || 0) + (h.marketValueInBase || 0);
    });
    const fundTypes = Object.entries(fundTypeMap)
      .map(([type, value]) => ({ type, value, percent: total > 0 ? (value / total) * 100 : 0 }))
      .sort((a, b) => b.value - a.value);

    const activeSip = sipPlans.filter((p0) => p0.status === 'active');
    const sipPendingAmount = activeSip.reduce((sum, p0) => sum + (Number(p0.amount) || 0), 0);

    return { total, byType, top3, top3Percent, realized, fundTypes, sipPendingAmount, sipCount: activeSip.length };
  }, [calculatedHoldings, transactions, sipPlans]);

  const txStats = useMemo(() => {
    const sum = (ops: string[]) => transactions
      .filter((t) => ops.includes(t.operation))
      .reduce((acc, t) => acc + (Number.isFinite(Number(t.amount)) ? Number(t.amount) : 0), 0);
    return { buy: sum(IN_OPS), sell: sum(OUT_OPS), count: transactions.length };
  }, [transactions]);

  // 首屏骨架仅用于「未命中缓存且首拉中」；命中缓存时绝不显示
  const firstLoading = loading && !cacheHitRef.current;

  return (
    <div className="space-y-5 w-full max-w-full overflow-x-hidden">
      <style>{'@keyframes zh-sync{0%{width:20%}50%{width:100%}100%{width:20%}}@keyframes zh-shimmer{0%,100%{opacity:.35}50%{opacity:.8}}'}</style>
      {/* 模块标头与概览指示栏 */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 bg-card p-4 rounded-lg border border-border min-w-0">
        <div>
          <h1 className="text-lg font-bold text-foreground flex items-center gap-2">
            <Briefcase className="w-5 h-5 text-primary" />
            <span>我的投资</span>
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-[13px] font-medium"
            onClick={() => { cacheHitRef.current = false; void loadPortfolioData(); void refreshLiveData(); }}
            disabled={loading || liveBusy}
          >
            <RefreshCw className={`w-3.5 h-3.5 mr-1 ${loading ? 'animate-spin' : ''}`} />
            刷新行情
          </Button>
          {liveBusy && cacheHitRef.current && (
            <span className="flex items-center gap-1.5 text-[12px] text-muted-foreground whitespace-nowrap shrink-0">
              <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
              后台更新中
            </span>
          )}


        </div>
      </div>

      {/* 首拉加载态：细状态条（仅未命中缓存且首拉中） */}
      {firstLoading && (
        <div className="flex items-center gap-2 rounded-md border border-border bg-card px-3 py-2 min-w-0 overflow-hidden">
          <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse shrink-0" />
          <span className="text-[12px] text-muted-foreground truncate min-w-0">正在同步持仓与行情…</span>
          <span className="flex-1 h-[2px] bg-white/10 rounded-full overflow-hidden min-w-[24px]">
            <span className="block h-full bg-primary rounded-full" style={{ animation: 'zh-sync 1.6s ease-in-out infinite' }} />
          </span>
        </div>
      )}

      {/* 数据状态条（估算/待披露金色 / 全部确认绿色） */}
      {calculatedHoldings.length > 0 && (
      <div
        className={`flex items-center gap-2.5 rounded-md border border-l-2 px-3 py-2 min-h-[40px] min-w-0 ${
          (estimatedCount > 0 || pendingNavCount > 0) ? 'bg-primary/[0.06] border-primary/25 border-l-primary' : 'bg-stock-up/[0.06] border-stock-up/25 border-l-stock-up'
        }`}
      >
        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${(estimatedCount > 0 || pendingNavCount > 0) ? 'bg-primary animate-pulse' : 'bg-stock-up'}`} />
        <div className="flex-1 min-w-0 text-[12px] leading-snug">
          <span className={`font-semibold ${(estimatedCount > 0 || pendingNavCount > 0) ? 'text-primary' : 'text-stock-up'}`}>
            {(estimatedCount > 0 || pendingNavCount > 0)
              ? '净值口径｜部分净值预估中，QDII 官方净值待披露'
              : '净值口径｜QDII 按已披露官方净值计算'}
          </span>

        </div>
        <span
          className="shrink-0 text-muted-foreground hover:text-foreground cursor-help"
          title={'口径说明：QDII 场外基金按已披露官方净值计算，显示最近一期确认净值，非实时估值；估算净值（如有）为「Σ(季报重仓股涨跌幅×占净值比) ÷ 重仓股合计占净值比」拟合，非官方净值；股票/ETF 采用腾讯公开行情（盘后/延迟），基金为天天基金公开确认净值。所有内容不构成投资建议。'}
          aria-label="数据口径说明"
        >
          <Info className="w-3.5 h-3.5" />
        </span>
      </div>
      )}

      {/* 资产核心指标看板 */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-0 border border-border bg-card !rounded-[3px] overflow-hidden divide-x divide-border [&>*:nth-child(n+3)]:border-t [&>*:nth-child(n+3)]:border-border md:[&>*:nth-child(n+3)]:border-t-0">
        <Card className="p-4 bg-transparent shadow-none border-0 !rounded-[3px]">
          <div className="text-[13px] text-muted-foreground font-medium tracking-wide">当前持仓总市值</div>
          <div className="num tabular-nums text-[32px] leading-none font-semibold text-foreground mt-2">
            {firstLoading ? <ShimmerNum className="h-8 w-40" /> : summaryMetrics.totalValue.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div className="text-[13px] text-muted-foreground mt-2 flex flex-wrap gap-x-3 gap-y-0.5">
            <span>{baseCurrency}</span>
            <span>成本 {summaryMetrics.totalCost.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
          </div>
        </Card>

        <Card className="p-4 bg-transparent shadow-none border-0 !rounded-[3px]">
          <div className="text-[12px] text-muted-foreground font-medium tracking-wide">累计浮动盈亏</div>
          <div className={`num tabular-nums text-[22px] leading-tight font-semibold mt-2 flex items-center gap-1 ${summaryMetrics.totalProfit >= 0 ? 'text-stock-up' : 'text-stock-down'}`}>
            {firstLoading ? <ShimmerNum className="h-6 w-32" /> : <span>{summaryMetrics.totalProfit >= 0 ? '+' : ''}{summaryMetrics.totalProfit.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>}
          </div>
          <div className="text-[12px] text-muted-foreground mt-1">
            总收益率: <span className={`font-mono font-medium ${summaryMetrics.totalReturnRate >= 0 ? 'text-stock-up' : 'text-stock-down'}`}>{summaryMetrics.totalReturnRate >= 0 ? '+' : ''}{summaryMetrics.totalReturnRate.toFixed(2)}%</span>
          </div>
        </Card>

        <Card className="p-4 bg-transparent shadow-none border-0 !rounded-[3px]">
          <div className="text-[12px] text-muted-foreground font-medium tracking-wide">今日盈亏</div>
          <div className={`num tabular-nums text-[22px] leading-tight font-semibold mt-2 flex items-center gap-1 ${summaryMetrics.totalTodayProfit >= 0 ? 'text-stock-up' : 'text-stock-down'}`}>
            {firstLoading ? <ShimmerNum className="h-6 w-32" /> : <span>{summaryMetrics.totalTodayProfit >= 0 ? '+' : ''}{summaryMetrics.totalTodayProfit.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>}
          </div>
        </Card>

        <Card className="p-4 bg-transparent shadow-none border-0 !rounded-[3px]">
          <div className="text-[12px] text-muted-foreground font-medium tracking-wide">持仓分布状态</div>
          <div className="text-base font-bold text-foreground mt-1 flex items-center gap-2">
            {firstLoading ? <ShimmerNum className="h-5 w-24" /> : (
              <>
                <span className="text-stock-up num tabular-nums text-sm font-semibold">{summaryMetrics.winningCount} 盈</span>
                <span className="text-muted-foreground text-[13px]">/</span>
                <span className="text-stock-down num tabular-nums text-sm font-semibold">{summaryMetrics.losingCount} 亏</span>
              </>
            )}
          </div>
        </Card>
      </div>

      {/* 四个核心子区域 Tab 切换 */}
      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as any)} className="w-full">
        <TabsList className="grid grid-cols-2 md:grid-cols-4 gap-1 bg-card border border-border p-1 h-auto md:h-9 w-full">
          <TabsTrigger value="holdings" className="text-[13px] px-2 md:px-3.5 h-10 md:h-7 min-w-0 whitespace-nowrap justify-center">
            <Briefcase className="w-3.5 h-3.5 mr-1.5" />
            持仓 ({calculatedHoldings.length})
          </TabsTrigger>
          <TabsTrigger value="watchlist" className="text-[13px] px-2 md:px-3.5 h-10 md:h-7 min-w-0 whitespace-nowrap justify-center">
            <Star className="w-3.5 h-3.5 mr-1.5" />
            自选 · 交易 ({watchlist.length})
          </TabsTrigger>
          <TabsTrigger value="pnl" className="text-[13px] px-2 md:px-3.5 h-10 md:h-7 min-w-0 whitespace-nowrap justify-center">
            <TrendingUp className="w-3.5 h-3.5 mr-1.5" />
            盈亏分析
          </TabsTrigger>
          <TabsTrigger value="allocation" className="text-[13px] px-2 md:px-3.5 h-10 md:h-7 min-w-0 whitespace-nowrap justify-center">
            <PieIcon className="w-3.5 h-3.5 mr-1.5" />
            资产配置
          </TabsTrigger>
        </TabsList>

        {/* 全局标的搜索 */}
        <div className="w-full max-w-none mt-4 mb-5">
          <AssetSearchBar
            holdings={holdings}
            watchlist={watchlist}
            onRecord={(asset) => {
              setEditingHoldingId(null);
              setHoldingForm((f) => ({
                ...f,
                symbol: asset.code,
                name: asset.name,
                assetType: asset.assetType,
                market: 'CN_A',
                currency: 'CNY',
                tradeDate: todayISO(),
              }));
              setHoldingModalOpen(true);
            }}
          />
        </div>

        {/* 2.1 我的持仓表格 */}
        <TabsContent value="holdings" className="mt-0 space-y-5">
          <Card className="border-border shadow-xs">
            <CardHeader className="py-3 px-4 border-b border-border flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                  持仓明细
                  <span
                    role="img"
                    aria-label="持仓市值口径说明"
                    title="持仓市值 = 数量/份额 × 现价/单位净值（场外基金为历史确认净值）；数据不可用时保留最后有效值并明确标注。"
                    className="inline-flex items-center text-muted-foreground/70 hover:text-foreground cursor-help focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
                    tabIndex={0}
                  >
                    <Info className="w-3.5 h-3.5" />
                  </span>
                </CardTitle>
              </div>
              <div className="flex items-center gap-2 shrink-0">

                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 text-[13px]"
                  onClick={() => {
                    resetShotState();
                    setShotOpen(true);
                  }}
                >
                  <Camera className="w-3 h-3 mr-1" />
                  截图导入
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 text-[13px] "
                  onClick={() => {
                    resetHoldingForm();
                    setHoldingModalOpen(true);
                  }}
                >
                  <Plus className="w-3 h-3 mr-1" />
                  添加持仓
                </Button>
              </div>
            </CardHeader>

            <CardContent className="p-0">
              {calculatedHoldings.length === 0 ? (
                <div className="py-12 text-center text-[13px] text-muted-foreground space-y-2">
                  <Briefcase className="w-8 h-8 mx-auto text-muted-foreground/40" />
                  <p>您当前尚未录入任何持仓数据。</p>
                  <Button
                    size="sm"
                    className="h-8 text-[13px] font-medium"
                    onClick={() => {
                      resetHoldingForm();
                      setHoldingModalOpen(true);
                    }}
                  >
                    立即手动添加第一只持仓
                  </Button>
                </div>
              ) : (
                <>
                <div className="md:hidden divide-y divide-white/[0.04]">
                  {calculatedHoldings.map((h) => {
                    const isProfit = (h.totalProfitInBase || 0) >= 0;
                    const isEstimated = h.live.state === 'estimated' && h.live.estNav !== null;
                    const todayPct = Number(h.live.navChangePct ?? h.live.estChangePct ?? 0);
                    const isTodayProfit = (h.todayProfitInBase || 0) >= 0;
                    return (
                      <div key={h.id} className="px-3 py-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <button
                              type="button"
                              className="text-sm font-medium text-foreground truncate hover:text-primary hover:underline underline-offset-2 text-left max-w-full"
                              onClick={() => openHoldingDetail(h)}
                            >
                              {h.name}
                            </button>
                            <div className="text-[12px] text-muted-foreground num mt-1 truncate">
                              {h.symbol} · {ASSET_TYPE_LABEL[h.assetType]}{h.sector ? ` · ${h.sector}` : ''}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            {h.live.navPending ? (
                              <div className="num text-[12px] whitespace-nowrap text-warning">
                                <span className="text-muted-foreground">今日盈亏 </span>待更新
                              </div>
                            ) : (
                            <div className={`num text-[12px] whitespace-nowrap ${isTodayProfit ? 'text-stock-up' : 'text-stock-down'}`}>
                              <span className="text-muted-foreground">今日盈亏 </span>
                              <span className="font-medium">{isTodayProfit ? '+' : ''}{(h.todayProfitInBase || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                              <span className="ml-1">{todayPct >= 0 ? '+' : ''}{todayPct.toFixed(2)}%</span>
                            </div>
                            )}
                            {h.live.navPending ? (
                              <div className="mt-1 whitespace-nowrap text-warning">
                                <span className="text-[12px] text-muted-foreground">累计盈亏 </span>待更新
                              </div>
                            ) : (
                            <div className={`mt-1 whitespace-nowrap ${isProfit ? 'text-stock-up' : 'text-stock-down'}`}>
                              <span className="text-[12px] text-muted-foreground">累计盈亏 </span>
                              <span className="num text-sm font-semibold">{isProfit ? '+' : ''}{h.totalProfitInBase?.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                              <span className="num text-[12px] ml-1">{isProfit ? '+' : ''}{Number(h.returnRate || 0).toFixed(2)}%</span>
                            </div>
                            )}
                          </div>
                        </div>

                        <div className="grid grid-cols-3 gap-2 mt-2 text-[12px] text-muted-foreground">
                          <div className="min-w-0">
                            <div className="num tabular-nums text-foreground h-5 leading-5 truncate">
                              {h.assetType === 'otc_fund'
                                ? Number(h.shares).toLocaleString('zh-CN', { maximumFractionDigits: 4 })
                                : Number(h.shares).toLocaleString()}
                            </div>
                            <div className="mt-0.5 h-4 leading-4">数量</div>
                          </div>
                          <div className="min-w-0 text-right" title={h.fundNavDate ? `净值 · 历史确认值 ${h.fundNavDate}` : undefined}>
                            <div className="num tabular-nums text-foreground h-5 leading-5 truncate">{h.assetType === 'otc_fund' ? Number(h.cost_price).toFixed(4) : Number(h.cost_price).toFixed(2)}</div>
                            <div className="mt-0.5 h-4 leading-4">成本价</div>
                          </div>
                          <div className="min-w-0 text-right">
                            <div className="flex items-center justify-end gap-1.5 h-5 leading-5">
                              {h.live.navPending ? (
                                <span className="num tabular-nums text-warning">待更新</span>
                              ) : isEstimated ? (
                                <span className="num tabular-nums text-foreground inline-flex items-center justify-end gap-1.5">
                                  <span>{fixed(h.live.estNav, 4)}</span>
                                </span>
                              ) : (
                                <span
                                  className="num tabular-nums text-foreground truncate"
                                  title={h.live.navDate ? `确认净值 · ${h.live.navDate}` : undefined}
                                >
                                  {(h.assetType === 'otc_fund' || h.assetType === 'etf') && h.live.officialNav !== null ? fixed(h.live.officialNav, 4) : fixed(h.livePrice)}
                                </span>
                              )}
                            </div>
                            <div className="mt-0.5 h-4 leading-4">现价</div>
                            {!h.live.navPending && (
                              <div
                                className="text-[10px] leading-tight mt-0.5 truncate text-warning"
                                title={h.live.navDate ? `确认净值 · ${h.live.navDate}` : (h.assetType === 'stock' || h.assetType === 'etf' ? '数据来源：腾讯财经。交易时段为盘中实时行情，非交易时段显示最近收盘价。' : undefined)}
                              >
                                {isEstimated ? '预估中' : ((h.assetType === 'stock' || h.assetType === 'etf') && inTradingSession() ? '实时行情' : '已更新')}
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center justify-between gap-2 mt-2.5">
                          <div className="flex-1 min-w-0 mr-2">
                            <div className="flex items-center justify-between text-[12px] text-muted-foreground mb-1">
                              <span>占比</span>
                              <span className="num text-foreground">{Number(h.weightPercent || 0).toFixed(2)}%</span>
                            </div>
                            <div className="h-1 w-full rounded-full bg-white/10 overflow-hidden">
                              <div className="h-full rounded-full bg-primary" style={{ width: `${Math.min(100, Math.max(0, Number(h.weightPercent || 0)))}%` }} />
                            </div>
                          </div>
                          <div className="flex items-center gap-1 shrink-0">
                            <Button variant="ghost" size="icon" className="h-10 w-10 text-muted-foreground hover:text-foreground" onClick={() => openEditHolding(h)} aria-label={`编辑 ${h.name} 持仓或记一笔`}>
                              <Edit3 className="w-4 h-4" />
                            </Button>
                            <Button variant="ghost" size="icon" className="h-10 w-10 text-muted-foreground hover:text-foreground" onClick={() => openCpForHolding(h)} title={`清仓 ${h.name}`} aria-label={`清仓 ${h.name}`}>
                              <LogOut className="w-4 h-4" />
                            </Button>
                            <Button variant="ghost" size="icon" className="h-10 w-10 text-muted-foreground hover:text-foreground" onClick={() => openHoldingHistory(h)} aria-label={`查看 ${h.name} 交易历史`}>
                              <History className="w-4 h-4" />
                            </Button>
                            <Button variant="ghost" size="icon" className="h-10 w-10 text-muted-foreground hover:text-destructive" onClick={() => handleDeleteHolding(h.id)} aria-label={`删除 ${h.name} 持仓`}>
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="hidden md:block w-full bg-card [&>div]:overflow-x-hidden">
                  <Table className="w-full table-fixed text-[13px]">
                    <TableHeader className="bg-muted/50">
                      <TableRow>
                        <TableHead className="w-[20%] px-3 font-medium">名称 / 代码</TableHead>
                        <TableHead className="w-[11%] px-3 text-right font-medium whitespace-nowrap">数量/份额</TableHead>
                        <TableHead className="w-[10%] px-3 text-right font-medium whitespace-nowrap">成本价</TableHead>
                        <TableHead className="w-[10%] px-3 text-right font-medium whitespace-nowrap">现价</TableHead>
                        <TableHead className="w-[12%] px-3 text-right font-medium whitespace-nowrap">市值 ({baseCurrency})</TableHead>
                        <TableHead className="w-[12%] px-3 text-right font-medium whitespace-nowrap">今日盈亏</TableHead>
                        <TableHead className="w-[10%] px-3 text-right font-medium whitespace-nowrap">累计盈亏</TableHead>
                        <TableHead className="w-[7%] px-3 text-right font-medium whitespace-nowrap">占比</TableHead>
                        <TableHead className="w-[8%] px-2 text-center font-medium">操作</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {calculatedHoldings.map((h) => {
                        const isProfit = (h.totalProfitInBase || 0) >= 0;
                        const isFund = h.assetType === 'otc_fund' || h.assetType === 'etf';
                        const isEstimated = h.live.state === 'estimated' && h.live.estNav !== null;
                        const todayPct = Number(h.live.navChangePct ?? h.live.estChangePct ?? 0);
                        const isTodayProfit = (h.todayProfitInBase || 0) >= 0;
                        return (
                          <TableRow key={h.id} className="h-16 hover:bg-secondary/60">
                            <TableCell className="px-3 min-w-0">
                              <div className="flex items-center gap-1.5 min-w-0">
                                <button
                                  type="button"
                                  className="font-semibold text-foreground truncate hover:text-primary hover:underline underline-offset-2 text-left"
                                  onClick={() => openHoldingDetail(h)}
                                  title={`查看 ${h.name} 详情`}
                                >
                                  {h.name}
                                </button>
                              </div>
                              <div className="text-[12px] text-muted-foreground num flex items-center gap-1.5 mt-1 truncate">
                                <span>{h.symbol}</span>
                                {h.sector && <span className="truncate border border-border rounded px-1 py-px">{h.sector}</span>}
                              </div>
                            </TableCell>
                            <TableCell className="px-3 text-right num whitespace-nowrap">
                              {h.assetType === 'otc_fund'
                                ? Number(h.shares).toLocaleString('zh-CN', { maximumFractionDigits: 4 })
                                : Number(h.shares).toLocaleString()}
                            </TableCell>
                            <TableCell className="px-3 text-right num whitespace-nowrap" title={isFund && h.fundNavDate ? `净值 · 历史确认值 ${h.fundNavDate}` : undefined}>
                              {h.assetType === 'otc_fund' ? Number(h.cost_price).toFixed(4) : Number(h.cost_price).toFixed(2)}
                            </TableCell>
                            <TableCell className="px-3 text-right whitespace-nowrap">
                              {h.live.navPending ? (
                                <div className="num text-warning">待更新</div>
                              ) : isEstimated ? (
                                <div className="num text-foreground flex items-center justify-end gap-1.5">
                                  <span>{fixed(h.live.estNav, 4)}</span>
                                </div>
                              ) : (
                                <div
                                  className="num text-foreground"
                                  title={isFund && h.live.navDate ? `确认净值 · ${h.live.navDate}` : undefined}
                                >
                                  {isFund && h.live.officialNav !== null ? fixed(h.live.officialNav, 4) : fixed(h.livePrice)}
                                </div>
                              )}
                              {!h.live.navPending && (
                                <div
                                  className="text-[11px] mt-1 text-warning"
                                  title={h.live.navDate ? `确认净值 · ${h.live.navDate}` : (h.assetType === 'stock' || h.assetType === 'etf' ? '数据来源：腾讯财经。交易时段为盘中实时行情，非交易时段显示最近收盘价。' : undefined)}
                                >
                                  {isEstimated ? '预估中' : ((h.assetType === 'stock' || h.assetType === 'etf') && inTradingSession() ? '实时行情' : '已更新')}
                                </div>
                              )}
                            </TableCell>
                            <TableCell className={`px-3 text-right num font-medium whitespace-nowrap${h.live.navPending ? ' text-warning' : ''}`}>
                              {h.live.navPending ? '待更新' : h.marketValueInBase?.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </TableCell>
                            <TableCell className={`px-3 text-right whitespace-nowrap ${h.live.navPending ? 'text-warning' : (isTodayProfit ? 'text-stock-up' : 'text-stock-down')}`}>
                              {h.live.navPending ? '待更新' : (
                              <>
                              <div className="num font-semibold flex items-center justify-end gap-1">
                                <span>{isTodayProfit ? '+' : ''}{(h.todayProfitInBase || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                              </div>
                              <div className="num text-[12px] mt-2">
                                {todayPct >= 0 ? '+' : ''}{todayPct.toFixed(2)}%
                              </div>
                              </>
                              )}
                            </TableCell>
                            <TableCell className={`px-3 text-right whitespace-nowrap ${h.live.navPending ? 'text-warning' : (isProfit ? 'text-stock-up' : 'text-stock-down')}`}>
                              {h.live.navPending ? '待更新' : (
                              <>
                              <div className="num font-semibold flex items-center justify-end gap-1">
                                <span>{isProfit ? '+' : ''}{h.totalProfitInBase?.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                              </div>
                              <div className="num text-[12px] mt-2">
                                <span>{isProfit ? '+' : ''}{Number(h.returnRate || 0).toFixed(2)}%</span>
                              </div>
                              </>
                              )}
                            </TableCell>
                            <TableCell className="px-3 text-right whitespace-nowrap">
                              <div className="num">{Number(h.weightPercent || 0).toFixed(2)}%</div>
                              <div className="mt-2 flex justify-end">
                                <div className="w-10 h-1 rounded-full bg-white/10 overflow-hidden">
                                  <div
                                    className="h-full rounded-full bg-primary"
                                    style={{ width: `${Math.min(100, Math.max(0, Number(h.weightPercent || 0)))}%` }}
                                  />
                                </div>
                              </div>
                            </TableCell>
                            <TableCell className="px-2">
                              <div className="flex items-center justify-center gap-1">
                                <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-foreground" onClick={() => openEditHolding(h)} title="编辑数量/成本 / 记一笔" aria-label={`编辑 ${h.name} 持仓或记一笔`}>
                                  <Edit3 className="w-3.5 h-3.5" />
                                </Button>
                                <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-foreground" onClick={() => openCpForHolding(h)} title={`清仓 ${h.name}`} aria-label={`清仓 ${h.name}`}>
                                  <LogOut className="w-3.5 h-3.5" />
                                </Button>
                                <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-foreground" onClick={() => openHoldingHistory(h)} title="查看历史记录" aria-label={`查看 ${h.name} 交易历史`}>
                                  <History className="w-3.5 h-3.5" />
                                </Button>
                                <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive" onClick={() => handleDeleteHolding(h.id)} title="删除持仓" aria-label={`删除 ${h.name} 持仓`}>
                                  <Trash2 className="w-3.5 h-3.5" />
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
                </>
              )}
              </CardContent>
            </Card>

            {/* 清仓分析（closed_positions） */}
            <Card className="border-border shadow-xs">
              <CardHeader className="py-3 px-4 border-b border-border flex flex-row items-center justify-between gap-2">
                <div className="min-w-0">
                  <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                    <ReceiptText className="w-4 h-4 text-primary" />
                    清仓分析
                    <span className="text-[13px] font-normal text-muted-foreground">({closedPositions.length})</span>
                  </CardTitle>
                </div>
                <Button size="sm" variant="outline" className="h-9 min-h-[40px] md:min-h-0 text-[13px] shrink-0" onClick={() => setCpModalOpen(true)}>
                  <Plus className="w-3.5 h-3.5 mr-1" />记一笔清仓
                </Button>
              </CardHeader>
              <CardContent className="p-0">
                {closedPositions.length === 0 ? (
                  <div className="py-6 text-center text-[13px] text-muted-foreground">暂无清仓记录</div>
                ) : (
                  <div className="w-full max-w-full overflow-x-auto bg-card [&>div]:max-w-full">
                    <Table className="min-w-[720px] text-[13px]">
                      <TableHeader className="bg-muted/50">
                        <TableRow>
                          <TableHead className="whitespace-nowrap font-medium px-3">标的</TableHead>
                          <TableHead className="whitespace-nowrap font-medium px-3">清仓日期</TableHead>
                          <TableHead className="whitespace-nowrap font-medium text-right px-3">卖出价 / 成本</TableHead>
                          <TableHead className="whitespace-nowrap font-medium text-right px-3">期初份额</TableHead>
                          <TableHead className="whitespace-nowrap font-medium text-right px-3">已实现盈亏</TableHead>
                          <TableHead className="whitespace-nowrap font-medium text-right px-3">收益率</TableHead>
                          <TableHead className="whitespace-nowrap font-medium text-center px-2">操作</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {closedPositions.map((r) => {
                          const profit = Number(r.realized_pnl);
                          const rr = Number(r.realized_return_pct);
                          const up = profit >= 0;
                          return (
                            <TableRow key={r.id} className="h-14 hover:bg-secondary/60">
                              <TableCell className="whitespace-nowrap px-3">
                                <div className="font-medium text-foreground">{r.asset_name}</div>
                                <div className="text-[12px] text-muted-foreground num">{r.asset_code}</div>
                              </TableCell>
                              <TableCell className="whitespace-nowrap px-3 num text-muted-foreground">{r.close_date}</TableCell>
                              <TableCell className="whitespace-nowrap px-3 text-right num">
                                <div>{Number(r.sell_price).toFixed(2)}</div>
                                <div className="text-[12px] text-muted-foreground">{Number(r.avg_cost).toFixed(2)}</div>
                              </TableCell>
                              <TableCell className="whitespace-nowrap px-3 text-right num">{Number(r.sell_quantity).toLocaleString('zh-CN')}</TableCell>
                              <TableCell className={`whitespace-nowrap px-3 text-right num font-semibold ${up ? 'text-stock-up' : 'text-stock-down'}`}>
                                {up ? '+' : ''}{Number.isFinite(profit) ? profit.toFixed(2) : '—'}
                              </TableCell>
                              <TableCell className={`whitespace-nowrap px-3 text-right num ${up ? 'text-stock-up' : 'text-stock-down'}`}>
                                {Number.isFinite(rr) ? `${up ? '+' : ''}${rr.toFixed(2)}%` : '—'}
                              </TableCell>
                              <TableCell className="px-2 text-center">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-7 w-7 text-muted-foreground hover:text-destructive"
                                  onClick={() => setCpDeleteId(r.id)}
                                  aria-label={`删除 ${r.asset_name} 清仓记录`}
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </Button>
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

            {/* 定投计划 */}
            <Card className="border-border shadow-xs">
              <CardHeader className="py-3 px-4 border-b border-border flex flex-row items-center justify-between gap-2">
                <div className="min-w-0">
                  <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                    定投计划
                    <span className="text-[13px] font-normal text-muted-foreground">({sipPlans.length})</span>
                  </CardTitle>
                </div>
                <Button size="sm" variant="outline" className="h-9 min-h-[40px] md:min-h-0 text-[13px] shrink-0" onClick={() => { resetSipForm(); setSipModalOpen(true); }}>
                  <Plus className="w-3.5 h-3.5 mr-1" />新建定投
                </Button>
              </CardHeader>
              <CardContent className="p-0">
                {sipPlans.length === 0 ? (
                  <div className="py-6 text-center text-[13px] text-muted-foreground">暂无定投计划</div>
                ) : (
                  <div className="divide-y divide-white/[0.04]">
                    {sipPlans.map((p0) => (
                      <div key={p0.id} className="px-4 py-3 flex flex-col md:flex-row md:items-center gap-2 md:gap-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-medium text-foreground truncate">{p0.fund_name}</span>
                            <Badge variant={p0.status === 'active' ? 'secondary' : 'outline'} className="text-[12px] shrink-0">
                              {p0.status === 'active' ? '执行中' : '已暂停'}
                            </Badge>
                          </div>
                          <div className="text-[12px] text-muted-foreground num mt-1 truncate">
                            {p0.fund_code} · 每期 {Number(p0.amount).toLocaleString('zh-CN')} 元 · {p0.frequency === 'monthly' ? '每月' : p0.frequency === 'weekly' ? '每周' : '每交易日'} {p0.execute_day ?? ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-2 md:shrink-0">
                          <div className="text-[12px] text-muted-foreground num md:text-right flex-1 md:flex-none">
                            累计 {Number(p0.total_invested || 0).toLocaleString('zh-CN')} 元
                          </div>
                          <div className="flex items-center gap-1">

                            <Button variant="ghost" size="icon" className="h-10 w-10 md:h-7 md:w-7 text-muted-foreground hover:text-foreground" onClick={() => setExecHistoryPlan(p0)} title="执行历史">
                              <History className="w-3.5 h-3.5" />
                            </Button>
                            <Button variant="ghost" size="icon" className="h-10 w-10 md:h-7 md:w-7 text-muted-foreground hover:text-foreground" onClick={() => openEditSip(p0)} title="编辑">
                              <Edit3 className="w-3.5 h-3.5" />
                            </Button>
                            <Button variant="ghost" size="icon" className="h-10 w-10 md:h-7 md:w-7 text-muted-foreground hover:text-foreground" onClick={() => handleToggleSip(p0)} title={p0.status === 'active' ? '暂停' : '恢复'}>
                              {p0.status === 'active' ? <PauseCircle className="w-3.5 h-3.5" /> : <PlayCircle className="w-3.5 h-3.5" />}
                            </Button>
                            <Button variant="ghost" size="icon" className="h-10 w-10 md:h-7 md:w-7 text-muted-foreground hover:text-destructive" onClick={() => handleDeleteSip(p0.id)} title="删除">
                              <Trash2 className="w-3.5 h-3.5" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
        </TabsContent>

        {/* 2.2 我的自选列表 */}
        <TabsContent value="watchlist" className="mt-3 space-y-4">
          <Card className="border-border shadow-xs">
            <CardHeader className="py-3 px-4 border-b border-border flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-sm font-semibold text-foreground">
                  自选标的跟踪列表
                  <span className="text-[13px] font-normal text-muted-foreground ml-1">({watchlist.length})</span>
                </CardTitle>
              </div>
              <Button
                variant="outline"
                size="sm"
                className="h-7 text-[13px]"
                onClick={() => setWatchlistModalOpen(true)}
              >
                <Plus className="w-3 h-3 mr-1" />
                搜索添加自选
              </Button>
            </CardHeader>

            <CardContent className="p-0">
              {watchlist.length === 0 ? (
                <div className="py-12 text-center text-[13px] text-muted-foreground space-y-2">
                  <Star className="w-8 h-8 mx-auto text-muted-foreground/40" />
                  <p>您的自选列表为空。添加自选股以便追踪行情与 AI 研报动态。</p>
                  <Button
                    size="sm"
                    className="h-8 text-[13px] font-medium"
                    onClick={() => setWatchlistModalOpen(true)}
                  >
                    搜索添加自选股
                  </Button>
                </div>
              ) : (
                <div className="w-full max-w-full overflow-x-auto bg-card [&>div]:max-w-full">
                  <Table className="min-w-[700px] text-[13px]">
                    <TableHeader className="bg-muted/50">
                      <TableRow>
                        <TableHead className="whitespace-nowrap font-medium">标的名称与代码</TableHead>
                        <TableHead className="whitespace-nowrap font-medium">所属市场</TableHead>
                        <TableHead className="whitespace-nowrap font-medium text-right">当前可用价格</TableHead>
                        <TableHead className="whitespace-nowrap font-medium text-right">涨跌额 / 涨跌幅</TableHead>
                        <TableHead className="whitespace-nowrap font-medium">数据更新状态</TableHead>
                        <TableHead className="whitespace-nowrap font-medium text-center">AI 研报</TableHead>
                        <TableHead className="whitespace-nowrap font-medium text-center">操作</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {watchlist.map((w) => {
                        const quote = w.quote || PRESET_STOCKS.find(s => s.symbol.toUpperCase() === w.symbol.toUpperCase());
                        const isUp = quote ? quote.changePercent >= 0 : true;
                        return (
                          <TableRow key={w.id} className="hover:bg-muted/30">
                            <TableCell className="whitespace-nowrap font-medium">
                              <div className="font-semibold text-foreground">{w.name}</div>
                              <div className="text-[12px] text-muted-foreground font-mono">{w.symbol}</div>
                            </TableCell>

                            <TableCell className="whitespace-nowrap">
                              <Badge variant="outline" className="text-[12px] px-1 py-0 font-mono">
                                {w.market}
                              </Badge>
                            </TableCell>

                            <TableCell className="whitespace-nowrap text-right font-mono font-medium tabular-nums">
                              {quote ? `${quote.currency} ${quote.price.toFixed(2)}` : '待刷新'}
                            </TableCell>

                            <TableCell className={`whitespace-nowrap text-right font-mono font-medium tabular-nums ${isUp ? 'text-stock-up' : 'text-stock-down'}`}>
                              {quote ? (
                                <div>
                                  <span>{isUp ? '+' : ''}{quote.changeAmount.toFixed(2)}</span>
                                  <span className="ml-1 text-[12px]">({isUp ? '+' : ''}{quote.changePercent.toFixed(2)}%)</span>
                                </div>
                              ) : '--'}
                            </TableCell>

                            <TableCell className="whitespace-nowrap text-muted-foreground text-[12px]">
                              {quote ? (
                                <div className="flex items-center gap-1">
                                  <Clock className="w-3 h-3 text-primary" />
                                  <span>{quote.delayDescription || '日终归档'}</span>
                                </div>
                              ) : '等待市场同步'}
                            </TableCell>

                            <TableCell className="whitespace-nowrap text-center">
                              <Button
                                variant="ghost"
                                size="sm"
                                className="h-6 text-[12px] text-primary hover:bg-primary/10 px-2"
                                onClick={() => navigate(`/?query=分析${w.name}(${w.symbol})的经营模式与估值风险`)}
                              >
                                <Sparkles className="w-3 h-3 mr-1" />
                                深度分析
                              </Button>
                            </TableCell>

                            <TableCell className="whitespace-nowrap text-center">
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-muted-foreground hover:text-destructive"
                                onClick={() => handleDeleteWatchlist(w.id)}
                                title="移出自选"
                                aria-label={`移除自选 ${w.name}`}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </Button>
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

        </TabsContent>

        {/* 2.3 盈亏分析图表 */}
        <TabsContent value="pnl" className="mt-3 space-y-4">
          <Card className="border-border shadow-xs">
            <CardHeader className="py-3 px-4 border-b border-border flex flex-row items-center justify-between gap-2">
              <div className="min-w-0">
                <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-primary" />
                  AI 盈亏归因解读
                </CardTitle>
              </div>
              <Button size="sm" className="h-8 text-[13px] shrink-0" onClick={runPnlAi} disabled={pnlAiBusy}>
                {pnlAiBusy ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 mr-1" />}
                {pnlAiBusy ? '分析中…' : '生成 AI 解读'}
              </Button>
            </CardHeader>
            {pnlAiText && (
              <CardContent className="p-4">
                <div className="whitespace-pre-wrap text-[13px] leading-relaxed text-foreground/85 border-l-2 border-primary/40 pl-3">
                  {pnlAiText}
                </div>
              </CardContent>
            )}
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Card className="border-border shadow-xs">
              <CardHeader className="py-3 px-4 border-b border-border">
                <CardTitle className="text-sm font-semibold text-foreground">{"个股盈亏贡献排序 "}</CardTitle>
              </CardHeader>
              <CardContent className="p-4 space-y-3">
                {calculatedHoldings.length === 0 ? (
                  <div className="text-center py-8 text-[13px] text-muted-foreground">
                    暂无持仓数据，请先录入真实持仓
                  </div>
                ) : (
                  [...calculatedHoldings]
                    .sort((a, b) => (b.totalProfitInBase || 0) - (a.totalProfitInBase || 0))
                    .map(h => {
                      const profit = h.totalProfitInBase || 0;
                      const isUp = profit >= 0;
                      return (
                        <div key={h.id} className="flex items-center justify-between text-[13px] py-1 border-b border-border/40 last:border-0">
                          <div>
                            <div className="font-semibold text-foreground">{h.name}</div>
                            <div className="text-[12px] text-muted-foreground font-mono">
                              {h.symbol} · {h.assetType === 'otc_fund' ? '成本净值' : '成本价'}{' '}
                              {h.assetType === 'otc_fund' ? Number(h.cost_price).toFixed(4) : Number(h.cost_price).toFixed(2)} {h.currency}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className={`font-mono font-bold tabular-nums ${isUp ? 'text-stock-up' : 'text-stock-down'}`}>
                              {isUp ? '+' : ''}{profit.toFixed(2)} {baseCurrency}
                            </div>
                            <div className={`text-[12px] font-mono ${isUp ? 'text-stock-up' : 'text-stock-down'}`}>
                              {isUp ? '+' : ''}{h.returnRate?.toFixed(2)}%
                            </div>
                          </div>
                        </div>
                      );
                    })
                )}
              </CardContent>
            </Card>

            <Card className="border-border shadow-xs">
              <CardHeader className="py-3 px-4 border-b border-border">
                <CardTitle className="text-sm font-semibold text-foreground">盈利与亏损持仓比例</CardTitle>
              </CardHeader>
              <CardContent className="p-4 space-y-4">
                {calculatedHoldings.length === 0 ? (
                  <div className="text-center py-8 text-[13px] text-muted-foreground">
                    暂无持仓数据
                  </div>
                ) : (
                  <>
                    <div className="space-y-1.5">
                      <div className="flex justify-between text-[13px] font-medium">
                        <span className="text-stock-up">盈利标的 ({summaryMetrics.winningCount} 只)</span>
                        <span className="font-mono text-stock-up">
                          {((summaryMetrics.winningCount / calculatedHoldings.length) * 100).toFixed(1)}%
                        </span>
                      </div>
                      <Progress 
                        value={(summaryMetrics.winningCount / calculatedHoldings.length) * 100} 
                        className="h-2 bg-muted [&>div]:bg-red-600"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex justify-between text-[13px] font-medium">
                        <span className="text-stock-down">亏损标的 ({summaryMetrics.losingCount} 只)</span>
                        <span className="font-mono text-stock-down">
                          {((summaryMetrics.losingCount / calculatedHoldings.length) * 100).toFixed(1)}%
                        </span>
                      </div>
                      <Progress 
                        value={(summaryMetrics.losingCount / calculatedHoldings.length) * 100} 
                        className="h-2 bg-muted [&>div]:bg-emerald-600"
                      />
                    </div>

                    <div className="text-[12px] text-muted-foreground flex items-center gap-1 pt-1">
                      <span>汇率换算与价格变化区分说明</span>
                      <span
                        role="img"
                        aria-label="汇率换算与价格变化区分说明"
                        title="持有非本位币资产（如在人民币基准下持有美元美股或港币港股）时，累计盈亏已按最新官方外汇牌价折算为基准币种。跨市场资产收益由标的价格变动与汇率变动共同决定。"
                        className="inline-flex items-center text-muted-foreground/70 hover:text-foreground cursor-help focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
                        tabIndex={0}
                      >
                        <Info className="w-3.5 h-3.5 shrink-0" />
                      </span>
                    </div>
                  </>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        {/* 2.4 资产配置与客观风险分析 */}
        <TabsContent value="allocation" className="mt-3 space-y-4">
          {/* 统一口径资产概览（实际持仓 + 现金；未执行定投不计入） */}
          <Card className="border-border shadow-xs">
            <CardHeader className="py-3 px-4 border-b border-border flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-sm font-semibold text-foreground">统一资产口径总览</CardTitle>
              </div>
              <Badge variant="outline" className="text-[12px] font-mono">{baseCurrency}</Badge>
            </CardHeader>
            <CardContent className="p-4 space-y-4">
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-[13px]">
                <div>
                  <div className="text-muted-foreground">总资产</div>
                  <div className="font-mono font-semibold text-foreground text-sm mt-0.5">{money(unifiedStats.total)}</div>
                </div>
                <div>
                  <div className="text-muted-foreground">累计投入成本</div>
                  <div className="font-mono font-semibold text-foreground text-sm mt-0.5">{money(summaryMetrics.totalCost)}</div>
                </div>
                <div>
                  <div className="text-muted-foreground">浮动盈亏</div>
                  <div className={`font-mono font-semibold text-sm mt-0.5 ${summaryMetrics.totalProfit >= 0 ? 'text-stock-up' : 'text-stock-down'}`}>
                    {summaryMetrics.totalProfit >= 0 ? '+' : ''}{money(summaryMetrics.totalProfit)}
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground">已实现盈亏（卖出/赎回价差）</div>
                  <div className={`font-mono font-semibold text-sm mt-0.5 ${unifiedStats.realized >= 0 ? 'text-stock-up' : 'text-stock-down'}`}>
                    {unifiedStats.realized >= 0 ? '+' : ''}{money(unifiedStats.realized)}
                  </div>
                </div>
              </div>

              <div className="space-y-2">
                {(['stock', 'etf', 'otc_fund', 'cash'] as AssetType[]).map((t) => {
                  const val = unifiedStats.byType[t] || 0;
                  const pct = unifiedStats.total > 0 ? (val / unifiedStats.total) * 100 : 0;
                  return (
                    <div key={t} className="space-y-1">
                      <div className="flex justify-between text-[13px]">
                        <span className="font-medium text-foreground">{ASSET_TYPE_LABEL[t]}</span>
                        <span className="font-mono text-muted-foreground">{pct.toFixed(1)}% · {money(val)}</span>
                      </div>
                      <Progress value={pct} className="h-1.5" />
                    </div>
                  );
                })}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[13px] pt-1 border-t border-border">
                <div>
                  <div className="text-muted-foreground mb-1">前三大持仓集中度</div>
                  <div className="font-mono font-semibold text-foreground">{unifiedStats.top3Percent.toFixed(1)}%</div>
                  <div className="text-[12px] text-muted-foreground mt-1 space-y-0.5">
                    {unifiedStats.top3.length === 0 ? <span>暂无持仓</span> : unifiedStats.top3.map((h) => (
                      <div key={h.id} className="flex justify-between gap-2">
                        <span className="truncate">{h.name} <span className="font-mono">{h.symbol}</span></span>
                        <span className="font-mono shrink-0">{money(h.marketValueInBase)}</span>
                      </div>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="text-muted-foreground mb-1">基金类型分布</div>
                  {unifiedStats.fundTypes.length === 0 ? (
                    <div className="text-[12px] text-muted-foreground">暂无 ETF / 场外基金持仓</div>
                  ) : unifiedStats.fundTypes.map((f) => (
                    <div key={f.type} className="flex justify-between text-[12px]">
                      <span className="truncate">{f.type}</span>
                      <span className="font-mono shrink-0">{f.percent.toFixed(1)}% · {money(f.value)}</span>
                    </div>
                  ))}
                </div>
              </div>


            </CardContent>
          </Card>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* 市场分布 */}
            <Card className="border-border shadow-xs">
              <CardHeader className="py-3 px-4 border-b border-border">
                <CardTitle className="text-sm font-semibold text-foreground">市场分布</CardTitle>
              </CardHeader>
              <CardContent className="p-4 space-y-3">
                {allocationDistribution.byMarket.length === 0 ? (
                  <div className="text-center py-8 text-[13px] text-muted-foreground">
                    未录入持仓，无法计算市场配置分布
                  </div>
                ) : (
                  allocationDistribution.byMarket.map(m => (
                    <div key={m.market} className="space-y-1">
                      <div className="flex justify-between text-[13px]">
                        <span className="font-medium text-foreground">{m.marketName} ({m.market})</span>
                        <span className="font-mono text-muted-foreground">{m.percent.toFixed(1)}% ({baseCurrency} {m.value.toFixed(0)})</span>
                      </div>
                      <Progress value={m.percent} className="h-1.5" />
                    </div>
                  ))
                )}
              </CardContent>
            </Card>

            {/* 行业分布 */}
            <Card className="border-border shadow-xs">
              <CardHeader className="py-3 px-4 border-b border-border">
                <CardTitle className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                  行业分布
                  <span
                    role="img"
                    aria-label="行业集中度建议说明"
                    title="建议单一行业占比不超过 35%。"
                    className="inline-flex items-center text-muted-foreground/70 hover:text-foreground cursor-help focus:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
                    tabIndex={0}
                  >
                    <Info className="w-3.5 h-3.5" />
                  </span>
                </CardTitle>
              </CardHeader>
              <CardContent className="p-4 space-y-3">
                {allocationDistribution.bySector.length === 0 ? (
                  <div className="text-center py-8 text-[13px] text-muted-foreground">
                    未录入持仓，无法计算行业配置分布
                  </div>
                ) : (
                  allocationDistribution.bySector.map(s => (
                    <div key={s.sector} className="space-y-1">
                      <div className="flex justify-between text-[13px]">
                        <span className="font-medium text-foreground">{s.sector}</span>
                        <span className="font-mono text-muted-foreground">{s.percent.toFixed(1)}% ({baseCurrency} {s.value.toFixed(0)})</span>
                      </div>
                      <Progress value={s.percent} className="h-1.5" />
                    </div>
                  ))
                )}
              </CardContent>
            </Card>
          </div>

          {/* 组合风险诊断 */}
          <Card className="border-border shadow-xs bg-muted/20">
            <CardHeader className="py-2.5 px-4 border-b border-border flex flex-row items-center justify-between">
              <CardTitle className="text-[13px] font-semibold text-foreground flex items-center gap-1.5">
                <ShieldAlert className="w-4 h-4 text-primary" />
                <span>组合风险</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="p-4 text-[13px] space-y-2 text-foreground/90 leading-relaxed">
              {calculatedHoldings.length === 0 ? (
                <p className="text-muted-foreground">暂无真实持仓，录入后自动呈现集中度与汇率风险。</p>
              ) : (
                <>
                  <p>
                    <strong>集中度：</strong>
                    {calculatedHoldings.some(h => (h.weightPercent || 0) > 30) ? (
                      <span className="text-warning font-medium">单只标的占比超过 30%，个股集中风险显著。</span>
                    ) : (
                      <span>单只标的占比均在 30% 以内，集中度均衡。</span>
                    )}
                  </p>
                  <p>
                    <strong>汇率敏感性：</strong>
                    跨币种资产按实时汇率折算，收益受价格与汇率双向影响。
                  </p>
                  <p>
                    <strong>数据边界：</strong>
                    仅覆盖股票类子组合，不含存款、债券与衍生品。
                  </p>
                </>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* 截图识别导入 Dialog */}
      <Dialog
        open={shotOpen}
        onOpenChange={(o) => {
          setShotOpen(o);
          if (!o) resetShotState();
        }}
      >
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-4xl max-h-[90dvh] overflow-y-auto p-5">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold flex items-center gap-2">
              <Camera className="w-4 h-4 text-primary" />
              截图识别导入
            </DialogTitle>
            <DialogDescription className="text-[12px] text-muted-foreground leading-relaxed">
              由 GLM-4.6V-Flash 多模态模型识别，代码经真实证券/基金基础数据校验；识别结果仅供参考，请核对后导入。模型可能识别错误，以您确认的内容为准。
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            {/* 上传 */}
            <div className="space-y-1.5">
              <Label className="text-[13px] font-medium">1. 选择持仓 / 交易截图（≤ 10MB）</Label>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-border bg-background text-[13px] cursor-pointer hover:bg-muted">
                  <Upload className="w-3.5 h-3.5" />
                  选择图片
                  <input
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleShotFile(e.target.files?.[0])}
                  />
                </label>
                <Button
                  size="sm"
                  className="h-8 text-[13px]"
                  disabled={!shotImage || shotBusy}
                  onClick={handleShotRecognize}
                >
                  {shotBusy ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 mr-1" />}
                  {shotBusy ? '识别中…' : '开始识别'}
                </Button>
                {shotImage && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-8 text-[13px] text-muted-foreground"
                    onClick={resetShotState}
                  >
                    清除
                  </Button>
                )}
              </div>
              {shotImage && (
                <div className="mt-1 rounded border border-border overflow-hidden bg-muted/40">
                  <img src={shotImage} alt="待识别截图预览" className="w-full max-h-56 object-contain" />
                </div>
              )}
            </div>

            {shotErr && (
              <div className="text-[12px] text-destructive bg-destructive/10 border border-destructive/20 rounded px-2.5 py-2">
                {shotErr}
              </div>
            )}

            {/* 预览表 */}
            {shotRows.length > 0 && (
              <div className="space-y-2">
                <div className="text-[12px] text-amber-700 dark:text-amber-400 bg-amber-500/5 border border-amber-500/20 rounded px-2.5 py-2 leading-relaxed">
                  市值/盈亏为截图识别值，仅供参考；系统成本以您确认的「成本价/确认净值」为准，不会把市值当成本。
                  「待确认」表示未能匹配到真实标的，请手动选择后再勾选导入。
                </div>
                <div className="w-full max-w-full overflow-x-auto bg-card border border-border rounded">
                  <Table className="min-w-[980px] text-[13px] [&>div]:max-w-full">
                    <TableHeader className="bg-muted/50">
                      <TableRow>
                        <TableHead className="whitespace-nowrap">资产名称 / 代码</TableHead>
                        <TableHead className="whitespace-nowrap">类型</TableHead>
                        <TableHead className="whitespace-nowrap text-right">数量 / 份额</TableHead>
                        <TableHead className="whitespace-nowrap text-right">成本价 / 确认净值</TableHead>
                        <TableHead className="whitespace-nowrap text-right">现价 / 单位净值</TableHead>
                        <TableHead className="whitespace-nowrap text-right">市值</TableHead>
                        <TableHead className="whitespace-nowrap text-right">盈亏</TableHead>
                        <TableHead className="whitespace-nowrap">匹配状态 / 导入</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {shotRows.map((r) => (
                        <TableRow key={r.key}>
                          <TableCell className="whitespace-nowrap">
                            <div className="font-semibold text-foreground">{r.name || r.rawName || '未命名'}</div>
                            <div className="text-[12px] text-muted-foreground font-mono">
                              {r.code ? `${r.code}${r.rawCode && r.rawCode !== r.code ? `（识别为 ${r.rawCode}）` : ''}` : '代码待确认'}
                            </div>
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <Badge variant="secondary" className="text-[12px] px-1 py-0">{ASSET_TYPE_LABEL[r.assetType]}</Badge>
                            <div className="text-[12px] text-muted-foreground mt-0.5">
                              {r.mode === 'transaction' ? `流水 · ${OP_LABEL[r.operation || ''] || r.operation || '--'}` : '持仓'}
                            </div>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-right">
                            <Input
                              type="number"
                              value={r.quantity}
                              onChange={(e) => patchShotRow(r.key, { quantity: e.target.value })}
                              className="h-7 w-24 text-[13px] font-mono text-right ml-auto"
                              placeholder="数量"
                              min="0"
                              step="any"
                            />
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-right">
                            <Input
                              type="number"
                              value={r.costPrice}
                              onChange={(e) => patchShotRow(r.key, { costPrice: e.target.value })}
                              className="h-7 w-24 text-[13px] font-mono text-right ml-auto"
                              placeholder={r.assetType === 'otc_fund' ? '净值' : '成本'}
                              min="0"
                              step="any"
                            />
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-right font-mono tabular-nums">
                            {r.assetType === 'otc_fund' ? fixed(r.currentPrice, 4) : fixed(r.currentPrice, 2)}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-right font-mono tabular-nums">
                            {money(r.marketValue)}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-right font-mono tabular-nums">
                            {r.profit === null ? '--' : `${r.profit >= 0 ? '+' : ''}${money(r.profit)}`}
                            {r.profitRate !== null && (
                              <div className="text-[12px] text-muted-foreground">
                                {r.profitRate >= 0 ? '+' : ''}{fixed(r.profitRate, 2)}%
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            <div className="flex flex-col gap-1.5 min-w-[190px]">
                              <span className={`text-[12px] ${r.matched ? 'text-stock-down' : 'text-warning dark:text-amber-400'}`}>
                                {r.matchNote}
                              </span>
                              {!r.matched && (
                                <AssetPicker
                                  kind={r.hintKind}
                                  placeholder={r.hintKind === 'fund' ? '搜索真实基金代码 / 名称' : '搜索真实股票代码 / 名称'}
                                  onPick={(v) => patchShotRow(r.key, {
                                    code: v.code.split('.')[0],
                                    name: v.name,
                                    assetType: v.assetType,
                                    matched: true,
                                    matchNote: '已手动选择真实标的',
                                    checked: true,
                                  })}
                                />
                              )}
                              <label className="flex items-center gap-1.5 text-[12px] text-muted-foreground cursor-pointer">
                                <Checkbox
                                  checked={r.checked}
                                  onCheckedChange={(v) => patchShotRow(r.key, { checked: v === true })}
                                  disabled={!r.code}
                                />
                                导入
                              </label>
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setShotOpen(false);
                resetShotState();
              }}
            >
              取消
            </Button>
            <Button
              size="sm"
              disabled={shotImporting || shotRows.filter((r) => r.checked && r.code).length === 0}
              onClick={handleShotImport}
            >
              {shotImporting ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : <Check className="w-3.5 h-3.5 mr-1" />}
              确认导入（{shotRows.filter((r) => r.checked && r.code).length} 条）
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 交易流水 Dialog */}
      <Dialog open={txModalOpen} onOpenChange={(o) => { setTxModalOpen(o); if (!o) resetTxForm(); }}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg max-h-[90dvh] overflow-y-auto p-5">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold">{editingTxId ? '编辑交易流水' : '新增交易流水'}</DialogTitle>
            <DialogDescription className="text-[13px] text-muted-foreground">保存后会按流水重算该标的持仓</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-[13px] font-medium">资产类型</Label>
                <Select value={txForm.asset_type} onValueChange={(v) => setTxForm({ ...txForm, asset_type: v as AssetType })}>
                  <SelectTrigger className="h-8 text-[13px]"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="stock">股票</SelectItem>
                    <SelectItem value="etf">场内 ETF</SelectItem>
                    <SelectItem value="otc_fund">场外基金</SelectItem>
                    <SelectItem value="cash">现金</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-[13px] font-medium">操作类型</Label>
                <Select value={txForm.operation} onValueChange={(v) => setTxForm({ ...txForm, operation: v })}>
                  <SelectTrigger className="h-8 text-[13px]"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {['buy', 'sell', 'add', 'reduce', 'subscribe', 'redeem', 'sip', 'conversion_out', 'conversion_in', 'dividend', 'dividend_reinvest'].map((op) => (
                      <SelectItem key={op} value={op}>{OP_LABEL[op]}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-[13px] font-medium">{txAssetLocked ? '标的' : '搜索并选择标的'}</Label>
              {txAssetLocked ? (
                <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-muted/40 px-3 py-2 text-[13px]">
                  <span className="min-w-0 truncate text-foreground">{txForm.asset_name}</span>
                  <span className="shrink-0 font-mono text-muted-foreground">{txForm.asset_code}</span>
                </div>
              ) : (
                <AssetPicker
                  kind={txForm.asset_type === 'etf' || txForm.asset_type === 'otc_fund' ? 'fund' : 'stock'}
                  onPick={(v) => setTxForm({ ...txForm, asset_code: v.code, asset_name: v.name, asset_type: v.assetType })}
                />
              )}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-[13px] font-medium">交易日期</Label>
                <Input type="date" value={txForm.trade_date} onChange={(e) => setTxForm({ ...txForm, trade_date: e.target.value })} className="text-[13px] h-8" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-[13px] font-medium">成交价 / 确认净值</Label>
                <Input type="number" step="any" value={txForm.price} onChange={(e) => setTxForm({ ...txForm, price: e.target.value })} className="text-[13px] h-8 font-mono" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-[13px] font-medium">数量 / 份额</Label>
                <Input type="number" step="any" value={txForm.quantity} onChange={(e) => setTxForm({ ...txForm, quantity: e.target.value })} className="text-[13px] h-8 font-mono" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-[13px] font-medium">金额</Label>
                <div className="flex gap-1.5">
                  <Input type="number" step="any" value={txForm.amount} onChange={(e) => { setTxForm({ ...txForm, amount: e.target.value }); setTxCalcMsg(''); }} className="text-[13px] h-8 font-mono" />
                  <Button type="button" variant="outline" size="sm" className="h-8 text-[12px] shrink-0 px-2" onClick={handleCalcTxSharesByAmount} disabled={txCalcBusy}>
                    {txCalcBusy ? '查询…' : '按日期算份额'}
                  </Button>
                </div>
                {txCalcMsg && <p className="text-[12px] leading-relaxed text-primary">{txCalcMsg}</p>}
              </div>
              <div className="space-y-1.5">
                <Label className="text-[13px] font-medium">手续费</Label>
                <Input type="number" step="any" value={txForm.fee} onChange={(e) => setTxForm({ ...txForm, fee: e.target.value })} className="text-[13px] h-8 font-mono" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-[13px] font-medium">备注</Label>
                <Input value={txForm.note} onChange={(e) => setTxForm({ ...txForm, note: e.target.value })} className="text-[13px] h-8" />
              </div>
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" size="sm" onClick={() => setTxModalOpen(false)}>取消</Button>
            <Button size="sm" onClick={handleSaveTransaction}>保存流水</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 定投计划 Dialog */}
      <Dialog open={sipModalOpen} onOpenChange={(o) => { setSipModalOpen(o); if (!o) resetSipForm(); }}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg max-h-[90dvh] overflow-y-auto p-5">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold">{editingSipId ? '编辑定投计划' : '新建定投计划'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div className="space-y-1.5">
              <Label className="text-[13px] font-medium">选择基金</Label>
              <AssetPicker kind="fund" onPick={(v) => setSipForm({ ...sipForm, fund_code: v.code, fund_name: v.name })} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-[13px] font-medium">每期金额</Label>
                <Input type="number" step="any" value={sipForm.amount} onChange={(e) => setSipForm({ ...sipForm, amount: e.target.value })} className="text-[13px] h-8 font-mono" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-[13px] font-medium">频率</Label>
                <Select value={sipForm.frequency} onValueChange={(v) => setSipForm({ ...sipForm, frequency: v })}>
                  <SelectTrigger className="h-8 text-[13px]"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="daily">每日</SelectItem>
                    <SelectItem value="weekly">每周</SelectItem>
                    <SelectItem value="monthly">每月</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-[13px] font-medium">执行日（周 1-7 / 月 1-28）</Label>
                <Input type="number" min="1" max="28" value={sipForm.execute_day} onChange={(e) => setSipForm({ ...sipForm, execute_day: e.target.value })} className="text-[13px] h-8 font-mono" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-[13px] font-medium">开始日期</Label>
                <Input type="date" value={sipForm.start_date} onChange={(e) => setSipForm({ ...sipForm, start_date: e.target.value })} className="text-[13px] h-8" />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label className="text-[13px] font-medium">备注</Label>
              <Input value={sipForm.note} onChange={(e) => setSipForm({ ...sipForm, note: e.target.value })} className="text-[13px] h-8" />
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" size="sm" onClick={() => setSipModalOpen(false)}>取消</Button>
            <Button size="sm" onClick={handleSaveSip}>保存计划</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 持仓历史记录弹窗 */}
      <Dialog open={!!historyAsset} onOpenChange={(o) => { if (!o) setHistoryAsset(null); }}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-2xl max-h-[85dvh] overflow-y-auto p-5">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold">历史记录 · {historyAsset?.name}</DialogTitle>
            <DialogDescription className="text-[13px] text-muted-foreground">
              {historyAsset?.symbol} · 以下为该标的的全部交易流水，按日期升序排列；删除流水会自动重算持仓
            </DialogDescription>
          </DialogHeader>

          {(() => {
            const list = transactions
              .filter(t => t.asset_code === historyAsset?.symbol)
              .slice()
              .sort((a, b) => String(a.trade_date).localeCompare(String(b.trade_date)));
            if (list.length === 0) {
              return (
                <div className="py-10 text-center text-[13px] text-muted-foreground">
                  该标的暂无交易流水。可通过「记一笔」补录历史操作。
                </div>
              );
            }
            return (
              <div className="rounded border border-border overflow-x-auto">
                <Table className="text-[13px]">
                  <TableHeader className="bg-muted/50">
                    <TableRow>
                      <TableHead className="whitespace-nowrap">日期</TableHead>
                      <TableHead className="whitespace-nowrap">操作</TableHead>
                      <TableHead className="whitespace-nowrap text-right">价格</TableHead>
                      <TableHead className="whitespace-nowrap text-right">数量</TableHead>
                      <TableHead className="whitespace-nowrap text-right">金额</TableHead>
                      <TableHead className="whitespace-nowrap">备注</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {list.map(t => (
                      <TableRow key={t.id}>
                        <TableCell className="whitespace-nowrap font-mono">{t.trade_date}</TableCell>
                        <TableCell className="whitespace-nowrap">{OP_LABEL[t.operation] || t.operation}</TableCell>
                        <TableCell className="text-right font-mono">{fixed(t.price, 4)}</TableCell>
                        <TableCell className="text-right font-mono">{fixed(t.quantity, 4)}</TableCell>
                        <TableCell className="text-right font-mono">{money(Number(t.amount))}</TableCell>
                        <TableCell className="max-w-[180px] truncate text-muted-foreground">{t.note || '--'}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            );
          })()}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" size="sm" onClick={() => setHistoryAsset(null)}>关闭</Button>
            <Button size="sm" onClick={() => {
              if (historyAsset) openTxForHolding(historyAsset);
              setHistoryAsset(null);
            }}>
              <Plus className="w-3.5 h-3.5 mr-1" />
              记一笔
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 手动添加/编辑持仓 Dialog */}
      <Dialog open={holdingModalOpen} onOpenChange={setHoldingModalOpen}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg p-5">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold text-foreground">
              {editingHoldingId ? '编辑持仓记录' : '手动录入新持仓'}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3.5 py-1">
            {/* 资产类型 */}
            <div className="space-y-1.5">
              <Label className="text-[13px] font-medium">资产类型</Label>
              <Select
                value={holdingForm.assetType}
                onValueChange={(v) => {
                  setHoldingCalcMsg('');
                  setHoldingForm({
                    ...holdingForm,
                    assetType: v as AssetType,
                    symbol: '', name: '', market: MARKET_OF_ASSET[v as AssetType] as MarketCode,
                    currency: 'CNY' as CurrencyCode,
                    sector: v === 'cash' ? '现金' : v === 'stock' ? '见上市公司定期报告' : '公募基金',
                    inputMode: v === 'otc_fund' ? 'amount' : 'shares',
                    amount: '', shares: '', costPrice: '',
                  });
                }}
              >
                <SelectTrigger className="h-8 text-[13px]"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="stock">股票</SelectItem>
                  <SelectItem value="etf">场内 ETF</SelectItem>
                  <SelectItem value="otc_fund">场外基金</SelectItem>
                  <SelectItem value="cash">现金</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {holdingForm.assetType === 'cash' ? (
              <div className="space-y-1.5">
                <Label className="text-[13px] font-medium">现金账户名称</Label>
                <Input
                  placeholder="如：活期存款 / 货币账户"
                  value={holdingForm.name}
                  onChange={(e) => setHoldingForm({ ...holdingForm, name: e.target.value, symbol: 'CASH' })}
                  className="text-[13px] h-9"
                />
              </div>
            ) : (
            <div className="space-y-3.5">
            {/* 股票 / 基金搜索 */}
            {true && (
              <div className="space-y-1.5 relative">
                <Label className="text-[13px] font-medium">搜索标的 (名称 / 代码 / 拼音)</Label>
                <div className="relative">
                  <Search className="absolute left-2.5 top-2.5 w-4 h-4 text-muted-foreground" />
                  <Input
                    placeholder="输入代码或公司名，如 NVDA, 贵州茅台, 0700..."
                    value={searchQuery}
                    onChange={(e) => handleSearchStocks(e.target.value)}
                    className="pl-9 text-[13px] h-9"
                  />
                </div>

                {searchResults.length > 0 && (
                  <div className="absolute z-50 left-0 right-0 top-16 bg-popover border border-border rounded-md shadow-lg max-h-56 overflow-y-auto p-1 text-[13px]">
                    {searchResults.map(s => (
                      <div
                        key={s.symbol}
                        onClick={() => selectStockForHolding(s)}
                        className="p-2 hover:bg-muted rounded cursor-pointer flex items-center justify-between"
                      >
                        <div>
                          <span className="font-semibold text-foreground">{s.name}</span>
                          <span className="text-muted-foreground ml-1.5 font-mono">({s.symbol})</span>
                        </div>
                        <div className="text-right">
                          <Badge variant="outline" className="text-[12px] font-mono mr-1">{s.market}</Badge>
                          <span className="font-mono text-foreground">{s.currency} {s.price.toFixed(2)}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {fundSearchResults.length > 0 && (
                  <div className="absolute z-50 left-0 right-0 top-16 bg-popover border border-border rounded-md shadow-lg max-h-56 overflow-y-auto p-1 text-[13px]">
                    {fundSearchResults.map(f => (
                      <div
                        key={f.code}
                        onClick={() => selectFundForHolding(f)}
                        className="p-2 hover:bg-muted rounded cursor-pointer flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0 truncate">
                          <span className="font-semibold text-foreground">{f.name}</span>
                          <span className="text-muted-foreground ml-1.5 font-mono">({f.code})</span>
                        </div>
                        <div className="text-right shrink-0">
                          <Badge variant="outline" className="text-[12px] font-mono mr-1">{f.fundMarket === 'exchange' ? 'ETF' : '场外'}</Badge>
                          <span className="text-[12px] text-muted-foreground">{f.fundType}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
            </div>
            )}

            {/* 当前选中标的信息 */}
            {holdingForm.symbol && (
              <div className="p-2.5 rounded bg-muted/60 text-[13px] flex items-center justify-between">
                <div>
                  <div className="font-semibold text-foreground">{holdingForm.name}</div>
                  <div className="text-muted-foreground font-mono">{holdingForm.symbol} · 市场: {holdingForm.market} · 行业: {holdingForm.sector}</div>
                </div>
                <Badge variant="secondary" className="font-mono">{holdingForm.currency}</Badge>
              </div>
            )}

            {holdingForm.assetType !== 'cash' && (
              <>
                <div className="space-y-1.5">
                  <Label className="text-[13px] font-medium">买入 / 确认日期</Label>
                  <Input
                    type="date"
                    value={holdingForm.tradeDate}
                    max={todayISO()}
                    onChange={(e) => {
                      setHoldingForm({ ...holdingForm, tradeDate: e.target.value });
                      setHoldingCalcMsg('');
                    }}
                    className="text-[13px] h-9"
                  />
                  <p className="text-[12px] text-muted-foreground leading-relaxed">
                    场外基金按该日期（或此前最近交易日）的单位净值确认份额；股票按该日买入价计入成本。
                  </p>
                </div>

                {(holdingForm.assetType === 'otc_fund' || holdingForm.assetType === 'etf') && (
                  <div className="flex items-center gap-0.5 rounded-md border border-border p-0.5 w-fit">
                    <button
                      type="button"
                      onClick={() => { setHoldingForm({ ...holdingForm, inputMode: 'amount' }); setHoldingCalcMsg(''); }}
                      className={`px-2.5 h-6 rounded text-[12px] transition-colors ${holdingForm.inputMode === 'amount' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}
                    >
                      按金额录入
                    </button>
                    <button
                      type="button"
                      onClick={() => { setHoldingForm({ ...holdingForm, inputMode: 'shares' }); setHoldingCalcMsg(''); }}
                      className={`px-2.5 h-6 rounded text-[12px] transition-colors ${holdingForm.inputMode === 'shares' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}
                    >
                      按份额录入
                    </button>
                  </div>
                )}

                {holdingForm.inputMode === 'amount' && (
                  <div className="space-y-1.5">
                    <Label className="text-[13px] font-medium">买入金额 (CNY)</Label>
                    <div className="flex gap-2">
                      <Input
                        type="number"
                        min="0"
                        step="any"
                        placeholder="如: 10000"
                        value={holdingForm.amount}
                        onChange={(e) => {
                          setHoldingForm({ ...holdingForm, amount: e.target.value });
                          setHoldingCalcMsg('');
                        }}
                        className="text-[13px] h-9 font-mono"
                      />
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-9 text-[13px] shrink-0"
                        onClick={handleCalcSharesByAmount}
                        disabled={holdingCalcBusy || !holdingForm.symbol}
                      >
                        {holdingCalcBusy && <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />}
                        {holdingCalcBusy ? '查询净值…' : '按日期算份额'}
                      </Button>
                    </div>
                    {holdingCalcMsg && (
                      <p className="text-[12px] leading-relaxed rounded px-2 py-1.5 bg-primary/5 border border-primary/20 text-foreground/85">
                        <div className="flex items-center gap-1.5 text-[13px] font-medium text-foreground">
                          <span>确认日 {confirmDateOf(holdingForm.tradeDate || todayISO())}</span>
                          <span className="text-muted-foreground font-normal">· 按当日净值计算份额</span>
                          <span
                            role="img"
                            aria-label="份额确认口径"
                            title="以北京时间 15:00 为界：15:00 前买入按当日净值确认，15:00 后顺延到下一工作日；节假日无法判断时按下一工作日近似。取不到净值时按最近净值计算，也可手动填写确认净值后再保存。"
                            className="inline-flex items-center text-muted-foreground/70 hover:text-foreground cursor-help rounded"
                            tabIndex={0}
                          >
                            <Info className="w-3 h-3" />
                          </span>
                        </div>
                        <div className="text-[12px] text-muted-foreground">{holdingCalcMsg}</div>
                      </p>
                    )}
                  </div>
                )}
              </>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-[13px] font-medium">
                  {holdingForm.assetType === 'cash'
                    ? '持有数量（现金固定为 1）'
                    : holdingForm.assetType === 'otc_fund'
                      ? '持有份额（份）'
                      : '持有数量（股）'}
                </Label>
                <p className="text-[12px] text-muted-foreground leading-relaxed">
                  按金额录入时会自动计算，可手动修正。
                </p>
                <Input
                  type="number"
                  placeholder={holdingForm.assetType === 'otc_fund' ? '如: 1000.5' : '如: 100'}
                  value={holdingForm.shares}
                  onChange={(e) => setHoldingForm({ ...holdingForm, shares: e.target.value })}
                  className="text-[13px] h-9 font-mono"
                  min="0.0001"
                  step="any"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-[13px] font-medium">
                  {holdingForm.assetType === 'cash'
                    ? `现金金额 (${holdingForm.currency})`
                    : holdingForm.assetType === 'otc_fund'
                      ? `申购确认净值 / 平均持有成本 (${holdingForm.currency})`
                      : `买入价格 / 持仓成本价 (${holdingForm.currency})`}
                </Label>
                <Input
                  type="number"
                  placeholder={holdingForm.assetType === 'otc_fund' ? '如: 1.0325' : '如: 120.50'}
                  value={holdingForm.costPrice}
                  onChange={(e) => setHoldingForm({ ...holdingForm, costPrice: e.target.value })}
                  className="text-[13px] h-9 font-mono"
                  min="0"
                  step="any"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-[13px] font-medium">个人投资备忘备注 (选填)</Label>
              <Input
                placeholder="如: 长期核心价值底仓，定期定投"
                value={holdingForm.notes}
                onChange={(e) => setHoldingForm({ ...holdingForm, notes: e.target.value })}
                className="text-[13px] h-9"
              />
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" size="sm" onClick={() => setHoldingModalOpen(false)}>
              取消
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (!holdingForm.symbol || !holdingForm.name) { toast.error('请先选择标的'); return; }
                setHoldingModalOpen(false);
                openTxForHolding({
                  symbol: holdingForm.symbol,
                  name: holdingForm.name,
                  assetType: holdingForm.assetType,
                  costPrice: Number(holdingForm.costPrice) || 0,
                });
              }}
            >
              <ReceiptText className="w-3.5 h-3.5 mr-1" />
              记一笔
            </Button>
            <Button size="sm" onClick={handleSaveHolding}>
              确认保存持仓
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 搜索添加自选股 Dialog */}
      <Dialog open={watchlistModalOpen} onOpenChange={setWatchlistModalOpen}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-md p-5">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold text-foreground">搜索股票加入自选列表</DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-1">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="搜索标的，如 AAPL, 腾讯, 比亚迪..."
                value={searchQuery}
                onChange={(e) => handleSearchStocks(e.target.value)}
                className="pl-9 text-[13px] h-9"
              />
            </div>

            <div className="max-h-60 overflow-y-auto space-y-1 pr-1">
              {(searchResults.length > 0 ? searchResults : PRESET_STOCKS.slice(0, 8)).map(s => {
                const alreadyIn = watchlist.some(w => w.symbol.toUpperCase() === s.symbol.toUpperCase());
                return (
                  <div
                    key={s.symbol}
                    className="p-2.5 rounded border border-border hover:bg-muted/40 flex items-center justify-between text-[13px]"
                  >
                    <div>
                      <div className="font-semibold text-foreground">{s.name}</div>
                      <div className="text-[12px] text-muted-foreground font-mono">{s.symbol} · {s.market} · {s.sector}</div>
                    </div>
                    <Button
                      variant={alreadyIn ? "secondary" : "outline"}
                      size="sm"
                      className="h-7 text-[13px] px-2.5"
                      disabled={alreadyIn}
                      onClick={() => handleAddToWatchlist(s)}
                    >
                      {alreadyIn ? <Check className="w-3.5 h-3.5 mr-1" /> : <Plus className="w-3.5 h-3.5 mr-1" />}
                      {alreadyIn ? '已在自选' : '加自选'}
                    </Button>
                  </div>
                );
              })}
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* 定投执行历史 */}
      <Dialog open={!!execHistoryPlan} onOpenChange={(open) => { if (!open) setExecHistoryPlan(null); }}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg p-5 max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold text-foreground">
              执行历史{execHistoryPlan ? ` · ${execHistoryPlan.fund_name}` : ''}
            </DialogTitle>
            <DialogDescription className="text-[13px] text-muted-foreground">
              仅展示该计划的定投执行记录，净值取自公开基金净值接口
            </DialogDescription>
          </DialogHeader>
          {execHistoryLoading ? (
            <div className="py-6 flex items-center justify-center gap-2 text-[13px] text-muted-foreground">
              <Loader2 className="w-4 h-4 animate-spin" />加载中…
            </div>
          ) : execHistoryRows.length === 0 ? (
            <div className="py-6 text-center text-[13px] text-muted-foreground">暂无执行记录</div>
          ) : (
            <div className="w-full max-w-full overflow-x-auto rounded-md border border-border bg-card">
              <Table className="[&>div]:max-w-full min-w-max">
                <TableHeader>
                  <TableRow>
                    <TableHead className="whitespace-nowrap text-[12px] px-3">执行日期</TableHead>
                    <TableHead className="whitespace-nowrap text-[12px] px-3 text-right">投入金额</TableHead>
                    <TableHead className="whitespace-nowrap text-[12px] px-3 text-right">成交净值</TableHead>
                    <TableHead className="whitespace-nowrap text-[12px] px-3 text-right">获得份额</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {execHistoryRows.map((r) => (
                    <TableRow key={r.id}>
                      <TableCell className="whitespace-nowrap text-[12px] px-3 font-mono">{String(r.trade_date || '').slice(0, 10)}</TableCell>
                      <TableCell className="whitespace-nowrap text-[12px] px-3 text-right font-mono">¥{money(Number(r.amount || 0))}</TableCell>
                      <TableCell className="whitespace-nowrap text-[12px] px-3 text-right font-mono">{r.price != null ? Number(r.price).toFixed(4) : '—'}</TableCell>
                      <TableCell className="whitespace-nowrap text-[12px] px-3 text-right font-mono">{r.quantity != null ? Number(r.quantity).toFixed(2) : '—'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setExecHistoryPlan(null)}>关闭</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 记一笔清仓 Dialog */}
      <Dialog open={cpModalOpen} onOpenChange={setCpModalOpen}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-md p-5 max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold text-foreground">记一笔清仓</DialogTitle>
            <DialogDescription className="text-[13px] text-muted-foreground">
              清仓收益 =（卖出价 − 平均成本）× 份额
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-1">
            <div ref={cpBoxRef} className="relative">
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="cp-code" className="text-[13px]">代码</Label>
                  <Input
                    id="cp-code"
                    className="h-9 text-[13px]"
                    value={cpForm.code}
                    placeholder="输入代码或名称搜索"
                    autoComplete="off"
                    onChange={(e) => {
                      setCpForm((f) => ({ ...f, code: e.target.value }));
                      setCpSuggestOpen(true);
                    }}
                    onFocus={() => { if (cpForm.code || cpForm.name) setCpSuggestOpen(true); }}
                    onKeyDown={handleCpHitKey}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="cp-name" className="text-[13px]">名称</Label>
                  <Input
                    id="cp-name"
                    className="h-9 text-[13px]"
                    value={cpForm.name}
                    placeholder="输入名称搜索"
                    autoComplete="off"
                    onChange={(e) => {
                      setCpForm((f) => ({ ...f, name: e.target.value }));
                      setCpSuggestOpen(true);
                    }}
                    onFocus={() => { if (cpForm.code || cpForm.name) setCpSuggestOpen(true); }}
                    onKeyDown={handleCpHitKey}
                  />
                </div>
              </div>
              {cpSuggestOpen && cpSuggest.length > 0 && (
                <div className="absolute left-0 right-0 top-full z-50 mt-1 max-h-56 overflow-y-auto rounded-md border border-border bg-popover shadow-lg">
                  {cpSuggest.map((s, i) => (
                    <button
                      key={`${s.code}-${i}`}
                      type="button"
                      onMouseDown={(e) => { e.preventDefault(); applyCpHit(s); }}
                      onMouseEnter={() => setCpSuggestIdx(i)}
                      className={`w-full text-left px-2.5 py-1.5 text-[12px] flex items-center justify-between gap-2 transition-colors ${i === cpSuggestIdx ? 'bg-primary/10 text-primary' : 'hover:bg-muted'}`}
                    >
                      <span className="truncate">{s.name}</span>
                      <span className="shrink-0 font-mono text-[11px] text-muted-foreground">{s.code} · {s.market}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-1">
              <Label htmlFor="cp-type" className="text-[13px]">类型</Label>
              <Select value={cpForm.asset_type} onValueChange={(v) => setCpForm((f) => ({ ...f, asset_type: v as 'stock' | 'etf' | 'fund' }))}>
                <SelectTrigger id="cp-type" className="h-9 text-[13px]"><SelectValue placeholder="选择类型" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="stock">股票</SelectItem>
                  <SelectItem value="etf">场内 ETF</SelectItem>
                  <SelectItem value="fund">场外基金</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <Label htmlFor="cp-date" className="text-[13px]">卖出日期</Label>
                <Input id="cp-date" type="date" className="h-9 text-[13px]" value={cpForm.close_date} onChange={(e) => setCpForm((f) => ({ ...f, close_date: e.target.value }))} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cp-price" className="text-[13px]">卖出价</Label>
                <Input id="cp-price" type="number" step="0.0001" min="0" className="h-9 text-[13px]" value={cpForm.close_price} onChange={(e) => { cpTouchedRef.current.close_price = true; setCpForm((f) => ({ ...f, close_price: e.target.value })); }} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cp-amount" className="text-[13px]">卖出金额</Label>
                <Input id="cp-amount" type="number" step="0.01" min="0" className="h-9 text-[13px]" value={cpForm.close_amount} placeholder="如 12000" onChange={(e) => { cpTouchedRef.current.close_amount = true; setCpForm((f) => ({ ...f, close_amount: e.target.value })); setCpCalcMsg(''); }} />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 w-full text-[12px] mt-1"
                  onClick={handleCalcCpSharesByDate}
                  disabled={cpCalcBusy || !cpForm.code.trim()}
                >
                  {cpCalcBusy && <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />}
                  {cpCalcBusy ? '查询净值…' : '按日期算份额'}
                </Button>
                {cpCalcMsg && (
                  <div className="text-[11px] leading-relaxed text-warning">{cpCalcMsg}</div>
                )}
                {(() => {
                  const price = Number(cpForm.close_price);
                  const amount = Number(cpForm.close_amount);
                  const sh = Number(cpForm.shares);
                  if (!(amount > 0) || !(sh > 0)) return null;
                  if (price > 0) {
                    return <div className="text-[11px] text-muted-foreground/80">按份额折算 ¥{money(price * sh)}，以卖出价为准</div>;
                  }
                  return <div className="text-[11px] text-muted-foreground/80">按份额折算卖出价 {(amount / sh).toFixed(4)}</div>;
                })()}
              </div>
              <div className="space-y-1">
                <Label htmlFor="cp-shares" className="text-[13px]">份额 / 数量</Label>
                <Input id="cp-shares" type="number" step="0.0001" min="0" className="h-9 text-[13px]" value={cpForm.shares} onChange={(e) => { cpTouchedRef.current.shares = true; setCpForm((f) => ({ ...f, shares: e.target.value })); }} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cp-cost" className="text-[13px]">平均成本</Label>
                <Input id="cp-cost" type="number" step="0.0001" min="0" className="h-9 text-[13px]" value={cpForm.avg_cost} onChange={(e) => { cpTouchedRef.current.avg_cost = true; setCpForm((f) => ({ ...f, avg_cost: e.target.value })); }} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cp-total-cost" className="text-[13px]">买入总金额</Label>
                <Input id="cp-total-cost" type="number" step="0.01" min="0" className="h-9 text-[13px]" value={cpForm.total_cost} placeholder="如 800" onChange={(e) => { cpTouchedRef.current.total_cost = true; setCpForm((f) => ({ ...f, total_cost: e.target.value })); }} />
                {Number(cpForm.total_cost) > 0 && Number(cpForm.close_amount) > 0 && (
                  <div className="text-[11px] text-muted-foreground/80">按买入总金额计算</div>
                )}
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="cp-note" className="text-[13px]">备注</Label>
              <Input id="cp-note" className="h-9 text-[13px]" value={cpForm.note} onChange={(e) => setCpForm((f) => ({ ...f, note: e.target.value }))} />
            </div>

            {(() => {
              const typed = Number(cpForm.close_price);
              const amount = Number(cpForm.close_amount);
              const totalCost = Number(cpForm.total_cost);
              const ac = Number(cpForm.avg_cost);
              const sh = Number(cpForm.shares);
              const sellAmount = amount > 0 ? amount : (typed > 0 && sh > 0 ? typed * sh : 0);
              const buyAmount = totalCost > 0 ? totalCost : (ac > 0 && sh > 0 ? ac * sh : 0);
              if (!(sellAmount > 0) || !(buyAmount > 0)) return null;
              const pnl = sellAmount - buyAmount;
              const ret = (pnl / buyAmount) * 100;
              const derived = amount <= 0 || totalCost <= 0;
              return (
                <div className="rounded-md bg-muted/40 px-3 py-2 text-[12px] text-muted-foreground">
                  预计清仓收益 <span className={`font-mono ${pnl >= 0 ? 'text-stock-up' : 'text-stock-down'}`}>{pnl >= 0 ? '+' : '-'}¥{money(Math.abs(pnl))}</span>
                  <span className={`ml-2 font-mono ${pnl >= 0 ? 'text-stock-up' : 'text-stock-down'}`}>{ret >= 0 ? '+' : ''}{ret.toFixed(2)}%</span>
                  <span className="ml-2 text-muted-foreground/70">{derived ? '按价格×份额折算' : '按卖出金额与买入总金额计算'}</span>
                </div>
              );
            })()}
          </div>
          <DialogFooter className="gap-2">
            <Button variant="outline" size="sm" onClick={() => setCpModalOpen(false)}>取消</Button>
            <Button size="sm" onClick={handleSaveClosed} disabled={cpBusy}>
              {cpBusy ? <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" /> : null}
              保存
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 删除清仓记录确认 */}
      <AlertDialog open={!!cpDeleteId} onOpenChange={(open) => { if (!open) setCpDeleteId(null); }}>
        <AlertDialogContent className="max-w-[calc(100%-2rem)] md:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base">删除清仓记录</AlertDialogTitle>
            <AlertDialogDescription className="text-[13px] text-muted-foreground">
              删除后该清仓记录不可恢复，分析结果将同步移除。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteClosed}>确认删除</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 个股详情弹窗（股票 / 场内 ETF） */}
      <Dialog open={!!stockDetail} onOpenChange={(open) => { if (!open) setStockDetail(null); }}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base flex items-center gap-2 min-w-0">
              <span className="truncate">{stockDetail?.name || '个股详情'}</span>
              <span className="num text-[13px] font-normal text-muted-foreground shrink-0">{stockDetail?.code}</span>
            </DialogTitle>
            <DialogDescription className="text-[12px] text-muted-foreground">
              公开行情（盘后/延迟）· 数据来源：腾讯财经公开行情接口
            </DialogDescription>
          </DialogHeader>

          {stockDetailLoading ? (
            <div className="py-12 flex items-center justify-center text-[13px] text-muted-foreground">
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />加载行情…
            </div>
          ) : (() => {
            const item = stockDetailData?.quote?.available ? stockDetailData.quote.item : null;
            const latest = stockDetailData?.fundamentals?.available ? stockDetailData.fundamentals.latest : null;
            const announcements = stockDetailData?.announcements?.available && Array.isArray(stockDetailData.announcements.items)
              ? stockDetailData.announcements.items.slice(0, 5)
              : [];
            if (!item) {
              return (
                <div className="py-10 text-center text-[13px] text-muted-foreground">
                  该标的公开行情暂不可用，请稍后重试。
                </div>
              );
            }
            const chg = Number(item.changePercent);
            const chgAmt = Number(item.changeAmount);
            const up = Number.isFinite(chg) ? chg >= 0 : true;
            const metrics: string[][] = [
              ['昨收', fixed(item.prevClose)],
              ['今开', fixed(item.openPrice)],
              ['最高', fixed(item.highPrice)],
              ['最低', fixed(item.lowPrice)],
              ['市盈率(PE)', Number.isFinite(Number(item.peRatio)) && Number(item.peRatio) > 0 ? `${Number(item.peRatio).toFixed(2)} 倍` : ''],
              ['市净率(PB)', Number.isFinite(Number(item.pbRatio)) && Number(item.pbRatio) > 0 ? `${Number(item.pbRatio).toFixed(2)} 倍` : ''],
              ['总市值', Number.isFinite(Number(item.marketCap)) && Number(item.marketCap) > 0 ? `${(Number(item.marketCap) / 1e8).toFixed(2)} 亿` : ''],
              ['所属行业', item.sector && !/见上市公司定期报告/.test(String(item.sector)) ? String(item.sector) : ''],
            ].filter((row) => Boolean(row[1]));

            return (
              <div className="space-y-4">
                <div className="flex items-end gap-3">
                  <div className={`num text-2xl font-semibold ${up ? 'text-stock-up' : 'text-stock-down'}`}>{fixed(item.price)}</div>
                  <div className={`num text-[13px] mb-1 ${up ? 'text-stock-up' : 'text-stock-down'}`}>
                    {Number.isFinite(chg) ? `${chg >= 0 ? '+' : ''}${chg.toFixed(2)}%` : '--'}
                    {Number.isFinite(chgAmt) ? `　${chgAmt >= 0 ? '+' : ''}${chgAmt.toFixed(2)}` : ''}
                  </div>
                </div>

                {metrics.length > 0 && (
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                    {metrics.map(([label, value]: string[]) => (
                      <div key={label} className="rounded-md border border-border bg-muted/30 px-2.5 py-2 min-w-0">
                        <div className="text-[11px] text-muted-foreground truncate">{label}</div>
                        <div className="num text-[13px] font-medium text-foreground mt-0.5 truncate">{value}</div>
                      </div>
                    ))}
                  </div>
                )}

                {latest && (
                  <div className="rounded-md border border-border px-3 py-2 text-[12px] text-muted-foreground space-y-1">
                    <div className="text-foreground font-medium text-[13px]">最新定期报告</div>
                    <div className="num">
                      {latest.reportTitle || latest.reportDate || '—'}
                      {Number.isFinite(Number(latest.revenue)) ? ` · 营收 ${(Number(latest.revenue) / 1e8).toFixed(2)} 亿` : ''}
                      {Number.isFinite(Number(latest.netProfit)) ? ` · 净利 ${(Number(latest.netProfit) / 1e8).toFixed(2)} 亿` : ''}
                    </div>
                  </div>
                )}

                {announcements.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[13px] font-medium text-foreground">最新公告</div>
                    {announcements.map((a: any, i: number) => (
                      <div key={i} className="text-[12px] text-muted-foreground flex items-start gap-2 min-w-0">
                        <span className="num shrink-0">{String(a.date || a.noticeDate || '').slice(0, 10)}</span>
                        <span className="min-w-0 break-words">{a.title || a.name || '—'}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="text-[11px] text-muted-foreground/80 pt-1 border-t border-border/50">
                  行情为公开接口盘后/延迟数据，非实时逐笔；以上内容不构成投资建议。
                </div>
              </div>
            );
          })()}
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setStockDetail(null)}>关闭</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 基金详情（持仓页内打开，挂载在页面最外层） */}
      <FundDetailDialog
        code={fundDetailCode}
        open={!!fundDetailCode}
        onOpenChange={(o: boolean) => { if (!o) setFundDetailCode(null); }}
        holdingShares={null}
        onRecord={(asset) => {
          setFundDetailCode(null);
          setEditingHoldingId(null);
          setHoldingForm((f) => ({
            ...f,
            symbol: asset.code,
            name: asset.name,
            assetType: 'otc_fund',
            market: 'CN_A',
            currency: 'CNY',
            tradeDate: todayISO(),
          }));
          setHoldingModalOpen(true);
        }}
        onOpenStock={(cd: string, nm: string) => {
          setFundDetailCode(null);
          const d = String(cd || '').replace(/\D/g, '').slice(0, 6);
          if (d.length === 6) setStockDetail({ code: d, name: nm });
          else navigate('/markets');
        }}
      />
    </div>
  );
};
