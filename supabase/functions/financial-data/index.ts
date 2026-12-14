import { createClient } from 'npm:@supabase/supabase-js@2.48.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, GET, OPTIONS',
};

const UA = 'Mozilla/5.0 (compatible; ZhihengResearch/1.0)';
const EM_REFERER = 'https://quote.eastmoney.com/';
const CNINFO = 'https://www.cninfo.com.cn/';
const SUGGEST_TOKEN = 'D43BF722C8E33BDC906FB84D85E326E8';

const INDEX_LIST = [
  { secid: '1.000001', symbol: '000001.SH', name: '上证指数', mkt: '1' },
  { secid: '0.399001', symbol: '399001.SZ', name: '深证成指', mkt: '0' },
  { secid: '0.399006', symbol: '399006.SZ', name: '创业板指', mkt: '0' },
  { secid: '1.000300', symbol: '000300.SH', name: '沪深300', mkt: '1' },
  { secid: '1.000688', symbol: '000688.SH', name: '科创50', mkt: '1' },
];

const cache = new Map<string, { at: number; value: any }>();
const rate = new Map<string, { count: number; reset: number }>();

const iso = () => new Date().toISOString();
const num = (v: any) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const div100 = (v: any) => num(v) / 100;

function reply(payload: any, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json; charset=utf-8' },
  });
}

async function fetchText(url: string, init: RequestInit = {}) {
  const res = await fetch(url, {
    ...init,
    headers: { 'User-Agent': UA, ...(init.headers || {}) },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`上游接口 HTTP ${res.status}`);
  return await res.text();
}

async function fetchJson(url: string, init: RequestInit = {}) {
  return JSON.parse(await fetchText(url, init));
}

async function memo<T>(key: string, ttlMs: number, loader: () => Promise<T>): Promise<T> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < ttlMs) return hit.value as T;
  const value = await loader();
  cache.set(key, { at: Date.now(), value });
  return value;
}

function ipOf(req: Request) {
  return (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'local';
}

function rateOk(req: Request) {
  const key = ipOf(req);
  const now = Date.now();
  const rec = rate.get(key);
  if (!rec || now > rec.reset) {
    rate.set(key, { count: 1, reset: now + 60000 });
    return true;
  }
  if (rec.count >= 80) return false;
  rec.count += 1;
  return true;
}

function db() {
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') || Deno.env.get('SUPABASE_ANON_KEY');
  if (!url || !key) return null;
  return createClient(url, key);
}

function codeOf(symbol: string) {
  return String(symbol || '').trim().toUpperCase().replace(/\.(SH|SZ|BJ)$/, '').replace(/\D/g, '').slice(0, 6);
}

function secidOf(symbol: string) {
  const code = codeOf(symbol);
  if (!code) return '';
  if (code.startsWith('4') || code.startsWith('8') || code.startsWith('9')) return `0.${code}`;
  return `${code.startsWith('6') ? '1' : '0'}.${code}`;
}

function suffix(code: string) {
  return code.startsWith('6') ? '.SH' : code.startsWith('4') || code.startsWith('8') ? '.BJ' : '.SZ';
}

function fmtDate(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function saveQuoteCache(items: any[]) {
  try {
    const client = db();
    if (!client || !items.length) return;
    const rows = items.filter((x) => x && x.code).map((x) => ({
      symbol: x.symbol,
      name: x.name,
      market: 'CN_A',
      price: x.price || 0,
      change_amount: x.changeAmount || 0,
      change_percent: x.changePercent || 0,
      open_price: x.openPrice || 0,
      high_price: x.highPrice || 0,
      low_price: x.lowPrice || 0,
      prev_close: x.prevClose || 0,
      volume: x.volume || 0,
      turnover: x.turnover || 0,
      pe_ratio: x.peRatio || 0,
      pb_ratio: x.pbRatio || 0,
      market_cap: x.marketCap || 0,
      currency: 'CNY',
      status: 'delayed',
      is_delayed: true,
      delay_description: '公开行情接口，非实时逐笔',
      data_source: '东方财富公开行情接口',
      updated_at: iso(),
    }));
    await client.from('market_quotes_cache').upsert(rows, { onConflict: 'symbol' });
  } catch (e) {
    console.warn('行情缓存写入跳过:', e);
  }
}

async function loadIndices() {
  return memo('a:indices', 180000, async () => {
    const list = [
      { key: 'sh000001', symbol: '000001.SH', name: '上证指数' },
      { key: 'sz399001', symbol: '399001.SZ', name: '深证成指' },
      { key: 'sz399006', symbol: '399006.SZ', name: '创业板指' },
      { key: 'sh000300', symbol: '000300.SH', name: '沪深300' },
      { key: 'sh000688', symbol: '000688.SH', name: '科创50' },
    ];
    const txt = await fetchGbkText(`https://qt.gtimg.cn/q=${list.map((i) => i.key).join(',')}`);
    const items = list.map((meta) => {
      const d = parseTxQuote(txt, meta.key);
      if (!d || !d.price) return null;
      return {
        symbol: meta.symbol,
        name: d.name || meta.name,
        market: 'CN_A',
        price: d.price,
        changeAmount: d.changeAmount,
        changePercent: d.changePercent,
        high: d.high,
        low: d.low,
        volume: d.volume,
        turnover: d.amountWan * 10000,
        status: 'delayed',
        isDelayed: true,
        delayDescription: '公开行情接口 · 非交易所实时逐笔',
        dataSource: '腾讯财经公开行情接口',
        dataType: 'index_quote',
        updatedAt: iso(),
      };
    }).filter(Boolean);
    if (!items.length) throw new Error('指数数据源返回空结果');
    void saveQuoteCache(items.map((x: any) => ({ ...x, code: x.symbol.split('.')[0] })));
    return { available: true, items, dataSource: '腾讯财经公开行情接口', dataType: 'index_quote', updatedAt: iso() };
  });
}

async function loadSearch(query: string) {
  const q = String(query || '').trim();
  if (!q) return { available: true, items: [], dataSource: '腾讯财经公开证券检索', dataType: 'stock_basic', updatedAt: iso() };
  return memo(`a:search:${q}`, 600000, async () => {
    const txt = await fetchGbkText(`https://smartbox.gtimg.cn/s3/?q=${encodeURIComponent(q)}&t=all`);
    const m = txt.match(/v_hint="([^"]*)"/);
    const rows = m ? m[1].split(';') : [];
    const items = rows.map((row) => {
      const p = row.split('~');
      const code = String(p[1] || '');
      if (!/^\d{6}$/.test(code)) return null;
      const nm = String(p[2] || '').replace(/\\u([0-9a-fA-F]{4})/g, (_m, h) => String.fromCharCode(parseInt(h, 16)));
      return {
        symbol: code + suffix(code),
        code,
        name: nm,
        market: 'CN_A',
        currency: 'CNY',
        secid: txKey(code),
        sector: '见上市公司定期报告',
        status: 'delayed',
        isDelayed: true,
        delayDescription: '基础证券信息，无实时报价',
        dataSource: '腾讯财经公开证券检索',
        dataType: 'stock_basic',
        updatedAt: iso(),
      };
    }).filter(Boolean);
    try {
      const quoted = await Promise.allSettled(items.map(async (it: any) => {
        const qr: any = await loadQuote(it.code);
        if (qr && qr.available && qr.item) {
          return { ...it, price: qr.item.price, changeAmount: qr.item.changeAmount, changePercent: qr.item.changePercent, peRatio: qr.item.peRatio, delayDescription: qr.item.delayDescription, dataType: 'stock_quote', dataSource: qr.item.dataSource };
        }
        return it;
      }));
      const enriched = quoted.map((r: any) => (r.status === 'fulfilled' ? r.value : null)).filter(Boolean);
      if (enriched.length) {
        return { available: true, items: enriched, dataSource: '腾讯财经公开证券检索', dataType: 'stock_quote', updatedAt: iso() };
      }
    } catch (_) { /* 保留基础信息 */ }
    return { available: true, items, dataSource: '腾讯财经公开证券检索', dataType: 'stock_basic', updatedAt: iso() };
  });
}

async function loadQuote(symbol: string) {
  const code = codeOf(symbol);
  if (!code) return { available: false, reason: '股票代码格式无效' };
  return memo(`a:quote:${code}`, 60000, async () => {
    const key = txKey(code);
    const txt = await fetchGbkText(`https://qt.gtimg.cn/q=${key}`);
    const d = parseTxQuote(txt, key);
    if (!d || !d.price) throw new Error('未获取到该标的的公开行情');
    const item = {
      symbol: code + suffix(code),
      code,
      name: d.name,
      market: 'CN_A',
      currency: 'CNY',
      sector: '见上市公司定期报告',
      price: d.price,
      openPrice: d.open,
      highPrice: d.high,
      lowPrice: d.low,
      prevClose: d.prevClose,
      changeAmount: d.changeAmount,
      changePercent: d.changePercent,
      volume: d.volume,
      turnover: d.amountWan * 10000,
      peRatio: d.pe,
      pbRatio: d.pb,
      marketCap: d.marketCapYi * 1e8,
      status: 'delayed',
      isDelayed: true,
      delayDescription: '公开行情接口 · 盘后/延迟数据，非实时逐笔',
      dataSource: '腾讯财经公开行情接口',
      dataType: 'stock_quote',
      updatedAt: iso(),
    };
    void saveQuoteCache([item]);
    return { available: true, item, dataSource: '腾讯财经公开行情接口', dataType: 'stock_quote', updatedAt: iso() };
  });
}

async function loadKline(symbol: string, limit: number) {
  const code = codeOf(symbol);
  const lmt = Math.min(Math.max(Number(limit) || 120, 5), 500);
  if (!code) return { available: false, reason: '股票代码格式无效' };
  return memo(`a:kline:${code}:${lmt}`, 600000, async () => {
    const key = txKey(code);
    let rows: any[] = [];
    try {
      const txt = await fetchText(
        `https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/CN_MarketData.getKLineData?symbol=${key}&scale=240&ma=no&datalen=${lmt}`,
        { headers: { Referer: 'https://finance.sina.com.cn' } },
      );
      const arr = JSON.parse(txt);
      if (Array.isArray(arr) && arr.length) {
        rows = arr.map((x: any) => ({ date: x.day, open: x.open, close: x.close, high: x.high, low: x.low, volume: x.volume }));
      }
    } catch (_) {
      rows = [];
    }
    if (!rows.length) {
      const j = await fetchJson(`https://proxy.finance.qq.com/ifzqgtimg/appstock/app/newfqkline/get?param=${key},day,,,${lmt},qfq`);
      const node = j?.data?.[key];
      const lines = node?.qfqday || node?.day || [];
      if (Array.isArray(lines) && lines.length) {
        rows = lines.map((l: any) => ({ date: l[0], open: l[1], close: l[2], high: l[3], low: l[4], volume: l[5] }));
      }
    }
    if (!rows.length) throw new Error('历史行情数据源返回空结果');
    const items = rows.map((r: any) => ({
      date: r.date,
      open: num(r.open),
      close: num(r.close),
      high: num(r.high),
      low: num(r.low),
      volume: num(r.volume),
      amount: 0,
      amplitude: 0,
      changePercent: 0,
      changeAmount: 0,
      turnoverRate: 0,
    }));
    for (let i = 0; i < items.length; i++) {
      const prev = i > 0 ? items[i - 1].close : items[i].open;
      const chg = items[i].close - prev;
      items[i].changeAmount = Number(chg.toFixed(2));
      items[i].changePercent = prev ? Number(((chg / prev) * 100).toFixed(2)) : 0;
    }
    const last = items[items.length - 1];
    return {
      available: true,
      code,
      name: code,
      items,
      dataSource: '新浪财经公开行情接口（日K）',
      dataType: 'historical_daily_kline',
      updatedAt: `${last.date}T15:00:00+08:00`,
    };
  });
}

async function loadFundamentals(symbol: string) {
  const code = codeOf(symbol);
  if (!code) return { available: false, reason: '股票代码格式无效' };
  return memo(`a:fin:${code}`, 21600000, async () => {
    const j = await fetchJson(
      `https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_LICO_FN_CPD&columns=ALL&filter=(SECURITY_CODE%3D%22${code}%22)&pageNumber=1&pageSize=4&sortColumns=REPORTDATE&sortTypes=-1&source=WEB&client=WEB`,
      { headers: { Referer: 'https://data.eastmoney.com/' } },
    );
    const rows = j?.result?.data || [];
    if (!rows.length) return { available: false, reason: '该标的暂未获取到公开定期报告数据' };
    const reports = rows.map((r: any) => ({
      reportDate: r.REPORTDATE,
      reportTitle: r.DATATYPE || r.QDATE,
      revenue: num(r.TOTAL_OPERATE_INCOME),
      netProfit: num(r.PARENT_NETPROFIT),
      eps: num(r.BASIC_EPS),
      roe: num(r.WEIGHTAVG_ROE),
      grossMargin: num(r.XSMLL),
      revenueYoy: num(r.YSTZ),
      profitYoy: num(r.SJLTZ),
      bps: num(r.BPS),
      dividend: r.ASSIGNDSCRPT || '',
      board: r.BOARD_NAME || '',
      noticeDate: r.NOTICE_DATE || '',
    }));
    return {
      available: true,
      code,
      reports,
      latest: reports[0],
      dataSource: '东方财富数据中心（上市公司定期报告披露数据）',
      dataType: 'financial_report',
      updatedAt: reports[0].noticeDate ? new Date(reports[0].noticeDate).toISOString() : iso(),
    };
  });
}

async function loadAnnouncements(symbol: string, limit: number) {
  const code = codeOf(symbol);
  if (!code) return { available: false, reason: '股票代码格式无效' };
  return memo(`a:ann:${code}`, 1800000, async () => {
    let orgId = '';
    if (code.startsWith('6')) {
      orgId = `gssh0${code}`;
    } else {
      const map = await memo('a:cninfo:orgmap', 86400000, async () => {
        const txt = await fetchText(`${CNINFO}new/data/szse_stock.json`, { headers: { Referer: CNINFO } });
        const j = JSON.parse(txt);
        const out: Record<string, string> = {};
        (j.stockList || []).forEach((x: any) => { if (x.code && x.orgId) out[x.code] = x.orgId; });
        return out;
      });
      orgId = map[code] || '';
    }
    if (!orgId) return { available: false, reason: '未找到该标的在巨潮资讯的披露主体标识' };
    const end = new Date();
    const start = new Date(end.getTime() - 365 * 86400000);
    const body = new URLSearchParams({
      pageNum: '1', pageSize: String(Math.min(Math.max(Number(limit) || 8, 1), 30)),
      column: 'szse', tabName: 'fulltext', plate: '', stock: `${code},${orgId}`,
      searchkey: '', secid: '', category: '', trade: '',
      seDate: `${fmtDate(start)}~${fmtDate(end)}`, sortName: '', sortType: '', isHLtitle: 'true',
    });
    const j = await fetchJson(`${CNINFO}new/hisAnnouncement/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8', Referer: CNINFO },
      body: body.toString(),
    });
    const arr = j?.announcements || [];
    if (!arr.length) return { available: false, reason: '近一年内未获取到该标的公告' };
    const items = arr.map((a: any) => ({
      id: String(a.announcementId || a.adjunctUrl),
      title: a.announcementTitle,
      secCode: a.secCode,
      secName: a.secName,
      source: '巨潮资讯网（法定信息披露平台）',
      publishedAt: new Date(num(a.announcementTime)).toISOString(),
      url: `https://static.cninfo.com.cn/${a.adjunctUrl}`,
      dataType: 'company_announcement',
    }));
    return { available: true, code, items, dataSource: '巨潮资讯网', dataType: 'company_announcement', updatedAt: iso() };
  });
}

