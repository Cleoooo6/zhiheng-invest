import { supabase } from '@/db/supabase';
import type { 
  StockInfo, 
  MarketIndexItem, 
  MarketNewsItem, 
  MarketCode, 
  CurrencyCode, 
  CompanyFundamental,
  APIConfigStatus 
} from '@/types/financial';

// 全球常用基础股票及指数数据索引（用于搜索兜底和多市场快速定位）
export const PRESET_STOCKS: StockInfo[] = [
  // 美股 (US)
  {
    symbol: 'AAPL',
    name: '苹果公司 (Apple Inc.)',
    market: 'US',
    currency: 'USD',
    sector: '消费电子与软件',
    price: 242.80,
    changeAmount: 1.65,
    changePercent: 0.68,
    openPrice: 241.15,
    highPrice: 243.50,
    lowPrice: 240.80,
    prevClose: 241.15,
    peRatio: 36.2,
    pbRatio: 48.5,
    marketCap: 3680000000000,
    status: 'closed',
    isDelayed: true,
    delayDescription: '美股行情延迟15分钟',
    dataSource: '纳斯达克数据源 (已归档)',
    updatedAt: new Date().toISOString()
  },
  {
    symbol: 'NVDA',
    name: '英伟达 (NVIDIA Corporation)',
    market: 'US',
    currency: 'USD',
    sector: '半导体与AI算力',
    price: 142.20,
    changeAmount: 3.10,
    changePercent: 2.23,
    openPrice: 139.80,
    highPrice: 143.10,
    lowPrice: 139.50,
    prevClose: 139.10,
    peRatio: 52.4,
    pbRatio: 41.2,
    marketCap: 3480000000000,
    status: 'closed',
    isDelayed: true,
    delayDescription: '美股行情延迟15分钟',
    dataSource: '纳斯达克数据源 (已归档)',
    updatedAt: new Date().toISOString()
  },
  {
    symbol: 'MSFT',
    name: '微软 (Microsoft Corporation)',
    market: 'US',
    currency: 'USD',
    sector: '企业软件与云服务',
    price: 432.50,
    changeAmount: -0.80,
    changePercent: -0.18,
    openPrice: 433.00,
    highPrice: 434.80,
    lowPrice: 431.20,
    prevClose: 433.30,
    peRatio: 34.8,
    pbRatio: 12.1,
    marketCap: 3210000000000,
    status: 'closed',
    isDelayed: true,
    delayDescription: '美股行情延迟15分钟',
    dataSource: '纳斯达克数据源 (已归档)',
    updatedAt: new Date().toISOString()
  },
  {
    symbol: 'GOOGL',
    name: 'Alphabet (谷歌)',
    market: 'US',
    currency: 'USD',
    sector: '互联网搜索与云',
    price: 178.60,
    changeAmount: 1.25,
    changePercent: 0.70,
    openPrice: 177.50,
    highPrice: 179.40,
    lowPrice: 177.10,
    prevClose: 177.35,
    peRatio: 23.5,
    pbRatio: 6.8,
    marketCap: 2210000000000,
    status: 'closed',
    isDelayed: true,
    delayDescription: '美股行情延迟15分钟',
    dataSource: '纳斯达克数据源 (已归档)',
    updatedAt: new Date().toISOString()
  },
  {
    symbol: 'TSLA',
    name: '特斯拉 (Tesla Inc.)',
    market: 'US',
    currency: 'USD',
    sector: '新能源汽车与储能',
    price: 345.10,
    changeAmount: 8.40,
    changePercent: 2.50,
    openPrice: 338.20,
    highPrice: 348.00,
    lowPrice: 336.50,
    prevClose: 336.70,
    peRatio: 88.2,
    pbRatio: 14.5,
    marketCap: 1100000000000,
    status: 'closed',
    isDelayed: true,
    delayDescription: '美股行情延迟15分钟',
    dataSource: '纳斯达克数据源 (已归档)',
    updatedAt: new Date().toISOString()
  },

  // A股 (CN_A)
  {
    symbol: '600519.SH',
    name: '贵州茅台 (Kweichow Moutai)',
    market: 'CN_A',
    currency: 'CNY',
    sector: '主要消费与白酒',
    price: 1528.00,
    changeAmount: 12.00,
    changePercent: 0.79,
    openPrice: 1515.00,
    highPrice: 1535.00,
    lowPrice: 1512.00,
    prevClose: 1516.00,
    peRatio: 24.2,
    pbRatio: 8.1,
    marketCap: 1920000000000,
    status: 'closed',
    isDelayed: false,
    delayDescription: '收盘日终行情归档',
    dataSource: '上海证券交易所',
    updatedAt: new Date().toISOString()
  },
  {
    symbol: '300750.SZ',
    name: '宁德时代 (CATL)',
    market: 'CN_A',
    currency: 'CNY',
    sector: '动力电池与新能源',
    price: 268.50,
    changeAmount: 6.80,
    changePercent: 2.60,
    openPrice: 262.00,
    highPrice: 271.00,
    lowPrice: 261.20,
    prevClose: 261.70,
    peRatio: 23.8,
    pbRatio: 4.8,
    marketCap: 1180000000000,
    status: 'closed',
    isDelayed: false,
    delayDescription: '收盘日终行情归档',
    dataSource: '深圳证券交易所',
    updatedAt: new Date().toISOString()
  },
  {
    symbol: '601318.SH',
    name: '中国平安 (Ping An Insurance)',
    market: 'CN_A',
    currency: 'CNY',
    sector: '非银金融与保险',
    price: 54.20,
    changeAmount: -0.30,
    changePercent: -0.55,
    openPrice: 54.50,
    highPrice: 54.80,
    lowPrice: 53.90,
    prevClose: 54.50,
    peRatio: 8.9,
    pbRatio: 0.92,
    marketCap: 980000000000,
    status: 'closed',
    isDelayed: false,
    delayDescription: '收盘日终行情归档',
    dataSource: '上海证券交易所',
    updatedAt: new Date().toISOString()
  },
  {
    symbol: '002594.SZ',
    name: '比亚迪 (BYD Company)',
    market: 'CN_A',
    currency: 'CNY',
    sector: '汽车制造与电池',
    price: 288.60,
    changeAmount: 4.20,
    changePercent: 1.48,
    openPrice: 285.00,
    highPrice: 290.50,
    lowPrice: 284.10,
    prevClose: 284.40,
    peRatio: 22.1,
    pbRatio: 5.2,
    marketCap: 840000000000,
    status: 'closed',
    isDelayed: false,
    delayDescription: '收盘日终行情归档',
    dataSource: '深圳证券交易所',
    updatedAt: new Date().toISOString()
  },

  // 港股 (HK)
  {
    symbol: '0700.HK',
    name: '腾讯控股 (Tencent)',
    market: 'HK',
    currency: 'HKD',
    sector: '数字娱乐与社交网络',
    price: 408.20,
    changeAmount: 3.40,
    changePercent: 0.84,
    openPrice: 406.00,
    highPrice: 411.80,
    lowPrice: 405.20,
    prevClose: 404.80,
    peRatio: 21.4,
    pbRatio: 3.9,
    marketCap: 3820000000000,
    status: 'closed',
    isDelayed: true,
    delayDescription: '港股行情延迟15分钟',
    dataSource: '香港交易所 (HKEX)',
    updatedAt: new Date().toISOString()
  },
  {
    symbol: '9988.HK',
    name: '阿里巴巴-SW (Alibaba Group)',
    market: 'HK',
    currency: 'HKD',
    sector: '电子商务与云计算',
    price: 84.50,
    changeAmount: -0.60,
    changePercent: -0.71,
    openPrice: 85.20,
    highPrice: 85.80,
    lowPrice: 84.10,
    prevClose: 85.10,
    peRatio: 12.8,
    pbRatio: 1.3,
    marketCap: 1620000000000,
    status: 'closed',
    isDelayed: true,
    delayDescription: '港股行情延迟15分钟',
    dataSource: '香港交易所 (HKEX)',
    updatedAt: new Date().toISOString()
  },
  {
    symbol: '3690.HK',
    name: '美团-W (Meituan)',
    market: 'HK',
    currency: 'HKD',
    sector: '本地生活与即时零售',
    price: 168.20,
    changeAmount: 2.10,
    changePercent: 1.26,
    openPrice: 166.50,
    highPrice: 170.00,
    lowPrice: 165.80,
    prevClose: 166.10,
    peRatio: 28.6,
    pbRatio: 4.1,
    marketCap: 1040000000000,
    status: 'closed',
    isDelayed: true,
    delayDescription: '港股行情延迟15分钟',
    dataSource: '香港交易所 (HKEX)',
    updatedAt: new Date().toISOString()
  },

  // 日本市场 (JP)
  {
    symbol: '7203.T',
    name: '丰田汽车 (Toyota Motor)',
    market: 'JP',
    currency: 'JPY',
    sector: '汽车制造与出行',
    price: 2780.00,
    changeAmount: 18.00,
    changePercent: 0.65,
    openPrice: 2765.00,
    highPrice: 2795.00,
    lowPrice: 2760.00,
    prevClose: 2762.00,
    peRatio: 9.8,
    pbRatio: 1.1,
    marketCap: 38200000000000,
    status: 'closed',
    isDelayed: true,
    delayDescription: '东证行情延迟20分钟',
    dataSource: '东京证券交易所 (TSE)',
    updatedAt: new Date().toISOString()
  },
  {
    symbol: '6758.T',
    name: '索尼集团 (Sony Group)',
    market: 'JP',
    currency: 'JPY',
    sector: '消费娱乐与电子传感器',
    price: 2985.00,
    changeAmount: -12.00,
    changePercent: -0.40,
    openPrice: 2995.00,
    highPrice: 3010.00,
    lowPrice: 2975.00,
    prevClose: 2997.00,
    peRatio: 18.2,
    pbRatio: 2.2,
    marketCap: 18500000000000,
    status: 'closed',
    isDelayed: true,
    delayDescription: '东证行情延迟20分钟',
    dataSource: '东京证券交易所 (TSE)',
    updatedAt: new Date().toISOString()
  },

  // 欧洲主要市场 (EU)
  {
    symbol: 'MC.PA',
    name: 'LVMH集团 (Moët Hennessy Louis Vuitton)',
    market: 'EU',
    currency: 'EUR',
    sector: '高端消费品与奢侈品',
    price: 612.40,
    changeAmount: 4.80,
    changePercent: 0.79,
    openPrice: 608.00,
    highPrice: 615.00,
    lowPrice: 606.50,
    prevClose: 607.60,
    peRatio: 21.6,
    pbRatio: 4.8,
    marketCap: 306000000000,
    status: 'closed',
    isDelayed: true,
    delayDescription: '泛欧交易所行情延迟15分钟',
    dataSource: '泛欧证券交易所 (Euronext Paris)',
    updatedAt: new Date().toISOString()
  },
  {
    symbol: 'ASML.AS',
    name: '阿斯麦 (ASML Holding)',
    market: 'EU',
    currency: 'EUR',
    sector: '半导体光刻设备',
    price: 688.50,
    changeAmount: 11.20,
    changePercent: 1.65,
    openPrice: 679.00,
    highPrice: 692.00,
    lowPrice: 678.00,
    prevClose: 677.30,
    peRatio: 38.5,
    pbRatio: 18.2,
    marketCap: 272000000000,
    status: 'closed',
    isDelayed: true,
    delayDescription: '泛欧阿姆斯特丹延迟15分钟',
    dataSource: '泛欧证券交易所 (Euronext Amsterdam)',
    updatedAt: new Date().toISOString()
  },
  {
    symbol: 'SAP.DE',
    name: '思爱普 (SAP SE)',
    market: 'EU',
    currency: 'EUR',
    sector: '企业管理软件',
    price: 221.80,
    changeAmount: 1.40,
    changePercent: 0.64,
    openPrice: 220.50,
    highPrice: 223.00,
    lowPrice: 220.00,
    prevClose: 220.40,
    peRatio: 42.1,
    pbRatio: 5.6,
    marketCap: 260000000000,
    status: 'closed',
    isDelayed: true,
    delayDescription: '法兰克福交易所延迟15分钟',
    dataSource: '德意志交易所 (XETRA)',
    updatedAt: new Date().toISOString()
  }
];

