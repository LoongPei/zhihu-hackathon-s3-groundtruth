import { getAccessSecret, ZhihuApiError } from "@/lib/zhihu/client";

export interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

export interface LlmResult {
  content: string;
  model: string;
  provider: "zhihu_zhida" | "custom";
}

function getProviderConfig() {
  const explicitProvider = (process.env.LLM_PROVIDER || "").trim().toLowerCase();
  const customKey = (process.env.LLM_API_KEY || "").trim();
  const customBase = (process.env.LLM_API_BASE_URL || "").trim();
  const customModel = (process.env.LLM_MODEL || "").trim();

  if (explicitProvider === "custom" && customKey && customBase && customModel) {
    return {
      provider: "custom" as const,
      url: customBase.endsWith("/chat/completions")
        ? customBase
        : `${customBase.replace(/\/+$/, "")}/chat/completions`,
      apiKey: customKey,
      model: customModel,
    };
  }

  // Default zero-cost provider: Zhihu Zhida OpenAI-compatible API
  const zhihuSecret = getAccessSecret();
  if (!zhihuSecret) {
    throw new ZhihuApiError(
      "未配置 ZHIHU_ACCESS_SECRET（默认免费调用知乎直答推理）或自定义 LLM_API_KEY",
      500,
      20001
    );
  }

  return {
    provider: "zhihu_zhida" as const,
    url: "https://developer.zhihu.com/v1/chat/completions",
    apiKey: zhihuSecret,
    model: (process.env.ZHIHU_LLM_MODEL || "zhida-fast-1p5").trim(),
  };
}

export async function callLlm(
  messages: ChatMessage[],
  timeoutMs = 35000
): Promise<LlmResult> {
  const cfg = getProviderConfig();
  const headers: Record<string, string> = {
    Authorization: `Bearer ${cfg.apiKey}`,
    "Content-Type": "application/json",
  };

  if (cfg.provider === "zhihu_zhida") {
    headers["X-Request-Timestamp"] = String(Math.floor(Date.now() / 1000));
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    // Per Zhihu Zhida spec, only send model, messages, stream for strict compatibility
    const body =
      cfg.provider === "zhihu_zhida"
        ? { model: cfg.model, messages, stream: false }
        : { model: cfg.model, messages, stream: false, temperature: 0.2 };

    const resp = await fetch(cfg.url, {
      method: "POST",
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
      cache: "no-store",
    });

    const text = await resp.text();
    let json: {
      model?: string;
      choices?: Array<{ message?: { content?: string } }>;
      error?: { message?: string; code?: string };
      Code?: number;
      Message?: string;
    } | null = null;

    try {
      json = JSON.parse(text);
    } catch {
      throw new ZhihuApiError(
        `推理接口返回非 JSON 响应 (HTTP ${resp.status})`,
        resp.status
      );
    }

    const isRateLimit =
      resp.status === 429 ||
      json?.Code === 30001 ||
      json?.error?.code === "rate_limit_exceeded";

    if (resp.status !== 200 || json?.error || (json?.Code && json.Code !== 0)) {
      throw new ZhihuApiError(
        isRateLimit
          ? "直答推理接口触发频率限制或当日 100 次免费额度已用完"
          : json?.error?.message ||
            json?.Message ||
            `推理接口调用失败 (HTTP ${resp.status})`,
        resp.status,
        json?.Code,
        isRateLimit
      );
    }

    const content = json?.choices?.[0]?.message?.content?.trim() || "";
    if (!content) {
      throw new Error("模型返回空内容");
    }

    return {
      content,
      model: json?.model || cfg.model,
      provider: cfg.provider,
    };
  } finally {
    clearTimeout(timer);
  }
}

export function extractJsonObject<T>(rawText: string): T {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();

  try {
    return JSON.parse(cleaned) as T;
  } catch {
    // Locate first balanced top-level JSON object
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      const slice = cleaned.slice(start, end + 1);
      return JSON.parse(slice) as T;
    }
    throw new Error("无法从模型输出中解析合法 JSON");
  }
}
