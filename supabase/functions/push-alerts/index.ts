/**
 * push-alerts — avisos no celular (Web Push).
 *
 *  GET                              → chave pública (o app precisa dela p/ assinar)
 *  POST {action:"subscribe"|...}    → usuário logado gerencia o próprio aparelho
 *  POST com x-cron-secret           → envio das 9h e 18h para todos
 */
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";
import { computeAlerts, type Alert } from "../_shared/alerts.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

const PUBLIC_KEY = Deno.env.get("VAPID_PUBLIC_KEY") ?? "";
const PRIVATE_KEY = Deno.env.get("VAPID_PRIVATE_KEY") ?? "";
const CRON_SECRET = Deno.env.get("CRON_SECRET") ?? "";
const APP_URL = Deno.env.get("APP_URL") ?? "https://financasproryan.vercel.app";
if (PUBLIC_KEY && PRIVATE_KEY) webpush.setVapidDetails(APP_URL, PUBLIC_KEY, PRIVATE_KEY);

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

// O endereço vem do navegador do usuário: só aceitamos os serviços de push
// conhecidos, para esta função não virar um "faça um POST em qualquer lugar".
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/, /(^|\.)push\.apple\.com$/];
function validEndpoint(raw: unknown): raw is string {
  if (typeof raw !== "string" || raw.length > 1000) return false;
  try { const u = new URL(raw); return u.protocol === "https:" && PUSH_HOSTS.some((h) => h.test(u.hostname)); } catch { return false; }
}

type Sub = { endpoint: string; p256dh: string; auth: string };
type Payload = { title: string; body: string; url: string; tag: string };

/** Envia para todos os aparelhos; remove os que o usuário desinstalou. */
async function sendTo(subs: Sub[], payload: Payload): Promise<number> {
  let ok = 0;
  await Promise.all(subs.map(async (s) => {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 43_200, timeout: 10_000 });
      ok++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) await db.from("push_subscriptions").delete().eq("endpoint", s.endpoint);
      else console.error("push falhou", code ?? (e as Error).message);
    }
  }));
  return ok;
}

const spToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

async function alertsFor(userId: string): Promise<Alert[]> {
  const today = spToday();
  const month = today.slice(0, 7);
  const lastDay = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).getUTCDate();
  const from = new Date(Date.now() - 31 * 86_400_000).toISOString().slice(0, 10);
  const start = from < `${month}-01` ? from : `${month}-01`;
  const txCols = "credit_card_id, bill_month, amount, paid, category_id, notes";
  const [prefs, cards, unpaid, paid, expenses, categories] = await Promise.all([
    db.from("alert_prefs").select("*").eq("user_id", userId).maybeSingle(),
    db.from("credit_cards").select("id, name, closing_day, due_day, archived").eq("user_id", userId),
    db.from("credit_card_transactions").select(txCols).eq("user_id", userId).is("deleted_at", null).eq("paid", false).lte("bill_month", month),
    db.from("credit_card_transactions").select(txCols).eq("user_id", userId).is("deleted_at", null).eq("paid", true).eq("bill_month", month),
    db.from("expenses").select("id, description, amount, date, status, notes, category_id").eq("user_id", userId).is("deleted_at", null).gte("date", start).lte("date", `${month}-${lastDay}`),
    db.from("categories").select("id, name, icon, monthly_budget, archived").eq("user_id", userId),
  ]);
  for (const r of [prefs, cards, unpaid, paid, expenses, categories]) if (r.error) throw r.error;
  return computeAlerts({
    today, prefs: prefs.data, cards: cards.data ?? [], cardTxns: [...(unpaid.data ?? []), ...(paid.data ?? [])],
    expenses: expenses.data ?? [], categories: categories.data ?? [],
  });
}