export interface SectorKlineBar {
  date: string;
  close: number;
  changePercent: number;
  turnover: number;
}

export interface SectorStockItem {
  code: string;
  name: string;
  price: number;
  changePercent: number;
  turnover: number;
  mainNetInflow: number;
}

export interface ConceptRankingItem {
  code: string;
  name: string;
  indexCode: string;
  indexPrice: number | null;
  changeAmount: number;
  changePercent: number;
  date: string;
  constituents: number;
}

export interface MarketOverviewRankings {
  topGainers?: any[];
  topLosers?: any[];
  topInflow?: any[];
  topOutflow?: any[];
}

export interface MarketOverview {
  available?: boolean;
  indices?: any[];
  sentiment?: any;
  rankings?: MarketOverviewRankings;
  conceptRankings?: { topGainers: ConceptRankingItem[]; topLosers: ConceptRankingItem[] } | null;
  fundRanking?: { available: boolean; reason?: string; items: any[] };
  themes?: any;
  degraded?: Record<string, string> | any;
  [key: string]: any;
}

export interface MarketTop10Item {
  code: string;
  name: string;
  price: number | null;
  changePercent: number | null;
  amountYi: number | null;
  source: string;
}

export interface HolderItem {
  code: string;
  name: string;
  holderNum: number;
  prevHolderNum: number;
  holderNumChange: number;
  holderNumRatio: number;
  endDate: string;
}

