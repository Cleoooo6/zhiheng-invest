import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, Sparkles } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FundDataService } from '@/services/fundDataService';

interface Props {
  code: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRecord?: (asset: { code: string; name: string }) => void;
  onOpenStock?: (code: string, name: string) => void;
  holdingShares?: number | null;
}

const isNum = (v: any): v is number => typeof v === 'number' && Number.isFinite(v);
const fmtPct = (v: any) => (isNum(v) ? `${v >= 0 ? '+' : ''}${v.toFixed(2)}%` : '—');
const pctClass = (v: any) => (Number(v) >= 0 ? 'text-stock-up' : 'text-stock-down');

const RETURNS: Array<[string, string]> = [
  ['近1周', 'w1'], ['近1月', 'm1'], ['近3月', 'm3'], ['近6月', 'm6'],
  ['近1年', 'y1'], ['今年来', 'ytd'], ['成立以来', 'sinceInception'],
];

export const FundDetailDialog: React.FC<Props> = ({ code, open, onOpenChange, onRecord, onOpenStock, holdingShares }) => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(false);
  const [profile, setProfile] = useState<any>(null);
  const [navItems, setNavItems] = useState<Array<{ date: string; nav: number }>>([]);

  useEffect(() => {
    if (!open || !code) return;
    let alive = true;
    setLoading(true);
    setProfile(null);
    setNavItems([]);
    Promise.all([
      FundDataService.getFundProfile(code).catch(() => ({ available: false })),
      FundDataService.getNav(code, 60).catch(() => ({ available: false })),
    ]).then(([p, n]) => {
      if (!alive) return;
      setProfile(p);
      const items = Array.isArray(n?.items) ? n.items : [];
      setNavItems(items
        .filter((x: any) => isNum(Number(x?.nav)) && Number(x.nav) > 0 && typeof x.date === 'string')
        .slice(0, 60)
        .map((x: any) => ({ date: x.date, nav: Number(x.nav) }))
        .reverse());
    }).finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [open, code]);

  const d = profile?.available ? (profile.data || {}) : null;
  const returns = d?.returns || {};

  const spark = useMemo(() => {
    if (navItems.length < 2) return null;
    const vals = navItems.map((x) => x.nav);
    const min = Math.min(...vals);
    const max = Math.max(...vals);
    const span = max - min || 1;
    const pts = vals.map((v, i) => `${(i / (vals.length - 1)) * 300},${76 - ((v - min) / span) * 64}`).join(' ');
    return { pts, up: vals[vals.length - 1] >= vals[0] };
  }, [navItems]);

  const askAI = () => {
    if (!code) return;
    const q = `请解读基金 ${d?.name || ''}（${code}）当前的净值表现、重仓股与行业集中度，并给出需要核实的关键风险点。要求：只依据真实公开数据，不给确定性买卖指令。免责声明：以上内容不构成投资建议。`;
    onOpenChange(false);
    navigate(`/?query=${encodeURIComponent(q)}`);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[calc(100%-2rem)] md:max-w-2xl max-h-[90dvh] overflow-y-auto p-4 md:p-5">
        <DialogHeader className="space-y-2">
          <DialogTitle className="text-left text-base md:text-lg font-semibold flex items-center gap-2 flex-wrap">
            <span className="text-balance">{d?.name || (loading ? '加载中…' : '基金详情')}</span>
            {code && <span className="font-mono text-xs font-normal text-muted-foreground">{code}</span>}
            {d?.type && <Badge variant="secondary" className="text-[11px]">{d.type}</Badge>}
            {d?.purchaseStatus && <Badge variant="outline" className="text-[11px] text-stock-down border-stock-down/40">{d.purchaseStatus}</Badge>}
          </DialogTitle>
        </DialogHeader>

        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-xs text-muted-foreground">
            <Loader2 className="w-4 h-4 animate-spin" /> 加载中
          </div>
        ) : !d ? (
          <div className="space-y-4">
            <div className="text-xs text-muted-foreground py-2">详情暂不可用</div>
            {spark && (
              <div className="rounded-lg border border-border p-3">
                <div className="text-[11px] text-muted-foreground mb-1">近 60 日净值走势</div>
                <svg viewBox="0 0 300 80" preserveAspectRatio="none" className="w-full h-20">
                  <polyline points={spark.pts} fill="none" strokeWidth="1.5" className={spark.up ? 'stroke-stock-up' : 'stroke-stock-down'} />
                </svg>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-4">
            {/* 指标条 */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
              {[
                { k: '单位净值', v: isNum(d.nav) ? d.nav.toFixed(4) : '—', cls: 'text-foreground' },
                { k: '日涨跌', v: fmtPct(d.dayChangePercent), cls: pctClass(d.dayChangePercent) },
                { k: '净资产规模', v: isNum(d.netAssets) ? `${d.netAssets.toFixed(2)} 亿` : '—', cls: 'text-foreground' },
                { k: '基金经理', v: d.manager || '—', cls: 'text-foreground' },
              ].map((m) => (
                <div key={m.k} className="rounded-lg border border-border bg-secondary/30 px-3 py-2.5">
                  <div className="text-[11px] text-muted-foreground">{m.k}</div>
                  <div className={`num text-base font-semibold mt-1 truncate ${m.cls}`}>{m.v}</div>
                </div>
              ))}
            </div>

            {/* 阶段涨幅 */}
            <div className="grid grid-cols-4 md:grid-cols-7 gap-2">
              {RETURNS.map(([label, key]) => (
                <div key={key} className="rounded-md border border-border px-2 py-2 text-center">
                  <div className="text-[11px] text-muted-foreground whitespace-nowrap">{label}</div>
                  <div className={`num text-xs font-semibold mt-1 ${pctClass(returns[key])}`}>{fmtPct(returns[key])}</div>
                </div>
              ))}
            </div>

            {/* 净值走势 */}
            <div className="rounded-lg border border-border p-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] text-muted-foreground">近 60 日净值走势</span>
                {d.navDate && <span className="text-[11px] text-muted-foreground num">{d.navDate}</span>}
              </div>
              {spark ? (
                <svg viewBox="0 0 300 80" preserveAspectRatio="none" className="w-full h-20 mt-1">
                  <polyline points={spark.pts} fill="none" strokeWidth="1.5" className={spark.up ? 'stroke-stock-up' : 'stroke-stock-down'} />
                </svg>
              ) : (
                <div className="h-20 flex items-center justify-center text-[11px] text-muted-foreground">净值走势暂不可用</div>
              )}
            </div>

            {/* 重仓股 */}
            <div>
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-[13px] font-semibold text-foreground">重仓股 TOP10</span>
                {Array.isArray(d.holdingsTheme) && d.holdingsTheme.length > 0 && (
                  <div className="flex items-center gap-1.5 flex-wrap justify-end">
                    {d.holdingsTheme.map((t: any) => (
                      <span key={t.industry} className="text-[11px] text-muted-foreground border border-border rounded px-1.5 py-0.5">
                        {t.industry} {t.count}
                      </span>
                    ))}
                  </div>
                )}
              </div>
              <div className="hidden md:block w-full overflow-x-auto">
                <table className="w-full text-xs min-w-[520px]">
                  <thead className="bg-muted/40 text-muted-foreground">
                    <tr className="h-8">
                      <th className="text-left px-2 font-medium">代码</th>
                      <th className="text-left px-2 font-medium">名称</th>
                      <th className="text-right px-2 font-medium">占净值比</th>
                      <th className="text-left px-2 font-medium">行业</th>
                      <th className="text-right px-2 font-medium">增减仓</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(d.stocks || []).map((s: any) => (
                      <tr key={s.code} className="h-9 border-t border-white/[0.04]">
                        <td className="px-2 font-mono text-muted-foreground">{s.code}</td>
                        <td className="px-2">
                          {onOpenStock ? (
                            <button type="button" className="text-foreground hover:text-primary hover:underline underline-offset-2" onClick={() => onOpenStock(s.code, s.name)}>
                              {s.name}
                            </button>
                          ) : (
                            <span className="text-foreground">{s.name}</span>
                          )}
                        </td>
                        <td className="px-2 text-right num">{isNum(s.weight) ? `${s.weight.toFixed(2)}%` : '—'}</td>
                        <td className="px-2 text-muted-foreground truncate max-w-[100px]">{s.industry || '—'}</td>
                        <td className="px-2 text-right">
                          {s.changeType ? (
                            <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] ${
                              String(s.changeType).includes('增')
                                ? 'text-stock-down border-stock-down/40'
                                : 'text-muted-foreground border-border'
                            }`}>
                              {s.changeType}
                            </span>
                          ) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* 移动端重仓股卡列表 */}
              <div className="md:hidden divide-y divide-white/[0.06] rounded-lg border border-border">
                {(d.stocks || []).map((s: any) => (
                  <div key={`m-${s.code}`} className="px-3 py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      {onOpenStock ? (
                        <button type="button" className="text-sm font-medium text-foreground truncate max-w-full hover:text-primary hover:underline underline-offset-2 text-left" onClick={() => onOpenStock(s.code, s.name)}>
                          {s.name}
                        </button>
                      ) : (
                        <div className="text-sm font-medium text-foreground truncate">{s.name}</div>
                      )}
                      <div className="text-[11px] text-muted-foreground num mt-0.5 truncate">
                        {s.code}{s.industry ? ` · ${s.industry}` : ''}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="num text-sm font-semibold text-foreground">{isNum(s.weight) ? `${s.weight.toFixed(2)}%` : '—'}</div>
                      {s.changeType ? (
                        <span className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] mt-1 ${
                          String(s.changeType).includes('增') ? 'text-stock-down border-stock-down/40' : 'text-muted-foreground border-border'
                        }`}>{s.changeType}</span>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 页脚操作 */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 pt-1 border-t border-white/[0.06]">
              <div className="text-[11px] text-muted-foreground truncate">
                {[d.inceptionDate ? `成立 ${d.inceptionDate}` : null, d.manager ? `管理人 ${d.manager}` : null, isNum(holdingShares) && holdingShares > 0 ? '已在我的持仓' : '未在我的持仓']
                  .filter(Boolean).join(' · ')}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                {onRecord && (
                  <Button variant="outline" size="sm" className="h-10 md:h-9 text-xs flex-1 md:flex-none" onClick={() => onRecord({ code: code || '', name: d.name })}>
                    记一笔
                  </Button>
                )}
                <Button size="sm" className="h-10 md:h-9 text-xs flex-1 md:flex-none" onClick={askAI}>
                  <Sparkles className="w-3.5 h-3.5 mr-1" /> AI 投研
                </Button>
              </div>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};
