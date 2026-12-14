import { FinancialDataService } from '@/services/financialDataService';
import { FundDataService, type FundInfo } from '@/services/fundDataService';
import type { StockInfo } from '@/types/financial';

export type ShotAssetType = 'stock' | 'etf' | 'otc_fund' | 'cash';

export interface RecognizedAsset {
  key: string;
  /** 模型识别出的原始名称 / 代码（仅作展示与校验线索，不直接入库） */
  rawName: string;
  rawCode: string;
  /** 经真实基础数据校验后回填的真实代码 / 名称（未匹配时为空） */
  code: string;
  name: string;
  assetType: ShotAssetType;
  quantity: string;
  costPrice: string;
  currentPrice: number | null;
  marketValue: number | null;
  profit: number | null;
  profitRate: number | null;
  tradeDate: string | null;
  operation: string | null;
  fee: number | null;
  /** 模型给出的资产类型提示（用于未匹配项的搜索默认类型） */
  hintKind: 'stock' | 'fund';
  matched: boolean;
  matchNote: string;
  checked: boolean;
  mode: 'holding' | 'transaction';
}

const OP_MAP: Record<string, string> = {
  买入: 'buy', 买进: 'buy', 卖出: 'sell', 卖掉: 'sell',
  加仓: 'add', 补仓: 'add', 减仓: 'reduce',
  申购: 'subscribe', 认购: 'subscribe', 赎回: 'redeem',
  定投: 'sip', 定投买入: 'sip', 分红: 'dividend', 红利再投: 'dividend_reinvest',
  转换转入: 'conversion_in', 转换转出: 'conversion_out',
};

export const mapOperation = (text: unknown): string | null => {
  const raw = String(text ?? '').trim();
  if (!raw) return null;
  if (OP_MAP[raw]) return OP_MAP[raw];
  for (const [k, v] of Object.entries(OP_MAP)) {
    if (raw.includes(k)) return v;
  }
  return null;
};

const numOrNull = (v: unknown): number | null => {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[^\d.\-]/g, ''));
  return Number.isFinite(n) ? n : null;
};

const textOrNull = (v: unknown): string | null => {
  const t = String(v ?? '').trim();
  return t && t.toLowerCase() !== 'null' ? t : null;
};

/**
 * 容错解析模型输出：
 * 1) 剥离 <think>/<reasoning> 思考块（部分思考型模型会先输出思考再输出 JSON）
 * 2) 剥离 ```json 代码块标记
 * 3) 依次尝试每个 '[' 起点，取能成功解析的数组（避免思考文本里的方括号干扰）
 */