/** Um aviso: mostra ele. Vários: um resumo só, para não encher a tela. */
function toPayload(alerts: Alert[]): Payload {
  if (alerts.length === 1) return { title: alerts[0].title, body: alerts[0].body, url: alerts[0].url, tag: alerts[0].key };
  const shown = alerts.slice(0, 3).map((a) => `• ${a.title}`).join("\n");
  const rest = alerts.length > 3 ? `\n+ ${alerts.length - 3} no app` : "";
  return { title: `${alerts.length} avisos do FinançasPro`, body: shown + rest, url: "/avisos", tag: `resumo:${spToday()}` };
}

async function runCron() {
  const { data, error } = await db.from("push_subscriptions").select("user_id, endpoint, p256dh, auth");
  if (error) throw error;
  const byUser = new Map<string, Sub[]>();
  for (const s of data ?? []) byUser.set(s.user_id, [...(byUser.get(s.user_id) ?? []), s]);
  let users = 0, sent = 0;
  for (const [userId, subs] of byUser) {
    try {
      const alerts = await alertsFor(userId);
      if (alerts.length === 0) continue;
      const { data: log, error: logErr } = await db.from("notification_log").select("alert_key").eq("user_id", userId).in("alert_key", alerts.map((a) => a.key));
      if (logErr) throw logErr;
      const seen = new Set((log ?? []).map((l) => l.alert_key));
      const fresh = alerts.filter((a) => !seen.has(a.key));
      if (fresh.length === 0) continue;
      const ok = await sendTo(subs, toPayload(fresh));
      // Só marca como enviado se chegou a pelo menos um aparelho.
      if (ok > 0) {
        await db.from("notification_log").upsert(fresh.map((a) => ({ user_id: userId, alert_key: a.key })), { ignoreDuplicates: true });
        users++; sent += ok;
      }
    } catch (e) { console.error("push-alerts: usuário falhou", (e as Error).message ?? e); }
  }
  await db.from("notification_log").delete().lt("sent_at", new Date(Date.now() - 120 * 86_400_000).toISOString());
  return { users, sent };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: cors });
  try {
    if (!PUBLIC_KEY || !PRIVATE_KEY) return json({ error: "not_configured" }, 503);
    if (req.method === "GET") return json({ publicKey: PUBLIC_KEY });
    if (req.method !== "POST") return json({ error: "method" }, 405);

    if (CRON_SECRET && req.headers.get("x-cron-secret") === CRON_SECRET) return json(await runCron());

    const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
    const { data: { user } } = token ? await db.auth.getUser(token) : { data: { user: null } };
    if (!user) return json({ error: "unauthorized" }, 401);

    const body = await req.json().catch(() => ({}));
    if (body.action === "subscribe") {
      const { endpoint, keys } = body.subscription ?? {};
      if (!validEndpoint(endpoint) || typeof keys?.p256dh !== "string" || typeof keys?.auth !== "string" || keys.p256dh.length > 200 || keys.auth.length > 100) return json({ error: "invalid_subscription" }, 400);
      // Chave = aparelho: se outra conta entrar no mesmo celular, ele passa a ser dela.
      const { error } = await db.from("push_subscriptions").upsert({ endpoint, user_id: user.id, p256dh: keys.p256dh, auth: keys.auth }, { onConflict: "endpoint" });
      if (error) throw error;
      return json({ ok: true });
    }
    if (body.action === "unsubscribe") {
      const { error } = await db.from("push_subscriptions").delete().eq("endpoint", String(body.endpoint ?? "")).eq("user_id", user.id);
      if (error) throw error;
      return json({ ok: true });
    }
    if (body.action === "test") {
      const { data: subs, error } = await db.from("push_subscriptions").select("endpoint, p256dh, auth").eq("user_id", user.id);
      if (error) throw error;
      const alerts = await alertsFor(user.id);
      const payload = alerts.length ? toPayload(alerts) : { title: "Avisos ativados", body: "Tudo em dia por aqui. Avisaremos quando algo precisar de você.", url: "/avisos", tag: "teste" };
      return json({ ok: true, sent: await sendTo(subs ?? [], payload) });
    }
    return json({ error: "unknown_action" }, 400);
  } catch (e) {
    console.error("push-alerts:", e);
    return json({ error: "internal" }, 500);
  }
});
