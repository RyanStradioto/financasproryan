import { NavLink, useLocation } from 'react-router-dom';
import {
  LayoutDashboard, TrendingUp, TrendingDown, Grid3X3, Landmark, CalendarDays,
  Settings, LogOut, Wallet, Moon, Sun, Upload, Brain, BarChart3, CreditCard,
  FileText, Trash2, Eye, EyeOff, MessageSquarePlus, Inbox,
  PanelLeftClose, PanelLeftOpen, ChevronsLeft,
} from 'lucide-react';
import { Bell, ScanLine, Target, Users, CalendarSync, TrendingUpDown } from 'lucide-react';
import { useDetected } from '@/hooks/useDetected';
import { useAlerts } from '@/hooks/useAlerts';
import type { SidebarMode } from './AppLayout';
import { useAuth } from '@/hooks/useAuth';
import { useTheme } from '@/hooks/useTheme';
import { useTrashCount } from '@/hooks/useTrash';
import { useFeedbackUnreadCount } from '@/hooks/useFeedback';
import { cn } from '@/lib/utils';
import { isAdminEmail } from '@/lib/admin';
import { useSensitiveData } from './SensitiveData';

type LinkItem = {
  to: string;
  icon: typeof LayoutDashboard;
  label: string;
};

const mainLinks: LinkItem[] = [
  { to: '/', icon: LayoutDashboard, label: 'Dashboard' },
  { to: '/receitas', icon: TrendingUp, label: 'Receitas' },
  { to: '/despesas', icon: TrendingDown, label: 'Despesas' },
  { to: '/investimentos', icon: BarChart3, label: 'Investimentos' },
  { to: '/cartoes', icon: CreditCard, label: 'Cartões' },
  { to: '/previsao', icon: TrendingUpDown, label: 'Previsão' },
  { to: '/contas-fixas', icon: CalendarSync, label: 'Contas fixas' },
  { to: '/metas', icon: Target, label: 'Metas' },
  { to: '/a-receber', icon: Users, label: 'A receber' },
  { to: '/avisos', icon: Bell, label: 'Avisos' },
];

const toolLinks: LinkItem[] = [
  { to: '/categorias', icon: Grid3X3, label: 'Categorias' },
  { to: '/contas', icon: Landmark, label: 'Contas' },
  { to: '/calendario', icon: CalendarDays, label: 'Calendário' },
  { to: '/relatorio', icon: FileText, label: 'Relatório' },
  { to: '/insights', icon: Brain, label: 'Insights IA' },
  { to: '/detectadas', icon: ScanLine, label: 'Detectadas' },
  { to: '/importar', icon: Upload, label: 'Importar' },
  { to: '/feedback', icon: MessageSquarePlus, label: 'Feedback' },
  { to: '/lixeira', icon: Trash2, label: 'Lixeira' },
  { to: '/configuracoes', icon: Settings, label: 'Configurações' },
];

function isLinkActive(pathname: string, to: string) {
  return pathname === to;
}

type AppSidebarProps = {
  mode: SidebarMode;
  onCollapse: () => void; // → trilho de ícones
  onExpand: () => void;   // → expandido
  onHide: () => void;     // → escondido
};

