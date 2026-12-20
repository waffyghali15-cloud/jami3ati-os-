import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const MODEL_ROUTES: Record<string, string[]> = {
  chat: ["llama-3.3-70b-versatile", "llama-3.1-8b-instant", "qwen/qwen3.8-27b"],
  proofread: ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"],
  quiz: ["llama-3.3-70b-versatile", "llama-3.1-8b-instant"],
  fast: ["llama-3.1-8b-instant", "llama-3.3-70b-versatile"],
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "غير مصرّح: يرجى تسجيل الدخول" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL") ?? "",
      Deno.env.get("SUPABASE_ANON_KEY") ?? "",
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      return new Response(JSON.stringify({ error: "جلسة غير صالحة" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const groqKey = Deno.env.get("GROQ_API_KEY");
    if (!groqKey) {
      return new Response(JSON.stringify({ error: "GROQ_API_KEY غير مضبوط على السيرفر" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json();
    const {
      task = "chat",
      messages = [],
      temperature = 0.3,
      max_tokens = 2048,
    } = body;

    if (!Array.isArray(messages) || messages.length === 0) {
      return new Response(JSON.stringify({ error: "الرسائل فارغة" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const candidates = MODEL_ROUTES[task] || MODEL_ROUTES.chat;
    let lastError = "فشل الاتصال بخادم الذكاء الاصطناعي";

    for (const model of candidates) {
      const safeMaxTokens = model.includes("qwen3.8")
        ? Math.min(max_tokens, 850)
        : Math.min(max_tokens, 4096);

      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${groqKey}`,
        },
        body: JSON.stringify({
          model,
          messages,
          temperature,
          max_tokens: safeMaxTokens,
        }),
      });

      const data = await res.json();

      if (res.ok) {
        const rawText = data?.choices?.[0]?.message?.content ?? "";
        const cleanText = rawText.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
        return new Response(
          JSON.stringify({ content: cleanText, model_used: model }),
          {
            status: 200,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          }
        );
      }

      lastError = data?.error?.message || `HTTP ${res.status}`;
      if (res.status !== 429 && res.status < 500) {
        break;
      }
    }

    return new Response(JSON.stringify({ error: lastError }), {
      status: 502,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: String((err as Error)?.message || err) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
