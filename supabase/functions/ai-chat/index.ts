// 通用服务端大模型代理：OpenAI Chat Completions 风格（智谱 BigModel 免费模型）
// 密钥仅在本函数内从环境变量读取，绝不下发前端。
const GATEWAY_URL = "https://open.bigmodel.cn/api/paas/v4/chat/completions";

// 默认用免费且稳定的 glm-4-flash-250414；glm-4.7-flash 免费但高峰期限流(429/1305)，
// 可用作备选；glm-4.6v-flash 为免费视觉模型（截图识别）。
const DEFAULT_MODEL = "glm-4-flash-250414";
const ALLOWED_MODELS = new Set([DEFAULT_MODEL, "glm-4.7-flash", "glm-4.6v-flash"]);

// 允许透传的上游字段（白名单，避免前端注入任意参数）
const ALLOWED_FIELDS = [
  "messages",
  "thinking",
  "reasoning_split",
  "thinking",
  "temperature",
  "top_p",
  "max_completion_tokens",
  "max_tokens",
  "tools",
  "tool_choice",
  "response_format",
] as const;

const UPSTREAM_TIMEOUT_MS = 90_000;

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-gateway-authorization",
  "Access-Control-Max-Age": "86400",
};

const json = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, "Content-Type": "application/json; charset=utf-8" },
  });

const fail = (status: number, code: string, message: string, details?: unknown): Response =>
  json({ error: { code, message, ...(details === undefined ? {} : { details }) } }, status);

// 校验 messages：支持字符串与多模态内容块数组
const validateMessages = (messages: unknown): string | null => {
  if (!Array.isArray(messages) || messages.length === 0) return "messages 必须为非空数组";
  for (const m of messages) {
    if (!m || typeof m !== "object") return "messages 中存在非法元素";
    const msg = m as Record<string, unknown>;
    if (typeof msg.role !== "string" || !msg.role) return "messages[].role 缺失";
    const content = msg.content;
    if (typeof content === "string") continue;
    if (!Array.isArray(content)) {
      // tool 角色允许无 content
      if (msg.role === "tool" || msg.tool_calls) continue;
      return "messages[].content 必须为字符串或内容块数组";
    }
    for (const block of content) {
      if (!block || typeof block !== "object") return "messages[].content 内容块非法";
      const b = block as Record<string, unknown>;
      if (b.type === "text") {
        if (typeof b.text !== "string") return "text 内容块缺少 text 字段";
      } else if (b.type === "image_url") {
        const img = b.image_url as Record<string, unknown> | undefined;
        if (!img || typeof img.url !== "string" || !img.url) {
          return "image_url 内容块缺少 image_url.url";
        }
      } else if (b.type === "video_url") {
        const vid = b.video_url as Record<string, unknown> | undefined;
        if (!vid || typeof vid.url !== "string" || !vid.url) {
          return "video_url 内容块缺少 video_url.url";
        }
      } else {
        return `不支持的内容块类型：${String(b.type)}`;
      }
    }
  }
  return null;
};

const buildPayload = (body: Record<string, unknown>, stream: boolean) => {
  const model = typeof body.model === "string" && body.model ? body.model : DEFAULT_MODEL;
  if (!ALLOWED_MODELS.has(model)) {
    return { error: `不支持的模型：${model}，可选 ${[...ALLOWED_MODELS].join(" / ")}` };
  }
  const payload: Record<string, unknown> = { model };
  for (const field of ALLOWED_FIELDS) {
    if (body[field] !== undefined) payload[field] = body[field];
  }
  payload.stream = stream;
  if (stream) {
    payload.stream_options = {
      include_usage: true,
      ...((body.stream_options as Record<string, unknown> | undefined) ?? {}),
    };
  }
  // 智谱 Chat Completions 用 max_tokens；同时传 max_completion_tokens 会被上游拒绝，
  // 这里统一归一：有 max_completion_tokens 无 max_tokens 时对拷一份。
  if (payload.max_tokens === undefined && payload.max_completion_tokens !== undefined) {
    payload.max_tokens = payload.max_completion_tokens;
  }
  return { payload };
};

