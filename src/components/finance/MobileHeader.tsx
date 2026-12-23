import { Bell, Wallet, Moon, Sun, Download, Share, PlusSquare, Smartphone, Eye, EyeOff } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAlerts } from '@/hooks/useAlerts';
import { useTheme } from '@/hooks/useTheme';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { useSensitiveData } from './SensitiveData';

type InstallMode = 'native' | 'ios' | 'unsupported';
type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
};

export default function MobileHeader() {
  const { theme, toggleTheme } = useTheme();
  const { isVisible, toggleVisibility } = useSensitiveData();
  const alertCount = useAlerts().length;
  const deferredPrompt = useRef<BeforeInstallPromptEvent | null>(null);
  const [canInstall, setCanInstall] = useState(false);
  const [installOpen, setInstallOpen] = useState(false);
  const [isStandalone, setIsStandalone] = useState(false);
  const [platform, setPlatform] = useState({ ios: false, safari: false, android: false });

  useEffect(() => {
    const ua = window.navigator.userAgent.toLowerCase();
    const ios =
      /iphone|ipad|ipod/.test(ua) ||
      (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1);
    const safari = /safari/.test(ua) && !/crios|fxios|edgios|opr\//.test(ua);
    const android = /android/.test(ua);
    const standalone =
      window.matchMedia('(display-mode: standalone)').matches || (window.navigator as Navigator & { standalone?: boolean }).standalone === true;

    setPlatform({ ios, safari, android });
    setIsStandalone(standalone);

    const handleBeforeInstallPrompt = (event: Event) => {
      const installEvent = event as BeforeInstallPromptEvent;
      installEvent.preventDefault();
      deferredPrompt.current = installEvent;
      setCanInstall(true);
    };

    const handleInstalled = () => {
      deferredPrompt.current = null;
      setCanInstall(false);
      setIsStandalone(true);
      setInstallOpen(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  const installMode = useMemo<InstallMode>(() => {
    if (canInstall) return 'native';
    if (platform.ios && platform.safari) return 'ios';
    return 'unsupported';
  }, [canInstall, platform.ios, platform.safari]);

  const showInstallButton = !isStandalone && (canInstall || platform.ios || platform.android);

  const handleInstall = async () => {
    if (!deferredPrompt.current) {
      setInstallOpen(true);
      return;
    }

    deferredPrompt.current.prompt();
    const { outcome } = await deferredPrompt.current.userChoice;
    if (outcome === 'accepted') {
      setCanInstall(false);
      deferredPrompt.current = null;
    }
  };

  return (
    <>
      <header className="lg:hidden sticky top-0 z-50 bg-background/95 backdrop-blur-lg border-b border-border px-3 py-2.5 flex items-center justify-between gap-2 sm:px-4 sm:py-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-primary flex items-center justify-center shrink-0">
            <Wallet className="w-4 h-4 text-primary-foreground" />
          </div>
          <span className="font-semibold text-sm tracking-tight truncate">FinançasPro</span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Link to="/avisos" aria-label={alertCount ? `Avisos, ${alertCount} agora` : 'Avisos'} className="relative w-10 h-10 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted">
            <Bell className="w-5 h-5" />
            {alertCount > 0 && <span className="absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[11px] font-semibold leading-none text-primary-foreground">{alertCount > 9 ? '9+' : alertCount}</span>}
          </Link>
          <button
            onClick={toggleVisibility}
            className="w-10 h-10 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-all"
            aria-label={isVisible ? 'Ocultar valores' : 'Mostrar valores'}
          >
            {isVisible ? <Eye className="w-5 h-5" /> : <EyeOff className="w-5 h-5" />}
          </button>
          {showInstallButton && (
            <button
              onClick={handleInstall}
              className="flex h-9 w-9 items-center justify-center gap-1.5 rounded-full bg-secondary text-secondary-foreground text-xs font-medium transition-all hover:bg-muted min-[390px]:w-auto min-[390px]:px-3"
              aria-label="Baixar app"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden min-[390px]:inline">Baixar app</span>
            </button>
          )}
          <button
            onClick={toggleTheme}
            className="w-10 h-10 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-all"
            aria-label="Alternar tema"
          >
            {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
          </button>
        </div>
      </header>

      <Dialog open={installOpen} onOpenChange={setInstallOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Smartphone className="w-5 h-5 text-primary" />
              Instalar FinancasPro
            </DialogTitle>
            <DialogDescription>
              O app pode ser salvo na tela inicial para abrir em tela cheia e ficar com cara de aplicativo.
            </DialogDescription>
          </DialogHeader>

          {installMode === 'ios' ? (
            <div className="space-y-3 text-sm">
              <div className="rounded-2xl border border-primary/15 bg-primary/5 p-4">
                <p className="font-medium">No iPhone ou iPad, a instalacao e feita pelo Safari.</p>
              </div>
              <div className="space-y-2 text-muted-foreground">
                <p className="flex items-start gap-2">
                  <Share className="w-4 h-4 mt-0.5 text-primary shrink-0" />
                  Toque no botao <strong className="text-foreground">Compartilhar</strong> no Safari.
                </p>
                <p className="flex items-start gap-2">
                  <PlusSquare className="w-4 h-4 mt-0.5 text-primary shrink-0" />
                  Escolha <strong className="text-foreground">Adicionar a Tela de Inicio</strong>.
                </p>
                <p className="flex items-start gap-2">
                  <Download className="w-4 h-4 mt-0.5 text-primary shrink-0" />
                  Confirme em <strong className="text-foreground">Adicionar</strong>.
                </p>
              </div>
            </div>
          ) : installMode === 'native' ? (
            <div className="space-y-3 text-sm">
              <div className="rounded-2xl border border-primary/15 bg-primary/5 p-4">
                <p className="font-medium">Seu navegador ja liberou a instalacao.</p>
                <p className="text-muted-foreground mt-1">Toque no botao abaixo para concluir.</p>
              </div>
              <Button onClick={handleInstall} className="w-full">
                <Download className="w-4 h-4" />
                Instalar agora
              </Button>
            </div>
          ) : (
            <div className="space-y-3 text-sm">
              <div className="rounded-2xl border border-border bg-muted/30 p-4">
                <p className="font-medium">A instalacao depende do navegador.</p>
                <p className="text-muted-foreground mt-1">
                  No Android, prefira abrir no Chrome ou Edge. No iPhone, use o Safari para aparecer a opcao de adicionar na tela inicial.
                </p>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
