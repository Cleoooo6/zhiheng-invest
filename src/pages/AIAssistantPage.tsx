import React, { useState, useEffect, useRef } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/db/supabase';
import { FinancialDataService, PRESET_STOCKS } from '@/services/financialDataService';
import { FundDataService, type FundInfo } from '@/services/fundDataService';
import { AIService, type AIMessage } from '@/services/aiService';
import { computeIndicators, fmtNum } from '@/utils/indicators';
import type { StockInfo, HoldingRecord } from '@/types/financial';
import {
  Send,
  BookmarkPlus,
  RefreshCw,
  PlusCircle,
  Database,
  Info,
  Search,
  Pencil,
  Trash2,
} from 'lucide-react';
import {
  AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription,
  AlertDialogFooter, AlertDialogCancel, AlertDialogAction,
} from '@/components/ui/alert-dialog';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Button } from '@/components/ui/button';
import { MiniAiOrb } from '@/components/ui/MiniAiOrb';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { AIHero } from '@/components/ai/AIHero';
import { toast } from 'sonner';

/* ===== 概念词识别（CPO 等主题词不是证券代码，禁止用模糊搜索硬匹配） ===== */
const CONCEPT_TERMS = [
  'CPO', '共封装光学', '光模块', '算力', '人工智能', 'AI', '大模型', '半导体', '芯片', '光刻机',
  '新能源', '新能源车', '电动车', '光伏', '储能', '锂电', '固态电池', '风电', '医药', '创新药', '减肥药', '消费',
  '白酒', '军工', '机器人', '低空经济', '无人驾驶', '自动驾驶', '元宇宙', '区块链', '稀土',
  '黄金', '石油', '券商', '银行', '地产', '煤炭', '钢铁', '农业', '旅游', '教育',
  '国企改革', '中特估', '专精特新', '北交所', '科创板', '创业板', '注册制', '退市', 'IPO',
];
const CONCEPT_NOISE = /[吗呢啊吧呀的了是做什么怎么哪些有股基板块相关投向概念题材买卖能可该要看行好靠]/g;
const CONCEPT_PHRASE_NOISE = /值得|值不值|前景|后市|机会|风险|投资|价值|现在|目前|最近|当下|未来|靠谱|怎么看|行不行|好不好|能不能|该不该/g;

export const isConceptOnly = (text: string): boolean => {
  const raw = String(text ?? '').toLowerCase().trim();
  if (!raw) return false;
  const terms = CONCEPT_TERMS.map((t) => t.toLowerCase()).sort((a, b) => b.length - a.length);
  if (terms.includes(raw)) return true;
  let rest = raw;
  terms.forEach((t) => { rest = rest.split(t).join(''); });
  rest = rest.replace(CONCEPT_PHRASE_NOISE, '').replace(CONCEPT_NOISE, '').trim();
  return rest.length === 0;
};

/* ===== 会话相对时间 ===== */
const formatRelativeTime = (iso?: string | null): string => {
  if (!iso) return '';
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return '';
  const now = new Date();
  const diffMs = now.getTime() - t.getTime();
  const diffSec = Math.floor(diffMs / 1000);
  if (diffSec < 60) return '刚刚';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} 分钟前`;
  const sameDay = t.toDateString() === now.toDateString();
  if (sameDay) return `${Math.max(1, Math.floor(diffMs / 3600000))} 小时前`;
  const yest = new Date(now);
  yest.setDate(now.getDate() - 1);
  if (t.toDateString() === yest.toDateString()) {
    return `昨天 ${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
  }
  if (t.getFullYear() === now.getFullYear()) return `${t.getMonth() + 1}月${t.getDate()}日`;
  return `${t.getFullYear()}年${t.getMonth() + 1}月${t.getDate()}日`;
};