export const parseRecognizedJson = (text: string): Record<string, unknown>[] | null => {
  if (!text) return null;
  let s = text
    .replace(/<think[\s\S]*?<\/think>/gi, '')
    .replace(/<reasoning[\s\S]*?<\/reasoning>/gi, '')
    .trim();
  s = s.replace(/```(?:json)?/gi, '').trim();

  const starts: number[] = [];
  for (let i = s.indexOf('['); i !== -1 && starts.length < 20; i = s.indexOf('[', i + 1)) starts.push(i);
  if (starts.length === 0) return null;

  // 优先从靠后的起点尝试（JSON 数组通常在思考内容之后）
  for (const start of [...starts].reverse()) {
    const end = s.lastIndexOf(']');
    if (end <= start) continue;
    try {
      const arr = JSON.parse(s.slice(start, end + 1));
      if (Array.isArray(arr) && arr.length > 0) {
        return arr.filter((x) => x && typeof x === 'object') as Record<string, unknown>[];
      }
    } catch {
      // 继续尝试下一个起点
    }
  }
  return null;
};

const bareCode = (v: unknown) => String(v ?? '').split('.')[0].replace(/[^0-9A-Za-z]/g, '').toUpperCase();

const hintToKind = (hint: string): 'fund' | 'stock' =>
  /基金|ETF|LOF|净值|货币|债基/i.test(hint) ? 'fund' : 'stock';

/**
 * 用真实证券/基金基础数据校验模型识别结果。
 * 绝不把模型编造的代码写入结果：匹配不到一律 code='' + matched=false。
 */
export const verifyRecognizedAssets = async (
  items: Record<string, unknown>[]
): Promise<RecognizedAsset[]> => {
  const rows = await Promise.all(
    items.map(async (item, idx): Promise<RecognizedAsset> => {
      const rawName = textOrNull(item.name) || '';
      const rawCode = textOrNull(item.code) || '';
      const hint = textOrNull(item.assetTypeHint) || textOrNull(item.assetType) || '';
      const quantity = numOrNull(item.quantity);
      const costPrice = numOrNull(item.costPrice);
      const operationText = textOrNull(item.operation);
      const op = mapOperation(operationText);
      const tradeDateRaw = textOrNull(item.tradeDate);
      const tradeDate = tradeDateRaw && /^\d{4}-\d{2}-\d{2}$/.test(tradeDateRaw) ? tradeDateRaw : null;

      let code = '';
      let name = '';
      let assetType: ShotAssetType = 'stock';
      let matched = false;
      let matchNote = '待确认（请手动选择标的）';

      const codeKey = bareCode(rawCode);
      const isSixDigit = /^\d{6}$/.test(codeKey);
      const searchTerm = isSixDigit ? codeKey : rawCode || rawName;

      if (searchTerm) {
        // 同时查股票与基金，优先按代码精确匹配，其次按名称
        const preferFund = isSixDigit ? (/^[15]/.test(codeKey) || hintToKind(hint) === 'fund') : hintToKind(hint) === 'fund';
        const [sRes, fRes] = await Promise.allSettled([
          FinancialDataService.searchStocks(searchTerm, 'ALL'),
          FundDataService.searchFunds(searchTerm),
        ]);
        const sList = sRes.status === 'fulfilled' ? ((sRes.value as StockInfo[]) || []) : [];
        const fList = fRes.status === 'fulfilled' ? ((fRes.value as FundInfo[]) || []) : [];

        const sExact = isSixDigit ? sList.find((x) => bareCode(x.symbol) === codeKey) : sList.find((x) => bareCode(x.symbol) === codeKey || x.name === rawName || (rawName && x.name.includes(rawName)));
        const fExact = isSixDigit ? fList.find((x) => bareCode(x.code) === codeKey) : fList.find((x) => bareCode(x.code) === codeKey || x.name === rawName || (rawName && x.name.includes(rawName)));

        if (preferFund && fExact) {
          code = bareCode(fExact.code);
          name = fExact.name || rawName;
          assetType = (fExact as any).fundMarket === 'exchange' ? 'etf' : 'otc_fund';
          matched = true;
        } else if (sExact) {
          code = bareCode(sExact.symbol);
          name = sExact.name || rawName;
          assetType = 'stock';
          matched = true;
        } else if (fExact) {
          code = bareCode(fExact.code);
          name = fExact.name || rawName;
          assetType = (fExact as any).fundMarket === 'exchange' ? 'etf' : 'otc_fund';
          matched = true;
        } else if (sList.length && !isSixDigit) {
          // 名称模糊命中：仅在名称高度吻合时采用（互相包含）
          const cand = sList[0];
          if (rawName && (cand.name.includes(rawName) || rawName.includes(cand.name))) {
            code = bareCode(cand.symbol);
            name = cand.name;
            assetType = 'stock';
            matched = true;
          }
        } else if (fList.length && !isSixDigit) {
          const cand = fList[0];
          if (rawName && (cand.name.includes(rawName) || rawName.includes(cand.name))) {
            code = bareCode(cand.code);
            name = cand.name;
            assetType = (cand as any).fundMarket === 'exchange' ? 'etf' : 'otc_fund';
            matched = true;
          }
        }

        if (matched) matchNote = '已匹配真实标的';
      }

      return {
        key: `row-${idx}-${Date.now()}`,
        rawName,
        rawCode,
        code: matched ? code : '',
        name: matched ? name : rawName,
        assetType,
        quantity: quantity !== null ? String(quantity) : '',
        costPrice: costPrice !== null ? String(costPrice) : '',
        currentPrice: numOrNull(item.currentPrice),
        marketValue: numOrNull(item.marketValue),
        profit: numOrNull(item.profit),
        profitRate: numOrNull(item.profitRate),
        tradeDate,
        operation: op,
        fee: numOrNull(item.fee),
        hintKind: hintToKind(hint),
        matched,
        matchNote,
        checked: matched && quantity !== null && costPrice !== null && quantity > 0,
        mode: op ? 'transaction' : 'holding',
      };
    })
  );
  return rows;
};
