import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { FinancialDataService } from '@/services/financialDataService';
import { FundDataService } from '@/services/fundDataService';

type Hit = { code: string; name: string; kind: 'stock' | 'fund'; tag: string; fundMarket?: 'exchange' | 'otc' };

/** 6 秒超时保护：基金搜索慢/失败时不影响股票候选 */
const withTimeout = <T,>(p: Promise<T>, ms: number): Promise<T> => Promise.race([
  p,
  new Promise<T>((_, reject) => setTimeout(() => reject(new Error('fund-search-timeout')), ms)),
]);

interface Props {
  holdings: Array<{ symbol: string; name: string; shares: number; cost_price: number }>;
  watchlist: Array<{ symbol: string; name: string }>;
  onRecord: (asset: { code: string; name: string; assetType: 'stock' | 'etf' | 'otc_fund' }) => void;
}

const money = (v: any) => {
  const x = Number(v);
  if (!Number.isFinite(x)) return '—';
  return `¥${x.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};
const pct = (v: any) => {
  const x = Number(v);
  if (!Number.isFinite(x)) return null;
  return { text: `${x >= 0 ? '+' : ''}${x.toFixed(2)}%`, up: x >= 0 };
};

export const AssetSearchBar: React.FC<Props> = ({ holdings, watchlist, onRecord }) => {
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Hit[]>([]);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [picked, setPicked] = useState<Hit | null>(null);
  const [detail, setDetail] = useState<any>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [boardName, setBoardName] = useState<string>('');
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const term = q.trim();
    if (!term) { setHits([]); setOpen(false); return; }
    let alive = true;
    const timer = setTimeout(async () => {
      try {
        const [stocks, funds] = await Promise.all([
          FinancialDataService.searchStocks(term).catch(() => [] as any[]),
          withTimeout(FundDataService.searchFunds(term), 6000).catch(() => [] as any[]),
        ]);
        if (!alive) return;
        const stockHits: Hit[] = (stocks as any[]).map((s) => ({
          code: String(s.symbol || s.code || ''),
          name: String(s.name || ''),
          kind: 'stock',
          tag: String(s.market || s.exchange || 'A股'),
        }));
        const fundHits: Hit[] = (funds as any[]).map((f) => ({
          code: String(f.code || f.symbol || ''),
          name: String(f.name || f.shortName || ''),
          kind: 'fund',
          tag: f.fundMarket === 'exchange' ? 'ETF' : '场外基金',
          fundMarket: f.fundMarket === 'exchange' ? 'exchange' : 'otc',
        }));
        // 股票与基金交替合并，避免股票占满名额导致基金候选不显示
        const merged: Hit[] = [];
        const seen = new Set<string>();
        const push = (h: Hit) => {
          if (!h.code || !h.name || seen.has(h.code)) return;
          seen.add(h.code);
          merged.push(h);
        };
        const max = Math.max(stockHits.length, fundHits.length);
        for (let i = 0; i < max && merged.length < 10; i += 1) {
          if (stockHits[i]) push(stockHits[i]);
          if (fundHits[i]) push(fundHits[i]);
        }
        setHits(merged);
        setOpen(merged.length > 0);
        setActive(-1);
      } catch { if (alive) { setHits([]); setOpen(false); } }
    }, 300);
    return () => { alive = false; clearTimeout(timer); };
  }, [q]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (boxRef.current && !boxRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const openDetail = async (hit: Hit) => {
    setOpen(false);
    if (hit.kind === 'fund') {
      onRecord({ code: hit.code, name: hit.name, assetType: hit.fundMarket === 'exchange' ? 'etf' : 'otc_fund' });
      return;
    }
    setPicked(hit);
    setDetail(null);
    setBoardName('');
    setDetailLoading(true);
    try {
      const res: any = await FinancialDataService.getStockDetail(hit.code, 60);
      setDetail(res?.item ? res : { item: res?.item || null });
      const kw = String(res?.item?.industry || res?.item?.sector || hit.name || '').trim();
      if (kw) {
        const sector = await FinancialDataService.getSectorSnapshot(kw, 5).catch(() => null);
        setBoardName(sector?.available ? String(sector.matchedName || '') : '');
      }
    } catch {
      setDetail(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const holding = picked ? holdings.find((h) => h.symbol === picked.code) : undefined;
  const inWatch = picked ? watchlist.some((w) => w.symbol === picked.code) : false;
  const item = detail?.item || {};
  const priceVal = detail?.fund ? item.price ?? item.nav : item.price;
  const chg = pct(item.changePercent);

  return (
    <div ref={boxRef} className="relative w-full">
      <Search className="absolute left-3 top-3.5 w-4 h-4 text-primary" aria-hidden="true" />
      <Input
        value={q}
        aria-label="搜索股票、基金或板块"
        placeholder="搜索股票/基金(查看详情)"
        className="pl-10 h-11 text-sm bg-secondary/40 border-border focus-visible:ring-2 focus-visible:ring-primary/30 focus-visible:border-primary/40"
        role="combobox"
        aria-expanded={open}
        aria-controls="asset-search-results"
        aria-autocomplete="list"
        onChange={(e) => setQ(e.target.value)}
        onFocus={() => { if (hits.length) setOpen(true); }}
        onKeyDown={(e) => {
          if (!open) return;
          if (e.key === 'ArrowDown') { e.preventDefault(); setActive((i) => Math.min(i + 1, hits.length - 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
          else if (e.key === 'Enter') { if (active >= 0) { e.preventDefault(); void openDetail(hits[active]); } }
          else if (e.key === 'Escape') { setOpen(false); }
        }}
      />

      {open && hits.length > 0 && (
        <ul
          id="asset-search-results"
          role="listbox"
          className="absolute z-40 left-0 right-0 top-[52px] rounded-lg border border-border bg-popover shadow-lg max-h-[320px] overflow-y-auto py-1"
        >
          {hits.map((h, i) => (
            <li
              key={`${h.code}-${i}`}
              role="option"
              aria-selected={i === active}
              className={`px-3 py-2 text-xs cursor-pointer flex items-center justify-between gap-2 ${i === active ? 'bg-muted' : 'hover:bg-muted/60'}`}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => void openDetail(h)}
            >
              <span className="min-w-0 truncate">
                <span className="text-foreground">{h.name}</span>
                <span className="ml-2 font-mono text-muted-foreground">{h.code}</span>
              </span>
              <span className="shrink-0 text-[10px] text-muted-foreground border border-border rounded px-1.5 py-0.5">{h.tag}</span>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={!!picked} onOpenChange={(o) => { if (!o) setPicked(null); }}>
        <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-lg max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="text-base font-semibold flex items-center gap-2 flex-wrap">
              <span className="text-balance">{picked?.name || '标的详情'}</span>
              <span className="font-mono text-xs text-muted-foreground">{picked?.code}</span>
              <span className="text-[10px] font-normal text-muted-foreground border border-border rounded px-1.5 py-0.5">{picked?.tag}</span>
            </DialogTitle>
          </DialogHeader>

          {detailLoading ? (
            <div className="py-8 text-center text-xs text-muted-foreground">加载中…</div>
          ) : (
            <div className="space-y-4 text-xs">
              <section className="grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-border p-3">
                  <div className="text-[10px] text-muted-foreground">{detail?.fund ? '最新净值' : '现价'}</div>
                  <div className="mt-1 font-mono text-base tabular-nums">
                    {typeof priceVal === 'number' && Number.isFinite(priceVal) ? priceVal.toFixed(detail?.fund ? 4 : 2) : '—'}
                  </div>
                  {chg && (
                    <div className={`mt-0.5 font-mono tabular-nums ${chg.up ? 'text-stock-up' : 'text-stock-down'}`}>
                      {chg.text}
                    </div>
                  )}
                </div>
                <div className="rounded-lg border border-border p-3">
                  <div className="text-[10px] text-muted-foreground">成交额</div>
                  <div className="mt-1 font-mono text-base tabular-nums">
                    {typeof item.amountYi === 'number' && Number.isFinite(item.amountYi)
                      ? `${item.amountYi.toFixed(2)} 亿`
                      : typeof item.amount === 'number' && Number.isFinite(item.amount)
                        ? `¥${(item.amount / 1e8).toFixed(2)} 亿`
                        : '—'}
                  </div>
                  {detail?.fund && item.navDate && (
                    <div className="mt-0.5 text-[10px] text-muted-foreground">{item.navDate}</div>
                  )}
                </div>
              </section>

              <section className="space-y-1.5">
                <div className="text-[10px] text-muted-foreground">基本面</div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5">
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">行业 / 板块</dt>
                    <dd className="text-foreground truncate">{item.industry || item.sector || '—'}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">市值</dt>
                    <dd className="font-mono tabular-nums">
                      {typeof item.marketCap === 'number' && Number.isFinite(item.marketCap) && item.marketCap > 0
                        ? `${(item.marketCap / 1e8).toFixed(2)} 亿`
                        : '—'}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">PE</dt>
                    <dd className="font-mono tabular-nums">{typeof item.peRatio === 'number' && Number.isFinite(item.peRatio) && item.peRatio !== 0 ? item.peRatio.toFixed(2) : '—'}</dd>
                  </div>
                  <div className="flex justify-between gap-2">
                    <dt className="text-muted-foreground">PB</dt>
                    <dd className="font-mono tabular-nums">{typeof item.pbRatio === 'number' && Number.isFinite(item.pbRatio) && item.pbRatio !== 0 ? item.pbRatio.toFixed(2) : '—'}</dd>
                  </div>
                </dl>
              </section>

              <section className="space-y-1">
                <div className="text-[10px] text-muted-foreground">所属板块</div>
                <div className="text-foreground">{boardName || '数据源未覆盖'}</div>
              </section>

              <section className="space-y-2 rounded-lg bg-muted/40 p-3">
                <div className="text-[10px] text-muted-foreground">关联持仓</div>
                {holding ? (
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <span className="text-foreground">已持有：{Number(holding.shares).toLocaleString('zh-CN')} 股</span>
                    <span className="text-muted-foreground">成本 {money(holding.cost_price)}</span>
                  </div>
                ) : inWatch ? (
                  <div className="text-foreground">已在自选</div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-muted-foreground">未持有</span>
                    <Button
                      size="sm"
                      className="h-8 text-xs shrink-0"
                      onClick={() => {
                        if (!picked) return;
                        onRecord({ code: picked.code, name: picked.name, assetType: picked.kind === 'fund' ? 'otc_fund' : 'stock' });
                        setPicked(null);
                      }}
                    >
                      记一笔
                    </Button>
                  </div>
                )}
              </section>

              <Button
                variant="outline"
                className="w-full h-9 text-xs"
                onClick={() => {
                  if (!picked) return;
                  navigate(`/?query=${encodeURIComponent(`分析${picked.name}(${picked.code})的经营模式、财务估值与核心风险`)}`);
                  setPicked(null);
                }}
              >
                AI 投研
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AssetSearchBar;