async function loadHot(limit: number) {
  const n = Math.min(Math.max(Number(limit) || 20, 1), 50);
  return memo(`a:hot:${n}`, 300000, async () => {
    const j = await fetchJson(
      `https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/Market_Center.getHQNodeData?page=1&num=${n}&sort=amount&asc=0&node=hs_a`,
      { headers: { Referer: 'https://finance.sina.com.cn' } },
    );
    if (!Array.isArray(j) || !j.length) throw new Error('A股列表数据源返回空结果');
    const items = j.map((d: any) => ({
      symbol: String(d.symbol || ''),
      code: String(d.code || ''),
      name: d.name,
      market: 'CN_A',
      currency: 'CNY',
      sector: '见上市公司定期报告',
      price: num(d.trade),
      openPrice: num(d.open),
      highPrice: num(d.high),
      lowPrice: num(d.low),
      prevClose: num(d.settlement),
      changeAmount: num(d.pricechange),
      changePercent: num(d.changepercent),
      volume: num(d.volume),
      turnover: num(d.amount),
      peRatio: num(d.per) || undefined,
      pbRatio: num(d.pb) || undefined,
      marketCap: num(d.mktcap) * 10000,
      status: 'delayed',
      isDelayed: true,
      delayDescription: '公开行情接口 · 盘后/延迟数据，非实时逐笔',
      dataSource: '新浪财经公开行情接口',
      dataType: 'stock_quote',
      updatedAt: iso(),
    }));
    return { available: true, items, dataSource: '新浪财经公开行情接口', dataType: 'stock_quote', updatedAt: iso() };
  });
}