export default function AppSidebar({ mode, onCollapse, onExpand, onHide }: AppSidebarProps) {
  const collapsed = mode === 'rail';
  const { signOut, user } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const { isVisible, toggleVisibility } = useSensitiveData();
  const location = useLocation();
  const trashCount = useTrashCount();
  const feedbackUnread = useFeedbackUnreadCount();
  const alertCount = useAlerts().length;
  const detectedCount = useDetected().data?.length ?? 0;

  const renderLink = ({ to, icon: Icon, label }: LinkItem) => {
    const active = isLinkActive(location.pathname, to);
    const badge = to === '/lixeira' ? trashCount : to === '/feedback' ? feedbackUnread : to === '/avisos' ? alertCount : to === '/detectadas' ? detectedCount : 0;
    return (
      <NavLink
        key={to}
        to={to}
        title={collapsed ? label : undefined}
        aria-label={collapsed ? label : undefined}
        className={cn(
          'relative flex h-9 items-center rounded-lg text-sm transition-colors',
          collapsed ? 'justify-center' : 'gap-3 px-3',
          active ? 'bg-muted font-medium text-foreground' : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
        )}
      >
        <Icon className={cn('h-[18px] w-[18px] shrink-0', active && 'text-primary')} strokeWidth={active ? 2.25 : 1.75} />
        {!collapsed && <span className="flex-1 truncate">{label}</span>}
        {badge > 0 && (collapsed
          ? <span className="absolute right-2 top-1.5 h-2 w-2 rounded-full bg-primary" />
          : <span className="min-w-5 rounded-full bg-muted px-1.5 text-center text-xs tabular-nums text-foreground">{badge}</span>)}
      </NavLink>
    );
  };

  const iconBtn = 'flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground';
  const themeLabel = theme === 'dark' ? 'Modo claro' : 'Modo escuro';
  const eyeLabel = isVisible ? 'Ocultar valores' : 'Mostrar valores';

  return (
    <aside
      className={cn(
        'fixed bottom-0 left-0 top-0 z-30 hidden flex-col overflow-hidden border-r border-border bg-background transition-[width,transform] duration-300 ease-in-out lg:flex',
        mode === 'hidden' ? 'w-[248px] -translate-x-full' : collapsed ? 'w-[72px]' : 'w-[248px]',
      )}
      aria-hidden={mode === 'hidden'}
    >
      <div className={cn('flex items-center', collapsed ? 'flex-col gap-2 px-3 py-4' : 'gap-2.5 px-4 py-4')}>
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
          <Wallet className="h-[18px] w-[18px]" />
        </span>
        {!collapsed && <span className="flex-1 truncate text-[15px] font-semibold tracking-tight">FinançasPro</span>}
        <div className={cn('flex shrink-0', collapsed && 'flex-col')}>
          <button onClick={collapsed ? onExpand : onCollapse} title={collapsed ? 'Expandir menu' : 'Recolher menu'} aria-label={collapsed ? 'Expandir menu' : 'Recolher menu'} className={cn(iconBtn, 'h-8 w-8')}>
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
          </button>
          <button onClick={onHide} title="Esconder menu" aria-label="Esconder menu" className={cn(iconBtn, 'h-8 w-8')}>
            <ChevronsLeft className="h-4 w-4" />
          </button>
        </div>
      </div>

      <nav className="flex-1 space-y-0.5 overflow-y-auto overflow-x-hidden px-3 pb-3">
        {mainLinks.map(renderLink)}
        <div className="mx-3 !my-3 h-px bg-border" />
        {toolLinks.map(renderLink)}
        {isAdminEmail(user?.email) && renderLink({ to: '/admin/feedback', icon: Inbox, label: 'Central de Feedback' })}
      </nav>

      <div className="border-t border-border p-3">
        {!collapsed && <p className="truncate px-2 pb-2 text-xs text-muted-foreground">{user?.email}</p>}
        <div className={cn('flex', collapsed ? 'flex-col items-center' : 'gap-1')}>
          <button onClick={toggleVisibility} title={eyeLabel} aria-label={eyeLabel} className={iconBtn}>
            {isVisible ? <Eye className="h-[18px] w-[18px]" /> : <EyeOff className="h-[18px] w-[18px]" />}
          </button>
          <button onClick={toggleTheme} title={themeLabel} aria-label={themeLabel} className={iconBtn}>
            {theme === 'dark' ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
          </button>
          <button onClick={signOut} title="Sair" aria-label="Sair" className={cn(iconBtn, !collapsed && 'ml-auto')}>
            <LogOut className="h-[18px] w-[18px]" />
          </button>
        </div>
      </div>
    </aside>
  );
}