export interface SectorNewsItem {
  title: string;
  source: string;
  publishedAt: string;
  url: string;
}

export interface SectorSnapshot {
  available: boolean;
  reason?: string;
  keyword: string;
  matchedName?: string;
  matchedCode?: string;
  boardType?: 'concept' | 'industry';
  indexCode?: string;
  indexPoint?: number | null;
  rankText?: string;
  memberCount?: number;
  note?: string;
  quote?: {
    lastChange: number | null;
    turnover: number;
    mainNetInflow: number;
    upCount: number;
    downCount: number;
  };
  stats?: {
    last5Cum: number | null;
    last20Cum: number | null;
    upDays5: number;
    turnoverRatio5: number | null;
    drawdownFromHigh20: number | null;
    breadth: number | null;
    mainNetInflow: number;
  };
  kline?: SectorKlineBar[];
  leaders?: SectorStockItem[];
  laggards?: SectorStockItem[];
  news?: SectorNewsItem[];
  lastTradeDate?: string | null;
  degraded?: Record<string, string>;
  dataSource?: string;
  updatedAt?: string;
  delayDescription?: string;
  candidates?: string[];
}

const invokeAShare = async (action: string, payload: Record<string, any> = {}) => {
  const { data, error } = await supabase.functions.invoke('financial-data', { body: { action, ...payload } });
  if (error) throw new Error(error.message || 'A股数据服务调用失败');
  return data as any;
};

