import { supabase } from '@/db/supabase';

// 基金数据统一服务：全部通过服务端 fund-data 边缘函数获取，数据不可用时返回 available:false，不使用模拟数据
export type FundMarket = 'exchange' | 'otc';

export interface FundInfo {
  symbol: string;
  code: string;
  name: string;
  shortName?: string;
  pinyin?: string;
  fundType: string;
  company?: string;
  manager?: string;
  nav?: number | null;
  navDate?: string;
  market: string;
  fundMarket: FundMarket;
  currency: string;
  price?: number;
  changePercent?: number;
  status?: string;
  dataSource?: string;
  dataType?: string;
  updatedAt?: string;
}

const invokeFund = async (action: string, payload: Record<string, any> = {}): Promise<any> => {
  const { data, error } = await supabase.functions.invoke('fund-data', { body: { action, ...payload } });
  if (error) throw new Error(error.message || '基金数据服务调用失败');
  return data;
};

export const FundDataService = {
  async searchFunds(query: string): Promise<FundInfo[]> {
    try {
      const res = await invokeFund('search', { query });
      if (res?.available && Array.isArray(res.items)) return res.items as FundInfo[];
    } catch (e) {
      console.warn('基金搜索暂不可用:', e);
    }
    return [];
  },

  async getQuote(symbol: string): Promise<any> {
    try {
      return await invokeFund('quote', { symbol });
    } catch (e) {
      console.warn('基金行情暂不可用:', e);
      return { available: false, reason: '基金行情暂不可用' };
    }
  },

  async getNav(symbol: string, limit = 120): Promise<any> {
    try {
      return await invokeFund('nav', { symbol, limit });
    } catch (e) {
      console.warn('基金净值暂不可用:', e);
      return { available: false, reason: '基金净值暂不可用' };
    }
  },

  async getKline(symbol: string, period: 'day' | 'week' | 'month' = 'day', limit = 120): Promise<any> {
    try {
      return await invokeFund('kline', { symbol, period, limit });
    } catch (e) {
      console.warn('基金K线暂不可用:', e);
      return { available: false, reason: '基金K线暂不可用' };
    }
  },

  async getTechnicals(symbol: string, period: 'day' | 'week' | 'month' = 'day'): Promise<any> {
    try {
      return await invokeFund('technicals', { symbol, period });
    } catch (e) {
      console.warn('基金技术指标暂不可用:', e);
      return { available: false, reason: '技术指标暂不可用' };
    }
  },

  async getFundProfile(code: string): Promise<any> {
    try {
      return await invokeFund('fund-profile', { code });
    } catch (e) {
      console.warn('基金档案暂不可用:', e);
      return { available: false, reason: '短期接口不可用' };
    }
  },

  async getDetail(symbol: string): Promise<any> {
    try {
      return await invokeFund('detail', { symbol });
    } catch (e) {
      console.warn('基金详情暂不可用:', e);
      return { available: false, reason: '基金详情暂不可用' };
    }
  },
};

// 基金类型归类：用于市场行情页分类筛选
export type FundCategory = 'all' | 'etf' | 'equity' | 'mixed' | 'bond' | 'index' | 'money' | 'qdii';
export const fundCategoryOf = (f: FundInfo): FundCategory => {
  if (f.fundMarket === 'exchange') return 'etf';
  const t = String(f.fundType || '');
  if (/货币/.test(t)) return 'money';
  if (/QDII|海外|全球/.test(t)) return 'qdii';
  if (/债券/.test(t)) return 'bond';
  if (/指数/.test(t)) return 'index';
  if (/混合/.test(t)) return 'mixed';
  if (/股票|权益/.test(t)) return 'equity';
  return 'all';
};
