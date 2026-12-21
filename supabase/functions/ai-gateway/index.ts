import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const MODEL_ROUTES: Record<string, string[]> = {
  chat: ["qwen/qwen3.8-27b", "openai/gpt-oss-120b", "openai/gpt-oss-20b"],
  proofread: ["openai/gpt-oss-120b", "qwen/qwen3.8-27b", "openai/gpt-oss-20b"],
  quiz: ["qwen/qwen3.8-27b", "openai/gpt-oss-120b", "openai/gpt-oss-20b"],
  fast: ["openai/gpt-oss-20b", "qwen/qwen3.8-27b", "openai/gpt-oss-120b"],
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

    const body = await req.json().catch(() => ({}));
    const {
      task = "chat",
      messages = [],
      temperature = 0.3,
      max_tokens = 2048,
    } = body;

    if (task === "tts") {
      const geminiKey = Deno.env.get("GEMINI_API_KEY");
      if (!geminiKey) {
        return new Response(JSON.stringify({ error: "GEMINI_API_KEY غير مضبوط على السيرفر" }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const validVoice = (v: unknown, fb: string) =>
        typeof v === "string" && /^[A-Za-z0-9_-]{2,48}$/.test(v.trim()) ? v.trim() : fb;
      const allowedModels = ["gemini-3.8-flash-lite-tts", "gemini-3.8-flash-tts"];
      const reqModel = allowedModels.includes(body.model) ? body.model : allowedModels[0];
      const candidates = [reqModel, reqModel === allowedModels[0] ? allowedModels[1] : allowedModels[0]];
      const stylePrompt = typeof body.style === "string" ? body.style.slice(0, 320).trim() : "";

      let payload: Record<string, unknown>;
      if (Array.isArray(body.turns) && body.turns.length >= 2) {
        const cleanTurns = body.turns
          .slice(0, 40)
          .filter((t: Record<string, unknown>) => t && typeof t.text === "string" && t.text.trim())
          .map((t: Record<string, unknown>) => {
            const sp = t.speaker === "Professor" ? "Professor" : "Host";
            const meta: Record<string, string> = { speaker: sp };
            if (stylePrompt) meta.style = stylePrompt;
            return { text: String(t.text).slice(0, 1200), speechMetadata: meta };
          });
        if (cleanTurns.length < 2) {
          return new Response(JSON.stringify({ error: "الحوار غير صالح" }), {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        payload = {
          contents: [{ parts: cleanTurns }],
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              multiSpeakerVoiceConfig: {
                speakerVoiceConfigs: [
                  { speaker: "Host", voiceConfig: { prebuiltVoiceConfig: { voiceName: validVoice(body.voice, "Zephyr") } } },
                  { speaker: "Professor", voiceConfig: { prebuiltVoiceConfig: { voiceName: validVoice(body.voice2, "Charon") } } },
                ],
              },
            },
          },
        };
      } else {
        const txt = typeof body.text === "string" ? body.text.trim() : "";
        if (!txt) {
          return new Response(JSON.stringify({ error: "النص فارغ" }), {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        const part: Record<string, unknown> = { text: txt.slice(0, 6000) };
        if (stylePrompt) part.speechMetadata = { style: stylePrompt };
        payload = {
          contents: [{ parts: [part] }],
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: validVoice(body.voice, "Charon") },
              },
            },
          },
        };
      }

      let lastTtsErr = "فشل توليد الصوت من Gemini";
      for (const model of candidates) {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          {
            method: "POST",
            signal: AbortSignal.timeout(50000),
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": geminiKey,
            },
            body: JSON.stringify(payload),
          }
        );
        const data = await res.json().catch(() => ({}));
        if (res.ok) {
          const parts = data?.candidates?.[0]?.content?.parts ?? [];
          const audioPart = parts.find((p: Record<string, unknown>) =>
            p && (p.inlineData as Record<string, unknown> | undefined)?.data
          );
          if (audioPart) {
            return new Response(
              JSON.stringify({
                audioBase64: audioPart.inlineData.data,
                mimeType: audioPart.inlineData.mimeType || "audio/wav",
                model_used: model,
              }),
              {
                status: 200,
                headers: { ...corsHeaders, "Content-Type": "application/json" },
              }
            );
          }
          lastTtsErr = "لم تُرجع Gemini بيانات صوتية";
          break;
        }
        lastTtsErr = data?.error?.message || `HTTP ${res.status}`;
        const isModelErr = res.status === 404 || (res.status === 400 && /model|not found|retired|deprecat/i.test(lastTtsErr));
        if (!isModelErr && res.status !== 429 && res.status < 500) break;
      }

      return new Response(JSON.stringify({ error: lastTtsErr }), {
        status: 502,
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

    if (!Array.isArray(messages) || messages.length === 0) {
      return new Response(JSON.stringify({ error: "الرسائل فارغة" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const candidates = MODEL_ROUTES[task] || MODEL_ROUTES.chat;
    let lastError = "فشل الاتصال بخادم الذكاء الاصطناعي";

    for (const model of candidates) {
      const safeMaxTokens = Math.min(Math.max(Number(max_tokens) || 1500, 64), 4096);
      const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        signal: AbortSignal.timeout(30000),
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

      const data = await res.json().catch(() => ({}));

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
      const isModelErr = res.status === 404 || (res.status === 400 && /model|not found|decommission|retired/i.test(lastError));
      if (res.status !== 429 && res.status < 500 && !isModelErr) {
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
