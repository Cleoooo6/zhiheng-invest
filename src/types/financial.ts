export type MarketCode = 'US' | 'CN_A' | 'HK' | 'JP' | 'EU' | 'CN_EXCH' | 'CN_OTC' | 'CASH';

export type CurrencyCode = 'USD' | 'CNY' | 'HKD' | 'JPY' | 'EUR';

export interface StockInfo {
  symbol: string;
  name: string;
  market: MarketCode;
  currency: CurrencyCode;
  sector: string;
  price: number;
  changeAmount: number;
  changePercent: number;
  openPrice?: number;
  highPrice?: number;
  lowPrice?: number;
  prevClose?: number;
  volume?: number;
  turnover?: number;
  peRatio?: number;
  pbRatio?: number;
  marketCap?: number;
  status: 'open' | 'closed' | 'delayed' | 'unavailable';
  isDelayed: boolean;
  delayDescription: string;
  dataSource: string;
  updatedAt: string;
}

export interface HoldingRecord {
  id: string;
  user_id: string;
  symbol: string;
  name: string;
  market: MarketCode;
  sector: string;
  currency: CurrencyCode;
  shares: number;
  cost_price: number;
  last_price: number;
  last_price_updated_at: string;
  is_delayed: boolean;
  notes: string;
  opened_at?: string | null;
  created_at: string;
  updated_at: string;
  // 计算属性
  marketValue?: number; // 原币种持仓市值
  marketValueInBase?: number; // 折算基准币种市值
  totalCostInBase?: number;
  todayProfitInBase?: number;
  totalProfitInBase?: number;
  returnRate?: number;
  weightPercent?: number;
}

export interface WatchlistRecord {
  id: string;
  user_id: string;
  symbol: string;
  name: string;
  market: MarketCode;
  currency: CurrencyCode;
  notes: string;
  created_at: string;
  // 关联实时/最新可用行情
  quote?: StockInfo;
}

export interface MarketIndexItem {
  symbol: string;
  name: string;
  market: MarketCode;
  price: number;
  changeAmount: number;
  changePercent: number;
  status: 'open' | 'closed' | 'delayed' | 'unavailable';
  isDelayed: boolean;
  delayDescription: string;
  dataSource: string;
  updatedAt: string;
}

export interface MarketNewsItem {
  id: string;
  title: string;
  summary: string;
  content?: string;
  source: string;
  market: string;
  related_symbols: string[];
  published_at: string;
  sentiment: 'bullish' | 'bearish' | 'neutral';
  impact_analysis?: string;
}

export interface FXRateMap {
  [pair: string]: {
    from: CurrencyCode;
    to: CurrencyCode;
    rate: number;
    updatedAt: string;
  };
}

export interface APIConfigStatus {
  configured: boolean;
  provider: string;
  coverage: string[];
  missingKeys: string[];
  statusText: string;
  lastCheckedAt: string;
}

export interface CompanyFundamental {
  symbol: string;
  name: string;
  market: MarketCode;
  sector: string;
  businessDescription: string;
  marketCapText: string;
  peRatio: number;
  pbRatio: number;
  revenueTtm: string;
  netIncomeTtm: string;
  grossMargin: string;
  operatingCashFlow: string;
  debtToAssetRatio: string;
  dividendYield: string;
  growthTrends: string;
  keyRisks: string[];
  dataSource: string;
  updatedAt: string;
  isMockOrCached: boolean;
}