/* ===== 轻量 Markdown 渲染（纯 React 实现，不引入第三方库） ===== */
const renderInlineMd = (text: string, keyBase: string): React.ReactNode[] =>
  text
    .split(/(\*\*[\s\S]+?\*\*|`[^`]+`)/g)
    .filter((seg) => seg !== '')
    .map((seg, i) => {
      if (seg.length > 4 && seg.startsWith('**') && seg.endsWith('**')) {
        return <strong key={`${keyBase}-${i}`} className="font-semibold text-foreground">{seg.slice(2, -2)}</strong>;
      }
      if (seg.length > 2 && seg.startsWith('`') && seg.endsWith('`')) {
        return <code key={`${keyBase}-${i}`} className="px-1 py-0.5 rounded bg-muted font-mono text-[12px]">{seg.slice(1, -1)}</code>;
      }
      return <React.Fragment key={`${keyBase}-${i}`}>{seg}</React.Fragment>;
    });

const renderMarkdown = (text: string): React.ReactNode => {
  const lines = String(text ?? '').split('\n');
  const blocks: React.ReactNode[] = [];
  let listItems: string[] = [];
  const flushList = () => {
    if (listItems.length === 0) return;
    const key = `ul-${blocks.length}`;
    blocks.push(
      <ul key={key} className="list-disc pl-4 space-y-1">
        {listItems.map((li, i) => <li key={`${key}-${i}`}>{renderInlineMd(li, `${key}-${i}`)}</li>)}
      </ul>
    );
    listItems = [];
  };

  lines.forEach((rawLine, idx) => {
    const line = rawLine.replace(/\s+$/, '');
    const heading = line.match(/^(#{1,6})\s+(.*)$/);
    const bullet = line.match(/^[-*+]\s+(.*)$/);
    if (heading) {
      flushList();
      const level = heading[1].length;
      const size = level <= 2 ? 'text-base' : level === 3 ? 'text-sm' : 'text-[13px]';
      blocks.push(
        <div key={`h-${idx}`} className={`${size} font-semibold text-foreground mt-1.5 first:mt-0 text-balance`}>
          {renderInlineMd(heading[2], `h-${idx}`)}
        </div>
      );
    } else if (bullet) {
      listItems.push(bullet[1]);
    } else if (!line.trim()) {
      flushList();
    } else {
      flushList();
      // 判断条：首个内容块（非标题、非列表、非免责句）放大并加左侧金色竖线
      const isDisclaimer = line.trim().startsWith('投资有风险');
      const isLead = !isDisclaimer && blocks.length === 0;
      const paraCls = isDisclaimer
        ? 'text-[12px] leading-[1.7] font-medium text-foreground/80 bg-muted border-l-2 border-muted-foreground/40 pl-2.5 pr-2.5 py-1.5 mt-2 mb-1 !rounded-[2px] text-pretty'
        : isLead
          ? 'text-[15px] leading-[1.6] font-medium text-foreground border-l-2 border-primary pl-3'
          : 'text-[13px] leading-[1.85] text-pretty';
      const paraText = isDisclaimer ? line.trim().replace(/[。.]\s*$/, '') : line;
      blocks.push(
        <p key={`p-${idx}`} className={paraCls}>
          {renderInlineMd(paraText, `p-${idx}`)}
        </p>
      );
    }
  });
  flushList();
  return <div className="space-y-3.5">{blocks}</div>;
};

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  structured?: {
    conclusion: string;
    facts: string[];
    logic: string;
    opportunities: string[];
    risks: string[];
    sources: string;
    uncertainty: string;
    targetSymbol?: string;
    targetName?: string;
    personalNote?: string;
    profileMatch?: string;
    model?: string;
    trace?: string;
    traceDetail?: string;
  };
  createdAt: string;
}

interface ChatSessionItem {
  id: string;
  title: string;
  task_type: string;
  updated_at: string;
}

export const AIAssistantPage: React.FC = () => {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [sessions, setSessions] = useState<ChatSessionItem[]>([]);
  const [slotEl, setSlotEl] = useState<HTMLElement | null>(null);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const messageScrollRef = useRef<HTMLDivElement | null>(null);
  const [pulse, setPulse] = useState<any[]>([]);
  const [messages, setMessages] = useState<Message[]>([]);
  const [expandedStructured, setExpandedStructured] = useState<Record<string, boolean>>({});
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');
  const [deletingSessionId, setDeletingSessionId] = useState<string | null>(null);
  const [inputPrompt, setInputPrompt] = useState('');
  // 首屏欢迎页快捷提问：建会话成功后自动补发
  const pendingQuickRef = useRef<string | null>(null);
  const [isThinking, setIsThinking] = useState(false);
  const [userHoldings, setUserHoldings] = useState<HoldingRecord[]>([]);

  const scrollBottomRef = useRef<HTMLDivElement>(null);

  // 初始加载用户历史会话与持仓数据
  useEffect(() => {
    let alive = true;
    FinancialDataService.getMarketIndices()
      .then((list) => { if (alive) setPulse((list || []).slice(0, 6)); })
      .catch(() => { /* 指数暂不可用，保留空态 */ });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (user) {
      loadSessions();
      loadUserHoldings();
    } else {
      // 游客模式默认欢迎消息
      setMessages([
        {
          id: 'welcome',
          role: 'assistant',
          content: '您好，直接说出想了解的标的或问题即可。分析基于公开数据与你的真实记录，不构成投资建议。',
          createdAt: new Date().toISOString()
        }
      ]);
    }
  }, [user]);

  // 自动滚动到底部
  useEffect(() => {
    const box = messageScrollRef.current;
    if (!box) return;
    const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    if (!nearBottom) return;
    scrollBottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, isThinking]);

  const loadSessions = async () => {
    try {
      const { data, error } = await supabase
        .from('chat_sessions')
        .select('*')
        .order('updated_at', { ascending: false });
      if (!error && data) {
        setSessions(data as ChatSessionItem[]);
      }
    } catch (e) {
      console.error('加载会话列表失败:', e);
    }
  };

  const loadUserHoldings = async () => {
    try {
      const { data } = await supabase.from('holdings').select('*');
      if (data) {
        setUserHoldings(data as HoldingRecord[]);
      }
    } catch (e) {
      console.error('加载持仓失败:', e);
    }
  };

  const startNewSession = async () => {
    if (!user) {
      setMessages([
        {
          id: 'guest-welcome',
          role: 'assistant',
          content: '已为您开启新的投研探索。登录后您的对话历史与生成的研究报告将自动同步保存。',
          createdAt: new Date().toISOString()
        }
      ]);
      setActiveSessionId(null);
      return;
    }

    try {
      const { data, error } = await supabase
        .from('chat_sessions')
        .insert({
          title: '新投资研究会话',
          task_type: 'auto',
        })
        .select()
        .single();

      if (!error && data) {
        setSessions(prev => [data as ChatSessionItem, ...prev]);
        setActiveSessionId(data.id);
        setMessages([
          {
            id: 'session-start',
            role: 'assistant',
            content: '你好！我是智衡投资 AI，可协助分析 A 股股票、场内 ETF、场外基金，结合行情、财务、公告、新闻及你的持仓评估影响。请问你想看哪只标的或哪条新闻？',
            createdAt: new Date().toISOString()
          }
        ]);
      }
    } catch (e) {
      console.error('创建会话失败:', e);
    }
  };

  useEffect(() => {
    const find = () => {
      for (const id of ['ai-session-slot', 'ai-session-slot-mobile']) {
        const el = document.getElementById(id);
        if (el && el.getClientRects().length > 0) return el;
      }
      return document.getElementById('ai-session-slot');
    };
    const sync = () => {
      const el = find();
      if (!el) return;
      // 同值短路，避免 MutationObserver 因 portal 自身插入而反复 setState
      setSlotEl((prev) => (prev === el ? prev : el));
    };
    sync();
    window.addEventListener('zh:slot-refresh', sync);
    const mo = new MutationObserver(sync);
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      window.removeEventListener('zh:slot-refresh', sync);
      mo.disconnect();
    };
  }, []);

  useEffect(() => {
    const handler = () => { startNewSession(); };
    window.addEventListener('zh:new-chat', handler);
    return () => window.removeEventListener('zh:new-chat', handler);
  }, [startNewSession]);

  const saveSessionTitle = async (id: string) => {
    if (editingSessionId !== id) return;
    const next = editingTitle.trim().slice(0, 40);
    setEditingSessionId(null);
    if (!next) return;
    setSessions(prev => prev.map(s => (s.id === id ? { ...s, title: next } : s)));
    const { error } = await supabase.from('chat_sessions').update({ title: next }).eq('id', id);
    if (error) toast.error('重命名失败，请稍后重试');
  };

  const handleDeleteSession = async () => {
    const id = deletingSessionId;
    setDeletingSessionId(null);
    if (!id) return;
    const { error } = await supabase.from('chat_sessions').delete().eq('id', id);
    if (error) { toast.error('删除失败，请稍后重试'); return; }
    setSessions(prev => prev.filter(s => s.id !== id));
    if (id === activeSessionId) {
      setActiveSessionId(null);
      setMessages([]);
    }
  };

  const selectSession = async (sessionId: string) => {
    setActiveSessionId(sessionId);
    try {
      const { data, error } = await supabase
        .from('chat_messages')
        .select('*')
        .eq('session_id', sessionId)
        .order('created_at', { ascending: true });

      if (!error && data && data.length > 0) {
        setMessages(data.map(m => ({
          id: m.id,
          role: m.role as 'user' | 'assistant',
          content: m.content,
          structured: m.structured_data,
          createdAt: m.created_at
        })));
      } else {
        setMessages([
          {
            id: 'init-msg',
            role: 'assistant',
            content: '你好！我是智衡投资 AI，可协助分析 A 股股票、场内 ETF、场外基金，结合行情、财务、公告、新闻及你的持仓评估影响。请问你想看哪只标的或哪条新闻？',
            createdAt: new Date().toISOString()
          }
        ]);
      }
      // 切换历史会话后强制滚到底部（不受自动滚动「距底部<80px」限制）
      const stickToBottom = () => {
        const el = messageScrollRef.current;
        if (el) el.scrollTop = el.scrollHeight;
      };
      requestAnimationFrame(() => requestAnimationFrame(stickToBottom));
      window.setTimeout(stickToBottom, 150);
    } catch (e) {
      console.error('加载会话消息失败:', e);
    }
  };

  // 从市场资讯「AI 解读」跳转带 query：首次挂载自动发送一次并清理 URL
  const [searchParams, setSearchParams] = useSearchParams();
  // 常驻挂载后 URL 变化不再触发重挂载，改为按 query 值去重处理
  const handledQueryRef = useRef<string | null>(null);
  useEffect(() => {
    const q0 = searchParams.get('query');
    if (!q0 || handledQueryRef.current === q0) return;
    handledQueryRef.current = q0;
    const text = q0.trim();
    const next = new URLSearchParams(searchParams);
    next.delete('query');
    setSearchParams(next, { replace: true });
    if (text) {
      setInputPrompt(text);
      setTimeout(() => { void handleSendMessage(text); }, 120);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  // 首屏快捷提问：新会话就绪后自动发送
  useEffect(() => {
    if (!activeSessionId) return;
    const q = pendingQuickRef.current;
    if (!q) return;
    pendingQuickRef.current = null;
    void handleSendMessage(q);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSessionId]);

  // 核心处理用户发起的投资研究提问
  const handleSendMessage = async (textOverride?: string) => {
    const prompt = (textOverride ?? inputPrompt).trim();
    if (!prompt || isThinking) return;

    setInputPrompt('');
    const userMsgId = `user-${Date.now()}`;
    const newMsg: Message = {
      id: userMsgId,
      role: 'user',
      content: prompt,
      createdAt: new Date().toISOString()
    };

    setMessages(prev => [...prev, newMsg]);
    setIsThinking(true);

    // 持久化用户消息到 Supabase
    if (user && activeSessionId) {
      await supabase.from('chat_messages').insert({
        session_id: activeSessionId,
        role: 'user',
        content: prompt
      });
      // 更新会话标题（若为第一条有效提问）
      if (messages.length <= 1) {
        let title = prompt.slice(0, 16);
        try {
          const tRes = await AIService.chat([
            { role: 'system', content: '只输出标题，不要标点、引号或解释，8-12 个汉字。' },
            { role: 'user', content: `为这段投资提问起标题：${prompt.slice(0, 200)}` },
          ], { maxTokens: 100 });
          if (tRes.ok && tRes.content) {
            const clean = tRes.content.replace(/["'“”‘’\n\r]/g, '').replace(/[，。！？、；：,.!?]/g, '').trim();
            if (clean.length >= 2) title = clean.slice(0, 12);
          }
        } catch { /* 命名失败回退首问前 16 字 */ }
        await supabase
          .from('chat_sessions')
          .update({ title, updated_at: new Date().toISOString() })
          .eq('id', activeSessionId);
        setSessions(prev => prev.map(s => s.id === activeSessionId ? { ...s, title } : s));
      }
    }

    try {
      // ===== 0) 基础对话类问题：直接交由真实大模型回答，不进入任何行情查询 =====
      const isBasicChat = /你叫什么|你是谁|你的名字|叫什么名字|你能做什么|你能干什么|你可以做什么|你可以分析|如何帮助|怎么帮我|帮我管理|你是.*助手|你好|您好|hi|hello|谢谢|感谢|再见/.test(prompt)
        && !/\b\d{6}\b/.test(prompt)
        && !/[A-Z]{1,6}/.test(prompt.replace(/hi|hello|AI/gi, ''))
        // 明确带分析意图的提问（如「你可以分析贵州茅台吗」）走真实数据投研链路，不当作寒暄
        && !/分析|研究|看看|看一下|走势|估值|持仓|净值/.test(prompt);
      if (isBasicChat) {
        // 基础寒暄也带上用户真实资产摘要，让 AI 能自然说出「你有哪几项资产」，
        // 而不是空泛介绍能力。人设保持自然、不套模板。
        let assetBrief = '';
        if (user) {
          const { data: basicHoldings } = await supabase.from('holdings').select('symbol, name, shares, cost_price, market');
          const hv = (basicHoldings || []) as HoldingRecord[];
          if (hv.length) {
            const items = hv.map(h => `${h.name || h.symbol}（${h.symbol || '—'}，${Number(h.shares) || 0} 份）`).join('、');
            assetBrief = `\n\n【这位用户当前的真实持仓】共 ${hv.length} 项：${items}。用户问到自己的资产时可自然提及；没问到就别主动罗列，不要编造这里没有的数字（如现价、盈亏）。`;
          } else {
            assetBrief = '\n\n【这位用户尚未录入持仓】若问到资产，如实说明还没录入，并引导到「我的投资」录入，不要编造。';
          }
        }
        const sys: AIMessage = {
          role: 'system',
          content: '你是「智衡投资 AI」，智衡投资应用内的智能投研助手。你就是智衡投资 AI，无论怎么问都不要说自己是智谱清言、ChatGLM 或任何底层模型。你可以分析 A 股股票、场内 ETF、场外基金，结合真实行情/K线/技术指标/财务/公告/新闻以及用户自己的持仓和投资画像做有数据依据的分析；你不支持逐笔实时行情，不承诺收益，不给确定性买卖指令。回答简洁、专业、克制，但别端着、别套模板，用中文。' + assetBrief
        };
        const hist: AIMessage[] = messages.slice(-8).map(m => ({ role: m.role as 'user' | 'assistant', content: m.content }));
        // 兜底：M3.1-Flash 强制思考，思考 token 会占用预算，过小会导致 content 为空
        const res = await AIService.chat([sys, ...hist, { role: 'user', content: prompt }], { maxTokens: 1200 });
        const content = res.ok
          ? res.content
          : '大模型额度不足暂时不可用，请稍后再试';
        const m: Message = { id: `assist-${Date.now()}`, role: 'assistant', content, createdAt: new Date().toISOString() };
        setMessages(prev => [...prev, m]);
        if (user && activeSessionId) {
          await supabase.from('chat_messages').insert({ session_id: activeSessionId, role: 'assistant', content });
        }
        if (!res.ok) toast.error('大模型额度不足暂时不可用，请稍后再试');
        setIsThinking(false);
        return;
      }

      // ===== 1) 并行读取真实个人上下文（Supabase RLS 保证账号隔离） =====
      let holdings: HoldingRecord[] = userHoldings;
      let prof: any = null;
      let txList: any[] = [];
      let sipList: any[] = [];
      let convList: any[] = [];

      if (user) {
        const [hRes, pRes, tRes, sRes, cRes] = await Promise.all([
          supabase.from('holdings').select('*'),
          supabase.from('profiles').select('*').eq('id', user.id).maybeSingle(),
          supabase.from('transactions').select('*').order('trade_date', { ascending: false }).limit(200),
          supabase.from('sip_plans').select('*'),
          supabase.from('fund_conversions').select('*').order('confirm_date', { ascending: false }).limit(100),
        ]);
        holdings = ((hRes.data as HoldingRecord[]) || []);
        prof = pRes.data || null;
        txList = tRes.data || [];
        sipList = sRes.data || [];
        convList = cRes.data || [];
        setUserHoldings(holdings);
      }

      const posValue = (h: HoldingRecord) => {
        const shares = Number(h.shares) || 0;
        const px = Number(h.last_price) || Number(h.cost_price) || 0;
        return shares * px;
      };
      const totalMV = holdings.reduce((acc, h) => acc + posValue(h), 0);
      const cashMV = holdings.filter(h => String(h.market) === 'CASH').reduce((acc, h) => acc + posValue(h), 0);
      const cashRatio = totalMV > 0 ? (cashMV / totalMV) * 100 : 0;
      const topHoldings = [...holdings]
        .filter(h => String(h.market) !== 'CASH')
        .sort((a, b) => posValue(b) - posValue(a))
        .slice(0, 3)
        .map(h => ({ name: h.name, code: h.symbol, weight: totalMV > 0 ? (posValue(h) / totalMV) * 100 : 0 }));
      const activeSip = sipList.filter((x: any) => x.status === 'active');

      // ===== 2) 画像匹配度（仅引用用户真实填写内容） =====
      const profBits: string[] = [];
      if (prof?.risk_tolerance) profBits.push(`风险承受 ${prof.risk_tolerance}`);
      if (prof?.investment_horizon) profBits.push(`期限 ${prof.investment_horizon}`);
      if (prof?.investment_goal) profBits.push(`目标 ${prof.investment_goal}`);
      if (prof?.investment_style) profBits.push(`偏好 ${prof.investment_style}`);
      if (prof?.max_drawdown !== null && prof?.max_drawdown !== undefined) profBits.push(`可接受最大回撤 ${Number(prof.max_drawdown)}%`);
      if (prof?.liquidity_need) profBits.push(`流动性需求 ${prof.liquidity_need}`);
      if (prof?.preferred_assets) profBits.push(`偏好品种 ${prof.preferred_assets}`);
      if (prof?.investment_experience) profBits.push(`经验 ${prof.investment_experience}`);
      const profileMatch = profBits.length
        ? `已读取您在个人中心填写的投资画像：${profBits.join(' · ')}。AI 仅引用上述您实际填写的内容，未填写项目不做推断。`
        : '未检测到您的投资画像（或画像字段尚未填写），本次为通用分析，未结合个人风险承受、期限与投资目标。';

      // ===== 3) 个性化组合观察 =====
      let personalNote = '';
      if (holdings.length === 0) {
        personalNote = '未检测到您的持仓数据，本次为通用分析，未结合个人资产结构与现金比例。可前往【我的投资】录入持仓或交易流水后获得组合级观察。';
      } else {
        const cashTxt = totalMV > 0 ? `现金占比 ${cashRatio.toFixed(2)}%` : '现金占比暂不可用';
        const topTxt = topHoldings.length
          ? `前三大持仓：${topHoldings.map(t => `${t.name}（${t.code}）${t.weight.toFixed(2)}%`).join('、')}`
          : '当前无股票/基金持仓，仅有现金类资产';
        const risk = String(prof?.risk_tolerance || '');
        const cond = risk === '保守' || risk === '稳健'
          ? `以您填写的「${risk}」风险承受能力，观察重点应放在回撤控制与分散度，而非短期弹性。`
          : risk === '积极' || risk === '激进'
            ? `以您填写的「${risk}」风险承受能力，可承受更大波动，但仍需留意单一标的集中度。`
            : '您尚未填写风险承受能力，无法判断配置是否匹配个人风险偏好，建议先在个人中心补全画像。';
        const sipTxt = sipList.length
          ? `另有 ${sipList.length} 个定投计划（执行中 ${activeSip.length} 个），未执行部分不计入持仓。`
          : '';
        personalNote = `组合共 ${holdings.length} 项资产，按现有成本/最新可用价估算市值合计 ¥${totalMV.toFixed(2)}，${cashTxt}。${topTxt}。${sipTxt}${cond}以上为条件式观察，不构成买卖指令或收益承诺。`;
      }

      // ===== 4) 资产识别层：用真实证券基础数据解析，不按名称猜代码 =====
      const upperPrompt = prompt.toUpperCase();
      const codeHit = (prompt.match(/\b\d{6}\b/) || [])[0] || '';
      let resolvedCode = '';
      let isFundTarget = false;
      // 基金名称提示：优先取本轮 searchFunds 命中名称（接口快照名称存在 GBK 乱码，禁止直接使用）
      let fundNameHint = '';
      let matchedStockObj: StockInfo | null = null;
      // 真实搜索返回的代码可能带交易所后缀（如 600519.SH / 006600.OF），统一归一化为纯代码
      const bareCode = (v: unknown) => String(v ?? '').split('.')[0].trim();

      // 去掉分析意图与语气词，得到可能的标的名；纯概念词（CPO 等）不参与模糊搜索
      const cleanedName = prompt
        .replace(/分析|研究|看看|看一下|帮我|请问|一下|的|走势|估值|怎么样|如何|是什么|是做什么|什么叫|什么是|业务|近期|最近|情况|介绍|讲解|股票|基金|ETF|LOF|净值|板块|概念|题材|有哪些公司|有哪些|龙头|受益/g, '')
        .replace(/[吗呢啊吧呀？?，。！、；：\s]/g, '');

      // ===== 4-前置) 按需求找股票：描述性条件 → 真实 A 股筛选，不再要求用户先给代码 =====
      // 识别"找/推荐/有哪些/低价/几块钱/某价位/某概念板块"等选股意图（须无 6 位代码，避免覆盖精确分析）
      const isStockQuery = (() => {
        if (codeHit) return false;                       // 有明确代码，走精确分析
        if (/持仓|组合|我的投资|集中度|定投|转换|流水/.test(prompt)) return false; // 组合类走原分支
        if (/它|他|该股|这只|这个标的|上述|刚才|前面|继续|接着/.test(prompt)) return false; // 指代追问走上下文承接
        // 纯定义/概念解释问题（X是什么/什么是X/X是做什么的）不属于选股，走原概念说明分支
        if (/是什么|什么是|什么叫|是做什么|什么业务|什么意思|how|定义/.test(prompt) && !/推荐|找|筛|有哪些|哪些股|买/.test(prompt)) return false;
        const explicit = /(找|推荐|选出|筛选|有哪些|有什么|列几只| give|挑|选)[^。？?]{0,12}(股|标的|个股)|(低价|高价|便宜|涨停|涨幅|低价股|牛股|低价蓝筹)|(\d+(?:\.\d+)?)\s*(块|元|块钱)/;
        const conceptAsk = isConceptOnly(cleanedName || prompt) && /(找|推荐|有哪些|有什么|哪些|相关|标的|股|龙头|受益)/.test(prompt);
        return explicit.test(prompt) || conceptAsk;
      })();

      // ===== 4-前) 板块/行业行情提问：先检索真实板块指数数据，不要求用户先给代码 =====
      const SECTOR_INTENT = /(行情|走势|表现|强弱|涨跌|怎么样|还能不能|后面怎么看|值得关注|怎么看|还能买|能不能买|有机会|高不高|贵不贵)/;
      const sectorTerm = CONCEPT_TERMS.filter((x) => x.length >= 2)
        .sort((a, b) => b.length - a.length)
        .find((x) => prompt.includes(x));

      if (!codeHit && sectorTerm && SECTOR_INTENT.test(prompt)) {
        const snap = await FinancialDataService.getSectorSnapshot(sectorTerm, 12);
        const pct = (v?: number | null) => (typeof v === 'number' && Number.isFinite(v) ? `${v >= 0 ? '+' : ''}${v.toFixed(2)}%` : '—');
        const yi = (v?: number | null) => (typeof v === 'number' && Number.isFinite(v) ? `${(v / 1e8).toFixed(2)} 亿元` : '—');
        const pt = (v?: number | null) => (typeof v === 'number' && Number.isFinite(v) ? v.toFixed(2) : '—');
        const boardName = snap.matchedName || sectorTerm;
        const tradeDate = snap.lastTradeDate || '最新交易日';
        const q = snap.quote;
        const st = snap.stats;

        if (snap.available) {
          const upN = q?.upCount ?? 0;
          const downN = q?.downCount ?? 0;
          const l5 = st?.last5Cum ?? null;
          const l20 = st?.last20Cum ?? null;
          const dd = st?.drawdownFromHigh20 ?? null;
          const strength =
            (l20 !== null && l20 > 5 && (l5 ?? 0) > 0) ? '强势'
              : (l20 !== null && l20 > 0) ? '偏强'
                : (dd !== null && dd > -5) ? '震荡'
                  : (l20 !== null && l20 > -15) ? '偏弱'
                    : '弱势';
          const posTxt =
            dd === null ? '近期区间位置暂无法计算'
              : dd > -3 ? '处于近 20 日高位附近'
                : dd > -8 ? '处于近 20 日高位下方、区间中上部'
                  : dd > -15 ? '处于近 20 日区间中下部'
                    : '处于近 20 日区间低位';
          const leaders = (snap.leaders || []).slice(0, 4);
          const laggards = (snap.laggards || []).slice(0, 4);
          const newsList = (snap.news || []).slice(0, 6);

          const facts: string[] = [
            `${boardName}板块指数 ${snap.indexCode || snap.matchedCode || '—'}：${tradeDate} 收于 ${pt(snap.indexPoint)} 点，当日 ${pct(q?.lastChange)}`,
            `涨跌家数 ${upN} 涨 / ${downN} 跌（成分 ${snap.memberCount ?? upN + downN} 只），当日涨幅排名 ${snap.rankText || '—'}`,
            `近 5 日累计 ${pct(l5)}，近 20 日累计 ${pct(l20)}，近 5 日上涨 ${st?.upDays5 ?? 0} 天`,
            `当日成交额 ${yi(q?.turnover)}，较前 5 日均值 ${pct(st?.turnoverRatio5)}；主力净流入 ${yi(q?.mainNetInflow)}`,
            `距近 20 日最高收盘回撤 ${pct(dd)}；涨跌比 ${typeof st?.breadth === 'number' ? st.breadth.toFixed(2) : '—'}`,
          ];
          if (leaders.length) facts.push(`领涨：${leaders.map((x) => `${x.name} ${pct(x.changePercent)}`).join('、')}`);
          if (laggards.length) facts.push(`领跌：${laggards.map((x) => `${x.name} ${pct(x.changePercent)}`).join('、')}`);
          newsList.forEach((n) => facts.push(`资讯：${n.title}（${n.source}，${n.publishedAt ? n.publishedAt.slice(5, 16).replace('T', ' ') : tradeDate}）`));

          const conclusion = `${boardName}当前处于「${strength}」，${posTxt}：${tradeDate} 板块指数 ${pct(q?.lastChange)}（${pt(snap.indexPoint)} 点），${upN} 涨 ${downN} 跌，主力净流入 ${yi(q?.mainNetInflow)}，涨幅排名 ${snap.rankText || '—'}，近 5 日 ${pct(l5)}、近 20 日 ${pct(l20)}。`;

          const sectorStructured: Message['structured'] = {
            conclusion,
            facts,
            logic: `先看板块指数本身的当日涨跌与近 5/20 日累计判断趋势方向，再看涨跌家数与涨跌比判断是普涨普跌还是结构性分化，最后用成交额量比与主力净流入判断资金是放量流入还是缩量退潮；回撤幅度给出当前价在近 20 日区间中的位置，因此定性为「${strength}」并给出${posTxt}。`,
            opportunities: [
              '未持有：先等板块指数在近 5 日不再放量下跌、成交额回到 5 日均值附近，再考虑用小仓位跟踪，避免在放量回调途中一次性建仓。',
              '未持有：若要跟踪，优先看板块内当日抗跌且成交额未明显萎缩的成分股，而不是跌幅最深的高弹性票。',
              '已持有：结合你的持仓占比决定是继续持有还是减仓，单一板块占比偏高时优先降低集中度，而不是补仓摊低成本。',
              '已持有：把近 20 日最高收盘作为参考减仓线，跌破后先降低仓位，等板块指数重新站回 5 日均线再评估。',
            ],
            risks: [
              `数据为公开接口的盘后/延迟行情，截至 ${tradeDate}，非实时逐笔，盘中变化可能已不同。`,
              '板块成分与归属来自公开分类，存在口径差异，个股基本面仍需以公司公告与定期报告为准。',
              '板块涨跌受政策、商品价格与资金情绪影响，短期波动可能远大于基本面变化。',
              '以上为条件式观察，不构成投资建议，也不承诺任何收益。',
            ],
            sources: '实时检索：同花顺板块指数 + 板块成分 + 当日公开资讯（盘后/延迟）',
            uncertainty: `本次只做了板块层面的行情与资金结构分析，未逐一核查成分股估值与业绩；「${strength}」是基于近 20 日指数走势的机械判定，不代表未来走势。`,
            trace: `已检索 · 板块行情 / 指数日K / 成分 / 资讯 · 截至 ${tradeDate} 盘后`,
            traceDetail: `${snap.dataSource || '同花顺板块页 + 板块指数日K'}
${snap.delayDescription || '公开行情接口的盘后/延迟数据，非实时逐笔'}
匹配：${boardName}${snap.matchedCode ? `（板块 ${snap.matchedCode}，指数 ${snap.indexCode || '—'}）` : ''}`,
            personalNote,
            profileMatch,
          };

          const evidence = [
            `板块：${boardName}（板块编号 ${snap.matchedCode || '—'}，指数代码 ${snap.indexCode || '—'}，类型 ${snap.boardType === 'industry' ? '行业板块' : '概念板块'}）`,
            `最新交易日：${tradeDate}`,
            `当日：指数 ${pt(snap.indexPoint)} 点，涨跌 ${pct(q?.lastChange)}，成交额 ${yi(q?.turnover)}，主力净流入 ${yi(q?.mainNetInflow)}，涨跌家数 ${upN} 涨 / ${downN} 跌，涨幅排名 ${snap.rankText || '—'}`,
            `区间：近 5 日累计 ${pct(l5)}，近 20 日累计 ${pct(l20)}，近 5 日上涨 ${st?.upDays5 ?? 0} 天，较前 5 日均量 ${pct(st?.turnoverRatio5)}，距近 20 日最高收盘 ${pct(dd)}`,
            `领涨股：${(snap.leaders || []).slice(0, 5).map((x) => `${x.name}${x.price ? ` ${x.price.toFixed(2)} 元` : ''} ${pct(x.changePercent)}`).join('；') || '—'}`,
            `领跌股：${(snap.laggards || []).slice(0, 5).map((x) => `${x.name}${x.price ? ` ${x.price.toFixed(2)} 元` : ''} ${pct(x.changePercent)}`).join('；') || '—'}`,
            `当日资讯：${newsList.map((n) => n.title).join(' / ') || '暂无匹配资讯'}`,
          ].join('\n');

          const sectorSystem = `你是「智衡投资 AI」，智衡投资内的投研助手。用户问的是板块行情，不是个股。下面是从公开接口刚刚检索到的真实数据。你必须基于这些数据给出明确判断，直接说明当前处于强势 / 偏强 / 震荡 / 偏弱 / 弱势 中的哪一种，并说明处于近期区间的什么位置。严禁回答『证据不足』『请提供具体代码』或以用户没给代码为由拒绝判断。数据有延迟必须标注时点，不得暗示是实时行情。
回答要求：
1) 只用证据里的数字与名称，不新增任何股票、代码、新闻或指标，不用 Markdown 标题符号。
2) 四段式：先一句话定性（带具体数字与时点），再逐条列关键依据，再给「未持有 / 已持有」两类条件式观察，最后一句风险提示。
3) 不做方向预测、不给确定性买卖指令、不承诺收益。
【真实板块数据】
${evidence}`;

          const sectorHist: AIMessage[] = messages.slice(-6).map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));
          const sectorRes = await AIService.chat(
            [{ role: 'system', content: sectorSystem }, ...sectorHist, { role: 'user', content: prompt }],
            { maxTokens: 1400 },
          );
          const sectorFallback = `${conclusion}

