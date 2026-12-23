import { useCallback, useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';

const FN = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/push-alerts`;
export type PushState = 'loading' | 'unsupported' | 'needs-install' | 'denied' | 'off' | 'on';

function keyToBytes(base64: string) {
  const raw = atob((base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const isInstalled = () => window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

async function call(action: string, extra: Record<string, unknown> = {}) {
  const { data, error } = await supabase.functions.invoke('push-alerts', { body: { action, ...extra } });
  if (error) throw new Error('Não consegui falar com o servidor de avisos. Tente de novo em instantes.');
  return data as { ok?: boolean; sent?: number };
}

const currentSub = async () => (supported() ? (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() ?? null : null);

/** Desliga os avisos deste aparelho (usado também ao sair da conta). */
export async function disablePush() {
  const sub = await currentSub();
  if (!sub) return;
  await call('unsubscribe', { endpoint: sub.endpoint }).catch(() => {});
  await sub.unsubscribe();
}

export function usePush() {
  const [state, setState] = useState<PushState>('loading');

  const refresh = useCallback(async () => {
    if (!supported()) return setState(isIOS() && !isInstalled() ? 'needs-install' : 'unsupported');
    if (Notification.permission === 'denied') return setState('denied');
    setState((await currentSub()) ? 'on' : 'off');
  }, []);
  useEffect(() => { refresh().catch(() => setState('off')); }, [refresh]);

  const enable = useCallback(async () => {
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') { await refresh(); throw new Error('O navegador não liberou as notificações.'); }
    const res = await fetch(FN, { headers: { apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || import.meta.env.VITE_SUPABASE_ANON_KEY } });
    const { publicKey } = res.ok ? await res.json() : { publicKey: null };
    if (!publicKey) throw new Error('Os avisos ainda não foram ativados no servidor.');
    const reg = await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<never>((_, no) => setTimeout(() => no(new Error('Recarregue o app e tente de novo.')), 8000)),
    ]);
    const sub = (await reg.pushManager.getSubscription())
      ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(publicKey) }));
    try {
      await call('subscribe', { subscription: sub.toJSON() });
    } catch (e) { await sub.unsubscribe(); throw e; }
    await refresh();
  }, [refresh]);

  const disable = useCallback(async () => { await disablePush(); await refresh(); }, [refresh]);
  const test = useCallback(() => call('test'), []);
  return { state, enable, disable, test };
}