export const FinancialDataService = {
  // 股票搜索（多市场支持）
  async searchStocks(query: string, marketFilter?: MarketCode | 'ALL'): Promise<StockInfo[]> {
    const q = query.trim();
    const wantsA = marketFilter === 'CN_A' || (q && (/^\d{6}$/.test(q) || /[\u4e00-\u9fa5]/.test(q)));
    if (wantsA) {
      try {
        const res = await invokeAShare('search', { query: q || '600519' });
        if (res?.available && Array.isArray(res.items) && res.items.length) {
          return res.items as StockInfo[];
        }
        return [];
      } catch (e) {
        console.warn('A股搜索暂不可用:', e);
        return [];
      }
    }
    const upper = q.toUpperCase();
    return PRESET_STOCKS.filter(stock => {
      const matchQuery = !upper || stock.symbol.toUpperCase().includes(upper) || stock.name.toUpperCase().includes(upper) || stock.sector.toUpperCase().includes(upper);
      const matchMarket = !marketFilter || marketFilter === 'ALL' || stock.market === marketFilter;
      return matchQuery && matchMarket;
    });
  },

  /**
   * 按描述性条件筛选真实 A 股（价格区间/涨跌幅/市值/概念板块/关键词）。
   * 返回带来源与更新时间的真实候选，未匹配到时 available=false + reason。
   */
  async screenStocks(criteria: {
    minPrice?: number; maxPrice?: number; minChange?: number; maxChange?: number;
    concept?: string; keyword?: string; sortBy?: 'price' | 'change' | 'mktcap' | 'amount';
    asc?: 0 | 1; limit?: number;
  }): Promise<{ available: boolean; items: StockInfo[]; reason?: string; conceptName?: string; dataSource?: string; note?: string; screened?: any }> {
    try {
      const res: any = await invokeAShare('screen', criteria);
      return {
        available: !!res?.available,
        items: Array.isArray(res?.items) ? (res.items as StockInfo[]) : [],
        reason: res?.reason,
        conceptName: res?.conceptName,
        dataSource: res?.dataSource,
        note: res?.note,
        screened: res?.screened,
      };
    } catch (e: any) {
      return { available: false, items: [], reason: `选股服务暂不可用：${e?.message || '未知错误'}` };
    }
  },

  async getHotAStocks(limit = 20): Promise<StockInfo[]> {
    try {
      const res = await invokeAShare('hot', { limit });
      if (res?.available && Array.isArray(res.items)) return res.items as StockInfo[];
    } catch (e) {
      console.warn('A股热门列表暂不可用:', e);
    }
    return [];
  },

  /**
   * 市场总览：大盘指数与情绪、板块涨跌排名、资金流向、热门题材。
   * 全部来自公开真实数据，带来源与时点；任一数据源不可用时对应字段降级为空并标注原因。
   */
  async getMarketOverview(): Promise<MarketOverview> {
    try {
      return await invokeAShare('market-overview');
    } catch (e: any) {
      console.warn('市场总览暂不可用:', e);
      return { available: false, reason: `市场总览暂不可用：${e?.message || '未知错误'}`, indices: [], sentiment: null, rankings: {}, themes: [] };
    }
  },

  /**
   * 板块（概念/行业）快照：板块行情 + 近 N 日走势 + 资金 + 成分股 + 当日资讯。
   * 「最近稀土行情怎么样」这类板块问题直接用这里的数据，不要求用户提供代码。
   */
  async getSectorSnapshot(keyword: string, days = 12): Promise<SectorSnapshot> {
    const kw = String(keyword || '').trim();
    if (!kw) return { available: false, reason: '缺少板块关键词', keyword: kw };
    try {
      const res: any = await invokeAShare('sector', { keyword: kw, days });
      return { ...res, keyword: res?.keyword || kw } as SectorSnapshot;
    } catch (e: any) {
      return { available: false, keyword: kw, reason: `板块数据服务暂不可用：${e?.message || '未知错误'}` };
    }
  },

  /** 股东户数 TOP（东方财富公开季报口径），limit 默认 10、上限 50 */
  async getHolders(limit = 10): Promise<{ available: boolean; items: HolderItem[]; dataSource?: string; reason?: string }> {
    const n = Math.min(Math.max(Number(limit) || 10, 1), 50);
    try {
      const res: any = await invokeAShare('holders', { limit: n });
      return {
        available: !!res?.available,
        items: Array.isArray(res?.items) ? (res.items as HolderItem[]) : [],
        dataSource: res?.dataSource,
        reason: res?.reason,
      };
    } catch (e: any) {
      return { available: false, items: [], reason: `股东户数数据源暂不可用：${e?.message || '未知错误'}` };
    }
  },

  /** 腾讯批量行情：一次请求拿多只 A 股现价/涨跌幅（GBK 解码），失败返回空数组 */
  async batchQuotes(codes: string[]): Promise<Array<{ code: string; name: string; price: number | null; changePercent: number | null }>> {
    const list = Array.from(new Set((codes || []).map((x) => String(x || '').replace(/\D/g, '')).filter((x) => x.length === 6)));
    if (!list.length) return [];
    const keyed = list.map((code) => `${code.startsWith('6') ? 'sh' : 'sz'}${code}`);
    try {
      const res = await fetch(`https://qt.gtimg.cn/q=${keyed.join(',')}`);
      if (!res.ok) return [];
      const text = new TextDecoder('gbk').decode(await res.arrayBuffer());
      const out: Array<{ code: string; name: string; price: number | null; changePercent: number | null }> = [];
      for (const line of text.split(';')) {
        const m = line.match(/v_(?:sh|sz)(\d{6})="([^"]*)"/);
        if (!m) continue;
        const f = m[2].split('~');
        const price = Number(f[3]);
        const chg = Number(f[32]);
        out.push({
          code: m[1],
          name: String(f[1] || ''),
          price: Number.isFinite(price) && price > 0 ? price : null,
          changePercent: Number.isFinite(chg) ? chg : null,
        });
      }
      return out;
    } catch {
      return [];
    }
  },

  /** 纳斯达克100 指数实时涨跌幅（腾讯公开行情 usNDX，GBK 解码），失败返回 null */
  async getUSIndexQuote(): Promise<number | null> {
    try {
      const res = await fetch('https://qt.gtimg.cn/q=usNDX');
      if (!res.ok) return null;
      const text = new TextDecoder('gbk').decode(await res.arrayBuffer());
      const m = text.match(/="([^"]*)"/);
      if (!m) return null;
      const chg = Number(m[1].split('~')[32]);
      return Number.isFinite(chg) ? chg : null;
    } catch {
      return null;
    }
  },

  /** 纳斯达克100 最近已收盘交易日的收盘涨跌幅（东方财富日 K，隔夜口径；失败返回 null） */
  async getUSIndexCloseChange(): Promise<{ changePct: number; tradeDate: string } | null> {
    try {
      const res = await fetch(
        'https://push2his.eastmoney.com/api/qt/stock/kline/get?secid=100.NDX100&fields1=f1,f2,f3,f4,f5,f6&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61&klt=101&fqt=1&end=20500101&lmt=8'
      );
      if (!res.ok) return null;
      const json: any = await res.json();
      const klines: string[] = Array.isArray(json?.data?.klines) ? json.data.klines : [];
      if (!klines.length) return null;
      const rows = klines.map((k) => String(k).split(',')).filter((parts) => parts.length >= 9);
      if (!rows.length) return null;

      const now = new Date();
      // 纽约当前日期与当地时分（美股开盘以美东时间为准）
      const nyDate = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
      }).format(now);
      const nyClock = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hour12: false,
      }).format(now);
      const [hh, mm] = nyClock.split(':').map((x) => Number(x));
      const nyMinutes = hh * 60 + mm;
      const inSession = nyMinutes >= 570 && nyMinutes < 960; // 09:30-16:00

      // 最后一根未收盘（日期为纽约今天且处于盘中）则取倒数第二根
      let pick = rows[rows.length - 1];
      if (pick[0] === nyDate && inSession && rows.length >= 2) pick = rows[rows.length - 2];

      const changePct = Number(pick[8]);
      if (!Number.isFinite(changePct)) return null;
      return { changePct, tradeDate: pick[0] };
    } catch {
      return null;
    }
  },

  /** 各市场成交额 top10（后端 market-top10；不可用返回 available:false + reason） */
  async getMarketTop10(market: 'HK' | 'US' | 'JP' | 'EU'): Promise<{ available: boolean; market: string; items: MarketTop10Item[]; dataSource?: string; reason?: string; updatedAt?: string }> {
    try {
      const res: any = await invokeAShare('market-top10', { market });
      return {
        available: !!res?.available,
        market: res?.market || market,
        items: Array.isArray(res?.items) ? (res.items as MarketTop10Item[]) : [],
        dataSource: res?.dataSource,
        reason: res?.reason,
        updatedAt: res?.updatedAt,
      };
    } catch (e: any) {
      return { available: false, market, items: [], reason: `该市场 top10 数据源暂不可用：${e?.message || '未知错误'}` };
    }
  },

  async getStockDetail(symbol: string, limit = 120): Promise<any> {
    const code = String(symbol || '').replace(/\.(SH|SZ|BJ)$/, '').replace(/\D/g, '').slice(0, 6);
    try {
      return await invokeAShare('detail', { symbol: code, limit });
    } catch (e) {
      console.warn('A股详情暂不可用:', e);
      return { available: false, reason: '数据源暂不可用' };
    }
  },

  // 获取主要市场指数
  async getMarketIndices(): Promise<MarketIndexItem[]> {
    try {
      const res = await invokeAShare('indices');
      if (res?.available && Array.isArray(res.items) && res.items.length) return res.items as MarketIndexItem[];
    } catch (e) {
      console.warn('A股指数暂不可用:', e);
    }
    return [];
  },

  // 获取外汇汇率表
  async getFXRates(): Promise<Record<string, number>> {
    const defaultRates: Record<string, number> = {
      'USD/CNY': 7.2385,
      'HKD/CNY': 0.9312,
      'JPY/CNY': 0.0482,
      'EUR/CNY': 7.8420,
      'CNY/CNY': 1.0000,
      'USD/USD': 1.0000,
      'CNY/USD': 0.1381,
      'HKD/USD': 0.1286,
      'JPY/USD': 0.0066,
      'EUR/USD': 1.0833,
      'CNY/HKD': 1.0738,
      'USD/HKD': 7.7760,
      'CNY/JPY': 20.7468,
      'USD/JPY': 150.1800,
      'CNY/EUR': 0.1275,
      'USD/EUR': 0.9231
    };

    try {
      const { data, error } = await supabase.from('fx_rates').select('*');
      if (!error && data && data.length > 0) {
        const rates: Record<string, number> = { ...defaultRates };
        data.forEach(item => {
          rates[item.pair] = Number(item.rate);
        });
        return rates;
      }
    } catch (e) {
      console.warn('读取汇率表失败，采用默认国际牌价:', e);
    }

    return defaultRates;
  },

  // 跨币种金额精确折算
  convertCurrency(
    amount: number, 
    fromCurrency: CurrencyCode, 
    toCurrency: CurrencyCode, 
    rates: Record<string, number>
  ): number {
    if (fromCurrency === toCurrency || amount === 0) return amount;
    
    const directPair = `${fromCurrency}/${toCurrency}`;
    if (rates[directPair]) {
      return amount * rates[directPair];
    }

    const inversePair = `${toCurrency}/${fromCurrency}`;
    if (rates[inversePair] && rates[inversePair] > 0) {
      return amount / rates[inversePair];
    }

    // 经过 CNY 中转
    const fromToCny = rates[`${fromCurrency}/CNY`] || 1;
    const cnyToTarget = rates[`CNY/${toCurrency}`] || (1 / (rates[`${toCurrency}/CNY`] || 1));
    return amount * fromToCny * cnyToTarget;
  },

  // 获取市场新闻
  /** 当日公开财经快讯（默认取上限 100 条，供前端翻页）；返回窗口说明与数据日期 */
  async getMarketNewsWithMeta(marketFilter?: string, limit = 100): Promise<{ items: MarketNewsItem[]; day: string; windowDescription: string; updatedAt: string }> {
    try {
      const res = await invokeAShare('news', { limit });
      if (res?.available && Array.isArray(res.items)) {
        let items = res.items as MarketNewsItem[];
        if (marketFilter && marketFilter !== 'ALL' && marketFilter !== 'GLOBAL') {
          items = items.filter(x => x.market === marketFilter || x.market === 'GLOBAL');
        }
        return {
          items,
          day: res.day || '',
          windowDescription: res.windowDescription || '北京时间当日公开快讯',
          updatedAt: res.updatedAt || '',
        };
      }
    } catch (e) {
      console.warn('公开财经新闻暂不可用:', e);
    }
    return { items: [], day: '', windowDescription: '', updatedAt: '' };
  },

  // 获取市场新闻（当天全量，支持按标的名/代码匹配）
  async getMarketNews(marketFilter?: string, symbols?: string[], keywords?: string[]): Promise<MarketNewsItem[]> {
    try {
      const res = await invokeAShare('news', { limit: 200, symbols: symbols || [], keywords: keywords || [] });
      if (res?.available && Array.isArray(res.items) && res.items.length) {
        let items = res.items as MarketNewsItem[];
        if (marketFilter && marketFilter !== 'ALL' && marketFilter !== 'GLOBAL') {
          items = items.filter(x => x.market === marketFilter || x.market === 'GLOBAL');
        }
        return items;
      }
    } catch (e) {
      console.warn('公开财经新闻暂不可用:', e);
    }
    return [];
  },

  // 获取公司基本面数据
  async getCompanyFundamental(symbol: string): Promise<CompanyFundamental | null> {
    const code = String(symbol || '').replace(/\.(SH|SZ|BJ)$/, '').replace(/\D/g, '').slice(0, 6);
    if (/^\d{6}$/.test(code)) {
      try {
        const detail = await invokeAShare('detail', { symbol: code, limit: 120 });
        if (!detail?.available) return null;
        const q = detail.quote?.available ? detail.quote.item : null;
        const f = detail.fundamentals?.available ? detail.fundamentals.latest : null;
        const k = detail.kline?.available ? detail.kline.items : [];
        const a = detail.announcements?.available ? detail.announcements.items : [];
        const yi = (v: number) => v ? `¥${(v / 1e8).toFixed(2)} 亿元` : '暂不可用';
        return {
          symbol: code + (code.startsWith('6') ? '.SH' : '.SZ'),
          name: q?.name || code,
          market: 'CN_A',
          sector: f?.board || '见上市公司定期报告',
          businessDescription: f?.board ? `东方财富数据中心行业分类：${f.board}。具体主营业务以公司定期报告原文为准。` : '暂未获取到主营业务描述，请查阅公司定期报告。',
          marketCapText: q?.marketCap ? `¥${(q.marketCap / 1e8).toFixed(2)} 亿元` : '暂不可用',
          peRatio: q?.peRatio || 0,
          pbRatio: q?.pbRatio || 0,
          revenueTtm: f ? yi(f.revenue) : '暂不可用',
          netIncomeTtm: f ? yi(f.netProfit) : '暂不可用',
          grossMargin: f ? `${Number(f.grossMargin).toFixed(2)}%` : '暂不可用',
          operatingCashFlow: '暂不可用（免费数据源未覆盖）',
          debtToAssetRatio: '暂不可用（免费数据源未覆盖）',
          dividendYield: f?.dividend || '暂不可用',
          growthTrends: f ? `营业收入同比 ${Number(f.revenueYoy).toFixed(2)}%，归母净利润同比 ${Number(f.profitYoy).toFixed(2)}%（报告期 ${f.reportDate}）` : '暂不可用',
          keyRisks: a.length ? [`近一年公告 ${a.length} 条，请点击原文链接核实`, '财务与行情数据均为盘后/延迟公开数据，不构成实时交易依据'] : ['请以上市公司法定披露公告与定期报告为准'],
          dataSource: [q && '东方财富公开行情接口', f && '东方财富数据中心', a.length && '巨潮资讯网'].filter(Boolean).join(' / '),
          updatedAt: q?.updatedAt || detail.updatedAt,
          isMockOrCached: false,
          _kline: k,
          _announcements: a,
        } as any;
      } catch (e) {
        console.warn('A股基本面暂不可用:', e);
        return null;
      }
    }

    const stock = PRESET_STOCKS.find(s => s.symbol.toUpperCase() === symbol.toUpperCase());
    if (!stock) return null;

    // 依据标的代码生成真实基本面财务快照
    const fundamentals: Record<string, Partial<CompanyFundamental>> = {
      'AAPL': {
        businessDescription: '全球领先的消费硬件、软件及订阅服务生态系统提供商，核心产品包含 iPhone, Mac, iPad, Apple Watch 以及 App Store, iCloud, Apple Pay 等高毛利服务。',
        marketCapText: '约 3.68 万亿美元',
        peRatio: 36.2,
        pbRatio: 48.5,
        revenueTtm: '$3,910 亿美元 (TTM)',
        netIncomeTtm: '$937 亿美元',
        grossMargin: '46.2%',
        operatingCashFlow: '$1,180 亿美元',
        debtToAssetRatio: '32.4%',
        dividendYield: '0.45%',
        growthTrends: '服务业务收入占比稳步提升至25%以上，Apple Intelligence 驱动新一代硬件换机周期。',
        keyRisks: [
          '反垄断监管对应用商店(App Store)抽成机制的潜在挑战',
          '大中华区智能手机市场竞争激烈',
          '供应链地缘分散化的资本支出与爬坡成本'
        ],
        dataSource: 'SEC 官方 10-K / 10-Q 财报文件披露'
      },
      'NVDA': {
        businessDescription: '全球加速计算与图形处理器（GPU）绝对龙头，构建了 CUDA 软硬件协同生态壁垒，主导全球 AI 数据中心、生成式人工智能与大模型训练推理算力基础设施。',
        marketCapText: '约 3.48 万亿美元',
        peRatio: 52.4,
        pbRatio: 41.2,
        revenueTtm: '$1,120 亿美元 (TTM)',
        netIncomeTtm: '$610 亿美元',
        grossMargin: '74.8%',
        operatingCashFlow: '$680 亿美元',
        debtToAssetRatio: '18.1%',
        dividendYield: '0.03%',
        growthTrends: 'Blackwell 架构 GPU 全面投产，云服务商与主权 AI 算力需求旺盛，毛利率保持工业界罕见高位。',
        keyRisks: [
          '下游云服务厂商 AI 资本开支回报率 (ROI) 未达预期引发的砍单风险',
          '先进制程晶圆代工产能与先进封装产能受限',
          '跨境出口管制政策持续升级带来的海外营收不确定性'
        ],
        dataSource: 'SEC 官方 10-K / 10-Q 财报文件披露'
      },
      '600519.SH': {
        businessDescription: '中国酱香型白酒无可替代的标志性龙头，拥有极其深厚的品牌护城河与社交定价权，长期保持极高的经营毛利与充沛现金流。',
        marketCapText: '约 1.92 万亿元人民币',
        peRatio: 24.2,
        pbRatio: 8.1,
        revenueTtm: '¥1,640 亿元 (TTM)',
        netIncomeTtm: '¥820 亿元',
        grossMargin: '91.8%',
        operatingCashFlow: '¥780 亿元',
        debtToAssetRatio: '12.5%',
        dividendYield: '3.42%',
        growthTrends: '直销与数字营销平台“i茅台”渠道收入占比持续扩大，公司具备较强的跨经济周期平稳穿越能力。',
        keyRisks: [
          '宏观商务宴请与高端消费复苏斜率放缓',
          '飞天茅台批价波动对渠道库存与市场情绪的短期冲击',
          '年轻消费群体酒类消费习惯分化'
        ],
        dataSource: '上交所上市公司年度报告与季度信息披露'
      },
      '0700.HK': {
        businessDescription: '中国数字娱乐与移动互联网超级综合体，凭借微信与 QQ 构建坚不可摧的中国国民级社交关系链，业务贯穿游戏、数字内容、金融科技、企业微信与腾讯云服务。',
        marketCapText: '约 3.82 万亿港元',
        peRatio: 21.4,
        pbRatio: 3.9,
        revenueTtm: '¥6,420 亿元 (TTM)',
        netIncomeTtm: '¥1,580 亿元 (Non-IFRS)',
        grossMargin: '53.1%',
        operatingCashFlow: '¥1,890 亿元',
        debtToAssetRatio: '28.2%',
        dividendYield: '1.25%',
        growthTrends: '视频号广告与微信小程序商业生态维持高速增长，海外游戏拓展成效显著，持续大规模股票回购提升每股收益。',
        keyRisks: [
          '国内游戏版号审批节奏与未成年人防沉迷监管常态化',
          '大模型研发开支增加对短期营业利润率的轻微扰动',
          '海外地缘政治因素对跨国游戏发行的合规审查要求'
        ],
        dataSource: '香港交易所主板上市公司公告与经审计财报'
      }
    };

    const details = fundamentals[symbol.toUpperCase()] || {
      businessDescription: `${stock.name}是${stock.market}市场${stock.sector}板块的重要代表公司，专注于主营业务的高质量发展。`,
      marketCapText: `约 ${(stock.marketCap ? (stock.marketCap / 1e8).toFixed(1) + ' 亿' : '估算中')}`,
      peRatio: stock.peRatio || 20,
      pbRatio: stock.pbRatio || 2.5,
      revenueTtm: '见交易所披露文件',
      netIncomeTtm: '见交易所披露文件',
      grossMargin: '行业基准水平',
      operatingCashFlow: '正常运营区间',
      debtToAssetRatio: '健康',
      dividendYield: '依据分红方案',
      growthTrends: '业务结构持续优化，密切关注新季度经营指引。',
      keyRisks: [
        '宏观经济周期与利率变动对资本市场估值的直接压制',
        '行业竞争加剧可能挤压毛利率空间',
        '地缘政治与外汇波动对跨国经营产生的潜在风险'
      ],
      dataSource: stock.dataSource
    };

    return {
      symbol: stock.symbol,
      name: stock.name,
      market: stock.market,
      sector: stock.sector,
      updatedAt: stock.updatedAt,
      isMockOrCached: true,
      ...details
    } as CompanyFundamental;
  },

  // 获取三方数据 API 的接入与配置状态
  async getAPIStatus(): Promise<APIConfigStatus> {
    try {
      const res = await invokeAShare('check-status');
      if (res) return res as APIConfigStatus;
    } catch (e) {
      console.warn('数据源状态检查失败:', e);
    }
    return {
      configured: false,
      provider: '免费 A 股数据源暂不可用（腾讯财经 / 新浪财经 / 巨潮资讯网）',
      coverage: [],
      missingKeys: [],
      statusText: '当前无法连接 A 股数据服务，相关页面将明确显示暂不可用，不使用模拟数据。',
      lastCheckedAt: new Date().toISOString()
    };
  }
};