关键依据：
${facts.map((f) => `- ${f}`).join('\n')}

未持有：先等板块指数不再放量下跌、成交额回到 5 日均值附近，再用小仓位跟踪，避免在回调途中一次性建仓。
已持有：结合你的持仓占比决定是否减仓，单一板块占比偏高时优先降低集中度。
风险：数据为 ${tradeDate} 盘后的延迟行情，板块成分存在口径差异，行情受政策与情绪影响，以上不构成投资建议。`;

          const sectorMsg: Message = {
            id: `assist-${Date.now()}`,
            role: 'assistant',
            content: sectorRes.ok ? sectorRes.content : sectorFallback,
            structured: { ...sectorStructured, model: sectorRes.ok ? (sectorRes.model || 'glm-4.7-flash') : '规则化分析' },
            createdAt: new Date().toISOString(),
          };
          setMessages((prev) => [...prev, sectorMsg]);
          if (user && activeSessionId) {
            await supabase.from('chat_messages').insert({ session_id: activeSessionId, role: 'assistant', content: sectorMsg.content, structured_data: sectorMsg.structured });
          }
          setIsThinking(false);
          return;
        }

        // 板块未匹配：先用证券检索补证据，仍无则列出候选板块名称，不再要求用户给代码
        const altStocks = await FinancialDataService.searchStocks(sectorTerm, 'ALL');
        const altItems = (altStocks || []).filter((x) => x && (x.symbol || x.name)).slice(0, 6);
        const candidates = (snap.candidates || []).slice(0, 5);

        if (altItems.length) {
          const altFacts = altItems.map((x) => `${x.name}（${x.symbol || '—'}）${typeof x.price === 'number' && Number.isFinite(x.price) ? `· ¥${x.price.toFixed(2)}` : ''}`);
          const altConclusion = `暂未匹配到「${sectorTerm}」对应的板块指数（${snap.reason || '公开接口未返回同名板块'}），先说能查到的相关标的：${altItems.map((x) => x.name).join('、')}。是否代表整个板块走势需单独核对成分归属。`;
          const altStructured: Message['structured'] = {
            conclusion: altConclusion,
            facts: [...altFacts, `数据源：公开行情接口检索（盘后/延迟）`],
            logic: '板块指数未匹配时，用证券检索找到同名或近名标的作为替代证据，并明确标注这不是板块指数的涨跌，避免把个股行情当成板块结论。',
            opportunities: ['未持有：先确认这些标的是否真属于该主题，再决定是否跟踪', '已持有：核对持仓与该主题的关联度，避免用个股表现推断板块趋势'],
            risks: ['替代标的不是板块指数，涨跌口径与板块不一致', '公开行情为盘后/延迟数据', '以上不构成投资建议'],
            sources: '实时检索：公开行情接口证券检索（盘后/延迟）',
            uncertainty: '板块归属未确认，替代标的仅用于说明可查到的相关公司。',
            trace: '已检索 · 证券检索 · 板块指数未匹配',
            traceDetail: `${snap.dataSource || '同花顺板块页'}\n${snap.reason || '未匹配到同名概念或行业板块'}`,
            personalNote,
            profileMatch,
          };
          const altMsg: Message = {
            id: `assist-${Date.now()}`,
            role: 'assistant',
            content: `${altConclusion}\n\n${altFacts.join('\n')}\n\n以上为公开行情接口的盘后/延迟数据，不构成投资建议。`,
            structured: { ...altStructured, model: '规则化分析' },
            createdAt: new Date().toISOString(),
          };
          setMessages((prev) => [...prev, altMsg]);
          if (user && activeSessionId) {
            await supabase.from('chat_messages').insert({ session_id: activeSessionId, role: 'assistant', content: altMsg.content, structured_data: altMsg.structured });
          }
          setIsThinking(false);
          return;
        }

        const candTxt = candidates.length ? `\n\n可确认的相近板块：${candidates.join('、')}` : '';
        const noneConclusion = `未匹配到「${sectorTerm}」的同名板块指数（${snap.reason || '公开接口未返回同名板块'}）。${candTxt}`;
        const noneStructured: Message['structured'] = {
          conclusion: noneConclusion,
          facts: candidates.length ? candidates.map((c, i) => `候选板块 ${i + 1}：${c}`) : ['板块清单未能返回相近名称'],
          logic: '按板块名完全匹配、包含、被包含三级检索后仍无结果，因此列出现有板块名称让用户确认，而不是用个股行情代替板块行情。',
          opportunities: ['未持有：从候选板块中确认你要看的方向后再问一次', '已持有：说明你关注的具体板块名称，或直接给板块内标的代码'],
          risks: ['板块名称存在别名差异，未命中不代表该主题不存在', '公开行情为盘后/延迟数据', '以上不构成投资建议'],
          sources: '实时检索：同花顺板块清单（盘后/延迟）',
          uncertainty: '仅完成板块名称匹配，未取得该主题的指数行情。',
          trace: '已检索 · 板块清单 · 未命中同名板块',
          traceDetail: `${snap.dataSource || '同花顺板块页'}\n${snap.reason || '未匹配到同名概念或行业板块'}`,
          personalNote,
          profileMatch,
        };
        const noneMsg: Message = {
          id: `assist-${Date.now()}`,
          role: 'assistant',
          content: noneConclusion,
          structured: { ...noneStructured, model: '规则化分析' },
          createdAt: new Date().toISOString(),
        };
        setMessages((prev) => [...prev, noneMsg]);
        if (user && activeSessionId) {
          await supabase.from('chat_messages').insert({ session_id: activeSessionId, role: 'assistant', content: noneMsg.content, structured_data: noneMsg.structured });
        }
        setIsThinking(false);
        return;
      }

      if (isStockQuery) {
        const criteria: {
          minPrice?: number; maxPrice?: number; concept?: string; keyword?: string;
          sortBy?: 'price' | 'change' | 'mktcap' | 'amount'; asc?: 0 | 1; limit?: number;
        } = { limit: 6 };

        // 价格解析：210块钱 / 200元以内 / 100-300元 / 10元以下 / 50元左右
        let priceDesc = '';
        const rangeM = prompt.match(/(\d+(?:\.\d+)?)\s*[-~至到]\s*(\d+(?:\.\d+)?)\s*(?:块|元)/);
        const nearM = prompt.match(/(\d+(?:\.\d+)?)\s*(?:块|元|块钱)\s*(?:左右|附近|上下)/);
        const belowM = prompt.match(/(\d+(?:\.\d+)?)\s*(?:块|元|块钱)\s*(?:以下|以内|之内|以下|以内|以下)/) || prompt.match(/(?:低于|小于|不超过)\s*(\d+(?:\.\d+)?)\s*(?:块|元|块钱)/);
        const aboveM = prompt.match(/(?:高于|超过|大于)\s*(\d+(?:\.\d+)?)\s*(?:块|元|块钱)/);
        const plainM = prompt.match(/(\d+(?:\.\d+)?)\s*(?:块钱|块|元)(?:\s*(?:的|左右)?\s*(?:个股|股票|标的))?/);
        if (rangeM) {
          const lo = Number(rangeM[1]); const hi = Number(rangeM[2]);
          if (Number.isFinite(lo) && Number.isFinite(hi) && lo <= hi) {
            criteria.minPrice = lo; criteria.maxPrice = hi; criteria.sortBy = 'price';
            priceDesc = `${lo}-${hi} 元价格区间`;
          }
        } else if (nearM) {
          const c = Number(nearM[1]);
          if (Number.isFinite(c) && c > 0) {
            criteria.minPrice = c * 0.9; criteria.maxPrice = c * 1.1; criteria.sortBy = 'price';
            priceDesc = `${c} 元左右`;
          }
        } else if (belowM) {
          const c = Number(belowM[1]);
          if (Number.isFinite(c) && c > 0) { criteria.maxPrice = c; criteria.sortBy = 'price'; criteria.asc = 0; priceDesc = `${c} 元以内`; }
        } else if (aboveM) {
          const c = Number(aboveM[1]);
          if (Number.isFinite(c) && c > 0) { criteria.minPrice = c; criteria.sortBy = 'price'; priceDesc = `${c} 元以上`; }
        } else if (plainM && /股|标的|推荐|找|选/.test(prompt)) {
          const c = Number(plainM[1]);
          if (Number.isFinite(c) && c > 0) {
            criteria.minPrice = c * 0.95; criteria.maxPrice = c * 1.05; criteria.sortBy = 'price';
            priceDesc = `${c} 元附近`;
          }
        }
        // 数量解析：3只 / 五只 / 几只（默认6）
        const numM = prompt.match(/(\d+)\s*(?:只|个|支)/);
        if (numM) { const n = Number(numM[1]); if (n > 0 && n <= 20) criteria.limit = n; }

        // 概念词解析：从 prompt 提取命中的概念项（真实板块分类，不作个股代码）
        let conceptHit = '';
        const lowerP = prompt.toLowerCase();
        for (const term of CONCEPT_TERMS) {
          if (lowerP.includes(term.toLowerCase()) && term.toUpperCase() !== 'AI') { conceptHit = term; break; }
          if (term.toUpperCase() === 'AI' && /人工智能|\bai\b/i.test(prompt) && !conceptHit) { conceptHit = '人工智能'; }
        }
        if (conceptHit) criteria.concept = conceptHit;

        // 涨跌偏好
        if (/涨幅|涨得|涨最多|领涨/.test(prompt)) { criteria.sortBy = 'change'; criteria.asc = 0; }
        else if (/跌得|跌幅/.test(prompt)) { criteria.sortBy = 'change'; criteria.asc = 1; }
        else if (/市值|大盘股|龙头/.test(prompt) && !conceptHit) { criteria.sortBy = 'mktcap'; criteria.asc = 0; }

        const condBits = [priceDesc, conceptHit ? `${conceptHit}概念` : '', /涨幅|领涨/.test(prompt) ? '当日涨幅靠前' : '', /跌得|跌幅/.test(prompt) ? '当日跌幅靠前' : ''].filter(Boolean);
        const condDesc = condBits.join(' · ') || '近期成交额活跃';

        const screenRes = await FinancialDataService.screenStocks(criteria);
        const candidates = (screenRes.items || []).slice(0, criteria.limit || 6);
        const candFacts = candidates.map((x: any, i: number) =>
          `${i + 1}. ${x.name || '未知'}（${x.symbol}）· 现价 ¥${fmtNum(Number(x.price))} · 涨跌 ${Number(x.changePercent) >= 0 ? '+' : ''}${fmtNum(Number(x.changePercent))}%${x.peRatio ? ` · PE ${fmtNum(Number(x.peRatio))} 倍` : ''}`
        );

        let sContent = '';
        // 本分支内自用的结构化结果（与下方通用 structuredResult 同名会触发 TDZ，故独立声明）
        let sStructured: Message['structured'] = undefined;
        if (screenRes.available && candidates.length) {
          const lines = candidates.map((x: any) =>
            `${x.name || '未知'}（${x.symbol}）现价 ¥${fmtNum(Number(x.price))}，涨跌 ${Number(x.changePercent) >= 0 ? '+' : ''}${fmtNum(Number(x.changePercent))}%（${x.dataSource || '公开行情'}，${x.delayDescription || '盘后/延迟数据'}）`
          );
          sContent = `已按「${condDesc}」从真实 A 股行情中筛出 ${candidates.length} 只标的（盘后/延迟数据，非实时逐笔）：\n\n${candFacts.join('\n')}\n\n数据依据：${screenRes.dataSource || '公开行情接口'}，更新时间 ${new Date().toISOString()}。${screenRes.note || ''}`;
          sStructured = {
            conclusion: `按「${condDesc}」筛出 ${candidates.length} 只真实 A 股（${candidates.map((x: any) => `${x.name}${x.symbol}`).join('、')}），均为公开行情接口的盘后/延迟数据。`,
            facts: [...lines, `筛选条件：${condDesc}`, `数据源：${screenRes.dataSource || '公开行情接口'}，更新时间 ${new Date().toISOString()}`],
            logic: '先按用户描述的价格/概念/涨跌条件，从真实 A 股全量列表中筛选候选，再列出可核验的公开行情字段；仅陈述事实与条件式观察，不预测涨跌、不给确定性买卖指令。',
            opportunities: ['可点击候选标的名称或输入其 6 位代码，进一步查看 K 线、财务、公告与新闻的逐项分析'],
            risks: [
              '候选仅为满足筛选条件的真实标的，不代表推荐买入，也不构成投资建议',
              '行情为盘后/延迟数据，非实时逐笔成交价；概念板块归属来自公开分类，个股基本面需以公司公告为准',
              '短期涨跌、PE 等单点指标不能替代对财务质量、行业景气与估值分位的完整研究',
            ],
            sources: screenRes.dataSource || '公开行情接口',
            uncertainty: '本结果为条件筛选而非深度投研；未对候选逐一做财务、公告与行业验证，需点名具体标的后再做逐项分析。',
            personalNote,
            profileMatch,
          };
        } else {
          sContent = `按「${condDesc}」未能从真实 A 股数据中筛出合适标的${screenRes.reason ? `（${screenRes.reason}）` : ''}。为避免编造，系统不会用模型记忆或模拟数据凑出一份候选清单。\n\n可以放宽条件，例如改个价格区间、换一个概念，或直接点名 6 位代码做逐项分析。`;
          sStructured = {
            conclusion: `当前条件（${condDesc}）未匹配到真实候选标的，未生成筛选结果。`,
            facts: [`筛选条件：${condDesc}`, `数据服务返回：${screenRes.reason || '无匹配标的'}`],
            logic: '数据真实性优先于回答完整性；筛选无结果时明确告知，不使用虚构标的或模拟行情。',
            opportunities: ['可放宽价格区间或涨跌条件后重试', '可点名具体股票/基金代码做逐项深度分析'],
            risks: ['当前无真实候选数据，不能据此做投资判断'],
            sources: '公开行情接口（本次未返回匹配标的）',
            uncertainty: '筛选条件过窄或数据源暂不可用，未形成有效候选。',
            personalNote,
            profileMatch,
          };
        }

        // 真实 LLM 润色：以已筛出的真实候选为证据；失败则保留规则化真实数据结果
        const selEvidence = (sStructured?.facts || []).join('；');
        const selSystem = `你是「智衡投资 AI」，智衡投资内的投研助手。用户提出的是「按需求找股票」的选股请求。请基于下面的真实候选数据，用中文生成简洁清晰的回答：
