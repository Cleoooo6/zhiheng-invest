// 前端技术指标计算：基于真实历史收盘序列计算，数据不足时返回 null 并说明原因
// 与 fund-data 边缘函数中的计算口径保持一致（MA / MACD(12,26,9) / RSI14 / KDJ(9,3,3)）

export interface KLinePoint {
  date?: string;
  open?: number;
  high?: number;
  low?: number;
  close: number;
  volume?: number;
}

export interface IndicatorResult {
  available: boolean;
  reason?: string;
  dataPoints: number;
  asOf?: string;
  ma5: number | null;
  ma10: number | null;
  ma20: number | null;
  ma60: number | null;
  macd: { dif: number; dea: number; macd: number } | null;
  rsi14: number | null;
  kdj: { k: number; d: number; j: number } | null;
  note: string;
}

const sma = (arr: number[], p: number): number | null => {
  if (arr.length < p) return null;
  let sum = 0;
  for (let i = arr.length - p; i < arr.length; i++) sum += arr[i];
  return sum / p;
};

export const computeIndicators = (items: KLinePoint[]): IndicatorResult => {
  const closes = (items || []).map((x) => Number(x.close)).filter((x) => Number.isFinite(x) && x > 0);
  const n = closes.length;
  const base: IndicatorResult = {
    available: false,
    dataPoints: n,
    ma5: null, ma10: null, ma20: null, ma60: null,
    macd: null, rsi14: null, kdj: null,
    note: '基于公开历史收盘序列在前端本地计算，仅供研究参考',
  };
  if (n < 5) return { ...base, reason: '历史数据点不足（少于 5 个），无法计算技术指标' };

  let e12 = closes[0];
  let e26 = closes[0];
  const difs: number[] = [];
  for (let i = 0; i < n; i++) {
    e12 = (closes[i] * 2) / 13 + (e12 * 11) / 13;
    e26 = (closes[i] * 2) / 27 + (e26 * 25) / 27;
    difs.push(e12 - e26);
  }
  let dea = difs[0];
  for (let i = 1; i < n; i++) dea = (difs[i] * 2) / 10 + (dea * 8) / 10;
  const macdBar = 2 * (difs[n - 1] - dea);

  let gains = 0;
  let losses = 0;
  const rp = Math.min(14, n - 1);
  for (let i = n - rp; i < n; i++) {
    const d = closes[i] - closes[i - 1];
    if (d >= 0) gains += d;
    else losses -= d;
  }
  const rsi = losses === 0 ? 100 : 100 - 100 / (1 + gains / rp / (losses / rp));

  let k = 50;
  let d = 50;
  const start = Math.max(8, n - 60);
  for (let i = start; i < n; i++) {
    const w = closes.slice(Math.max(0, i - 8), i + 1);
    const hi = Math.max(...w);
    const lo = Math.min(...w);
    const rsv = hi === lo ? 50 : ((closes[i] - lo) / (hi - lo)) * 100;
    k = (2 / 3) * k + (1 / 3) * rsv;
    d = (2 / 3) * d + (1 / 3) * k;
  }

  const lastDate = items[items.length - 1]?.date;
  return {
    ...base,
    available: true,
    asOf: lastDate,
    ma5: sma(closes, 5),
    ma10: sma(closes, 10),
    ma20: sma(closes, 20),
    ma60: sma(closes, 60),
    macd: { dif: difs[n - 1], dea, macd: macdBar },
    rsi14: rsi,
    kdj: { k, d, j: 3 * k - 2 * d },
  };
};

export const fmtNum = (v: number | null | undefined, digits = 2): string =>
  typeof v === 'number' && Number.isFinite(v) ? v.toFixed(digits) : '--';