async function loadScreen(criteria: any) {
  const c = criteria || {};
  const limit = Math.min(Math.max(Number(c.limit) || 8, 1), 20);
  const concept = String(c.concept || '').trim();
  const keyword = String(c.keyword || '').trim();
  const numOr = (v: any) => (v !== null && v !== undefined && Number.isFinite(Number(v))) ? Number(v) : null;
  const minPrice = numOr(c.minPrice);
  const maxPrice = numOr(c.maxPrice);
  const minChange = numOr(c.minChange);
  const maxChange = numOr(c.maxChange);
  const sortBy = ['price', 'change', 'mktcap', 'amount'].includes(c.sortBy) ? c.sortBy : 'amount';
  const asc = c.asc === 1 || c.asc === '1' ? 1 : 0;
  const pass = (p: number, ch: number) =>
    (minPrice === null || p >= minPrice) && (maxPrice === null || p <= maxPrice) &&
    (minChange === null || ch >= minChange) && (maxChange === null || ch <= maxChange);

  // 概念/板块分支：同花顺概念板块成分（真实代码）→ 腾讯行情批量取价；不可用时诚实降级
  if (concept) {
    return memo(`a:screen:c:${concept}:${limit}`, 300000, async () => {
      try {
        // 1) 同花顺概念列表页：概念名 → 概念代码（真实板块分类，非个股代码）
        const listHtml = await fetchGbkText('https://q.10jqka.com.cn/gn/', { headers: { Referer: 'https://q.10jqka.com.cn/' } });
        const upperConcept = concept.toUpperCase();
        let bkCode = '';
        let bkName = '';
        const pairs = listHtml.match(/code\/(\d+)[^>]*>([^<]{1,40})</g) || [];
        for (const p of pairs) {
          const m = p.match(/code\/(\d+)[^>]*>([^<]{1,40})</);
          if (!m) continue;
          const nm = String(m[2]).trim();
          if (nm.toUpperCase() === upperConcept || nm.toUpperCase().includes(upperConcept) || upperConcept.includes(nm.toUpperCase())) {
            bkCode = m[1]; bkName = nm; break;
          }
        }
        if (!bkCode) {
          return { available: false, concept, reason: `未能把「${concept}」匹配到真实的概念板块，请补充具体股票名称或 6 位代码`, items: [] };
        }
        // 2) 概念成分页：解析真实成分股代码
        const detailHtml = await fetchGbkText(`https://q.10jqka.com.cn/gn/detail/code/${bkCode}/`, { headers: { Referer: 'https://q.10jqka.com.cn/' } });
        const codes: string[] = [];
        for (const m of detailHtml.matchAll(/>(\d{6})</g)) {
          const c = m[1];
          if (!codes.includes(c)) codes.push(c);
        }
        const hsCodes = codes.filter(c => /^(6|0|3)/.test(c)).slice(0, 60); // 排除北交所 8/9 开头（腾讯行情覆盖有限）
        if (!hsCodes.length) throw new Error('概念成分接口未返回有效 A 股代码');
        // 3) 用腾讯批量行情取真实价格/涨跌（与 quote 同源，已验证云端稳定）
        const keys = hsCodes.map(c => (c.startsWith('6') ? 'sh' : 'sz') + c);
        const txt = await fetchGbkText(`https://qt.gtimg.cn/q=${keys.join(',')}`);
        const quotes: any[] = [];
        for (const line of String(txt).split(';')) {
          const m = line.match(/v_(?:sh|sz)(\d{6})="([^"]*)"/);
          if (!m) continue;
          const f = m[2].split('~');
          if (f.length < 33) continue;
          const price = num(f[3]);
          const changePercent = num(f[32]);
          if (!price || !pass(price, changePercent)) continue;
          quotes.push({
            symbol: m[1], code: m[1], name: f[1], market: 'CN_A', currency: 'CNY',
            sector: bkName || concept, price, changePercent,
            changeAmount: num(f[31]), highPrice: num(f[33]), lowPrice: num(f[34]),
            peRatio: num(f[39]) || undefined,
            status: 'delayed', isDelayed: true,
            delayDescription: '公开行情接口 · 盘后/延迟数据，非实时逐笔',
            dataSource: '同花顺概念成分 + 腾讯财经公开行情', dataType: 'stock_quote', updatedAt: iso(),
          });
        }
        const items = quotes
          .filter((x: any) => !keyword || String(x.name).includes(keyword) || x.symbol.includes(keyword))
          .sort((a: any, b: any) => b.changePercent - a.changePercent)
          .slice(0, limit);
        if (!items.length) {
          return { available: false, concept, conceptName: bkName, reason: `「${bkName || concept}」成分股本次未取到有效行情，或不符合价格/涨跌条件`, items: [] };
        }
        return {
          available: true, concept, conceptName: bkName || concept, items,
          dataSource: '同花顺概念成分（真实代码）+ 腾讯财经公开行情', dataType: 'screen',
          delayDescription: '盘后/延迟数据，非实时逐笔', updatedAt: iso(),
          note: '板块成分归属来自公开分类，个股基本面需以公司公告与定期报告为准',
        };
      } catch (err: any) {
        return { available: false, concept, reason: `概念成分数据源暂不可用：${err?.message || '未知错误'}。可按价格/涨跌条件筛选，或点名具体标的`, items: [] };
      }
    });
  }

  // 数值/关键词分支：新浪全 A 分页拉取（按价格/涨跌/市值/成交额排序），服务端过滤
  const sortField = sortBy === 'price' ? 'trade' : sortBy === 'change' ? 'changepercent' : sortBy === 'mktcap' ? 'mktcap' : 'amount';
  const cacheKey = `a:screen:${sortBy}:${asc}:${minPrice}:${maxPrice}:${minChange}:${maxChange}:${keyword}:${limit}`;
  return memo(cacheKey, 300000, async () => {
    const MAX_PAGES = 12; // 每页100只，最多1200只，覆盖绝大多数筛选场景
    const collected: any[] = [];
    let lastErr = '';
    for (let page = 1; page <= MAX_PAGES; page += 1) {
      try {
        const j = await fetchJson(
          `https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/Market_Center.getHQNodeData?page=${page}&num=100&sort=${sortField}&asc=${asc}&node=hs_a`,
          { headers: { Referer: 'https://finance.sina.com.cn' } },
        );
        if (!Array.isArray(j) || !j.length) break;
        for (const d of j) {
          const price = num(d.trade);
          const changePercent = num(d.changepercent);
          if (!price) continue;
          if (keyword && !String(d.name || '').includes(keyword) && !String(d.code || '').includes(keyword)) continue;
          if (!pass(price, changePercent)) continue;
          collected.push({
            symbol: String(d.symbol || ''), code: String(d.code || ''), name: d.name,
            market: 'CN_A', currency: 'CNY', sector: '见上市公司定期报告',
            price, openPrice: num(d.open), highPrice: num(d.high), lowPrice: num(d.low),
            prevClose: num(d.settlement), changeAmount: num(d.pricechange), changePercent,
            volume: num(d.volume), turnover: num(d.amount),
            peRatio: num(d.per) || undefined, pbRatio: num(d.pb) || undefined,
            marketCap: num(d.mktcap) * 10000,
            status: 'delayed', isDelayed: true,
            delayDescription: '公开行情接口 · 盘后/延迟数据，非实时逐笔',
            dataSource: '新浪财经公开行情接口', dataType: 'stock_quote', updatedAt: iso(),
          });
        }
        if (collected.length >= limit * 3) break;
      } catch (err: any) {
        lastErr = err?.message || '未知错误';
        break;
      }
    }
    if (!collected.length) {
      return {
        available: false, items: [],
        reason: lastErr ? `真实行情筛选暂不可用：${lastErr}` : '当前条件下未匹配到真实 A 股标的，可放宽价格/涨跌区间或点名具体标的',
      };
    }
    const items = collected.slice(0, limit);
    return {
      available: true, items,
      dataSource: '新浪财经公开行情接口（真实 A 股列表）', dataType: 'screen',
      delayDescription: '盘后/延迟数据，非实时逐笔', updatedAt: iso(),
      screened: { minPrice, maxPrice, minChange, maxChange, keyword, sortBy, asc },
      note: '筛选结果为满足价格/涨跌条件的真实标的，不构成推荐或买卖建议',
    };
  });
}