硬性规则：
1) 只能使用证据中的真实标的、价格、涨跌、PE 与筛选条件，禁止编造任何未列出的股票、代码、数字、新闻或公告；候选为空时如实说明没有匹配结果。
2) 先一句话说明按什么条件筛出几只，再用列表逐只列出「名称（代码）· 现价 · 涨跌」，每只附一句基于公开行情字段的简短风险观察（如价格/涨跌/估值角度），不做方向预测。
3) 结尾只保留一句风险提示：投资有风险，本结果仅供参考，不构成投资建议。不要写长篇免责声明。
4) 不要输出占位符、方括号标题或 Markdown 的 ### 标题符号；用纯文本与短横线列表。

【真实候选数据】
${selEvidence}`;
        const selHist: AIMessage[] = messages.slice(-6).map(m => ({ role: m.role as 'user' | 'assistant', content: m.content }));
        const selRes = await AIService.chat(
          [{ role: 'system', content: selSystem }, ...selHist, { role: 'user', content: prompt }],
          { maxTokens: 1600 },
        );
        if (selRes.ok) {
          sContent = selRes.content;
          sStructured = { ...sStructured, model: selRes.model || 'glm-4.7-flash' };
        } else {
          sStructured = { ...sStructured, model: '规则化分析' };
        }
        sContent = sContent.replace(/投资有风险[^。\n]*[。]?/g, '').trimEnd() + '\n\n投资有风险，本结果仅供参考，不构成投资建议。';

        const selMsg: Message = { id: `assist-${Date.now()}`, role: 'assistant', content: sContent, structured: sStructured, createdAt: new Date().toISOString() };
        setMessages(prev => [...prev, selMsg]);
        if (user && activeSessionId) {
          await supabase.from('chat_messages').insert({ session_id: activeSessionId, role: 'assistant', content: sContent, structured_data: sStructured });
        }
        setIsThinking(false);
        return;
      }

      if (!codeHit && isConceptOnly(cleanedName || prompt)) {
        // 提取真实概念词（优先命中 CONCEPT_TERMS 的词，如「创新药」），避免把「值得买」等评价词当主题
        const conceptTerm =
          CONCEPT_TERMS.filter((t) => t.length >= 2)
            .sort((a, b) => b.length - a.length)
            .find((t) => prompt.includes(t)) || cleanedName || prompt.trim();

        // 取该概念板块的真实成分股与当日涨跌（同花顺概念板块，公开数据）
        const conceptRes = await FinancialDataService.screenStocks({ concept: conceptTerm, sortBy: 'change', asc: 0, limit: 6 });
        const conceptItems = (conceptRes.items || []) as any[];

        if (conceptRes.available && conceptItems.length) {
          const bkName = conceptRes.conceptName || conceptTerm;
          const upCount = conceptItems.filter((x) => Number(x.changePercent) >= 0).length;
          const avg = conceptItems.reduce((a, x) => a + (Number(x.changePercent) || 0), 0) / conceptItems.length;
          const factLines = conceptItems.map(
            (x) => `${x.name || '未知'}（${x.symbol}）· 现价 ¥${fmtNum(Number(x.price))} · 涨跌 ${Number(x.changePercent) >= 0 ? '+' : ''}${fmtNum(Number(x.changePercent))}%`,
          );
          const cConclusion = `「${bkName}」是主题/板块，不是单一证券。当日样本中 ${upCount}/${conceptItems.length} 只上涨，样本平均涨跌 ${avg >= 0 ? '+' : ''}${fmtNum(avg)}%（公开行情，盘后/延迟）。是否值得配置取决于估值分位、景气度与你的持仓结构，无法用单日涨跌给出结论。`;
          const cFallback = `「${bkName}」是一个行业主题板块，不是单个股票或基金代码，因此不能直接给出「买或不买」的确定性结论。以下是该板块当天的真实公开数据，供你判断：\n\n${factLines.join('\n')}\n\n说明：以上为公开行情接口的盘后/延迟数据，非实时逐笔；板块样本仅取当日涨跌靠前的少数成分股，不代表全板块。若要看某个具体公司，请给出名称或 6 位代码。`;

          const conceptStructured: Message['structured'] = {
            conclusion: cConclusion,
            facts: [
              ...factLines,
              `板块：${bkName}（同花顺概念板块公开分类）`,
              `样本当日上涨 ${upCount}/${conceptItems.length}，平均涨跌 ${avg >= 0 ? '+' : ''}${fmtNum(avg)}%`,
              `数据源：${conceptRes.dataSource || '公开行情接口'}，盘后/延迟`,
            ],
            logic:
              '把问题识别为「主题/板块」而非个股，先取该板块真实成分股与当日涨跌，再回到估值、景气与个人持仓结构讨论是否值得配置；不预测涨跌、不给确定性买卖指令。',
            opportunities: [
              '可进一步查看板块内龙头的估值分位、营收与利润增速，判断景气是否可持续',
              '可结合你的持仓看该板块占比，判断是补充配置还是已过度集中',
            ],
            risks: [
              '单日涨跌不代表板块中期趋势，热门主题常见高波动与回撤',
              '板块成分与归属来自公开分类，个股基本面仍需以公司公告为准',
              '公开行情为盘后/延迟数据，非实时逐笔成交价',
            ],
            sources: conceptRes.dataSource || '公开行情接口（同花顺概念板块成分）',
            uncertainty:
              '板块样本仅取当日涨跌靠前的少数成分股，未逐一做财务与估值验证；「是否值得买」需结合你的风险承受与持仓结构判断，不构成投资建议。',
            personalNote,
            profileMatch,
          };

          const cEvidence = (conceptStructured.facts || []).join('；');
          const cSystem = `你是「智衡投资 AI」，智衡投资内的投研助手。用户问的是一个主题/板块（不是单只股票）。请基于下面真实板块数据，用中文简洁回答「这个板块现在怎么看、值不值得关注」：
1) 只能使用证据中的真实板块名、成分股、价格与涨跌，禁止编造任何未列出的股票、代码、数字、新闻。
2) 先用一句话说明这是板块而非个股、不能给确定性买卖结论；再列出 3-5 只代表标的的当日表现；最后给 2-3 条条件式观察（估值、景气、持仓占比角度），不做方向预测。
3) 结尾只用一句风险提示，不写长篇免责声明。
4) 不要输出 Markdown 的 ### 标题符号，不要占位符。
【真实板块数据】
${cEvidence}`;
          const cHist: AIMessage[] = messages.slice(-6).map((m) => ({ role: m.role as 'user' | 'assistant', content: m.content }));
          const cRes = await AIService.chat(
            [{ role: 'system', content: cSystem }, ...cHist, { role: 'user', content: prompt }],
            { maxTokens: 1400 },
          );

          const cMsg: Message = {
            id: `assist-${Date.now()}`,
            role: 'assistant',
            content: cRes.ok ? cRes.content : cFallback,
            structured: { ...conceptStructured, model: cRes.ok ? (cRes.model || 'glm-4.7-flash') : '规则化分析' },
            createdAt: new Date().toISOString(),
          };
          setMessages((prev) => [...prev, cMsg]);
          if (user && activeSessionId) {
            await supabase.from('chat_messages').insert({ session_id: activeSessionId, role: 'assistant', content: cMsg.content, structured_data: cMsg.structured });
          }
          setIsThinking(false);
          return;
        }

        // 板块数据不可用：退回概念说明，不编造
        const content = `「${conceptTerm}」是一个行业概念 / 主题，不是一个具体的股票或基金代码。A 股代码是 6 位数字（如 600519），场外基金代码同样是 6 位数字（如 161725），因此我不会用模糊搜索把某只证券硬当成「${conceptTerm}」。

要给出有数据依据的分析，您可以补充以下任一信息：
- 该主题下的具体公司名称或 6 位 A 股代码
- 相关 ETF 或场外基金代码（场内 ETF / 场外基金均可）
- 想对比的标的（例如 A 与本主题代表性公司 B）

