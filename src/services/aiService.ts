import { supabase } from '@/db/supabase';

export type AIContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } };

export interface AIMessage {
  role: 'system' | 'user' | 'assistant';
  content: string | AIContentPart[];
}

export interface AIChatResult {
  ok: boolean;
  content: string;
  error?: string;
  usage?: any;
  model?: string;
}

export const AIService = {
  // 真实文本对话（经服务端 ai-chat 代理，智谱 API Key 不下发前端）
  // 默认用免费且更强的 glm-4.7-flash（原 4.5-flash 能力弱、会暴露底层身份）；
  // 关闭 thinking 让正文直接返回，避免空 content，空返回时自动加倍预算重试。
  async chat(
    messages: AIMessage[],
    opts?: { model?: string; temperature?: number; maxTokens?: number }
  ): Promise<AIChatResult> {
    const baseBudget = Math.max(Number(opts?.maxTokens) || 0, 3000);
    const primaryModel = opts?.model || 'glm-4.7-flash';
    // 免费强模型高峰期限流(429/1305)时自动降级到稳定的 4.5-flash，保证不失联。
    const fallbackModel = primaryModel === 'glm-4.7-flash' ? 'glm-4-flash-250414' : '';
    // 每档预算先试主模型，失败再试降级模型；预算不足时加倍预算重试。
    const attempts: Array<{ model: string; budget: number }> = [];
    for (const budget of [baseBudget, Math.max(baseBudget * 2, 5000)]) {
      attempts.push({ model: primaryModel, budget });
      if (fallbackModel) attempts.push({ model: fallbackModel, budget });
    }
    let lastError = '';

    for (let i = 0; i < attempts.length; i += 1) {
      const { model, budget } = attempts[i];
      try {
        const { data, error } = await supabase.functions.invoke('ai-chat', {
          body: {
            model,
            messages,
            temperature: opts?.temperature ?? 0.6,
            top_p: 0.9,
            // 智谱 GLM-4.7 默认开启思考，关闭后正文直接返回，避免空 content 与额外耗时
            thinking: { type: 'disabled' },
            max_tokens: budget,
          },
        });
        if (error) {
          // Edge Function 非 2xx 时 error.context 里带真实响应体，尽量取出上游原因
          let detail = '';
          try {
            const ctx: any = (error as any).context;
            if (ctx && typeof ctx.json === 'function') {
              const body = await ctx.json();
              detail = body?.error?.message || body?.error?.code || JSON.stringify(body?.error || body);
            } else if (ctx && typeof ctx.text === 'function') {
              detail = (await ctx.text()).slice(0, 300);
            }
          } catch {
            detail = '';
          }
          lastError = detail || error.message || 'LLM 调用失败';
        } else if (data?.error) {
          lastError = data.error?.message || data.error?.code || JSON.stringify(data.error);
        } else {
          const content = data?.choices?.[0]?.message?.content;
          if (content && typeof content === 'string' && content.trim()) {
            return { ok: true, content, usage: data.usage, model: data.model };
          }
          lastError = '模型未返回文本内容';
        }
      } catch (e: any) {
        lastError = e?.message || 'LLM 调用异常';
      }
      // 非最后一次尝试则继续（加倍预算重试），否则跳出
    }

    return { ok: false, content: '', error: lastError || 'LLM 调用失败' };
  },

  // 多模态：图片识别（与 chat 同一端点，content 传 text+image_url 数组）
  // 使用智谱免费视觉模型 glm-4.6v-flash
  async recognizeImage(
    imageDataUrl: string,
    prompt: string,
    opts?: { maxTokens?: number }
  ): Promise<AIChatResult> {
    return this.chat(
      [
        {
          role: 'system',
          content: '你是投资截图识别助手。只输出严格的 JSON，不要输出解释文字或 markdown 代码块。'
        },
        {
          role: 'user',
          content: [
            { type: 'text', text: prompt },
            { type: 'image_url', image_url: { url: imageDataUrl } }
          ]
        }
      ],
      { model: 'glm-4.6v-flash', temperature: 0.1, maxTokens: opts?.maxTokens ?? 1600 }
    );
  }
};
