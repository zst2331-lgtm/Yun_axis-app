// BMS AI 함수 (Supabase Edge Function 이름: bms-ai)
// 트레이너로 로그인한 사람만 Claude AI를 쓸 수 있게 중간에서 전달합니다.
// Anthropic API 키는 Supabase 비밀값 ANTHROPIC_API_KEY 에만 넣고, 코드·채팅에는 절대 적지 않습니다.
import Anthropic from "npm:@anthropic-ai/sdk";
import { createClient } from "npm:@supabase/supabase-js@2";

const MODEL = "claude-opus-5-6";
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const out = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

type Msg = { role: "user" | "assistant"; content: any };

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return out({ error: "method" }, 405);

  // 1) 트레이너인지 확인
  const auth = req.headers.get("Authorization") ?? "";
  const key = Deno.env.get("SUPABASE_ANON_KEY") ?? req.headers.get("apikey") ?? "";
  const sb = createClient(Deno.env.get("SUPABASE_URL")!, key, { global: { headers: { Authorization: auth } } });
  const { data: isTrainer, error: rpcErr } = await sb.rpc("is_trainer");
  if (rpcErr || !isTrainer) return out({ error: "not_trainer" }, 403);

  if (!Deno.env.get("ANTHROPIC_API_KEY")) return out({ error: "no_key" }, 500);

  // 2) 요청 정리 (같은 역할이 연달아 오면 합치기, 너무 긴 요청 막기)
  let body: any;
  try { body = await req.json(); } catch { return out({ error: "bad_request" }, 400); }
  const raw: Msg[] = typeof body?.input === "string"
    ? [{ role: "user", content: body.input }]
    : Array.isArray(body?.input) ? body.input : [];
  if (JSON.stringify(raw).length > 400000) return out({ error: "too_long" }, 413);
  const messages: Msg[] = [];
  for (const m of raw) {
    const role = m?.role === "assistant" ? "assistant" : "user";
    const blocks = typeof m?.content === "string" ? [{ type: "text", text: m.content }] : Array.isArray(m?.content) ? m.content : [];
    const last = messages[messages.length - 1];
    if (last && last.role === role) last.content.push(...blocks);
    else messages.push({ role, content: [...blocks] });
  }
  if (!messages.length || messages[0].role !== "user") return out({ error: "bad_request" }, 400);
  if (messages[messages.length - 1].role !== "user") messages.push({ role: "user", content: [{ type: "text", text: "계속" }] });

  // 3) Claude 호출
  const client = new Anthropic();
  try {
    const r: any = await client.beta.messages.create({
      model: MODEL,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      thinking: { type: "adaptive" },
      output_config: { effort: body?.effort === "medium" ? "medium" : "low" },
      system: body?.json
        ? "출력은 JSON 값 하나만. 코드블록·설명 문장 없이 JSON만 적는다."
        : "요청한 결과 글만 적는다.",
      messages,
    } as any);
    if (r.stop_reason === "refusal") return out({ error: "refusal" }, 200);
    const text = (r.content || []).filter((b: any) => b.type === "text").map((b: any) => b.text).join("");
    return out({ text, stop: r.stop_reason });
  } catch (e: any) {
    const status = e?.status ?? 500;
    return out({ error: status === 429 ? "rate_limited" : status === 401 ? "bad_key" : "api", detail: String(e?.message ?? e).slice(0, 300) }, status === 429 ? 429 : 502);
  }
});