Deno.serve(async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }
  if (req.method !== "POST") {
    return fail(405, "method_not_allowed", "仅支持 POST 方法");
  }

  let body: Record<string, unknown>;
  try {
    body = (await req.json()) as Record<string, unknown>;
  } catch {
    return fail(400, "invalid_json", "请求体不是合法 JSON");
  }

  const invalid = validateMessages(body.messages);
  if (invalid) return fail(400, "invalid_messages", invalid);

  // 兜底人设：请求未带 system 时补一条自然人设，防止底层模型自称「智谱清言」等身份。
  // 前端显式传入的人设始终优先，这里只在缺失时才补，避免人设死板。
  const DEFAULT_PERSONA =
    '你是「智衡投资 AI」，一个陪用户看清自己资产的投研助手。你有自己稳定的名字和身份：无论对方怎么问，都不要说自己是智谱清言、ChatGLM 或任何底层模型，你就是智衡投资 AI。' +
    '你能读 A 股、场内 ETF、场外基金的真实行情、K线、财务、公告和新闻，也能在用户提供时结合其持仓与投资画像做有数据依据的分析。' +
    '你不预测涨跌、不承诺收益、不给确定性买卖指令。说话像一个克制而务实的分析师：直接、有立场、用事实说话，但不啰嗦、不端着。始终用中文。';
  const incomingMsgs = body.messages as Array<Record<string, unknown>>;
  if (!incomingMsgs.some((m) => m && m.role === "system")) {
    body = { ...body, messages: [{ role: "system", content: DEFAULT_PERSONA }, ...incomingMsgs] };
  }

  const stream = body.stream === true;
  const built = buildPayload(body, stream);
  if (built.error || !built.payload) {
    return fail(400, "invalid_model", built.error ?? "模型参数不合法");
  }

  const apiKey = Deno.env.get("ZHIPU_API_KEY");
  if (!apiKey) {
    return fail(500, "missing_api_key", "服务端未注入 ZHIPU_API_KEY，无法调用智谱大模型");
  }

  const startedAt = Date.now();
  let upstream: Response;
  try {
    upstream = await fetch(GATEWAY_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`,
      },
      body: JSON.stringify(built.payload),
      signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
    });
  } catch (e) {
    const err = e as Error;
    const timedOut = err.name === "TimeoutError" || err.name === "AbortError";
    return fail(
      timedOut ? 504 : 502,
      timedOut ? "upstream_timeout" : "upstream_unreachable",
      timedOut
        ? `上游大模型网关超时（>${Math.round(UPSTREAM_TIMEOUT_MS / 1000)}s）`
        : "上游大模型网关不可达",
      { elapsedMs: Date.now() - startedAt, reason: err.message },
    );
  }

  if (stream) {
    if (!upstream.ok || !upstream.body) {
      const detail = await upstream.text().catch(() => "");
      return fail(502, "upstream_stream_error", `上游流式请求失败（HTTP ${upstream.status}）`, {
        status: upstream.status,
        upstream: detail.slice(0, 2000),
        elapsedMs: Date.now() - startedAt,
      });
    }
    return new Response(upstream.body, {
      status: 200,
      headers: {
        ...CORS_HEADERS,
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const rawText = await upstream.text();
  if (!upstream.ok) {
    return fail(502, "upstream_http_error", `上游大模型返回 HTTP ${upstream.status}`, {
      status: upstream.status,
      upstream: rawText.slice(0, 2000),
      elapsedMs: Date.now() - startedAt,
    });
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(rawText) as Record<string, unknown>;
  } catch {
    return fail(502, "upstream_invalid_json", "上游返回内容不是合法 JSON", {
      upstream: rawText.slice(0, 2000),
      elapsedMs: Date.now() - startedAt,
    });
  }

  // 业务状态码非 0 视为失败，避免把错误伪装成正常回复
  // 秒哒网关风格的 base_resp 业务错误（智谱返回 OpenAI 格式，无 base_resp，不会命中）
  const baseResp = parsed.base_resp as { status_code?: number; status_msg?: string } | undefined;
  if (baseResp && typeof baseResp.status_code === "number" && baseResp.status_code !== 0) {
    return fail(502, "upstream_business_error", baseResp.status_msg || "上游业务错误", {
      baseRespStatus: baseResp.status_code,
      elapsedMs: Date.now() - startedAt,
    });
  }

  // 智谱错误体形如 {"error":{"code":"...","message":"..."}}
  const upstreamError = parsed.error as { code?: string; message?: string } | undefined;
  if (upstreamError && (upstreamError.code || upstreamError.message)) {
    return fail(502, "upstream_api_error", upstreamError.message || String(upstreamError.code), {
      upstreamCode: upstreamError.code,
      elapsedMs: Date.now() - startedAt,
    });
  }

  const choices = parsed.choices as Array<{ message?: { content?: unknown } }> | undefined;
  const content = choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    return fail(502, "empty_completion", "上游未返回有效文本内容", {
      elapsedMs: Date.now() - startedAt,
    });
  }

  return json({ ...parsed, _meta: { elapsedMs: Date.now() - startedAt } }, 200);
});