当前已接入：A 股股票、场内 ETF、场外基金，以及您自己的真实持仓。`;
        const m: Message = { id: `assist-${Date.now()}`, role: 'assistant', content, createdAt: new Date().toISOString() };
        setMessages((prev) => [...prev, m]);
        if (user && activeSessionId) {
          await supabase.from('chat_messages').insert({ session_id: activeSessionId, role: 'assistant', content });
        }
        setIsThinking(false);
        return;
      }

      if (codeHit) {
        // 6 位代码：用真实搜索接口验证它到底是股票还是基金
        const [sr, fr] = await Promise.allSettled([
          FinancialDataService.searchStocks(codeHit, 'ALL'),
          FundDataService.searchFunds(codeHit),
        ]);
        const sExact = sr.status === 'fulfilled' ? ((sr.value as StockInfo[]) || []).find(x => bareCode(x.symbol) === codeHit) : null;
        const fExact = fr.status === 'fulfilled' ? ((fr.value as FundInfo[]) || []).find(x => bareCode(x.code) === codeHit) : null;
        if (sExact) {
          resolvedCode = bareCode(sExact.symbol);
          matchedStockObj = sExact;
        } else if (fExact) {
          resolvedCode = bareCode(fExact.code);
          fundNameHint = String(fExact.name || '').trim();
          isFundTarget = true;
        } else {
          // 代码在搜索接口无匹配：如实告知，不让下游误报「数据源不可用」
          const content = `未能在真实证券基础数据中匹配到代码 ${codeHit}。可能原因：代码不存在、已退市，或该市场暂未接入。请用股票/基金名称或确认代码后重试。`;
          const m: Message = { id: `assist-${Date.now()}`, role: 'assistant', content, createdAt: new Date().toISOString() };
          setMessages(prev => [...prev, m]);
          if (user && activeSessionId) {
            await supabase.from('chat_messages').insert({ session_id: activeSessionId, role: 'assistant', content });
          }
          setIsThinking(false);
          return;
        }
      } else {
        // 中文名称/简称：先搜 A 股，再搜基金，只认强匹配结果（不直接取第一条）
        const nameQuery = cleanedName;
        if (nameQuery.length >= 2) {
          const [sr, fr] = await Promise.allSettled([
            FinancialDataService.searchStocks(nameQuery, 'ALL'),
            FundDataService.searchFunds(nameQuery),
          ]);
          const sList = sr.status === 'fulfilled' ? ((sr.value as StockInfo[]) || []) : [];
          const fList = fr.status === 'fulfilled' ? ((fr.value as FundInfo[]) || []) : [];
          // 归一化：去空白/全半角括号/交易所后缀，再判断包含关系
          const normName = (v: unknown) => String(v ?? '').replace(/\s|\(|\)|（|）|[A-Z]{2}$/g, '').toLowerCase();
          const q = normName(nameQuery);
          const strong = (candidate: unknown) => {
            const c = normName(candidate);
            if (!c || !q) return false;
            return c.includes(q) || (q.length >= 3 && q.includes(c));
          };
          const sHit = sList.find(x => strong(x.name) || strong((x as StockInfo & { shortName?: string }).shortName));
          const fHit = fList.find(x => strong(x.name));
          if (sHit) {
            matchedStockObj = sHit;
            resolvedCode = bareCode(sHit.symbol);
          } else if (fHit) {
            resolvedCode = bareCode(fHit.code);
            fundNameHint = String(fHit.name || '').trim();
            isFundTarget = true;
          }
        }
      }

      // ===== 4.1 上下文承接：本轮没解析出标的、且用户明显在指代上一轮对象时，沿用会话焦点标的 =====
      let contextRef = '';
      if (!resolvedCode) {
        // 只有「明确指代上一轮」或「很短且没有新主题的追问」才承接，避免把泛市场问题套到某只标的上
        const broadTopic = /市场|大盘|板块|行业|经济|宏观|政策|指数|全球|汇率|利率/.test(prompt);
        // 本轮自带新主题（概念/板块词，如「创新药」）时，即使句子很短也不承接上一轮标的
        const hasNewTopic = CONCEPT_TERMS.filter((t) => t.length >= 2).some((t) => prompt.includes(t));
        const shortQuestion = prompt.replace(/\s/g, '').length <= 12 && !broadTopic && !hasNewTopic;
        // 持仓处置类追问（割肉/止损/亏了X%）在语义上明确指回上一轮标的最/持仓，必须承接
        const positionFollowUp = /割肉|止损|止盈|减仓|清仓|平仓|套牢|套住|被套|回本|浮亏|亏了|亏损|要不要卖|该卖|该减|该跑|还能拿|继续拿|拿着不动/.test(prompt)
          && !/加仓|补仓|定投|建仓/.test(prompt);
        const referential = positionFollowUp
          || /它|他|该股|这只|这个标的|上述|刚才|前面|继续|接着|还能|还值得|那它|再分析|对比一下/.test(prompt)
          || shortQuestion;
        if (referential) {
          for (let i = messages.length - 1; i >= 0; i -= 1) {
            const st = (messages[i] as Message).structured;
            const rawSym = String(st?.targetSymbol || '');
            const sym = rawSym.replace(/\.(SH|SZ|OF)$/i, '').trim();
            if (/^\d{6}$/.test(sym)) {
              const [sr2, fr2] = await Promise.allSettled([
                FinancialDataService.searchStocks(sym, 'ALL'),
                FundDataService.searchFunds(sym),
              ]);
              const sList2 = sr2.status === 'fulfilled' ? ((sr2.value as StockInfo[]) || []) : [];
              const fList2 = fr2.status === 'fulfilled' ? ((fr2.value as FundInfo[]) || []) : [];
              const s2 = sList2.find((x) => bareCode(x.symbol) === sym);
              const f2 = fList2.find((x) => bareCode(x.code) === sym);
              if (s2) {
                resolvedCode = sym;
                matchedStockObj = s2;
                contextRef = `${s2.name}（${sym}）`;
              } else if (f2) {
                resolvedCode = sym;
                fundNameHint = String(f2.name || '').trim();
                isFundTarget = true;
                contextRef = `${f2.name}（${sym}）`;
              }
              break;
            }
          }
        }
      }

      // 最后兜底：真实搜索都没命中时，才使用本地预设清单（仅含静态示例标注）
      const presetStock = PRESET_STOCKS.find(s =>
        upperPrompt.includes(s.symbol) ||
        prompt.includes(s.name.split(' ')[0]) ||
        prompt.includes(s.name.split('(')[0])
      );
      const matchedStock = matchedStockObj ?? presetStock;

      const aCode = !isFundTarget && /^\d{6}$/.test(resolvedCode) ? resolvedCode : '';
      const fundCode = isFundTarget ? resolvedCode : '';

      // 事件传导：有事件词 + 影响词，且未解析出具体标的 → 先看对持仓的传导，不套组合概览
      const EVENT_WORDS = /收购|并购|重组|投资|融资|增发|配股|回购|减持|发布|合作|签约|中标|订单|政策|监管|降准|降息|加息|涨价|降价|补贴|制裁|关税|消息|利好|利空/;
      const IMPACT_WORDS = /影响|怎么看|有什么关系|对我的|受益|受损|冲击|利好|利空/;
      const isEventTask = !resolvedCode && EVENT_WORDS.test(prompt) && IMPACT_WORDS.test(prompt);

      // 组合概览只在「没解析出具体标的」且出现组合类关键词时触发，「我的投资」不再单独触发
      const isPortfolioTask = !resolvedCode && /持仓|组合|资产配置|集中度|仓位/.test(prompt);

      let responseContent = '';
      let structuredResult: Message['structured'] | undefined = undefined;

      if (isEventTask) {
        // 事件分析：先答事件本身（性质 / 板块 / 正反两面 / 需核实关键词），再答与持仓的关系
        const text = prompt;
        const nature = (() => {
          if (/制裁|关税|出口管制|禁运|战争|冲突|地缘|封锁|海峡/.test(text)) return '地缘与贸易摩擦类事件，核心变量是政策口径与执行力度，不是公司经营本身';
          if (/停产|减产|爆炸|事故|检修|罢工|断供|供应中断|限电/.test(text)) return '供给中断类事件，核心变量是缺口规模与恢复时间';
          if (/政策|补贴|降准|降息|加息|监管|牌照|标准|规划|试点/.test(text)) return '政策类事件，核心变量是落地细则与执行节奏';
          if (/收购|并购|重组|增发|配股|回购|减持|分红|股权激励/.test(text)) return '公司行为类事件，核心变量是对价、稀释比例与协同兑现';
          return '宏观与行业消息类事件，核心变量是市场对预期差的定价';
        })();
        const SECTOR_HINTS: Array<{ test: RegExp; sectors: string[] }> = [
          { test: /油|原油|石油|油价|OPEC|减产|炼化/, sectors: ['石油石化', '油服工程', '化工', '航运'] },
          { test: /天然气|LNG|燃气/, sectors: ['燃气', '公用事业', '化工'] },
          { test: /芯片|半导体|光刻|晶圆|存储|封测/, sectors: ['半导体', '设备材料', '消费电子'] },
          { test: /稀土|锂|钴|镍|铜|铝|矿产|钨|锑/, sectors: ['有色金属', '新能源材料', '电池'] },
          { test: /航运|运力|港口|海峡|封锁|红海|苏伊士|集装箱|运费/, sectors: ['航运港口', '外贸物流', '航空机场'] },
          { test: /制裁|关税|出口管制|贸易摩擦|实体清单/, sectors: ['出口链', '半导体设备', '军工', '自主可控'] },
          { test: /降准|降息|加息|货币政策|流动性|汇率/, sectors: ['银行', '券商', '地产', '黄金'] },
          { test: /光伏|储能|锂电|电池|新能源/, sectors: ['光伏', '储能', '电池', '逆变器'] },
          { test: /医药|创新药|疫苗|集采|医保/, sectors: ['创新药', '医疗器械', 'CXO'] },
          { test: /算力|AI|大模型|服务器|数据中心|光模块/, sectors: ['算力', '光模块', '服务器', '液冷'] },
          { test: /汽车|整车|智能驾驶|机器人/, sectors: ['整车', '零部件', '智能驾驶'] },
          { test: /煤炭|电力|钢铁|水泥|地产/, sectors: ['煤炭', '电力', '钢铁', '地产链'] },
        ];
        const hitSectors = Array.from(new Set(SECTOR_HINTS.filter((x) => x.test.test(text)).flatMap((x) => x.sectors))).slice(0, 6);
        const sectorLine = hitSectors.length ? hitSectors.join('、') : '与该事件直接相关的上游资源 / 下游应用环节（具体板块需补充事件标的名称才能定位）';
        const verifyHints = Array.from(new Set([
          ...(hitSectors.length ? [hitSectors[0], hitSectors[1] || hitSectors[0]] : ['事件涉及的具体公司与环节']),
          '是否属实与官方通报口径',
          '持续时间与涉及规模',
          '替代供给或替代运力是否到位',
          '价格或订单是否真的发生传导',
        ])).slice(0, 5);

        // 第二段：与持仓的关系（行业/产业链匹配 + 直接/间接暴露占比）
        const tokens = Array.from(new Set(prompt.split(/[\s,，。、；;？?！!：:（）()]+/).filter((t) => t.length >= 2)));
        const related = holdings.filter((h) => {
          const hText = `${h.name || ''} ${h.sector || ''}`;
          return hText && (tokens.some((t) => hText.includes(t)) || hitSectors.some((s) => hText.includes(s)));
        });
        const totalMV = holdings.reduce((sum, h) => sum + Math.abs(Number(h.shares) || 0) * (Number(h.last_price) || Number(h.cost_price) || 0), 0);
        const weightOf = (h: HoldingRecord) => {
          const mv = Math.abs(Number(h.shares) || 0) * (Number(h.last_price) || Number(h.cost_price) || 0);
          return totalMV > 0 ? (mv / totalMV) * 100 : 0;
        };
        const directWeight = related.reduce((sum, h) => sum + weightOf(h), 0);
        const exposureLines = related.map((h) => `${h.name}（${h.symbol}）· ${String(h.sector || '行业未覆盖')} · 占组合 ${weightOf(h).toFixed(2)}%`);

        const eventFacts: string[] = [
          `事件性质：${nature}`,
          `事件内容（用户提供，未经平台核实）：${prompt.trim().slice(0, 160)}`,
          `涉及板块：${sectorLine}`,
          `传导逻辑：事件先作用于${hitSectors[0] || '相关环节'}的供给或需求，再通过价格与订单影响该环节的收入与毛利，最后才反映到相关标的的盈利预期`,
          `利好方向：如果事件确认落地且缺口持续，那么${hitSectors[0] || '相关环节'}中供给受限或替代受益的方向会先获得价格弹性`,
          `利空方向：如果事件被证伪或缺口被替代供给填补，那么此前按短缺定价的环节会首先回吐涨幅，下游成本承压方向反而受损`,
          `需核实关键词：${verifyHints.join('、')}`,
          '说明：以下基于用户提供的报道内容做逻辑推演，未经本平台独立核实；没有接入实时行情和新闻数据库，不给具体标的买卖判断',
        ];
        if (related.length) {
          eventFacts.push(`持仓相关标的：${exposureLines.join('；')}`);
          eventFacts.push(`直接暴露合计：${directWeight.toFixed(2)}%（按持仓市值占比计）；其余为间接情绪或大宗价格传导`);
        } else {
          eventFacts.push('持仓关系：你的持仓与该事件涉及的板块没有直接暴露，因此净值影响主要来自间接情绪或大宗价格，不是直接基本面冲击');
        }

        responseContent = `事件性质：${nature}。涉及板块：${sectorLine}。${related.length ? `你的持仓中 ${related.map((h) => h.name).join('、')} 属于相关环节，直接暴露合计约 ${directWeight.toFixed(2)}%。` : '你的持仓与该事件涉及的板块没有直接暴露，净值影响主要来自间接情绪或大宗价格。'}`;

        structuredResult = {
          targetSymbol: related[0]?.symbol || '',
          targetName: related[0]?.name || '事件分析',
          conclusion: `这件事${related.length ? `对你的持仓是间接暴露（合计约 ${directWeight.toFixed(2)}%）` : '和你现在的持仓没有直接暴露'}；事件本身性质是${nature}，真正的决定变量是 ${verifyHints.slice(0, 3).join('、')} 这几个观测点，方向未定之前不宜按单一方向定价。`,
          facts: eventFacts,
          logic: `两段判断：第一段只看事件本身——性质（${nature}）→ 受影响板块（${sectorLine}）→ 正反两面条件；第二段只看传导——事件 → 受影响环节的价格或订单 → 你持仓在该环节的暴露（${related.length ? `直接暴露 ${directWeight.toFixed(2)}%` : '无直接暴露'}）→ 净值。两段不能互相替代。`,
          opportunities: [
            `先跟踪需核实关键词：${verifyHints.slice(0, 3).join('、')}；确认后再决定是否调整相关仓位`,
            related.length ? '若直接暴露超过 20%，可把相关标的列入重点跟踪，观察价格或订单是否兑现' : '若后续出现与该事件相关的板块行情，再单独分析该板块',
          ],
          risks: [
            '事件细节未经平台核实，若落地力度低于预期，逻辑推演可能整体失效',
            related.length ? '间接暴露存在传导时滞，短期净值波动未必反映事件本身' : '无直接暴露不代表无影响，情绪与大宗价格仍可能造成波动',
          ],
          sources: '用户提供的报道内容（未经核实）+ 系统真实持仓记录 + 行业常识推演',
          uncertainty: '本平台未接入新闻与公告数据库、未接入该事件涉及市场的实时行情；以上为逻辑推演，不含具体标的买卖判断。',
          personalNote,
          profileMatch,
        };
      } else if (isPortfolioTask) {
        if (holdings.length === 0) {
          responseContent = '经查询，您的账户当前尚未录入真实持仓记录。\n\n请先前往【我的投资】->【我的持仓】区域手动添加您的股票/ETF/基金代码、持有数量和买入均价，系统将依据最新可用行情与净值为您精确测算集中度与潜在风险，绝不使用虚构数据替代。';
          structuredResult = {
            conclusion: '未检测到有效持仓记录，无法生成真实投资组合诊断。',
            facts: ['当前账户持仓记录总数：0 项'],
            logic: '智衡投资严格遵守数据真实性底线，禁止凭空杜撰演示持仓来替代用户的真实投资资产。',
            opportunities: ['请前往【我的投资】录入持仓以解锁多维度集中度分析'],
            risks: ['无数据时系统无法客观评估行业暴露或波动风险'],
            sources: '本地个人投资档案数据库',
            uncertainty: '无持仓数据输入，无法进行数学推导与风险归因。',
            personalNote,
            profileMatch,
          };
        } else {
          const markets = Array.from(new Set(holdings.map(h => String(h.market))));
          const sectors = Array.from(new Set(holdings.map(h => h.sector).filter(Boolean)));
          const topWeight = topHoldings.length ? topHoldings[0].weight : 0;
          const concentration = topHoldings.reduce((a, t) => a + t.weight, 0);
          const fundCount = txList.filter((t: any) => t.asset_type === 'otc_fund' || t.asset_type === 'etf').length;

          responseContent = `已结合您当前已录入的 ${holdings.length} 项真实资产完成组合扫描：覆盖 ${markets.join('、')} 类型，主要分布在 ${sectors.join('、') || '行业信息暂不可用'}。前三大持仓合计占比 ${concentration.toFixed(2)}%，现金占比 ${cashRatio.toFixed(2)}%（按最近可用价格估算，非实时逐笔）。`;
          structuredResult = {
            conclusion: `当前组合共 ${holdings.length} 项资产，前三大集中度 ${concentration.toFixed(2)}%，${topWeight > 30 ? '单一重仓已超过 30% 警戒线，需要重点评估回撤承受力' : '集中度尚在常见区间内，但需结合个人风险承受能力判断'}。`,
            facts: [
              `持仓资产数量：${holdings.length} 项（股票/ETF/场外基金/现金）`,
              `资产类型分布：${markets.join(' / ')}`,
              `主要行业：${sectors.join(' / ') || '--'}`,
              `前三大持仓：${topHoldings.map(t => `${t.name}（${t.code}）${t.weight.toFixed(2)}%`).join('、') || '--'}`,
              `现金占比：${cashRatio.toFixed(2)}%；合计估算市值：¥${totalMV.toFixed(2)}`,
              `交易流水记录：${txList.length} 条；定投计划：${sipList.length} 个（执行中 ${activeSip.length} 个，未执行不计入持仓）；基金转换：${convList.length} 条；其中基金类流水 ${fundCount} 条`,
              `数据依据：用户手动维护的持仓成本/份额 + 数据库真实流水 + 最新可用行情或净值`
            ],
            logic: '依据现代投资组合理论的分散化原则：单一标的与同质行业占比过高，会在系统性波动中放大回撤。现金与基金份额分开统计，未执行的定投计划不计入实际持仓，避免虚构资产总量。',
            opportunities: [
              '可考虑在相关性较低的资产间平衡，降低单一市场波动对组合的冲击',
              cashRatio > 30 ? '当前现金占比较高，若有长期配置目标，可评估分批建仓而非一次性投入（仅观察，不构成指令）' : '可保留一定流动性以应对波动',
              activeSip.length ? '定投计划若与投资目标一致，可按计划持续执行，避免因短期波动中断' : '可评估是否需要建立长期定投计划以平滑成本'
            ],
            risks: [
              '跨市场/跨币种持有存在汇率波动损益',
              '若核心重仓标的出现基本面预期反转，组合净值可能承受较大单边回撤',
              '组合市值基于最近可用价格或净值估算，非实时逐笔成交价'
            ],
            sources: '用户真实持仓/流水/定投/转换数据表 + 公开行情与净值接口（盘后/延迟或历史确认数据）',
            uncertainty: '未录入总可用流动资产与负债情况，本诊断仅针对当前已录入资产做相对集中度评估。',
            personalNote,
            profileMatch,
          };
        }
      } else if (fundCode) {
        // 主数据源：基金档案（约 0.5 秒返回，名称/净值/阶段收益/重仓股权重与行业齐全）
        const [pRes, dRes, kRes, tRes] = await Promise.allSettled([
          FundDataService.getFundProfile(fundCode),
          FundDataService.getDetail(fundCode),
          FundDataService.getKline(fundCode, 'day', 120),
          FundDataService.getTechnicals(fundCode, 'day'),
        ]);
        const rawProfile: any = pRes.status === 'fulfilled' ? pRes.value : null;
        // 兼容 { available, data: {...} } 与顶层两种结构
        const profile: any = rawProfile?.data ?? rawProfile ?? null;
        const fdetail: any = dRes.status === 'fulfilled' ? dRes.value : null;
        const fk: any = kRes.status === 'fulfilled' ? kRes.value : null;
        const ft: any = tRes.status === 'fulfilled' ? tRes.value : null;
        const fQuote: any = fdetail?.quote?.available ? fdetail.quote.item : null;
        const fMeta: any = fdetail?.meta?.available ? fdetail.meta.item : null;
        const navItems: any[] = fdetail?.nav?.available ? fdetail.nav.items : [];

        // 名称清洗：空串与 GBK 乱码（如「鍗庢嘲鏌忕憺璐ㄩ嵎鎴愰暱C」）一律不得写入回答
        const looksGarbled = (v: unknown) => {
          const t = String(v ?? '').trim();
          if (!t) return true;
          return /[\uFFFD鍗鏌鎴璐鐨锛銆绉鍩鏂闀鍏鐩粡鎭鏄鍙]/.test(t);
        };
        const profileName = [profile?.name, fundNameHint, fMeta?.name, fQuote?.name]
          .map((x) => String(x ?? '').trim())
          .find((x) => !looksGarbled(x)) || `基金 ${fundCode}`;
        const fundName = profileName;

        // 成功条件放宽：档案可用，或净值/行情任一可用即算成功
        const profileOk = !!profile && (profile.available !== false) && (!!profileName && profileName !== `基金 ${fundCode}` || Number.isFinite(Number(profile?.nav)));
        const navOk = navItems.length > 0 || (Number.isFinite(Number(profile?.nav)) && Number(profile?.nav) > 0) || !!fQuote;

        if (!profileOk && !navOk) {
          responseContent = `已识别为基金代码 ${fundCode}，但当前公开基金数据源未返回档案、净值或行情（${fdetail?.quote?.reason || fk?.reason || '暂不可用'}）。为避免误导，系统不会用模型记忆或模拟数据编造净值与走势，请稍后重试。`;
          structuredResult = {
            targetSymbol: fundCode,
            targetName: fundName,
            conclusion: '基金数据暂不可用，无法生成基于真实净值的分析。',
            facts: [`识别代码：${fundCode}`, `数据服务返回：${fdetail?.quote?.reason || fk?.reason || '暂不可用'}`],
            logic: '数据真实性优先于回答完整性；基金净值/行情不可用时明确告知，不使用虚构数字。',
            opportunities: ['待数据源恢复后重新发起分析'],
            risks: ['当前无法基于真实净值判断基金走势与风险特征'],
            sources: '天天基金公开净值数据 / 腾讯财经公开行情（当前不可用）',
            uncertainty: '净值、行情与档案数据均未获取成功。',
            personalNote,
            profileMatch,
          };
        } else {
          const isExch = fQuote?.fundMarket === 'exchange' || /ETF|LOF/i.test(String(profile?.type || ''));
          const kItems: any[] = fk?.available ? fk.items : [];
          const ind = ft?.available ? null : computeIndicators(kItems);
          const closes = kItems.map((x: any) => Number(x.close)).filter((x: number) => Number.isFinite(x) && x > 0);
          const firstClose = closes[0];
          const lastClose = closes[closes.length - 1];
          const periodChange = closes.length > 1 && firstClose ? ((lastClose - firstClose) / firstClose) * 100 : null;
          const ma5 = ft?.available ? ft.ma5 : ind?.ma5 ?? null;
          const ma20 = ft?.available ? ft.ma20 : ind?.ma20 ?? null;
          const ma60 = ft?.available ? ft.ma60 : ind?.ma60 ?? null;
          const macd = ft?.available ? ft.macd : ind?.macd ?? null;
          const rsi = ft?.available ? ft.rsi14 : ind?.rsi14 ?? null;
          const kdj = ft?.available ? ft.kdj : ind?.kdj ?? null;
          const asOfDate = kItems.length ? kItems[kItems.length - 1]?.date : (profile?.navDate || fQuote?.navDate || '');
          const hasTech = !!(ft?.available || ind?.available);

          const pf = (v: any) => {
            const n = Number(v);
            if (v === null || v === undefined || v === '' || !Number.isFinite(n)) return '暂不可用';
            return `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;
          };

          // 档案主数据
          const navVal = Number.isFinite(Number(profile?.nav)) && Number(profile?.nav) > 0 ? Number(profile.nav) : Number(fQuote?.price);
          const navDateText = profile?.navDate || fQuote?.navDate || '暂不可用';
          const dayPct = profile?.dayChangePercent ?? fQuote?.changePercent;
          const accNav = profile?.accNav ?? fQuote?.accumNav;
          const netAssetsNum = Number(profile?.netAssets);
          const netAssetsText = Number.isFinite(netAssetsNum) && netAssetsNum > 0
            ? `${(netAssetsNum >= 1e6 ? netAssetsNum / 1e8 : netAssetsNum).toFixed(2)} 亿元`
            : '暂不可用';
          const returns: any = profile?.returns || {};
          const stocks: any[] = Array.isArray(profile?.stocks) ? profile.stocks : [];

          // 区间最大回撤（基于 navItems 历史确认净值）
          const navVals = [...navItems].reverse().map((x: any) => Number(x.nav)).filter((v: number) => Number.isFinite(v) && v > 0);
          let navPeak = 0;
          let navMaxDd = 0;
          navVals.forEach((v: number) => {
            if (v > navPeak) navPeak = v;
            if (navPeak > 0) { const dd = ((v - navPeak) / navPeak) * 100; if (dd < navMaxDd) navMaxDd = dd; }
          });
          const ddText = navVals.length >= 2 ? `${navMaxDd.toFixed(2)}%` : '样本不足';

          // 重仓股：名称、权重、行业、本期变动、区间涨跌
          const holdingLines = stocks.map((s) => {
            const nm = looksGarbled(s?.name) ? String(s?.code || '') : String(s?.name);
            const w = Number(s?.weight);
            const weightText = Number.isFinite(w) ? `${w.toFixed(2)}%` : '权重未披露';
            const indText = String(s?.industry || '').trim() || '行业未覆盖';
            const chgType = String(s?.changeType || '').trim() || '变动未披露';
            return `${nm}（${String(s?.code || '')}）权重 ${weightText}，行业 ${indText}，本期 ${chgType}，区间涨跌 ${pf(s?.changePercent)}`;
          });

          const byIndustry: Record<string, { weight: number; count: number }> = {};
          stocks.forEach((s) => {
            const indName = String(s?.industry || '').trim() || '未分类';
            const w = Number(s?.weight);
            if (!byIndustry[indName]) byIndustry[indName] = { weight: 0, count: 0 };
            byIndustry[indName].count += 1;
            if (Number.isFinite(w)) byIndustry[indName].weight += w;
          });
          const industryText = Object.entries(byIndustry)
            .sort((a, b) => b[1].weight - a[1].weight)
            .map(([k, v]) => `${k} ${v.weight.toFixed(2)}%（${v.count}只）`)
            .join('、');
          const top3Weight = stocks
            .map((s) => (Number.isFinite(Number(s?.weight)) ? Number(s.weight) : 0))
            .sort((a, b) => b - a)
            .slice(0, 3)
            .reduce((a, b) => a + b, 0);

          const facts: string[] = [
            `分析对象：${fundName}（${fundCode}）· ${profile?.type || '类型暂不可用'} · ${isExch ? '场内 ETF/LOF' : '场外基金'}`,
            `净值 ${fmtNum(navVal, 4)}（${navDateText}），日涨跌 ${pf(dayPct)}，累计净值 ${fmtNum(Number(accNav), 4)}，规模 ${netAssetsText}，经理 ${looksGarbled(profile?.manager) ? '暂不可用' : profile?.manager}，成立日 ${profile?.inceptionDate || '暂不可用'}`,
            Object.keys(returns).length
              ? `阶段收益（数据源报告时点）：近1周 ${pf(returns.w1)}，近1月 ${pf(returns.m1)}，近3月 ${pf(returns.m3)}，近6月 ${pf(returns.m6)}，近1年 ${pf(returns.y1)}，今年以来 ${pf(returns.ytd)}，成立以来 ${pf(returns.sinceInception)}`
              : '阶段收益：当前数据未覆盖',
          ];
          if (holdingLines.length) {
            facts.push(`前十大重仓逐只：${holdingLines.join('；')}`);
            facts.push(`前十大持仓行业分布（按真实权重汇总）：${industryText || '行业数据未覆盖'}；前三大重仓合计 ${top3Weight.toFixed(2)}%`);
          } else {
            facts.push('前十大重仓：当前数据未覆盖（基金档案未返回持仓明细）');
          }
          facts.push(`区间最大回撤（基于历史确认净值序列）：${ddText}`);
          if (kItems.length) {
            facts.push(`${isExch ? '日 K 线' : '净值序列'}共 ${kItems.length} 个数据点（${kItems[0]?.date || '--'} 至 ${asOfDate || '--'}），区间${isExch ? '收盘价' : '单位净值'}变动 ${periodChange === null ? '--' : `${periodChange >= 0 ? '+' : ''}${periodChange.toFixed(2)}%`}`);
          }
          if (hasTech) {
            facts.push(`技术指标（${isExch ? '基于日 K 线' : '基于历史净值序列'}，截止 ${asOfDate || '--'}）：MA5 ${fmtNum(ma5, 4)} / MA20 ${fmtNum(ma20, 4)} / MA60 ${fmtNum(ma60, 4)}；MACD DIF ${fmtNum(macd?.dif, 4)} / DEA ${fmtNum(macd?.dea, 4)} / 柱 ${fmtNum(macd?.macd, 4)}；RSI14 ${fmtNum(rsi)}；KDJ K ${fmtNum(kdj?.k)} / D ${fmtNum(kdj?.d)} / J ${fmtNum(kdj?.j)}`);
          }

          responseContent = `已通过公开基金档案获取 ${fundName}（${fundCode}）的真实数据：净值 ${fmtNum(navVal, 4)}（${navDateText}），日涨跌 ${pf(dayPct)}，近1年 ${pf(returns.y1)}；重仓股带真实权重，行业集中度可精确汇总。`;

          structuredResult = {
            targetSymbol: fundCode,
            targetName: fundName,
            conclusion: `${fundName}（${fundCode}）最新净值 ${fmtNum(navVal, 4)}（${navDateText}），日涨跌 ${pf(dayPct)}；${stocks.length ? `前三大重仓合计 ${top3Weight.toFixed(2)}%，行业最集中的方向是 ${Object.entries(byIndustry).sort((a, b) => b[1].weight - a[1].weight)[0]?.[0] || '未分类'}` : '持仓明细暂不可用'}，判断这只基金的风险特征，看行业权重比看净值曲线更直接。`,
            facts,
            logic: isExch
              ? '场内 ETF/LOF 以交易所成交价为准，存在折溢价；行业集中度按档案披露的前十大持仓权重直接汇总，权重来自公开季报口径，非实时持仓。'
              : '场外基金净值由管理人每日计算并 T+1 确认；行业集中度按档案披露的前十大持仓权重直接汇总，权重为最近一期定期报告口径，与当前真实持仓可能存在偏差。',
            opportunities: [
              stocks.length ? `观察行业分布中权重最高的方向（${Object.entries(byIndustry).sort((a, b) => b[1].weight - a[1].weight)[0]?.[0] || '未分类'}）是否与您的判断一致，若不一致需重新评估` : '可结合基金档案的跟踪指数判断是否符合您的投资目标',
              activeSip.length ? `您有 ${activeSip.length} 个执行中的定投计划，若该基金已在计划内，按计划执行可平滑成本` : '如需长期配置，可评估定投等方式平滑成本（仅为方式说明，非收益承诺）',
            ],
            risks: [
              isExch ? '场内价格存在折溢价，收盘价不等于基金净值' : '净值 T+1 确认，申购赎回存在费用与到账时滞',
              '重仓权重来自最近一期定期报告，与当前实际持仓存在时滞差异',
              '基金过往净值表现不代表未来收益',
            ],
            sources: [profile?.dataSource || '天天基金公开基金档案', fdetail?.nav?.dataSource, fk?.dataSource, hasTech ? '本地指标计算' : ''].filter(Boolean).join(' / '),
            uncertainty: `重仓权重与阶段收益均为公开披露口径（最新净值日 ${navDateText}），非实时持仓；区间最大回撤${navVals.length >= 2 ? '基于历史确认净值序列计算' : '因净值序列不足无法计算'}。`,
            personalNote,
            profileMatch,
          };
        }
      } else if (aCode) {
        const detail = await FinancialDataService.getStockDetail(aCode, 60);
        if (!detail?.quote?.available) {
          const qReason = detail?.quote?.reason || '上游接口未返回该标的行情';
          const qSource = detail?.quote?.dataSource ? String(detail.quote.dataSource) : '';
          const qUpdated = detail?.quote?.updatedAt ? new Date(detail.quote.updatedAt).toLocaleString('zh-CN') : '';
          responseContent = `已确认真实证券基础数据中存在 A 股代码 ${aCode}${detail?.quote?.name ? `（${detail.quote.name}）` : ''}，但行情接口本次未返回数据（原因：${qReason}）${qSource ? `；数据源：${qSource}` : ''}${qUpdated ? `；最近更新时间：${qUpdated}` : ''}。这不是「数据源整体不可用」，而是该标的行情本次未取到。为避免误导，系统不会用模拟行情或模型记忆编造数据，请稍后重试。`;
          structuredResult = {
            targetSymbol: aCode,
            targetName: detail?.quote?.name || `A股 ${aCode}`,
            conclusion: '该标的行情本次未返回，无法生成基于真实数据的分析。',
            facts: [
              `识别代码：${aCode}（真实基础数据匹配成功）`,
              `行情接口返回原因：${qReason}`,
              qSource ? `数据源：${qSource}` : '',
              qUpdated ? `最近更新时间：${qUpdated}` : '',
              '财务、公告等其它数据本次未作为判断依据'
            ].filter(Boolean),
            logic: '数据真实性优先于回答完整性；免费数据源不可用时明确告知，不使用虚构数字。',
            opportunities: ['待数据源恢复后重新发起分析'],
            risks: ['当前无法基于真实行情与财报判断估值或风险'],
            sources: '腾讯/新浪财经公开行情接口 / 东方财富数据中心 / 巨潮资讯网（当前不可用）',
            uncertainty: '行情、财务与公告数据均未获取成功。',
            personalNote,
            profileMatch,
          };
        } else {
          const q: any = detail.quote.item;
          const f: any = detail.fundamentals?.available ? detail.fundamentals.latest : null;
          const k: any[] = detail.kline?.available ? detail.kline.items : [];
          const ann: any[] = detail.announcements?.available ? detail.announcements.items : [];
          const lastK = k.length ? k[k.length - 1] : null;
          const ind = k.length ? computeIndicators(k) : null;
          const yi = (v: number) => (Number.isFinite(Number(v)) && Number(v) ? `${(Number(v) / 1e8).toFixed(2)} 亿元` : '暂不可用');
          responseContent = `已通过免费公开数据源获取 ${q.name}（${aCode}）的真实数据：最新可用价 ¥${fmtNum(Number(q.price))}，涨跌幅 ${fmtNum(Number(q.changePercent))}%，数据为盘后/延迟行情，非实时逐笔。以下分析仅基于已获取到的公开数据，未获取到的项目明确标注暂不可用。`;
          structuredResult = {
            targetSymbol: aCode,
            targetName: q.name,
            conclusion: `${q.name}（${aCode}）最新可用价为 ¥${fmtNum(Number(q.price))}（${Number(q.changePercent) >= 0 ? '+' : ''}${fmtNum(Number(q.changePercent))}%）。${f ? `最近披露报告期为 ${f.reportDate}，营业收入 ${yi(f.revenue)}，归母净利润 ${yi(f.netProfit)}，销售毛利率 ${fmtNum(Number(f.grossMargin))}%。` : '财务数据暂不可用，未作财务判断。'}${ind?.available ? `技术面：MA20 ${fmtNum(ind.ma20)}，RSI14 ${fmtNum(ind.rsi14)}（截止 ${ind.asOf || '--'}）。` : ''}`,
            facts: [
              `分析对象：${q.name}（${aCode}）`,
              `最新可用价格：¥${fmtNum(Number(q.price))}，涨跌额 ${fmtNum(Number(q.changeAmount))}，涨跌幅 ${fmtNum(Number(q.changePercent))}%（来源：${detail.quote.dataSource}，类型：${detail.quote.dataType}，更新：${new Date(detail.quote.updatedAt).toLocaleString('zh-CN')}）`,
              `市盈率(TTM)：${q.peRatio ? `${fmtNum(Number(q.peRatio))} 倍` : '暂不可用'}；市净率：${q.pbRatio ? `${fmtNum(Number(q.pbRatio))} 倍` : '暂不可用'}`,
              f ? `营业收入 ${yi(f.revenue)}，归母净利润 ${yi(f.netProfit)}，ROE ${fmtNum(Number(f.roe))}%，营收同比 ${fmtNum(Number(f.revenueYoy))}%，净利同比 ${fmtNum(Number(f.profitYoy))}%（来源：${detail.fundamentals.dataSource}，报告期 ${f.reportDate}）` : '定期报告财务数据暂不可用',
              lastK ? `最近交易日 ${lastK.date} 收盘 ¥${fmtNum(Number(lastK.close))}，涨跌幅 ${fmtNum(Number(lastK.changePercent))}%（来源：${detail.kline.dataSource}，共 ${k.length} 个交易日）` : '历史 K 线暂不可用',
              ind?.available
                ? `技术指标（基于日 K 线 ${ind.dataPoints} 个数据点，截止 ${ind.asOf || '--'}）：MA5 ${fmtNum(ind.ma5)} / MA10 ${fmtNum(ind.ma10)} / MA20 ${fmtNum(ind.ma20)} / MA60 ${fmtNum(ind.ma60)}；MACD DIF ${fmtNum(ind.macd?.dif, 4)} / DEA ${fmtNum(ind.macd?.dea, 4)} / 柱 ${fmtNum(ind.macd?.macd, 4)}；RSI14 ${fmtNum(ind.rsi14)}；KDJ K ${fmtNum(ind.kdj?.k)} / D ${fmtNum(ind.kdj?.d)} / J ${fmtNum(ind.kdj?.j)}`
                : `技术指标暂不可用：${ind?.reason || '历史 K 线数据不足，无法计算 MA/MACD/RSI/KDJ'}`,
              ann.length ? `近期公告：${ann[0].title}（来源：巨潮资讯网，${new Date(ann[0].publishedAt).toLocaleDateString('zh-CN')}，共 ${ann.length} 条）` : '巨潮资讯网公告暂不可用'
            ],
            logic: f ? '以公开定期报告披露的营收、归母净利润、ROE 与同比增速作为经营质量依据，以公开行情的 PE/PB 作为估值参考；技术指标由真实日 K 线收盘序列计算（MACD 12/26/9、RSI14、KDJ 9/3/3），仅描述历史区间，不预测未来股价。' : '财务数据未获取成功，仅基于公开行情与技术指标做事实描述，不作经营质量判断。',
            opportunities: f ? [`营收同比 ${fmtNum(Number(f.revenueYoy))}%、净利同比 ${fmtNum(Number(f.profitYoy))}%，需结合后续定期报告验证持续性`, '可点击巨潮资讯网公告原文核实重大事项'] : ['待财务数据源恢复后补充经营质量分析'],
            risks: ['公开行情为延迟数据，不代表盘中实时成交价', ...(ann.length ? [`近期公告 ${ann.length} 条，需点击原文核实潜在风险`] : ['公告数据暂不可用，无法排查近期披露风险'])],
            sources: [detail.quote.dataSource, detail.fundamentals?.dataSource, detail.kline?.dataSource, detail.announcements?.dataSource].filter(Boolean).join(' / ') + ` · 行情更新 ${new Date(detail.quote.updatedAt).toLocaleString('zh-CN')}`,
            uncertainty: '所有 A 股数据均为免费公开接口的盘后/延迟数据，非交易所实时逐笔行情；未获取到的财务、公告与技术指标项目已明确标注暂不可用，分析不构成投资建议。',
            personalNote,
            profileMatch,
          };
        }
      } else if (matchedStock) {
        responseContent = `本平台未接入【${matchedStock.name}（${matchedStock.symbol}）】所在市场的实时行情、财报和公告。该市场未接入实时行情与财报，因此这里不给任何具体价格、PE、PB 数字，只做框架性分析：这类标的的判断通常取决于盈利增速与估值的匹配度、行业景气位置、以及汇率与流动性环境，三者都需要可核验的财报与行情才能落地。`;

        structuredResult = {
          targetSymbol: matchedStock.symbol,
          targetName: matchedStock.name,
          conclusion: `该市场未接入实时行情与财报，我无法判断 ${matchedStock.name}（${matchedStock.symbol}）现在贵还是便宜；能做的只是框架性判断：这只标的的关键变量在盈利增速能否延续、行业景气处在什么位置、以及汇率与流动性是否友好，这三点在本平台都缺数据，任何具体结论都会是猜的。`,
          facts: [
            `分析对象：${matchedStock.name}（${matchedStock.symbol}）· 所属市场：${matchedStock.market}`,
            '该市场未接入实时行情与财报：行情、估值、财务、公告字段均不可用',
            '平台内置的本地静态示例字段不作为本判断依据，不引用其价格、PE、PB 数值',
          ],
          logic: '非 A 股市场未接入数据源，缺失的是判断估值与景气的基础输入，因此只给分析框架，不给结论与数字；换用 A 股 6 位代码即可获得真实行情与财务数据。',
          opportunities: ['提供该标的最近财报的营收、净利、PE、PB 具体数字后，我可以按同一框架做一份有数据支撑的分析', '或换 A 股 6 位代码（如 600519）使用平台真实数据对比'],
          risks: [
            '该市场未接入实时行情与财报，无法排查业绩变脸与披露风险',
            '仅凭框架判断容易忽略汇率、税制与流动性差异带来的额外波动',
          ],
          sources: '该市场未接入实时行情与财报；平台本地静态示例字段不作为判断依据',
          uncertainty: '该市场未接入实时行情与财报，本回答不含任何具体价格、PE、PB 数字，不构成投资建议。',
          personalNote,
          profileMatch,
        };
      } else if (/持有|成本|定投|每月|加仓|补仓|仓位|我的/.test(prompt)) {
        // 连续追问：基于真实持仓/定投记录回答，并区分「系统记录」与「用户口述」
        const statedQty = prompt.match(/(\d+(?:\.\d+)?)\s*(?:股|份)/);
        const statedCost = prompt.match(/成本(?:价|均价)?\s*(?:为|是|约)?\s*(\d+(?:\.\d+)?)/);
        const statedSip = prompt.match(/每月\s*(\d+(?:\.\d+)?)\s*元/);

        const holdingLines = holdings.map(h => `${h.name}（${h.symbol}）· ${Number(h.shares) || 0} ${String(h.market) === 'CASH' ? '元' : '份/股'} · 成本 ${fmtNum(Number(h.cost_price))} · 占组合 ${totalMV > 0 ? ((posValue(h) / totalMV) * 100).toFixed(2) : '--'}%`);

        const stated: string[] = [];
        if (statedQty) stated.push(`数量 ${statedQty[1]}`);
        if (statedCost) stated.push(`成本 ${statedCost[1]}`);
        if (statedSip) stated.push(`每月定投 ${statedSip[1]} 元`);

        const systemPart = holdings.length
          ? `系统记录（以数据库为准）：\n${holdingLines.join('\n')}\n合计估算市值 ¥${totalMV.toFixed(2)}，现金占比 ${cashRatio.toFixed(2)}%。${sipList.length ? `另有 ${sipList.length} 个定投计划（执行中 ${activeSip.length} 个，未执行不计入持仓）。` : '当前无定投计划记录。'}`
          : '系统记录：当前数据库中没有任何持仓记录。';

        const diffPart = stated.length
          ? `您本轮口述补充了：${stated.join('、')}。该补充${holdings.length ? '未必与系统记录一致，两者不一致时请以您在【我的投资】维护的持仓记录为准（系统不会直接用口述数字改写数据库）' : '尚未写入系统，若需据此计算请先在【我的投资】录入持仓/流水'}。`
          : '本轮未提供新的持仓数字，以下判断完全基于系统记录。';

        responseContent = `${systemPart}\n\n${diffPart}\n\n${profileMatch}\n\n${personalNote}`;

        structuredResult = {
          targetSymbol: topHoldings[0]?.code || '',
          targetName: topHoldings[0]?.name || '我的投资组合',
          conclusion: holdings.length
            ? `已基于系统真实记录回答：组合共 ${holdings.length} 项资产，前三大集中度 ${topHoldings.reduce((a, t) => a + t.weight, 0).toFixed(2)}%，现金占比 ${cashRatio.toFixed(2)}%。`
            : '系统内暂无持仓记录，无法基于真实资产作答。',
          facts: [
            ...(holdingLines.length ? holdingLines : ['系统持仓记录：0 项']),
            `定投计划：${sipList.length} 个（执行中 ${activeSip.length} 个）；交易流水：${txList.length} 条；基金转换：${convList.length} 条`,
            ...(stated.length ? [`用户口述补充（未写入数据库）：${stated.join('、')}`] : []),
            statedSip ? `假设：若按每月 ${statedSip[1]} 元持续投入，不同净值水平下的份额变化为纯假设推演，未计入实际持仓` : ''
          ].filter(Boolean),
          logic: '回答优先使用数据库中的真实持仓、流水与定投记录；用户口述数字仅作为补充说明，明确标注其与系统记录的区别。任何假设性计算均显式标注「假设」，不凭空生成持仓。',
          opportunities: [
            holdings.length ? '可对照风险承受能力与投资期限，检视现有配置是否需要再平衡（观察性建议）' : '可前往【我的投资】录入第一笔持仓或交易流水',
            activeSip.length ? '定投计划执行记录会写入交易流水并计入持仓，注意保持记录一致' : '如需长期配置，可评估设立定投计划'
          ],
          risks: [
            '口述持仓与系统记录不一致时，本分析以系统记录为准，可能与您的实际账户存在偏差',
            '组合市值基于最近可用价格或净值估算，非实时成交价'
          ],
          sources: '用户真实持仓/交易流水/定投计划/转换记录数据库 + 个人投资画像',
          uncertainty: '若您的实际账户与系统记录不同步，请更新持仓后再发起分析；假设性推演不代表实际收益。',
          personalNote,
          profileMatch,
        };
      } else {
        // 未匹配具体代码时，给出客观市场宏观分析或查询建议
        const lastFocus = (() => {
          for (let i = messages.length - 1; i >= 0; i -= 1) {
            const st = (messages[i] as Message).structured;
            if (st?.targetName) return String(st.targetName);
          }
          return '';
        })();
        if (holdings.length) {
          const topNames = holdings.slice(0, 3).map(h => `${h.name}（${h.symbol}）`).join('、');
          responseContent = `这句话我没能定位到具体标的，所以先不给结论，避免答错对象。\n\n当前可用的真实依据：你的持仓为 ${topNames}，共 ${holdings.length} 项。\n\n你可以直接说：\n- 「分析 ${holdings[0].name}」—— 我会用它的真实行情与技术面回答\n- 「结合我的持仓看集中度」—— 评估组合风险\n- 或给出 6 位代码 / 全称`;
        } else {
          responseContent = lastFocus
            ? `这句话我没能定位到具体标的。如果你是在追问上一轮讨论的 ${lastFocus}，直接说「继续分析 ${lastFocus}」即可；若是别的标的，给我 6 位代码或全称。`
            : `这句话我没能定位到具体标的，为避免答错对象，我不会硬猜代码。\n\n你可以这样问：\n- 分析 600519\n- 对比贵州茅台与五粮液\n- 分析 510300\n- 结合我的持仓看集中度`;
        }
        structuredResult = {
          conclusion: '请明确具体的 A 股 / ETF / 场外基金代码或名称，我才能给出有数据依据的分析。',
          facts: [
            '已接入：A 股股票（沪深主板 / 创业板 / 科创板）、场内 ETF、场外基金净值',
            '未接入：美股、港股、日股、欧股及外汇，不会用模型记忆伪造这些市场的实时行情'
          ],
          logic: '投资研究遵循“事实先行、逻辑严密、提示风险”的基本原则，避免在缺乏第一手数据的情况下做出主观臆断。',
          opportunities: ['可先在提问中补充 6 位代码或公司全称，我再对比估值、财务与持仓关系'],
          risks: ['地缘政治摩擦、各国央行实际利率走势及行业技术迭代过快带来的颠覆性风险'],
          sources: 'A 股交易所与基金公司公开披露 + 平台真实行情/净值接口',
          uncertainty: '当前未指定具体证券或基金代码，无法提供微观财务模型及定量估值对比。',
          personalNote,
          profileMatch,
        };
      }

      // 提取用户口述的浮亏比例（如「亏了7%」「浮亏 7 个点」），作为处置类问答的关键前提
      const lossMatch = prompt.match(/(?:亏了|亏损|浮亏|亏掉|亏)\s*(\d+(?:\.\d+)?)\s*(?:%|％|个点)/);
      const statedLoss = lossMatch ? lossMatch[1] : '';

      // ===== 5) 真实 LLM 生成层：以已获取的真实数据为证据，交由模型生成自然语言分析 =====
      if (structuredResult) {
        const ev = structuredResult;
        const evidence = [
          `分析对象：${ev.targetName || '综合'}（${ev.targetSymbol || '—'}）`,
          contextRef ? `会话上下文：用户本轮是在追问上一轮讨论的 ${contextRef}，请据此承接，不要当作新标的重新介绍` : '',
          `核心结论：${ev.conclusion}`,
          `事实：${(ev.facts || []).join('；')}`,
          `分析逻辑：${ev.logic}`,
          `机会/观察：${(ev.opportunities || []).join('；')}`,
          `风险：${(ev.risks || []).join('；')}`,
          `数据来源：${ev.sources}`,
          `不确定性：${ev.uncertainty}`,
          ev.profileMatch ? `用户画像匹配：${ev.profileMatch}` : '',
          ev.personalNote ? `用户持仓关系：${ev.personalNote}` : '',
          statedLoss ? `用户本轮口述（未经系统校验，仅作背景）：浮亏约 ${statedLoss}%，请据此讨论持仓处置，不要忽略这个前提` : '',
        ].filter(Boolean).join('\n');
        const systemPrompt = `你是「智衡投资 AI」投研助手。下面是本次可用的真实数据。请像一个有经验的分析师那样回答，不要套模板。

1) 事实必须来自下面的数据，数字要带日期或时点。数据里没有的，一句话说「这块数据我没有」就过，不要反复强调、不要用免责句占篇幅。
2) 允许基于公开常识和行业逻辑推断，但推断必须显式标注：用「倾向于」「大概率」「不排除」「如果……那么」开头。推断不能写成事实，不能编造任何具体数字（价格、PE、PB、营收、份额）。
3) 开头第一段直接给判断，不要写「一句话大白话结论」这种标题。判断要有立场，例如「这只基金现在的问题不是跌，而是持仓太集中」，而不是「需要结合个人情况判断」。
4) 正文自然分段，可以用短小标题，但禁止 1) 2) 3) 4) 5) 这种编号列表，全篇最多 3-4 段。
5) 必须包含三样东西：一个明确判断、一个最可能让这个判断错的反面风险、一个条件化动作（如果 X 就看 Y，如果 Z 就做 W）。给条件不给定论。
6) 专业词第一次出现用括号加一句人话解释，只解释真正需要的，不要每个词都解释。
7) 禁止「具备护城河」「空间广阔」「具备弹性」这类没有数字支撑的空句。
8) 不承诺收益，不给确定性买卖指令。
9) 结尾只留一句：投资有风险，本分析仅供参考，不构成投资建议。
10) 全文 700-1100 字，宁可少写也不要凑字数。

【真实数据证据】
${evidence}`;
        const hist: AIMessage[] = messages.slice(-8).map(m => ({ role: m.role as 'user' | 'assistant', content: m.content }));
        const aiMessages: AIMessage[] = [
          { role: 'system', content: systemPrompt },
          ...hist,
          { role: 'user', content: prompt },
        ];
        const aiRes = await AIService.chat(aiMessages, { maxTokens: 3200 });
        if (aiRes.ok) {
          responseContent = aiRes.content;
          structuredResult = { ...structuredResult, model: aiRes.model || 'glm-4.7-flash' };
        } else {
          // 模型两次都失败：只给一句提示，不列事实、不加解释与免责
          responseContent = '大模型额度不足暂时不可用，请稍后再试';
          structuredResult = { ...structuredResult, model: '规则化分析' };
        }
      }

      const assistantMsg: Message = {
        id: `assist-${Date.now()}`,
        role: 'assistant',
        content: responseContent,
        structured: structuredResult,
        createdAt: new Date().toISOString()
      };

      setMessages(prev => [...prev, assistantMsg]);

      // 持久化 AI 消息
      if (user && activeSessionId) {
        await supabase.from('chat_messages').insert({
          session_id: activeSessionId,
          role: 'assistant',
          content: responseContent,
          structured_data: structuredResult
        });
      }

    } catch (err: any) {
      toast.error('投研引擎分析异常，请稍后重试');
    } finally {
      setIsThinking(false);
    }
  };

  // 一键将当前结构化 AI 回答保存为正式研究报告
  const handleSaveAsReport = async (msg: Message) => {
    if (!user) {
      toast.error('请先登录账号，以便将研究报告永久保存至个人研报库');
      return;
    }

    if (!msg.structured) {
      toast.info('该条回答非结构化研报格式，暂无需归档');
      return;
    }

    try {
      const reportTitle = `${msg.structured.targetName || '市场专题研究'} - AI 深度投研分析报告`;
      const { error } = await supabase.from('research_reports').insert({
        title: reportTitle,
        target_symbol: msg.structured.targetSymbol || '',
        target_name: msg.structured.targetName || '专题研报',
        report_type: 'auto',
        core_facts: (msg.structured.facts || []).join('\n'),
        business_and_financial: msg.structured.logic,
        relevant_news: '见研报事件关联清单',
        main_risks: (msg.structured.risks || []).join('\n'),
        ai_conclusion: msg.structured.conclusion,
        data_source: msg.structured.sources,
        data_updated_at: new Date().toISOString(),
        content: msg.structured
      });

      if (error) throw error;
      toast.success('已成功保存至【研究报告】->【AI 研究历史】！');
    } catch (err: any) {
      toast.error(`保存失败: ${err.message}`);
    }
  };

  return (
    <div className="flex flex-col gap-0 h-[calc(100dvh_-_52px_-_56px_-_env(safe-area-inset-bottom))] md:h-full min-h-0">
      {slotEl && createPortal(
        <>
          <div className="px-2.5 pt-1.5 pb-2 shrink-0">
            <div className="text-[11px] font-medium text-muted-foreground tracking-wide px-1.5 flex items-center gap-1.5">
              <span>最近</span>
              <span className="flex-1 h-px bg-white/[0.06]" />
            </div>
          </div>
        <ScrollArea className="flex-1 min-h-0">
          <div className="px-2.5 pb-3 space-y-1.5">
            {sessions.length === 0 ? (
              <div className="text-center py-8 text-[12px] text-muted-foreground">
                {user ? '暂无历史会话，点击右上角新建' : '登录后可保存多轮会话记录'}
              </div>
            ) : (
              sessions.map(s => (
                <div
                  key={s.id}
                  onClick={editingSessionId !== s.id ? () => {
                    if (pathname !== '/') navigate('/');
                    selectSession(s.id);
                  } : undefined}
                  className={`
                    cursor-pointer group px-2.5 py-2.5 rounded text-[13px] transition-colors
                    ${s.id === activeSessionId ? 'bg-primary/10 text-primary font-medium' : 'text-foreground hover:bg-muted'}
                  `}
                >
                  {editingSessionId === s.id ? (
                    <Input
                      value={editingTitle}
                      aria-label="会话标题"
                      autoFocus
                      onChange={(e) => setEditingTitle(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') saveSessionTitle(s.id);
                        if (e.key === 'Escape') setEditingSessionId(null);
                      }}
                      onBlur={() => saveSessionTitle(s.id)}
                      className="h-6 text-xs px-2"
                    />
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (pathname !== '/') navigate('/');
                          selectSession(s.id);
                        }}
                        title={s.title || '投资研究对话'}
                        className="truncate flex-1 text-left"
                      >
                        {s.title || '投资研究对话'}
                      </button>
                      {isThinking && s.id === activeSessionId ? (
                        <span
                          aria-hidden="true"
                          className="w-3 h-3 rounded-full border border-current border-t-transparent animate-spin opacity-60 shrink-0"
                        />
                      ) : (
                        <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums group-hover:hidden">
                          {formatRelativeTime(s.updated_at || (s as { created_at?: string }).created_at)}
                        </span>
                      )}
                      {user && (
                        <div className="hidden group-hover:flex items-center gap-0.5 shrink-0">
                          <button
                            type="button"
                            aria-label="重命名会话"
                            title="重命名"
                            className="p-0.5 text-muted-foreground hover:text-foreground"
                            onClick={(e) => { e.stopPropagation(); setEditingSessionId(s.id); setEditingTitle(s.title || ''); }}
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            aria-label="删除会话"
                            title="删除"
                            className="p-0.5 text-muted-foreground hover:text-destructive"
                            onClick={(e) => { e.stopPropagation(); setDeletingSessionId(s.id); }}
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </ScrollArea>

        <div className="pt-2 border-t border-border text-[11px] text-muted-foreground flex items-center gap-1">
          <Database className="w-3.5 h-3.5 text-primary" />
          <span>会话数据按账号云端隔离</span>
        </div>
        </>,
        slotEl,
      )}
      <AlertDialog open={!!deletingSessionId} onOpenChange={(open) => { if (!open) setDeletingSessionId(null); }}>
        <AlertDialogContent className="max-w-[calc(100%-2rem)] md:max-w-md">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-base">删除会话</AlertDialogTitle>
            <AlertDialogDescription className="text-xs text-muted-foreground">
              删除后该会话的所有消息将被永久删除，不可恢复。
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteSession}>确认删除</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* 右侧主对话区 */}
      <header className="hidden md:flex h-14 shrink-0 items-center gap-2.5 px-6 border-b border-white/[0.06]">

        <span className="text-[15px] font-semibold text-foreground truncate">
          {sessions.find((s) => s.id === activeSessionId)?.title || '智投 AI'}
        </span>
      </header>

      <div className="flex-1 flex flex-col min-h-0 overflow-hidden">
        {/* 市场脉搏：指数横向概览 */}
        {pulse.length > 0 && (
          <div className="shrink-0 border-b border-white/[0.06] px-4 md:px-6 py-2.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">

          </div>
        )}

        {/* 首屏欢迎页 / 消息滚动浏览区 */}
        {!activeSessionId && messages.length === 0 ? (
          <AIHero
            onStart={() => window.dispatchEvent(new CustomEvent('zh:new-chat'))}
            onQuick={(q) => {
              if (!user) {
                void handleSendMessage(q);
                return;
              }
              pendingQuickRef.current = q;
              window.dispatchEvent(new CustomEvent('zh:new-chat'));
            }}
          />
        ) : (
        <div ref={messageScrollRef} className="flex-1 min-h-0 px-4 md:px-6 py-4 pb-5 min-[1340px]:pr-[254px] overflow-y-auto overflow-x-hidden overscroll-contain touch-pan-y [-webkit-overflow-scrolling:touch] space-y-6">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex gap-3 w-full max-w-[820px] mx-auto ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {msg.role === 'assistant' && (
                <div className="w-7 h-7 rounded bg-primary/10 border border-primary/20 flex items-center justify-center text-primary shrink-0 mt-0.5">
                  <MiniAiOrb />
                </div>
              )}

              <div className={`${msg.role === 'user' ? 'max-w-[88%] md:max-w-[75%]' : 'max-w-full'} space-y-2 min-w-0`}>
                <div
                  className={`
                    text-[13px] leading-relaxed tabular-nums
                    ${msg.role === 'user'
                      ? 'p-3.5 !rounded-[3px] bg-primary text-primary-foreground font-medium rounded-tr-none'
                      : 'text-foreground pt-1'}
                  `}
                >
                  {msg.role === 'user' ? (
                    <div className="whitespace-pre-wrap break-words">{msg.content}</div>
                  ) : (
                    <>
                      {msg.structured?.trace && (
                        <div className="mb-1.5 flex items-center gap-1.5 text-[10px] text-muted-foreground">
                          <Search className="h-3 w-3 shrink-0" aria-hidden />
                          <span className="truncate">{msg.structured.trace}</span>
                          {msg.structured.traceDetail && (
                            <TooltipProvider delayDuration={120}>
                              <Tooltip>
                                <TooltipTrigger asChild>
                                  <button
                                    type="button"
                                    aria-label="数据来源说明"
                                    className="shrink-0 text-muted-foreground/70 transition-colors hover:text-foreground"
                                  >
                                    <Info className="h-3 w-3" />
                                  </button>
                                </TooltipTrigger>
                                <TooltipContent side="bottom" className="max-w-xs text-[11px] leading-relaxed">
                                  {msg.structured.traceDetail}
                                </TooltipContent>
                              </Tooltip>
                            </TooltipProvider>
                          )}
                        </div>
                      )}
                      {renderMarkdown(msg.content)}
                    </>
                  )}
                </div>

                {/* 结构化结果仅后台归档，不在对话内展开；仅 AI 回答可归档 */}
                {msg.role === 'assistant' && msg.structured && (
                  <div>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-7 px-2.5 gap-1.5 text-[11px] font-medium !rounded-[3px] border-border text-foreground/80 hover:border-primary/60 hover:text-primary"
                      onClick={() => handleSaveAsReport(msg)}
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" />
                      归档为研报
                    </Button>
                  </div>
                )}
              </div>
            </div>
          ))}

          {isThinking && (
            <div className="flex gap-3 items-start text-xs text-muted-foreground w-full max-w-[820px] mx-auto">
              <div className="w-7 h-7 rounded bg-primary/10 flex items-center justify-center text-primary shrink-0 mt-0.5">
                <MiniAiOrb />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 text-[13px] font-medium text-foreground">
                  <RefreshCw className="w-3.5 h-3.5 animate-spin text-primary" />
                  <span>正在分析</span>
                </div>
                <div className="mt-1.5 text-[11px] leading-[1.9] text-muted-foreground">
                  检索公开数据 · 校验逻辑 · 生成判断
                </div>
              </div>
            </div>
          )}

          <div ref={scrollBottomRef} />
        </div>
        )}

        {/* 底部输入框（首屏欢迎态不渲染） */}
        {!(activeSessionId === null && messages.length === 0) && (
        <div className="shrink-0 h-[92px] px-4 md:px-6 min-[1340px]:pr-[254px] py-3 border-t border-border bg-card space-y-1.5 flex flex-col justify-center">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="flex items-center gap-2 w-full max-w-[820px] mx-auto"
          >
            <Input
              type="text"
              placeholder="输入你的问题，例如：分析贵州茅台的估值 / 对比宁德时代与比亚迪 / 结合我的持仓看下集中度"
              value={inputPrompt}
              onChange={(e) => setInputPrompt(e.target.value)}
              className="text-[13px] h-11 flex-1"
              disabled={isThinking}
            />
            <Button
              type="submit"
              size="sm"
              className="h-11 px-5 text-[13px] font-medium shrink-0"
              disabled={isThinking || !inputPrompt.trim()}
            >
              <Send className="w-4 h-4 mr-1.5" />
              发送分析
            </Button>
          </form>

          <div className="flex items-center justify-end text-[11px] text-muted-foreground px-1 w-full max-w-[820px] mx-auto">
            <span className="shrink-0 text-muted-foreground/80">
              仅供参考 · 不构成投资建议
            </span>
          </div>
        </div>
        )}
      </div>
    </div>
  );
};
