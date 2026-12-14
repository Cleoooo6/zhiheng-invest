import { createClient } from 'npm:@supabase/supabase-js@2.48.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
};
const UA = 'Mozilla/5.0 (compatible; ZhihengFund/1.0)';
const cache = new Map<string, { at: number; value: any }>();
const rate = new Map<string, { count: number; reset: number }>();
const iso = () => new Date().toISOString();
const num = (v: any) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };

function reply(payload: any, status = 200) {
  return new Response(JSON.stringify(payload), { status, headers: { ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8' } });
}
async function fetchText(url: string, init: RequestInit = {}) {
  const res = await fetch(url, { ...init, headers: { 'User-Agent': UA, ...(init.headers || {}) }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`上游 HTTP ${res.status}`);
  return await res.text();
}
async function fetchGbk(url: string, init: RequestInit = {}) {
  const res = await fetch(url, { ...init, headers: { 'User-Agent': UA, ...(init.headers || {}) }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`上游 HTTP ${res.status}`);
  return new TextDecoder('gbk').decode(await res.arrayBuffer());
}
async function memo<T>(key: string, ttl: number, loader: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttl) return hit.value as T;
  const value = await loader();
  cache.set(key, { at: Date.now(), value });
  return value;
}
function rateOk(req: Request) {
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'local';
  const now = Date.now();
  const rec = rate.get(ip);
  if (!rec || now > rec.reset) { rate.set(ip, { count: 1, reset: now + 60000 }); return true; }
  if (rec.count >= 80) return false;
  rec.count += 1; return true;
}
const codeOf = (s: string) => String(s || '').replace(/\.(OF|SH|SZ)$/, '').replace(/\D/g, '').slice(0, 6);
const isExchange = (c: string) => /^(1[5-8]|5[0-8])/.test(c);
const txKey = (c: string) => (c.startsWith('6') || c.startsWith('5') ? 'sh' : 'sz') + c;
const fundSuffix = (c: string) => isExchange(c) ? (c.startsWith('5') ? '.SH' : '.SZ') : '.OF';

async function loadSearch(query: string) {
  const q = String(query || '').trim();
  if (!q) return { available: true, items: [], dataSource: '天天基金公开基金检索', dataType: 'fund_basic', updatedAt: iso() };
  return memo(`f:search:${q}`, 600000, async () => {
    const txt = await fetchText(`https://fundsuggest.eastmoney.com/FundSearch/api/FundSearchAPI.ashx?m=1&key=${encodeURIComponent(q)}&_=${Date.now()}`, { headers: { Referer: 'https://fund.eastmoney.com/' } });
    let d: any; try { d = JSON.parse(txt); } catch { throw new Error('基金检索返回格式异常'); }
    const clean = (s: any) => String(s || '').replace(/<[^>]+>/g, '').trim();
    const items = (d?.Datas || []).map((x: any) => {
      const code = String(x.CODE || '').trim();
      if (!/^\d{6}$/.test(code)) return null;
      const b = x.FundBaseInfo || {};
      return {
        symbol: code + fundSuffix(code), code,
        name: clean(x.NAME) || clean(b.SHORTNAME),
        shortName: clean(b.SHORTNAME) || clean(x.NAME),
        pinyin: clean(x.JP),
        fundType: clean(b.FTYPE) || '未知类型',
        company: clean(b.JJGS), manager: clean(b.JJJL),
        nav: num(b.DWJZ) || null, navDate: b.FSRQ || '',
        market: isExchange(code) ? 'CN_EXCH' : 'CN_OTC',
        fundMarket: isExchange(code) ? 'exchange' : 'otc',
        currency: 'CNY', status: '公开披露',
        dataSource: '天天基金公开基金检索', dataType: 'fund_basic', updatedAt: iso(),
      };
    }).filter(Boolean);
    return { available: true, items, dataSource: '天天基金公开基金检索', dataType: 'fund_basic', updatedAt: iso() };
  });
}

async function loadQuote(symbol: string) {
  const code = codeOf(symbol);
  if (!/^\d{6}$/.test(code)) return { available: false, reason: '基金代码格式无效' };
  return memo(`f:quote:${code}`, 60000, async () => {
    if (isExchange(code)) {
      try {
        const key = txKey(code);
        const txt = await fetchGbk(`https://qt.gtimg.cn/q=${key}`);
        const m = txt.match(new RegExp(`v_${key}="([^"]*)"`));
        if (m) {
          const p = m[1].split('~');
          if (p.length > 40 && num(p[3]) > 0) {
            const item = {
              symbol, code, name: p[1], fundMarket: 'exchange', market: 'CN_EXCH', currency: 'CNY',
              price: num(p[3]), prevClose: num(p[4]), openPrice: num(p[5]),
              changeAmount: num(p[31]), changePercent: num(p[32]), high: num(p[33]), low: num(p[34]),
              volume: num(p[36]), turnover: num(p[37]) * 10000,
              status: 'delayed', isDelayed: true, delayDescription: '场内基金公开行情 · 盘后/延迟数据，非实时逐笔',
              dataSource: '腾讯财经公开行情接口', dataType: 'fund_exchange_quote', updatedAt: iso(),
            };
            return { available: true, item, dataSource: item.dataSource, dataType: item.dataType, updatedAt: iso() };
          }
        }
      } catch (_) { /* 回退场外净值 */ }
    }
    const txt = await fetchText(`https://api.fund.eastmoney.com/f10/lsjz?fundCode=${code}&pageIndex=1&pageSize=1&startDate=&endDate=`, { headers: { Referer: 'https://fundf10.eastmoney.com/' } });
    let d: any; try { d = JSON.parse(txt); } catch { throw new Error('基金净值返回格式异常'); }
    const row = d?.Data?.LSJZList?.[0];
    if (!row || !num(row.DWJZ)) return { available: false, reason: '未获取到该基金的最新净值' };
    const item = {
      symbol, code, fundMarket: 'otc', market: 'CN_OTC', currency: 'CNY',
      name: '', price: num(row.DWJZ), accumNav: num(row.LJJZ), changePercent: num(row.JZZZL),
      navDate: row.FSRQ, subscribeStatus: row.SGZT || '', redeemStatus: row.SHZT || '',
      status: 'historical', isDelayed: true, delayDescription: '场外基金官方单位净值 · 历史确认值，非实时行情',
      dataSource: '天天基金公开净值数据', dataType: 'fund_nav_quote', updatedAt: iso(),
    };
    return { available: true, item, dataSource: item.dataSource, dataType: item.dataType, updatedAt: iso() };
  });
}

// 备用净值源：pingzhongdata 内的 Data_netWorthTrend 完整历史净值曲线（毫秒时间戳 + 单位净值）
async function loadNavFromCurve(code: string, n: number) {
  const txt = await fetchGbk(`https://fund.eastmoney.com/pingzhongdata/${code}.js?t=${Date.now()}`, { headers: { Referer: 'https://fund.eastmoney.com/' } });
  const m = txt.match(/Data_netWorthTrend\s*=\s*(\[[\s\S]*?\])\s*;/);
  if (!m) return null;
  let arr: any[];
  try { arr = JSON.parse(m[1]); } catch { return null; }
  if (!Array.isArray(arr)) return null;
  const items = arr.map((x: any) => {
    const ts = Number(x?.x);
    const nav = num(x?.y);
    const date = Number.isFinite(ts) && ts > 0 ? new Date(ts + 8 * 3600 * 1000).toISOString().slice(0, 10) : '';
    return { date, nav, accumNav: nav, changePercent: 0 };
  }).filter((x: { date: string; nav: number }) => x.nav > 0 && /^\d{4}-\d{2}-\d{2}$/.test(x.date))
    .sort((a: { date: string }, b: { date: string }) => b.date.localeCompare(a.date))
    .slice(0, n);
  return items.length ? items : null;
}

async function loadNav(symbol: string, limit: number) {
  const code = codeOf(symbol);
  const n = Math.min(Math.max(Number(limit) || 120, 5), 500);
  if (!/^\d{6}$/.test(code)) return { available: false, reason: '基金代码格式无效' };
  return memo(`f:nav2:${code}:${n}`, 1800000, async () => {
    // 源 1：天天基金 lsjz 分页历史净值
    try {
      const txt = await fetchText(`https://api.fund.eastmoney.com/f10/lsjz?fundCode=${code}&pageIndex=1&pageSize=${n}&startDate=&endDate=`, { headers: { Referer: 'https://fundf10.eastmoney.com/' } });
      const d: any = JSON.parse(txt);
      const items = (d?.Data?.LSJZList || []).map((x: any) => ({
        date: x.FSRQ, nav: num(x.DWJZ), accumNav: num(x.LJJZ), changePercent: num(x.JZZZL),
        subscribeStatus: x.SGZT || '', redeemStatus: x.SHZT || '',
      })).filter((x: any) => x.nav > 0);
      if (items.length) {
        return { available: true, items, totalCount: num(d?.TotalCount), dataSource: '天天基金公开净值数据', dataType: 'fund_nav_history', updatedAt: iso() };
      }
    } catch (e) {
      console.warn('lsjz 净值源失败:', (e as Error)?.message);
    }

    // 源 2：净值曲线 Data_netWorthTrend
    try {
      const items = await loadNavFromCurve(code, n);
      if (items && items.length) {
        return {
          available: true, items, totalCount: items.length,
          dataSource: '天天基金公开净值数据（历史净值曲线）', dataType: 'fund_nav_history', updatedAt: iso(),
        };
      }
    } catch (e) {
      console.warn('净值曲线源失败:', (e as Error)?.message);
    }

    return { available: false, reason: '历史净值源均不可用（分页净值接口与净值曲线接口均未返回有效数据）' };
  });
}

async function loadKline(symbol: string, period: string, limit: number) {
  const code = codeOf(symbol);
  const n = Math.min(Math.max(Number(limit) || 120, 5), 500);
  if (!/^\d{6}$/.test(code)) return { available: false, reason: '基金代码格式无效' };
  if (!isExchange(code)) {
    const r: any = await loadNav(code, n);
    if (!r.available) return { available: false, reason: '未获取到净值序列' };
    const items = [...r.items].reverse().map((x: any) => ({ date: x.date, open: x.nav, high: x.nav, low: x.nav, close: x.nav, nav: x.nav, volume: 0 }));
    return { available: true, items, basis: 'nav', note: '场外基金无场内K线，此处以历史单位净值序列绘制，非实时交易K线', dataSource: r.dataSource, dataType: 'fund_nav_series', updatedAt: iso() };
  }
  return memo(`f:kline:${code}:${period}:${n}`, 600000, async () => {
    const key = txKey(code);
    const p = ({ day: 'day', week: 'week', month: 'month' } as any)[period] || 'day';
    let items: any[] = [];
    let src = '腾讯财经公开K线接口';
    try {
      const txt = await fetchText(`https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=${key},${p},,,${n},qfq`);
      const d: any = JSON.parse(txt);
      const node = d?.data?.[key] || {};
      const rows = node[`qfq${p}`] || node[p] || [];
      items = rows.map((r: any[]) => ({ date: r[0], open: num(r[1]), close: num(r[2]), high: num(r[3]), low: num(r[4]), volume: num(r[5]) })).filter((x: any) => x.close > 0);
    } catch (_) {
      items = [];
    }
    if (!items.length) {
      const scale = ({ day: 240, week: 1200, month: 7200 } as any)[p] || 240;
      const txt = await fetchText(`https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/CN_MarketData.getKLineData?symbol=${key}&scale=${scale}&ma=no&datalen=${n}`, { headers: { Referer: 'https://finance.sina.com.cn' } });
      const arr = JSON.parse(txt);
      if (Array.isArray(arr) && arr.length) {
        items = arr.map((x: any) => ({ date: x.day, open: num(x.open), close: num(x.close), high: num(x.high), low: num(x.low), volume: num(x.volume) })).filter((x: any) => x.close > 0);
        src = '新浪财经公开K线接口';
      }
    }
    if (!items.length) return { available: false, reason: '未获取到场内基金K线' };
    return { available: true, items, basis: 'exchange', dataSource: src, dataType: 'fund_exchange_kline', updatedAt: iso() };
  });
}

async function loadMeta(code: string) {
  return memo(`f:meta:${code}`, 86400000, async () => {
    const txt = await fetchGbk(`https://fund.eastmoney.com/pingzhongdata/${code}.js?t=${Date.now()}`, { headers: { Referer: 'https://fund.eastmoney.com/' } });
    const grab = (name: string) => { const m = txt.match(new RegExp(`var\\s+${name}\\s*=\\s*([^;]+);`)); return m ? m[1].trim() : ''; };
    const uq = (s: string) => String(s || '').replace(/^["']|["']$/g, '');
    let holdings: string[] = [];
    try { const m = txt.match(/var\s+stockCodes\s*=\s*(\[[^\]]*\]);/); if (m) holdings = JSON.parse(m[1]).map((h: any) => String(h).slice(0, 6)); } catch (_) {}
    const item = {
      code, name: uq(grab('fS_name')), rate: uq(grab('fund_Rate')),
      minSubscribe: uq(grab('fund_minsg')), stockHoldings: holdings,
      dataSource: '天天基金公开基金档案', dataType: 'fund_meta', updatedAt: iso(),
    };
    return { available: !!item.name, item, dataSource: item.dataSource, dataType: item.dataType, updatedAt: iso() };
  });
}

function sma(arr: number[], p: number) { if (arr.length < p) return null; let s = 0; for (let i = arr.length - p; i < arr.length; i++) s += arr[i]; return s / p; }
function computeTechnicals(closes: number[], volumes: number[]) {
  const n = closes.length;
  if (n < 5) return { available: false, reason: '数据点不足，无法计算技术指标' };
  let e12 = closes[0], e26 = closes[0]; const difs: number[] = [];
  for (let i = 0; i < n; i++) { e12 = closes[i] * (2 / 13) + e12 * (11 / 13); e26 = closes[i] * (2 / 27) + e26 * (25 / 27); difs.push(e12 - e26); }
  let dea = difs[0]; for (let i = 1; i < n; i++) dea = difs[i] * (2 / 10) + dea * (8 / 10);
  const macd = 2 * (difs[n - 1] - dea);
  let gains = 0, losses = 0; const rp = Math.min(14, n - 1);
  for (let i = n - rp; i < n; i++) { const d = closes[i] - closes[i - 1]; if (d >= 0) gains += d; else losses -= d; }
  const rsi = losses === 0 ? 100 : 100 - 100 / (1 + (gains / rp) / (losses / rp));
  let k = 50, d = 50; const start = Math.max(8, n - 60);
  for (let i = start; i < n; i++) {
    const w = closes.slice(Math.max(0, i - 8), i + 1);
    const hi = Math.max(...w), lo = Math.min(...w);
    const rsv = hi === lo ? 50 : (closes[i] - lo) / (hi - lo) * 100;
    k = (2 / 3) * k + (1 / 3) * rsv; d = (2 / 3) * d + (1 / 3) * k;
  }
  return {
    available: true, dataPoints: n, asOf: iso(),
    ma5: sma(closes, 5), ma10: sma(closes, 10), ma20: sma(closes, 20), ma60: sma(closes, 60),
    macd: { dif: difs[n - 1], dea, macd }, rsi14: rsi, kdj: { k, d, j: 3 * k - 2 * d },
    volumeMa5: sma(volumes, 5), volumeMa10: sma(volumes, 10),
    note: '基于公开历史数据计算，仅供研究参考', dataSource: '本地计算', dataType: 'technical_indicators', updatedAt: iso(),
  };
}

async function loadDetail(symbol: string) {
  const code = codeOf(symbol);
  if (!/^\d{6}$/.test(code)) return { available: false, reason: '基金代码格式无效' };
  const settled = await Promise.allSettled([loadQuote(code), loadNav(code, 120), loadMeta(code)]);
  const pick = (r: any) => r.status === 'fulfilled' ? r.value : { available: false, reason: '数据源暂不可用' };
  return { available: true, symbol, code, quote: pick(settled[0]), nav: pick(settled[1]), meta: pick(settled[2]), updatedAt: iso() };
}

const MOB = 'https://fundmobapi.eastmoney.com/FundMNewApi';
const MOB_QS = 'deviceid=1&plat=Android&product=EFund&version=6.2.8';
const pctOrNull = (v: any) => { const x = Number(String(v ?? '').replace('%', '')); return Number.isFinite(x) ? x : null; };

async function mobJson(url: string) {
  const res = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`上游 HTTP ${res.status}`);
  return await res.json();
}

/** 基金档案：东财移动端公开接口（JSON），任一失败即降级，不编造 */
async function loadFundProfile(code: string) {
  if (!/^\d{6}$/.test(code)) return { available: false, reason: '基金代码格式无效' };
  try {
    const [basic, pos] = await Promise.all([
      mobJson(`${MOB}/FundMNBasicInformation?FCODE=${code}&${MOB_QS}`),
      mobJson(`${MOB}/FundMNInverstPosition?FCODE=${code}&${MOB_QS}`),
    ]);
    const b: any = basic?.Datas;
    if (!b || !b.SHORTNAME) return { available: false, reason: '短期接口不可用' };

    const netAssetsYuan = Number(b.ENDNAV);
    const stocksRaw: any[] = Array.isArray(pos?.Datas?.fundStocks) ? pos.Datas.fundStocks : [];
    if (!stocksRaw.length) return { available: false, reason: '短期接口不可用' };

    const stocks = stocksRaw.slice(0, 10).map((s: any) => ({
      code: String(s.GPDM || ''),
      name: String(s.GPJC || ''),
      weight: pctOrNull(s.JZBL),
      industry: String(s.INDEXNAME || '') || null,
      changeType: String(s.PCTNVCHGTYPE || '') || null,
      changePercent: pctOrNull(s.PCTNVCHG),
    })).filter((s) => s.code && s.name);

    const counter = new Map<string, number>();
    stocks.forEach((s) => { if (s.industry) counter.set(s.industry, (counter.get(s.industry) || 0) + 1); });
    const holdingsTheme = [...counter.entries()]
      .map(([industry, count]) => ({ industry, count }))
      .sort((a, b2) => b2.count - a.count)
      .slice(0, 3);

    return {
      available: true,
      data: {
        code,
        name: String(b.SHORTNAME || ''),
        type: String(b.FTYPE || '') || null,
        nav: pctOrNull(b.DWJZ),
        accNav: pctOrNull(b.LJJZ),
        dayChangePercent: pctOrNull(b.RZDF),
        navDate: String(b.FSRQ || '') || null,
        netAssets: Number.isFinite(netAssetsYuan) ? Number((netAssetsYuan / 1e8).toFixed(2)) : null,
        manager: String(b.JJJL || '') || null,
        inceptionDate: String(b.ISSBDATE || '').slice(0, 10) || null,
        purchaseStatus: String(b.SGZT || '') || null,
        redeemStatus: String(b.SHZT || '') || null,
        returns: {
          w1: pctOrNull(b.SYL_Z),
          m1: pctOrNull(b.SYL_Y),
          m3: pctOrNull(b.SYL_3Y),
          m6: pctOrNull(b.SYL_6Y),
          y1: pctOrNull(b.SYL_1N),
          ytd: pctOrNull(b.SYL_JN),
          sinceInception: pctOrNull(b.SYL_LN),
        },
        stocks,
        holdingsTheme,
        dataSource: '东方财富基金公开接口（移动端）',
        updatedAt: iso(),
      },
    };
  } catch (e: any) {
    return { available: false, reason: '短期接口不可用' };
  }
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (!rateOk(req)) return reply({ available: false, reason: '请求过于频繁，请稍后再试' }, 429);
  try {
    const body = await req.json();
    const action = String(body.action || 'check-status');
    const symbol = String(body.symbol || '');
    const query = String(body.query || '');
    const limit = Number(body.limit) || 120;
    const period = String(body.period || 'day');
    switch (action) {
      case 'check-status': return reply({ status: 'healthy', service: 'zhiheng-fund-data', supportedActions: ['search', 'quote', 'kline', 'nav', 'detail', 'technicals', 'fund-profile'], updatedAt: iso() });
      case 'search': return reply(await loadSearch(query));
      case 'quote': return reply(await loadQuote(symbol));
      case 'kline': return reply(await loadKline(symbol, period, limit));
      case 'nav': return reply(await loadNav(symbol, limit));
      case 'detail': return reply(await loadDetail(symbol));
      case 'fund-profile': return reply(await loadFundProfile(String(body.code || symbol)));
      case 'technicals': {
        const kl: any = await loadKline(symbol, period, Math.max(limit, 80));
        if (!kl.available) return reply(kl);
        return reply(computeTechnicals(kl.items.map((x: any) => x.close), kl.items.map((x: any) => x.volume || 0)));
      }
      default: return reply({ available: false, reason: '不支持的操作' }, 400);
    }
  } catch (err: any) {
    return reply({ available: false, reason: `基金数据服务暂不可用：${err?.message || '未知错误'}`, updatedAt: iso() }, 502);
  }
});
