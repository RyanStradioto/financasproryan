/**
 * capture — recebe o texto de uma notificação de banco enviado pelo celular.
 * Corpo em texto puro: 1ª linha = app, 2ª = título, resto = mensagem.
 * Autenticação: chave pessoal no cabeçalho x-capture-token.
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { parseNotification } from "../_shared/capture.ts";

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const sha256 = async (s: string) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, "0")).join("");
const DAILY_LIMIT = 300;
const REPEAT_MS = 3 * 60_000;

Deno.serve(async (req) => {
  try {
    if (req.method !== "POST") return json({ error: "method" }, 405);
    const token = (req.headers.get("x-capture-token") ?? "").trim();
    if (!/^[A-Za-z0-9_-]{40,64}$/.test(token)) return json({ error: "unauthorized" }, 401);
    const { data: owner, error } = await db.from("capture_tokens").select("user_id").eq("token_hash", await sha256(token)).maybeSingle();
    if (error) throw error;
    if (!owner) return json({ error: "unauthorized" }, 401);
    const user_id = owner.user_id as string;

    const raw = (await req.text()).slice(0, 4000);
    const [app = "", title = "", ...rest] = raw.split(/\r?\n/);
    const now = new Date();
    await db.from("capture_tokens").update({ last_used_at: now.toISOString() }).eq("user_id", user_id);

    const result = parseNotification(app, title, rest.join("\n"));
    // O que não é compra não é guardado, nem o texto.
    if (result.action === "ignore") return json({ ok: true, ignored: result.reason });
    const d = result.data;

    const since = new Date(now.getTime() - 86_400_000).toISOString();
    const { count } = await db.from("detected_transactions").select("id", { count: "exact", head: true }).eq("user_id", user_id).gte("created_at", since);
    if ((count ?? 0) >= DAILY_LIMIT) return json({ error: "limit" }, 429);

    // O Android às vezes publica a mesma notificação de novo em seguida.
    const recent = new Date(now.getTime() - REPEAT_MS).toISOString();
    const { data: same } = await db.from("detected_transactions").select("merchant").eq("user_id", user_id).eq("bank", d.bank).eq("amount", d.amount).gte("created_at", recent);
    if ((same ?? []).some((s) => (s.merchant ?? "") === (d.merchant ?? ""))) return json({ ok: true, ignored: "repetida" });

    const dedupe_key = await sha256([d.bank, d.kind, d.amount, d.merchant ?? raw, Math.floor(now.getTime() / REPEAT_MS)].join("|"));
    const { error: insErr } = await db.from("detected_transactions").upsert({
      user_id, bank: d.bank, kind: d.kind, merchant: d.merchant, amount: d.amount, installments: d.installments, card_final: d.cardFinal,
      raw_text: d.kind === "unknown" || !d.merchant ? `${title}\n${rest.join("\n")}`.trim().slice(0, 500) : null,
      occurred_at: now.toISOString(), dedupe_key,
    }, { onConflict: "user_id,dedupe_key", ignoreDuplicates: true });
    if (insErr) throw insErr;
    await db.from("detected_transactions").update({ raw_text: null }).eq("user_id", user_id).not("raw_text", "is", null).lt("created_at", new Date(now.getTime() - 14 * 86_400_000).toISOString());
    return json({ ok: true, saved: true });
  } catch (e) {
    console.error("capture:", (e as Error).message ?? e);
    return json({ error: "internal" }, 500);
  }
});
