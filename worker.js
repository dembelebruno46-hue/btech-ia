/* B-TECH IA — Worker Cloudflare : sert l'application (public/) et relaie /api/generate vers le modèle IA.
   La clé API n'existe QUE ici (secret Cloudflare), jamais dans le navigateur. */

const MAX_PROMPT = 14000;      // caractères
const MARKER = "conseiller pédagogique"; // les prompts légitimes de l'application contiennent ce mot
const SYSTEM =
  "Tu es l'assistant de B-TECH IA, une application pour enseignants maliens. " +
  "Tu produis UNIQUEMENT des contenus pédagogiques (fiches de préparation, situations d'apprentissage, sujets d'examen, fiches d'intégration, listes de titres de leçons) " +
  "pour l'enseignement fondamental du Mali, en suivant strictement le format demandé par l'utilisateur. " +
  "Si la demande n'a rien à voir avec la pédagogie, réponds exactement : {\"error\":\"hors-sujet\"}.";

const json = (obj, status = 200, extra = {}) =>
  new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra } });

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname !== "/api/generate") return env.ASSETS.fetch(request);

    if (request.method !== "POST") return json({ error: "Méthode non autorisée." }, 405, { allow: "POST" });

    // Même origine uniquement (bloque l'usage depuis d'autres sites)
    const origin = request.headers.get("origin");
    if (origin && origin !== url.origin) return json({ error: "Origine refusée." }, 403);

    // Limitation de débit par adresse IP (binding facultatif "RATE_LIMITER")
    if (env.RATE_LIMITER) {
      const ip = request.headers.get("cf-connecting-ip") || "inconnu";
      const { success } = await env.RATE_LIMITER.limit({ key: ip });
      if (!success) return json({ error: "Trop de demandes. Réessaie dans une minute." }, 429, { "retry-after": "60" });
    }

    let body;
    try { body = await request.json(); } catch { return json({ error: "Requête invalide." }, 400); }
    const prompt = body && typeof body.prompt === "string" ? body.prompt.trim() : "";
    if (!prompt) return json({ error: "Requête vide." }, 400);
    if (prompt.length > MAX_PROMPT) return json({ error: "Requête trop longue." }, 413);
    if (!prompt.includes(MARKER)) return json({ error: "Requête non reconnue." }, 400);

    const maxTokens = Math.min(parseInt(env.MAX_OUTPUT_TOKENS || "6000", 10) || 6000, 8000);
    const provider = (env.AI_PROVIDER || (env.ANTHROPIC_API_KEY ? "anthropic" : env.AI ? "workersai" : "")).toLowerCase();

    try {
      if (provider === "anthropic") {
        if (!env.ANTHROPIC_API_KEY) return json({ error: "Service non configuré (clé manquante)." }, 503);
        return await anthropicStream(prompt, env, maxTokens, request.signal);
      }
      if (provider === "workersai") {
        if (!env.AI) return json({ error: "Service non configuré (Workers AI absent)." }, 503);
        return await workersAiStream(prompt, env, maxTokens);
      }
      return json({ error: "Service non configuré." }, 503);
    } catch (e) {
      return json({ error: "Le service de génération est indisponible. Réessaie plus tard." }, 502);
    }
  },
};

const enc = new TextEncoder();
const textHeaders = { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" };

/* Lit un flux SSE ligne par ligne et appelle onData(objetJSON) pour chaque ligne « data: ». */
async function readSSE(stream, onData) {
  const rd = stream.getReader(), dec = new TextDecoder();
  let buf = "";
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).replace(/\r$/, ""); buf = buf.slice(i + 1);
      if (!line.startsWith("data:")) continue;
      const d = line.slice(5).trim();
      if (!d || d === "[DONE]") continue;
      let o; try { o = JSON.parse(d); } catch { continue; }
      await onData(o);
    }
  }
}

async function anthropicStream(prompt, env, maxTokens, signal) {
  const upstream = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({
      model: env.ANTHROPIC_MODEL || "claude-sonnet-5-5",
      max_tokens: maxTokens, stream: true, system: SYSTEM,
      messages: [{ role: "user", content: prompt }],
    }),
    signal,
  });
  if (!upstream.ok || !upstream.body) {
    const st = upstream.status;
    return json({ error: st === 429 || st === 529 ? "Le service est très sollicité. Réessaie dans un instant." : st === 401 || st === 403 || st === 402 ? "Service indisponible (configuration ou crédits)." : "Erreur du service de génération." }, st === 429 || st === 529 ? 429 : 502);
  }
  const { readable, writable } = new TransformStream();
  const w = writable.getWriter();
  (async () => {
    try {
      let stop = null;
      await readSSE(upstream.body, async (o) => {
        if (o.type === "content_block_delta" && o.delta && o.delta.type === "text_delta") await w.write(enc.encode(o.delta.text));
        else if (o.type === "message_delta" && o.delta && o.delta.stop_reason) stop = o.delta.stop_reason;
        else if (o.type === "error") await w.write(enc.encode("\u0000ERR:Le service de génération a signalé une erreur."));
      });
      if (stop === "max_tokens") await w.write(enc.encode("\u0000TRUNC"));
    } catch { try { await w.write(enc.encode("\u0000ERR:Connexion interrompue.")); } catch {} }
    finally { try { await w.close(); } catch {} }
  })();
  return new Response(readable, { headers: textHeaders });
}

async function workersAiStream(prompt, env, maxTokens) {
  const model = env.WORKERS_AI_MODEL || "@cf/meta/llama-3.3-70b-instruct-fp8-fast";
  const out = await env.AI.run(model, {
    messages: [{ role: "system", content: SYSTEM }, { role: "user", content: prompt }],
    stream: true, max_tokens: Math.min(maxTokens, 4096),
  });
  const { readable, writable } = new TransformStream();
  const w = writable.getWriter();
  (async () => {
    try {
      await readSSE(out, async (o) => { if (typeof o.response === "string" && o.response) await w.write(enc.encode(o.response)); });
    } catch { try { await w.write(enc.encode("\u0000ERR:Connexion interrompue.")); } catch {} }
    finally { try { await w.close(); } catch {} }
  })();
  return new Response(readable, { headers: textHeaders });
}