// ===== 市场总览：大盘情绪 + 板块涨跌排名 + 资金流向 + 热门题材（均为公开真实数据） =====
async function loadMarketOverview() {
  return memo('a:market-overview', 180000, async () => {
    const strip = (s: any) => String(s || '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&gt;/g, '>').replace(/&amp;/g, '&').trim();
    const n = (v: any) => { const x = Number(String(v ?? '').replace(/,/g, '')); return Number.isFinite(x) ? x : 0; };

    // 1) 大盘指数（腾讯公开行情，云端已验证稳定）
    let indices: any[] = [];
    try {
      const r: any = await loadIndices();
      indices = Array.isArray(r?.items) ? r.items : [];
    } catch (_) { /* 指数降级为空，前端显示不可用 */ }

    // 2) 行业板块（同花顺公开行业板块页：涨跌幅/成交额/净流入/涨跌家数/领涨股）
    let sectors: any[] = [];
    let sectorError = '';
    try {
      let html = '';
      try {
        html = await fetchGbkText('https://q.10jqka.com.cn/thshy/', { headers: { Referer: 'https://q.10jqka.com.cn/' } });
      } catch (_) {
        html = await fetchGbkText('https://q.10jqka.com.cn/thshy/index/field/199112/order/desc/page/1/', { headers: { Referer: 'https://q.10jqka.com.cn/' } });
      }
      const rows = html.match(/<tr>[\s\S]*?<\/tr>/g) || [];
      for (const row of rows) {
        const tds = row.match(/<td[^>]*>([\s\S]*?)<\/td>/g) || [];
        if (tds.length < 12) continue;
        const cell = tds.map((t) => strip(t));
        const codeM = tds[1].match(/code\/(\d+)\//);
        const leaderM = tds[9].match(/(\d{6})\//);
        const name = cell[1];
        if (!name) continue;
        sectors.push({
          code: codeM ? codeM[1] : '', name,
          changePercent: n(cell[2]), volumeWanShou: n(cell[3]), amountYi: n(cell[4]),
          netInflowYi: n(cell[5]), upCount: n(cell[6]), downCount: n(cell[7]),
          leader: cell[9], leaderCode: leaderM ? leaderM[1] : '', leaderChange: n(cell[11]),
        });
      }
      if (!sectors.length) throw new Error('行业板块页未解析到有效数据');
    } catch (err: any) {
      sectorError = err?.message || '未知错误';
      // failover：同花顺不可用时，用腾讯指数与新浪个股涨跌家数推导市场广度，板块排名降级为空并注明
      sectorError = `同花顺板块源不可用（${sectorError}）；暂无可用的备用板块聚合源，排名已降级`;
    }

    // 3) 概念题材（同花顺概念板块页：真实概念名 + 驱动事件 + 日期 + 成分股数）
    let themes: any[] = [];
    let themeError = '';
    try {
      const html = await fetchGbkText('https://q.10jqka.com.cn/gn/', { headers: { Referer: 'https://q.10jqka.com.cn/' } });
      const rows = html.match(/<tr>[\s\S]*?<\/tr>/g) || [];
      for (const row of rows) {
        const tds = row.match(/<td[^>]*>([\s\S]*?)<\/td>/g) || [];
        if (tds.length < 5) continue;
        const cell = tds.map((t) => strip(t));
        const codeM = tds[1].match(/code\/(\d+)\//);
        const eventM = tds[2].match(/href="([^"]+)"/);
        const date = cell[0];
        const themeName = cell[1];
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !themeName) continue;
        themes.push({
          code: codeM ? codeM[1] : '', name: themeName, date,
          driver: cell[2], driverUrl: eventM ? eventM[1].replace(/^\/\//, 'https://') : '',
          leader: cell[3] && cell[3] !== '--' ? cell[3] : '', constituents: n(cell[4]),
        });
      }
      if (!themes.length) throw new Error('概念板块页未解析到有效数据');
      themes.sort((a, b) => String(b.date).localeCompare(String(a.date)));
    } catch (err: any) { themeError = err?.message || '未知错误'; }

    // 4) 市场广度与情绪（基于真实板块数据推导，标注为统计口径）
    const upSectors = sectors.filter((s) => s.changePercent > 0).length;
    const downSectors = sectors.filter((s) => s.changePercent < 0).length;
    const upAmount = sectors.filter((s) => s.netInflowYi > 0).reduce((a, s) => a + s.netInflowYi, 0);
    const downAmount = sectors.filter((s) => s.netInflowYi < 0).reduce((a, s) => a + s.netInflowYi, 0);
    const idxAvg = indices.length ? indices.reduce((a, x) => a + num(x.changePercent), 0) / indices.length : null;
    const mood = idxAvg === null ? '数据不足' :
      (idxAvg > 1 && upSectors > downSectors * 1.5) ? '偏强' :
      (idxAvg < -1 && downSectors > upSectors * 1.5) ? '偏弱' : '震荡分化';

    const sortedUp = [...sectors].sort((a, b) => b.changePercent - a.changePercent);
    const sortedDown = [...sectors].sort((a, b) => a.changePercent - b.changePercent);
    const sortedInflow = [...sectors].sort((a, b) => b.netInflowYi - a.netInflowYi);
    const sortedOutflow = [...sectors].sort((a, b) => a.netInflowYi - b.netInflowYi);

    // 5) 当日热门题材：行业板块按当日涨幅取前 6（同花顺概念页只有收录日，没有当日涨幅，不能用来衡量热度）
    let driverNews: any[] = [];
    try {
      const nres: any = await loadNews(30);
      driverNews = Array.isArray(nres?.items) ? nres.items : [];
    } catch (_) { /* 驱动事件缺失不影响总览 */ }
    const bjDayOf = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
    const bjToday = bjDayOf(new Date());
    const bjWeekday = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Shanghai', weekday: 'short' }).format(new Date());
    const lastNewsDate = driverNews[0]?.published_at ? bjDayOf(new Date(driverNews[0].published_at)) : '';
    // 周末/节假日没有当日成交，日期回退到最近一条资讯的北京日期
    const sectorDate = /Sat|Sun/.test(bjWeekday) ? (lastNewsDate || bjToday) : bjToday;
    const hotThemes = sortedUp.slice(0, 6).map((s: any) => {
      const hit = driverNews.find((nw) => {
        const hay = `${nw?.title || ''} ${nw?.summary || ''}`;
        return (s.name && hay.includes(String(s.name))) || (s.leader && hay.includes(String(s.leader)));
      });
      return {
        code: s.code, name: s.name,
        changePercent: s.changePercent, netInflowYi: s.netInflowYi,
        upCount: s.upCount, downCount: s.downCount,
        leader: s.leader || '', leaderChange: s.leaderChange || 0,
        date: sectorDate,
        driver: hit ? String(hit.title || '').slice(0, 60) : '',
        driverUrl: hit ? String(hit.url || '') : '',
      };
    });
    const newConceptList = (() => {
      const sorted = [...themes].sort((a, b) => String(b.date).localeCompare(String(a.date)));
      const cutoff = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
      const recent = sorted.filter((t) => String(t.date) >= cutoff);
      // 近 30 天无收录时，返回最近 6 条并显式标注非近期，避免用旧数据冒充"近期"
      return (recent.length ? recent : sorted.slice(0, 6)).map((t) => ({
        ...t, isRecent: String(t.date) >= cutoff, note: '概念收录日，非当日热度',
      }));
    })();

    // 3) 概念指数涨跌榜（同花顺概念详情页头部：指数点位 + 当日涨跌幅）
    let conceptRankings: any = null;
    let conceptError = '';
    try {
      const r = await loadConceptRankings();
      conceptRankings = r.conceptRankings;
      conceptError = r.conceptError;
    } catch (e: any) {
      conceptError = `概念指数榜暂不可用：${String(e?.message || e).slice(0, 100)}`;
    }

    return {
      available: indices.length > 0 || sectors.length > 0,
      indices: indices.map((x: any) => ({ name: x.name, symbol: x.symbol, price: x.price, changePercent: x.changePercent, changeAmount: x.changeAmount })),
      sentiment: {
        mood, indexAvgChange: idxAvg === null ? null : Number(idxAvg.toFixed(2)),
        upSectors, downSectors, flatSectors: sectors.length - upSectors - downSectors,
        totalSectors: sectors.length,
        inflowYi: Number(upAmount.toFixed(2)), outflowYi: Number(downAmount.toFixed(2)),
        basis: '依据主要指数平均涨跌幅与行业板块涨跌家数统计推导，仅为客观描述，非投资建议',
      },
      rankings: {
        topGainers: sortedUp.slice(0, 10),
        topLosers: sortedDown.slice(0, 10),
        topInflow: sortedInflow.slice(0, 10),
        topOutflow: sortedOutflow.slice(0, 10),
      },
      conceptRankings,
      fundRanking: { available: false, reason: '免费数据源暂未覆盖场外基金实时涨跌榜', items: [] },
      themes: { hot: hotThemes, newConcepts: newConceptList },
      themesArray: newConceptList,
      themeDateBasis: 'themes.hot 为行业板块当日涨幅前 6（日期为该板块数据所属交易日）；themes.newConcepts 的日期为同花顺概念收录日，非当日热度',
      degraded: { sectors: sectorError, themes: themeError, concepts: conceptError, indices: indices.length ? '' : '指数数据源暂不可用' },
      dataSource: '腾讯财经公开行情（指数）+ 同花顺公开行业/概念板块页（板块与题材）+ 腾讯证券概念板块排行（conceptRankings，失败降级东方财富/同花顺）',
      dataType: 'market_overview',
      delayDescription: '公开渠道盘后/延迟数据，非交易所实时逐笔；行业/概念板块与资金流向为公开统计口径，conceptRankings 来自腾讯证券概念板块排行（降级时依次为东方财富、同花顺）',
      updatedAt: iso(),
      note: '板块涨跌、资金流向与题材驱动事件均来自公开数据；"原因"仅为客观线索呈现（领涨股、涨跌家数、资金方向、公开驱动事件），不构成因果断言或投资建议',
    };
  });
}

function beijingDayBounds() {
  const now = new Date();
  const bj = new Date(now.getTime() + 8 * 3600 * 1000);
  const day = bj.toISOString().slice(0, 10);
  const start = new Date(day + 'T00:00:00+08:00').getTime();
  const end = new Date(day + 'T23:59:59+08:00').getTime();
  return { day, start, end };
}

/** 股东户数（东方财富数据中心公开季报口径） */
async function loadHolders(body: any) {
  const limit = Math.min(Math.max(Number(body?.limit) || 10, 1), 50);
  return memo(`a:holders:${limit}`, 1800000, async () => {
    try {
      const url = `https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_HOLDERNUMLATEST&columns=ALL&pageNumber=1&pageSize=${limit}&sortColumns=HOLDER_NUM&sortTypes=-1&source=WEB&client=WEB`;
      const res = await fetch(url, {
        headers: { Referer: 'https://data.eastmoney.com/', 'User-Agent': UA },
        signal: AbortSignal.timeout(15000),
      });
      if (!res.ok) throw new Error(`上游接口 HTTP ${res.status}`);
      const j: any = await res.json();
      const rows: any[] = Array.isArray(j?.result?.data) ? j.result.data : [];
      const items = rows.map((r) => ({
        code: String(r.SECURITY_CODE || ''),
        name: String(r.SECURITY_NAME_ABBR || ''),
        holderNum: num(r.HOLDER_NUM),
        prevHolderNum: num(r.PRE_HOLDER_NUM),
        holderNumChange: num(r.HOLDER_NUM_CHANGE),
        holderNumRatio: num(r.HOLDER_NUM_RATIO),
        endDate: String(r.END_DATE || '').slice(0, 10),
      })).filter((x) => x.code && x.name);
      if (!items.length) throw new Error('接口未返回股东户数数据');
      return {
        available: true,
        items: items.slice(0, limit),
        dataSource: '东方财富数据中心 · 股东户数（公开季报口径）',
        dataType: 'holder_count',
        updatedAt: iso(),
      };
    } catch (err: any) {
      return {
        available: false,
        reason: `股东户数数据源暂不可用：${err?.message || '未知错误'}`,
        items: [],
        dataType: 'holder_count',
        updatedAt: iso(),
      };
    }
  });
}

/** showtime 是北京时间字符串，显式按 GMT+0800 解析，避免 Edge 运行环境为 UTC 时偏移 8 小时 */
function parseBeijingTime(showtime: any): string | null {
  const raw = String(showtime || '').trim();
  const m = raw.match(/^(\d{4})-(\d{2})-(\d{2})\s+(\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) return null;
  const [, y, mo, d, h, mi, sec = '00'] = m;
  const t = new Date(`${y}-${mo}-${d}T${h}:${mi}:${sec}+08:00`);
  return Number.isFinite(t.getTime()) ? t.toISOString() : null;
}

async function loadNews(limit: number, symbols: string[] = [], keywords: string[] = []) {
  return memo(`a:news:${limit}:${(symbols || []).join(',')}|kw:${(keywords || []).join(',')}`, 300000, async () => {
    const bjDay = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
    // 滚动 24 小时窗口：凌晨 0 点后不再因为没有「当天」新闻而返回空
    const nowMs = Date.now();
    const since = nowMs - 24 * 3600 * 1000;
    const windowStart = new Date(since).toISOString();
    const windowEnd = new Date(nowMs).toISOString();
    const startBeijing = bjDay(new Date(since));
    const endBeijing = bjDay(new Date(nowMs));
    const dateScope = `${startBeijing} ~ ${endBeijing}`;
    const inWindow = (publishedIso: string) => {
      const t = new Date(publishedIso).getTime();
      return Number.isFinite(t) && t >= since;
    };
    const all: any[] = [];

    // 源 1：东方财富快讯（20 条，北京时间字符串）
    try {
      const txt = await fetchText('https://newsapi.eastmoney.com/kuaixun/v1/getlist_102_ajaxResult_20_1_.html', {
        headers: { Referer: 'https://finance.eastmoney.com/' },
      });
      const matched = txt.match(/var\s+ajaxResult\s*=\s*(\{[\s\S]*\})/);
      if (matched) {
        const j = JSON.parse(matched[1]);
        for (const a of (j.LivesList || [])) {
          const title = String(a.title || '');
          const digest = String(a.digest || '');
          // 关键修复：显式按北京时间解析，避免 UTC 环境下晚 8 小时
          const published = a.showtime ? new Date(String(a.showtime).replace(/-/g, '/') + ' GMT+0800').toISOString() : iso();
          if (!inWindow(published)) continue; // 只保留最近 24 小时
          all.push({
            id: String(a.id || a.newsid || `em-${title}`), title, summary: digest.slice(0, 180),
            source: '东方财富快讯（公开财经媒体）',
            market: /A股|沪深|证监会|科创|创业板|上市公司|央行|国务院|发改委|财政部/.test(title + digest) ? 'CN_A' : 'GLOBAL',
            related_symbols: [], published_at: published, sentiment: 'neutral',
            url: a.url_w || a.url_unique || '', dataType: 'public_news',
          });
        }
      }
    } catch (_) { /* 东财不可用则仅用新浪 */ }

    // 源 2：新浪财经 7×24 滚动（可翻页，Unix 时间戳无时区歧义）
    for (let page = 1; page <= 3; page++) {
      try {
        const url = `https://feed.mix.sina.com.cn/api/roll/get?pageid=153&lid=2516&k=&num=50&page=${page}`;
        const txt = await fetchText(url, { headers: { Referer: 'https://finance.sina.com.cn/' } });
        const j = JSON.parse(txt);
        for (const a of (j?.result?.data || [])) {
          const title = String(a.title || a.intro || '');
          if (!title) continue;
          const ts = Number(a.ctime || a.intime);
          if (!Number.isFinite(ts) || ts <= 0) continue;
          const published = new Date(ts * 1000).toISOString();
          if (!inWindow(published)) continue;
          all.push({
            id: `sina-${a.url || ts}`, title, summary: String(a.intro || '').slice(0, 180) || '点击查看原文',
            source: '新浪财经 7×24 滚动（公开财经媒体）',
            market: /A股|沪深|证监会|科创|创业板|上市公司|央行|国务院|发改委|财政部/.test(title) ? 'CN_A' : 'GLOBAL',
            related_symbols: [], published_at: published, sentiment: 'neutral',
            url: String(a.url || ''), dataType: 'public_news',
          });
        }
      } catch (_) { /* 翻页失败则跳过该页 */ }
    }

    // 去重：按标题前 40 字
    const seen = new Set<string>();
    let items = all.filter((x) => {
      const k = x.title.slice(0, 40);
      if (seen.has(k)) return false;
      seen.add(k); return true;
    }).sort((a, b) => new Date(b.published_at).getTime() - new Date(a.published_at).getTime());

    // 标的匹配：按持仓/自选的名称、代码，以及所属行业/板块关键词过滤（动态追踪用）
    const wanted = (symbols || []).map((v) => String(v || '').trim().toUpperCase()).filter(Boolean);
    const wantedKw = (keywords || []).map((v) => String(v || '').trim().toUpperCase()).filter((v) => v.length >= 2);
    if (wanted.length || wantedKw.length) {
      items = items.filter((x) => {
        const hay = `${x.title} ${x.summary}`.toUpperCase();
        return wanted.some((w) => hay.includes(w)) || wantedKw.some((k) => hay.includes(k));
      });
      return {
        available: true, items: items.slice(0, Math.min(Math.max(Number(limit) || 30, 1), 200)),
        dataSource: '东方财富快讯 + 新浪财经 7×24（最近 24 小时，按标的名称/代码与所属行业板块匹配）', dataType: 'public_news',
        dateScope, windowStart, windowEnd, windowDescription: '北京时间最近 24 小时公开快讯',
        total: items.length, updatedAt: iso(), matchedKeywords: wantedKw,
      };
    }

    const cap = Math.min(Math.max(Number(limit) || 100, 1), 200);
    return {
      available: true, items: items.slice(0, cap),
      dataSource: '东方财富快讯 + 新浪财经 7×24（公开财经媒体，最近 24 小时）', dataType: 'public_news',
      dateScope, windowStart, windowEnd, windowDescription: '北京时间最近 24 小时公开快讯',
      total: items.length, updatedAt: iso(),
    };
  });
}

async function fetchGbkText(url: string, init: RequestInit = {}) {
  const res = await fetch(url, { ...init, headers: { 'User-Agent': UA, ...(init.headers || {}) }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`上游接口 HTTP ${res.status}`);
  return new TextDecoder('gbk').decode(await res.arrayBuffer());
}
function txKey(code: string) { return code.startsWith('6') ? `sh${code}` : `sz${code}`; }
function parseTxQuote(txt: string, key: string) {
  const m = txt.match(new RegExp(`v_${key}="([^"]*)"`));
  if (!m) return null;
  const p = m[1].split('~');
  if (p.length < 40) return null;
  return { name: p[1], code: p[2], price: num(p[3]), prevClose: num(p[4]), open: num(p[5]), changeAmount: num(p[31]), changePercent: num(p[32]), high: num(p[33]), low: num(p[34]), volume: num(p[36]), amountWan: num(p[37]), turnoverRate: num(p[38]), pe: num(p[39]) || undefined, pb: num(p[46]) || undefined, marketCapYi: num(p[45]), time: p[30] };
}

async function runProbe() {
  const targets: any[] = [
    { name: '腾讯实时行情', url: 'https://qt.gtimg.cn/q=sh600519', gbk: true },
    { name: '腾讯日K线', url: 'https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?param=sh600519,day,,,30,qfq', gbk: false },
    { name: '腾讯搜索', url: 'https://smartbox.gtimg.cn/s3/?q=600519&t=all', gbk: true },
    { name: '新浪成交额排行', url: 'https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/Market_Center.getHQNodeData?page=1&num=5&sort=amount&asc=0&node=hs_a', gbk: false, referer: 'https://finance.sina.com.cn' },
    { name: '东财财务数据中心', url: 'https://datacenter-web.eastmoney.com/api/data/v1/get?reportName=RPT_LICO_FN_CPD&columns=ALL&filter=(SECURITY_CODE%3D%22600519%22)&pageNumber=1&pageSize=1&sortColumns=REPORTDATE&sortTypes=-1&source=WEB&client=WEB', gbk: false, referer: 'https://data.eastmoney.com/' },
    { name: '巨潮资讯公告', url: 'https://www.cninfo.com.cn/new/hisAnnouncement/query', gbk: false, post: true },
  ];
  const results: any[] = [];
  for (const t of targets) {
    const started = Date.now();
    try {
      const headers: any = { 'User-Agent': UA };
      if (t.referer) headers.Referer = t.referer;
      const init: RequestInit = { headers, signal: AbortSignal.timeout(15000) };
      if (t.post) {
        init.method = 'POST';
        headers['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8';
        init.body = new URLSearchParams({ pageNum: '1', pageSize: '3', column: 'szse', tabName: 'fulltext', plate: '', stock: '600519,gssh0600519', searchkey: '', secid: '', category: '', trade: '', seDate: '', sortName: '', sortType: '', isHLtitle: 'true' }).toString();
      }
      const res = await fetch(t.url, init);
      const buf = await res.arrayBuffer();
      const text = t.gbk ? new TextDecoder('gbk').decode(buf) : new TextDecoder('utf-8').decode(buf);
      results.push({ name: t.name, status: res.status, length: buf.byteLength, sample: text.slice(0, 200), ms: Date.now() - started });
    } catch (e: any) {
      results.push({ name: t.name, status: 0, length: 0, sample: '', error: String(e?.message || e), ms: Date.now() - started });
    }
  }
  return { available: true, results, updatedAt: iso() };
}


/* ===== 板块（概念/行业）快照：同花顺真实板块指数 + 指数日K + 成分 + 当日资讯 =====
   板块涨跌来自真实板块指数（885xxx），不使用成分股等权自算。 */
const THS_BOARD_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36',
  Referer: 'https://q.10jqka.com.cn/',
};

async function thsPage(url: string) {
  const res = await fetch(url, { headers: THS_BOARD_HEADERS, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`上游接口 HTTP ${res.status}`);
  return new TextDecoder('gbk').decode(await res.arrayBuffer());
}

function pickText(html: string, re: RegExp) {
  const m = html.match(re);
  return m ? String(m[1]).trim() : '';
}

type ThsBoard = { code: string; name: string };

async function loadThsBoards(kind: 'concept' | 'industry'): Promise<ThsBoard[]> {
  const url = kind === 'concept' ? 'https://q.10jqka.com.cn/gn/' : 'https://q.10jqka.com.cn/thshy/';
  const html = await thsPage(url);
  const seen = new Map<string, string>();
  for (const m of html.matchAll(/\/detail\/code\/(\d{3,6})\/?"[^>]*>([^<]{2,14})</g)) {
    const code = m[1];
    const name = m[2].trim();
    if (!name || /^\d+$/.test(name)) continue;
    if (!seen.has(code)) seen.set(code, name);
  }
  if (!seen.size) throw new Error('板块清单解析为空');
  return Array.from(seen, ([code, name]) => ({ code, name }));
}

type ConceptRow = { code: string; name: string; date: string; driver: string; constituents: number };

/** 概念列表页（同花顺 /gn/）：日期/概念名称/驱动事件/龙头股/成分股数量 */
async function loadConceptList(): Promise<ConceptRow[]> {
  const html = await thsPage('https://q.10jqka.com.cn/gn/');
  const strip = (s: string) => String(s || '').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').trim();
  const rows = html.match(/<tr>[\s\S]*?<\/tr>/g) || [];
  const out: ConceptRow[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    const tds = row.match(/<td[^>]*>([\s\S]*?)<\/td>/g) || [];
    if (tds.length < 4) continue;
    const cell = tds.map(strip);
    const codeM = tds[1]?.match(/code\/(\d{3,6})\//) || row.match(/\/gn\/detail\/code\/(\d{3,6})\//);
    const code = codeM ? codeM[1] : '';
    const name = cell[1] || '';
    if (!code || !name || seen.has(code)) continue;
    seen.add(code);
    out.push({
      code,
      name,
      date: cell[0] || '',
      driver: cell[2] || '',
      constituents: Number(String(cell[4] || '').replace(/[^\d]/g, '')) || 0,
    });
  }
  return out;
}

/** 概念详情页头部：概念指数点位 + 当日涨跌额 / 涨跌幅（同花顺口径，盘后/延迟） */
async function loadConceptQuote(meta: ConceptRow) {
  const html = await thsPage(`https://q.10jqka.com.cn/gn/detail/code/${meta.code}/`);
  const m = html.match(/<h3>([^<]+)<span>(\d+)<\/span><\/h3>[\s\S]{0,300}?board-zdf[^>]*>([^<]+)<\/p>/);
  if (!m) return null;
  const nums = m[3].replace(/&nbsp;/g, ' ').trim().split(/\s+/);
  const changeAmount = num(nums[0]);
  const changePercent = num(String(nums[1] || '').replace('%', ''));
  const priceM = html.match(/class="board-xj[^"]*"[^>]*>\s*(-?[\d.]+)</);
  const rawPercent = String(nums[1] || '').replace('%', '').trim();
  if (!rawPercent || !Number.isFinite(Number(rawPercent))) return null;
  return {
    code: meta.code,
    name: m[1].trim() || meta.name,
    indexCode: m[2],
    indexPrice: priceM ? num(priceM[1]) : null,
    changeAmount,
    changePercent,
    date: meta.date,
    constituents: meta.constituents,
  };
}

/** 东方财富概念板块榜（全市场）：多分片域名轮询，任一可用即采用 */
const EM_CONCEPT_HOSTS = [
  'https://82.push2.eastmoney.com',
  'https://1.push2.eastmoney.com',
  'https://push2delay.eastmoney.com',
  'https://push2his.eastmoney.com',
  'https://push2.eastmoney.com',
];
const EM_CONCEPT_PATH = '/api/qt/clist/get';
const EM_QUERY = 'pz=200&po=1&np=1&fltt=2&invt=2&fid=f3&fs=m:90+t:3&fields=f12,f14,f2,f3,f62';
const EM_HEADERS = { 'User-Agent': 'Mozilla/5.0', Referer: 'https://quote.eastmoney.com/' };

async function loadEastmoneyConceptRankings() {
  const errors: string[] = [];
  for (const base of EM_CONCEPT_HOSTS) {
    const host = base.replace('https://', '');
    try {
      const all: any[] = [];
      let total = Number.POSITIVE_INFINITY;
      for (let page = 1; page <= 6; page++) {
        const url = `${base}${EM_CONCEPT_PATH}?pn=${page}&${EM_QUERY}`;
        const res = await fetch(url, { headers: EM_HEADERS, signal: AbortSignal.timeout(10000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const json: any = await res.json();
        const data = json?.data;
        if (!data || !Array.isArray(data.diff) || !data.diff.length) throw new Error('data.diff 为空');
        const t = num(data.total);
        if (Number.isFinite(t) && t > 0) total = t;
        for (const it of data.diff) {
          const name = String(it?.f14 || '').trim();
          const code = String(it?.f12 || '').trim();
          const pct = num(it?.f3);
          if (!name || !code || !Number.isFinite(pct)) continue;
          const price = num(it?.f2);
          const inflow = num(it?.f62);
          all.push({
            code,
            name,
            changePercent: Number(pct.toFixed(2)),
            indexPrice: Number.isFinite(price) ? price : null,
            netInflowYi: Number.isFinite(inflow) ? Number((inflow / 1e8).toFixed(2)) : null,
            constituents: null,
            source: '东方财富概念板块(全市场)',
          });
        }
        if (all.length >= total || data.diff.length < 200) break;
      }
      if (all.length < 20) throw new Error(`有效概念不足（${all.length}）`);
      const seen = new Set<string>();
      const items = all.filter((x) => (seen.has(x.code) ? false : (seen.add(x.code), true)));
      return { items, host, total: Math.max(items.length, Number.isFinite(total) ? total : items.length) };
    } catch (e: any) {
      errors.push(`${host}: ${String(e?.message || e).slice(0, 60)}`);
    }
  }
  throw new Error(errors.join('；'));
}

/** 腾讯证券概念板块排行（全市场，一次拉取 300 条后本地排序） */
const TX_RANK_URL = 'https://proxy.finance.qq.com/ifzqgtimg/appstock/app/mktHs/rank';
const TX_HEADERS = { 'User-Agent': 'Mozilla/5.0', Referer: 'https://gu.qq.com/' };

function txConceptItem(it: any) {
  const name = String(it?.bd_name || '').trim();
  const code = String(it?.bd_code || '').trim();
  const pct = num(it?.bd_zdf);
  if (!name || !code || !Number.isFinite(pct)) return null;
  const price = num(it?.bd_zxj);
  const amount = num(it?.bd_zd);
  return {
    code,
    name,
    changePercent: Number(pct.toFixed(2)),
    indexPrice: Number.isFinite(price) ? price : null,
    changeAmount: Number.isFinite(amount) ? Number(amount.toFixed(2)) : null,
    leaderName: String(it?.nzg_name || '').trim() || null,
    leaderCode: String(it?.nzg_code || '').trim() || null,
    constituents: null,
    netInflowYi: null,
    source: '腾讯概念板块(全市场)',
  };
}

async function txRankFetch(limit: number, ascending: boolean) {
  const url = `${TX_RANK_URL}?l=${limit}&p=1&t=02/averatio${ascending ? '&o=1' : ''}&v=list_data`;
  const res = await fetch(url, { headers: TX_HEADERS, signal: AbortSignal.timeout(12000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json: any = await res.json();
  const arr: any[] = Array.isArray(json?.data) ? json.data : [];
  if (!arr.length) throw new Error('data 为空');
  return arr
    .map(txConceptItem)
    .filter((x): x is NonNullable<ReturnType<typeof txConceptItem>> => !!x);
}

async function loadTencentConceptRankings() {
  // 涨幅榜取降序榜单，跌幅榜取升序榜单（o=1），两榜天然互斥；total 为降序榜实际条数
  const [descList, ascList] = await Promise.all([txRankFetch(300, false), txRankFetch(20, true)]);
  if (descList.length < 20) throw new Error(`有效板块不足（${descList.length}）`);
  const gainers = descList.slice().sort((a, b) => b.changePercent - a.changePercent).slice(0, 10);
  const gset = new Set(gainers.map((x) => x.code));
  const pool = ascList.length ? ascList.slice().sort((a, b) => a.changePercent - b.changePercent) : descList.slice().sort((a, b) => a.changePercent - b.changePercent);
  const losers = pool.filter((x) => !gset.has(x.code)).slice(0, 10);
  return { gainers, losers, total: descList.length };
}

/** 概念涨跌榜：腾讯 → 东方财富多域名 → 同花顺 → 不可用；每级失败原因写入 degraded.concepts */
async function loadConceptRankings() {
  const errors: string[] = [];

  try {
    const { gainers, losers, total } = await loadTencentConceptRankings();
    return {
      conceptRankings: { topGainers: gainers, topLosers: losers, source: '腾讯概念板块(全市场)', total },
      conceptError: '',
    };
  } catch (e: any) {
    errors.push(`腾讯概念榜不可用（${String(e?.message || e).slice(0, 60)}）`);
  }

  try {
    const { items, total } = await loadEastmoneyConceptRankings();
    const desc = items.slice().sort((a, b) => b.changePercent - a.changePercent);
    const take = items.length >= 20 ? 10 : Math.max(1, Math.ceil(items.length / 2));
    const gainers = desc.slice(0, take);
    const gset = new Set(gainers.map((x) => x.code));
    const losers = desc.slice().reverse().filter((x) => !gset.has(x.code)).slice(0, take);
    return {
      conceptRankings: { topGainers: gainers, topLosers: losers, source: '东方财富概念板块(全市场)', total: Math.max(items.length, total || 0) },
      conceptError: `${errors.join('；')}；已降级东方财富概念板块`,
    };
  } catch (e: any) {
    errors.push(`东方财富概念榜不可用（${String(e?.message || e).slice(0, 80)}）`);
  }

  try {
    const list = await loadConceptList();
    if (!list.length) throw new Error('概念列表解析为空');
    const picked = list.slice().sort((a, b) => b.constituents - a.constituents).slice(0, 60);
    const results: any[] = [];
    const queue = picked.slice();
    const workers = Array.from({ length: Math.min(6, queue.length) }, async () => {
      for (;;) {
        const item = queue.shift();
        if (!item) return;
        try {
          const r = await Promise.race([
            loadConceptQuote(item),
            new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 5000)),
          ]);
          if (r) results.push({ ...r, netInflowYi: null, leaderName: null, leaderCode: null, source: '同花顺概念指数（降级）' });
        } catch { /* 单个失败跳过 */ }
      }
    });
    await Promise.all(workers);
    if (!results.length) throw new Error('概念详情页未解析到涨跌幅');
    const desc = results.slice().sort((a, b) => b.changePercent - a.changePercent);
    const take = results.length >= 20 ? 10 : Math.max(1, Math.ceil(results.length / 2));
    const gainers = desc.slice(0, take);
    const gset = new Set(gainers.map((x) => String(x.code)));
    const losers = desc.slice().reverse().filter((x) => !gset.has(String(x.code))).slice(0, take);
    return {
      conceptRankings: { topGainers: gainers, topLosers: losers, source: '同花顺概念指数（降级）', total: results.length },
      conceptError: `${errors.join('；')}；已降级同花顺概念指数`,
    };
  } catch (e: any) {
    errors.push(`同花顺概念榜不可用（${String(e?.message || e).slice(0, 60)}）`);
    return { conceptRankings: null, conceptError: errors.join('；') };
  }
}

function matchBoard(rows: ThsBoard[], keyword: string) {
  const kw = keyword.trim();
  const shortest = (list: ThsBoard[]) => list.slice().sort((a, b) => a.name.length - b.name.length)[0] || null;
  const exact = rows.filter((r) => r.name === kw);
  const contains = rows.filter((r) => r.name.includes(kw));
  const contained = rows.filter((r) => kw.includes(r.name));
  const hit = shortest(exact) || shortest(contains) || shortest(contained);
  const fuzzy = [...exact, ...contains, ...contained];
  const candidates = Array.from(new Set(fuzzy.slice().sort((a, b) => a.name.length - b.name.length).map((r) => r.name))).slice(0, 5);
  return { hit, candidates };
}

async function loadThsBoardDetail(kind: 'concept' | 'industry', boardCode: string) {
  const url = kind === 'concept'
    ? `https://q.10jqka.com.cn/gn/detail/code/${boardCode}/`
    : `https://q.10jqka.com.cn/thshy/detail/code/${boardCode}/`;
  const html = await thsPage(url);

  const indexCode = pickText(html, /id="clid"\s+value='?(\d{3,6})/) || pickText(html, /<h3>[^<]*<span>(\d{3,6})<\/span>/);
  const name = pickText(html, /<div class="board-hq"[^>]*>\s*<h3>([^<]+)<span>/);
  const indexPoint = num(pickText(html, /class="board-xj[^"]*"[^>]*>\s*(-?[\d.]+)</));
  const pageChange = num(pickText(html, /class="board-zdf"[^>]*>[^<]*?(-?\d+\.\d+)%/));
  const upCount = num(pickText(html, /class="arr-rise-s">\s*(\d+)/));
  const downCount = num(pickText(html, /class="arr-fall-s">\s*(\d+)/));
  const inflowYi = num(pickText(html, /资金净流入\(亿\)<\/dt>\s*<dd[^>]*>\s*(-?[\d.]+)/));
  const turnoverYi = num(pickText(html, /成交额\(亿\)<\/dt>\s*<dd[^>]*>\s*(-?[\d.]+)/));
  const rankText = pickText(html, /涨幅排名<\/dt>\s*<dd[^>]*>([^<]+)<\/dd>/);

  // 成分股：只在首段 tbody 内解析（<a stockpage…> + <p class="title">名称</p> + class="data…">-3.16%&nbsp;&nbsp;33.70）
  // 遇到退市/*ST 即停止：其后是「其他/关联」块，不属于板块核心成分，且涨跌幅恒为 0
  const tbStart = html.indexOf('<tbody>');
  const tbEnd = tbStart >= 0 ? html.indexOf('</tbody>', tbStart) : -1;
  const tbody = tbStart >= 0 && tbEnd > tbStart ? html.slice(tbStart, tbEnd) : '';
  const pageInfo = pickText(html, /class="page_info">\s*(\d+\/\d+)\s*</);
  const members: { code: string; name: string; price: number; changePercent: number }[] = [];
  const seen = new Set<string>();
  const blockRe = /stockpage\.10jqka\.com\.cn\/(\d{6})\/?"[^>]*>([\s\S]{0,400}?)<span class="line">/g;
  for (const m of tbody.matchAll(blockRe)) {
    const code = m[1];
    const block = m[2];
    const name = String(block.match(/<p class="title">([^<]+)<\/p>/)?.[1] || '').trim();
    if (!name || seen.has(code)) continue;
    if (/退市|^\*?ST/.test(name)) break;
    const pct = block.match(/class="data[^"]*">[\s\S]{0,40}?([+-]?\d+\.\d+)%/);
    const price = block.match(/%&nbsp;&nbsp;\s*([+-]?\d+\.\d+)/);
    if (!pct) continue;
    seen.add(code);
    members.push({ code, name, changePercent: num(pct[1]), price: price ? num(price[1]) : NaN });
  }

  return { indexCode, name, indexPoint, pageChange, upCount, downCount, inflowYi, turnoverYi, rankText, pageInfo, members };
}

async function loadThsIndexKline(indexCode: string, days: number) {
  const txt = await thsPage(`https://d.10jqka.com.cn/v6/line/bk_${indexCode}/01/last.js`);
  const m = txt.match(/\((\{[\s\S]*\})\)\s*;?\s*$/);
  if (!m) throw new Error('板块指数日K返回格式异常');
  const j = JSON.parse(m[1]);
  const rows = String(j?.data || '').split(';').filter((r) => r && r.length > 10);
  const bars = rows.map((r) => {
    const p = r.split(',');
    const d = String(p[0] || '');
    return {
      date: d.length === 8 ? `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}` : d,
      close: num(p[4]),
      turnover: num(p[6]),
    };
  }).filter((b) => b.close > 0 && /^\d{4}-\d{2}-\d{2}$/.test(b.date));
  if (!bars.length) throw new Error('板块指数日K解析为空');
  return bars.slice(-Math.max(days + 2, 25));
}

function boardStats(bars: { date: string; close: number; turnover: number }[], breadth: { up: number; down: number }, inflow: number) {
  const withPct = bars.map((b, i) => ({
    ...b,
    changePercent: i > 0 && bars[i - 1].close > 0 ? Number(((b.close / bars[i - 1].close - 1) * 100).toFixed(2)) : null,
  }));
  const valid = withPct.filter((b) => b.changePercent !== null) as { date: string; close: number; turnover: number; changePercent: number }[];
  const pcts = valid.map((b) => b.changePercent);
  const turns = valid.map((b) => b.turnover);
  const closes = valid.map((b) => b.close);
  const cum = (n: number) => {
    if (pcts.length < n) return null;
    const factor = pcts.slice(-n).reduce((acc, p) => acc * (1 + p / 100), 1);
    return Number(((factor - 1) * 100).toFixed(2));
  };
  const base = turns.slice(-6, -1);
  const baseAvg = base.length ? base.reduce((a, b) => a + b, 0) / base.length : 0;
  const lastTurn = turns[turns.length - 1] || 0;
  const high20 = closes.length ? Math.max(...closes.slice(-20)) : 0;
  const lastClose = closes[closes.length - 1] || 0;
  return {
    bars: valid,
    stats: {
      lastChange: pcts.length ? Number(pcts[pcts.length - 1].toFixed(2)) : null,
      last5Cum: cum(5),
      last20Cum: cum(20),
      upDays5: pcts.slice(-5).filter((p) => p > 0).length,
      turnoverRatio5: baseAvg > 0 && lastTurn > 0 ? Number(((lastTurn / baseAvg - 1) * 100).toFixed(2)) : null,
      drawdownFromHigh20: high20 > 0 && lastClose > 0 ? Number(((lastClose / high20 - 1) * 100).toFixed(2)) : null,
      breadth: breadth.down > 0 ? Number((breadth.up / breadth.down).toFixed(2)) : null,
      mainNetInflow: inflow,
    },
  };
}

async function loadSectorNews(keyword: string, boardName: string, size = 6) {
  const strip = (s: string) => String(s || '').replace(/<[^>]+>/g, '').trim();
  const queries = Array.from(new Set([keyword, boardName].map((s) => String(s || '').trim()).filter(Boolean)));
  const settled = await Promise.allSettled(queries.map(async (q) => {
    const param = {
      uid: '', keyword: q, type: ['cmsArticleWebOld'], client: 'web', clientType: 'web', clientVersion: 'curr',
      param: { cmsArticleWebOld: { searchScope: 'default', sort: 'time', pageIndex: 1, pageSize: size } },
    };
    const url = `https://search-api-web.eastmoney.com/search/jsonp?cb=cb&param=${encodeURIComponent(JSON.stringify(param))}`;
    const txt = await fetchText(url, { headers: { Referer: 'https://so.eastmoney.com/' } });
    const m = txt.match(/^[^(]*\((\{[\s\S]*\})\)\s*;?$/);
    if (!m) throw new Error('资讯搜索结果格式异常');
    const list: any[] = JSON.parse(m[1])?.result?.cmsArticleWebOld || [];
    return list.map((x) => ({
      title: strip(x.title),
      source: x.mediaName ? `${strip(x.mediaName)}（公开财经媒体）` : '东方财富资讯搜索（公开财经媒体）',
      publishedAt: x.date ? new Date(`${String(x.date).replace(' ', 'T')}+08:00`).toISOString() : iso(),
      url: String(x.url || ''),
    })).filter((x) => x.title);
  }));
  const all: any[] = [];
  const seen = new Set<string>();
  for (const s of settled) {
    if (s.status !== 'fulfilled') continue;
    for (const item of s.value) {
      const key = item.title.slice(0, 40);
      if (seen.has(key)) continue;
      seen.add(key);
      all.push(item);
    }
  }
  return all.sort((a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime()).slice(0, size);
}

async function loadSector(body: any) {
  const keyword = String(body?.keyword || '').trim();
  const days = Math.min(Math.max(Number(body?.days) || 12, 5), 30);
  if (!keyword) return { available: false, reason: '缺少板块关键词', updatedAt: iso() };

  return memo(`a:sector:${keyword}:${days}`, 180000, async () => {
    let boardType: 'concept' | 'industry' = 'concept';
    let matched: ThsBoard | null = null;
    let candidates: string[] = [];
    const degraded: Record<string, string> = {};

    try {
      const rows = await loadThsBoards('concept');
      const m = matchBoard(rows, keyword);
      matched = m.hit;
      candidates = m.candidates;
    } catch (e: any) {
      degraded.boards = `概念板块清单不可达：${String(e?.message || e).slice(0, 120)}`;
    }
    if (!matched) {
      try {
        const rows = await loadThsBoards('industry');
        const m = matchBoard(rows, keyword);
        if (m.hit) { matched = m.hit; boardType = 'industry'; }
        candidates = Array.from(new Set([...candidates, ...m.candidates])).slice(0, 5);
      } catch (e: any) {
        degraded.industryBoards = `行业板块清单不可达：${String(e?.message || e).slice(0, 120)}`;
      }
    }
    if (!matched) {
      return {
        available: false,
        keyword,
        reason: '未匹配到同名概念或行业板块',
        candidates,
        degraded,
        dataSource: '同花顺板块页（真实板块指数与涨跌家数）+ 同花顺板块指数日K + 当日公开资讯',
        updatedAt: iso(),
      };
    }

    const board = matched;
    const detailRes = await Promise.allSettled([loadThsBoardDetail(boardType, board.code)]);
    const detail: Awaited<ReturnType<typeof loadThsBoardDetail>> | null =
      detailRes[0].status === 'fulfilled' ? detailRes[0].value : null;
    if (!detail) degraded.detail = `板块详情页不可用：${String((detailRes[0] as any)?.reason?.message || '').slice(0, 120)}`;

    const indexCode = detail?.indexCode || '';
    const [kRes, newsRes] = await Promise.allSettled([
      indexCode ? loadThsIndexKline(indexCode, days) : Promise.reject(new Error('未取到板块指数代码')),
      loadSectorNews(keyword, detail?.name || board.name, 6),
    ]);

    const bars = kRes.status === 'fulfilled' ? kRes.value : [];
    if (kRes.status === 'rejected') degraded.kline = `日K源不可达：${String((kRes.reason as any)?.message || '').slice(0, 100)}`;
    else if (!bars.length) degraded.kline = '日K源不可达';

    const newsItems: any[] = newsRes.status === 'fulfilled' ? (newsRes.value as any[]) || [] : [];
    if (!newsItems.length) degraded.news = '板块相关资讯暂不可用';

    const upCount = detail?.upCount || 0;
    const downCount = detail?.downCount || 0;
    const inflow = detail && Number.isFinite(detail.inflowYi) ? Math.round(detail.inflowYi * 1e8) : 0;
    const { bars: validBars, stats } = boardStats(bars, { up: upCount, down: downCount }, inflow);
    // 日K 缺失时，当日涨跌幅回落到详情页口径，保证 quote 仍可用
    if (stats.lastChange === null && detail && Number.isFinite(detail.pageChange)) stats.lastChange = detail.pageChange;

    if (detail && Number.isFinite(detail.pageChange) && stats.lastChange !== null && Math.abs(detail.pageChange - stats.lastChange) > 0.1) {
      degraded.change = `详情页板块涨幅 ${detail.pageChange}% 与指数日K自算 ${stats.lastChange}% 不一致，以日K为准`;
    }

    const members = (detail?.members || []).slice().sort((a, b) => b.changePercent - a.changePercent);
    const laggards = members.slice(-8).reverse();
    if (!members.length) degraded.constituents = '板块成分股未解析到';
    const kline = validBars.slice(-days).map((b) => ({ date: b.date, close: b.close, changePercent: b.changePercent, turnover: b.turnover }));

    return {
      available: true,
      keyword,
      matchedName: detail?.name || board.name,
      matchedCode: board.code,
      boardType,
      indexCode,
      indexPoint: detail?.indexPoint ?? null,
      lastTradeDate: validBars[validBars.length - 1]?.date || null,
      memberCount: upCount + downCount,
      rankText: detail?.rankText || '',
      quote: {
        lastChange: stats.lastChange,
        turnover: detail && Number.isFinite(detail.turnoverYi) ? Math.round(detail.turnoverYi * 1e8) : null,
        mainNetInflow: inflow,
        upCount,
        downCount,
      },
      stats,
      kline,
      leaders: members.slice(0, 8).map((m) => ({ code: m.code, name: m.name, price: m.price, changePercent: m.changePercent, mainNetInflow: null })),
      laggards: laggards,
      news: newsItems.map((n: any) => ({ title: n.title, source: n.source, publishedAt: n.publishedAt, url: n.url })),
      candidates,
      degraded,
      dataSource: `同花顺板块页（真实板块指数与涨跌家数）${bars.length ? ' + 同花顺板块指数日K' : ''} + 当日公开资讯`,
      updatedAt: iso(),
      delayDescription: '公开行情接口 · 盘后/延迟数据，非实时逐笔',
    };
  });
}

const THS_REFERER = { Referer: 'https://q.10jqka.com.cn/' };

function numOrNull(v: any) {
  const t = String(v ?? '').replace(/[%,]/g, '').trim();
  if (!t || t === '--' || t === '-') return null;
  const x = Number(t);
  return Number.isFinite(x) ? x : null;
}

function stripTags(v: string) {
  return v.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').trim();
}

// 「7.76亿」「3532万」「1.2万亿」→ 以「亿」为单位的数值
function amountToYi(v: string): number | null {
  const m = String(v || '').replace(/,/g, '').trim().match(/^(-?[\d.]+)\s*(万亿|亿|万)?/);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n)) return null;
  const unit = m[2] || '';
  if (unit === '万亿') return n * 10000;
  if (unit === '亿') return n;
  if (unit === '万') return n / 10000;
  return n / 100000000;
}

// 同花顺港股/美股行情表解析（成交额列缺失时用 现价×成交量 估算，并如实标注）
async function loadMarketTop10(body: any) {
  const market = String(body?.market || '').toUpperCase();
  const updatedAt = iso();
  if (!['HK', 'US', 'JP', 'EU'].includes(market)) {
    return { available: false, market, items: [], reason: '不支持的市场参数（仅支持 HK / US / JP / EU）', dataSource: '', updatedAt };
  }
  if (market === 'JP' || market === 'EU') {
    return { available: false, market, items: [], reason: '该市场 top10 数据源暂未覆盖', dataSource: '', updatedAt };
  }
  const pageUrl = market === 'HK' ? 'https://q.10jqka.com.cn/hk/' : 'https://q.10jqka.com.cn/us/';
  const pageName = market === 'HK' ? '同花顺港股页' : '同花顺美股页';

  return await memo(`market-top10:${market}`, 180000, async () => {
    let html = '';
    try {
      const res = await fetch(pageUrl, { headers: { 'User-Agent': 'Mozilla/5.0', ...THS_REFERER }, signal: AbortSignal.timeout(15000) });
      if (!res.ok) {
        return { available: false, market, items: [], reason: `${pageName}返回 HTTP ${res.status}，该市场数据源暂不可用`, dataSource: pageName, updatedAt: iso() };
      }
      html = new TextDecoder('gbk').decode(await res.arrayBuffer());
    } catch (e: any) {
      return { available: false, market, items: [], reason: `${pageName}抓取失败：${e?.message || '网络错误'}`, dataSource: pageName, updatedAt: iso() };
    }

    const table = html.match(/<table[^>]*m-pager-table[^>]*>[\s\S]*?<\/table>/);
    if (!table) {
      return { available: false, market, items: [], reason: `${pageName}页面结构无法解析，暂不提供该市场 top10`, dataSource: pageName, updatedAt: iso() };
    }

    const rowHtml = [...table[0].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((m) => m[1]);
    const cellsOf = (r: string) => [...r.matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/g)].map((m) => stripTags(m[1]));
    if (rowHtml.length < 2) {
      return { available: false, market, items: [], reason: `${pageName}未返回行情行`, dataSource: pageName, updatedAt: iso() };
    }

    const header = cellsOf(rowHtml[0]);
    const idxOf = (...names: string[]) => {
      for (const n of names) {
        const i = header.findIndex((h) => h.includes(n));
        if (i >= 0) return i;
      }
      return -1;
    };
    const iCode = idxOf('代码', '股票代码');
    const iName = idxOf('名称');
    const iPrice = idxOf('现价', '最新价');
    const iChg = idxOf('涨跌幅');
    const iAmount = idxOf('成交额');
    const iVol = idxOf('成交量');
    if (iCode < 0 || iName < 0 || iPrice < 0) {
      return { available: false, market, items: [], reason: `${pageName}表头字段缺失，暂不提供该市场 top10`, dataSource: pageName, updatedAt: iso() };
    }

    const amountFromField = iAmount >= 0;
    const items = rowHtml.slice(1)
      .map((r) => {
        const cells = cellsOf(r);
        const price = numOrNull(cells[iPrice]);
        const volYi = iVol >= 0 ? amountToYi(cells[iVol]) : null;
        const amountYi = amountFromField ? amountToYi(cells[iAmount]) : (price !== null && volYi !== null ? price * volYi : null);
        const chg = iChg >= 0 ? numOrNull(cells[iChg]) : null;
        return {
          code: cells[iCode] || '',
          name: cells[iName] || '',
          price,
          changePercent: chg,
          amountYi: amountYi === null ? null : Math.round(amountYi * 100) / 100,
          source: amountFromField ? pageName : `${pageName} · 成交额=现价×成交量估算`,
        };
      })
      .filter((it) => it.code && it.name && typeof it.amountYi === 'number' && Number.isFinite(it.amountYi) && Number(it.amountYi) > 0)
      .sort((a, b) => Number(b.amountYi) - Number(a.amountYi))
      .slice(0, 10);

    if (!items.length) {
      return { available: false, market, items: [], reason: `${pageName}未解析出可用的成交额数据`, dataSource: pageName, updatedAt: iso() };
    }

    return {
      available: true,
      market,
      items,
      dataSource: amountFromField ? `${pageName} · 成交额` : `${pageName} · 成交额=现价×成交量估算`,
      updatedAt: iso(),
    };
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  if (!rateOk(req)) {
    return reply({ available: false, reason: '请求过于频繁，请稍后再试', updatedAt: iso() }, 429);
  }

  let body: any = {};
  try { body = await req.json(); } catch (_) { body = {}; }
  const { action, symbol, query, limit, klt } = body || {};

  try {
    switch (action) {
      case 'check-status':
        return reply({
          configured: true,
          provider: '免费公开数据源（腾讯财经公开行情 / 新浪财经公开数据 / 东方财富数据中心 / 巨潮资讯网 / 公开财经媒体）',
          coverage: ['A股主要指数', 'A股个股行情', '历史日K线', '上市公司定期报告', '上市公司公告', '公开财经新闻'],
          missingKeys: [],
          statusText: '所有数据源均为免费公开接口，无需 API Key。数据为盘后/延迟（日终）数据，不是交易所实时逐笔行情；全部返回均带来源、更新时间与数据类型标识。',
          dataSources: [
            { name: '腾讯财经公开行情', type: '实时/日终行情（指数、个股、日K线、证券检索），0 元', cost: 0 },
            { name: '新浪财经公开数据', type: '成交额排行与日K线，0 元', cost: 0 },
            { name: '东方财富数据中心', type: '定期报告财务数据，0 元', cost: 0 },
            { name: '巨潮资讯网', type: '法定披露公告，0 元', cost: 0 },
            { name: '东方财富公开财经快讯', type: '新闻标题/来源/时间/原文链接，0 元', cost: 0 },
          ],
          lastCheckedAt: iso(),
        });

      case 'probe':
        return reply(await runProbe());
      case 'hot':
        return reply(await loadHot(limit || 20));
      case 'indices':
        return reply(await loadIndices());
      case 'search':
        return reply(await loadSearch(query));
      case 'quote':
        return reply(await loadQuote(symbol));
      case 'kline':
        return reply(await loadKline(symbol, klt || limit || 120));
      case 'fundamentals':
        return reply(await loadFundamentals(symbol));
      case 'announcements':
        return reply(await loadAnnouncements(symbol, limit || 8));
      case 'news':
        return reply(await loadNews(limit || 100, body?.symbols || [], body?.keywords || []));
      case 'screen':
        return reply(await loadScreen(body));
      case 'sector':
        return reply(await loadSector(body));
      case 'holders':
        return reply(await loadHolders(body));
      case 'market-top10':
        return reply(await loadMarketTop10(body));
      case 'market-overview':
        return reply(await loadMarketOverview());

      case 'detail': {
        const settled = await Promise.allSettled([
          loadQuote(symbol), loadKline(symbol, limit || 120), loadFundamentals(symbol), loadAnnouncements(symbol, 8),
        ]);
        const pick = (r: PromiseSettledResult<any>) => r.status === 'fulfilled' ? r.value : { available: false, reason: '数据源暂不可用' };
        return reply({
          available: true,
          symbol,
          quote: pick(settled[0]),
          kline: pick(settled[1]),
          fundamentals: pick(settled[2]),
          announcements: pick(settled[3]),
          updatedAt: iso(),
        });
      }

      default:
        return reply({
          status: 'healthy',
          service: 'zhiheng-a-share-data',
          supportedActions: ['check-status', 'probe', 'hot', 'indices', 'search', 'quote', 'kline', 'fundamentals', 'announcements', 'news', 'screen', 'sector', 'market-overview', 'holders', 'market-top10', 'detail'],
          updatedAt: iso(),
        });
    }
  } catch (err: any) {
    return reply({ available: false, reason: `数据源暂不可用：${err?.message || '未知错误'}`, updatedAt: iso() }, 502);
  }
});
