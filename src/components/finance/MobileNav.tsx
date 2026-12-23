import { NavLink, useLocation } from 'react-router-dom';
import {
  BarChart3,
  CalendarDays,
  CreditCard,
  FileText,
  Landmark,
  LayoutDashboard,
  Lightbulb,
  MoreHorizontal,
  PiggyBank,
  Settings,
  Tags,
  Trash2,
  TrendingDown,
  TrendingUp,
  Upload,
  MessageSquarePlus,
  Inbox,
  Bell,
  ScanLine,
  Target,
  CalendarSync,
  TrendingUpDown,
  Users,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { Popover, PopoverClose, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useAuth } from '@/hooks/useAuth';
import { useFeedbackUnreadCount } from '@/hooks/useFeedback';
import { isAdminEmail } from '@/lib/admin';

const links = [
  { to: '/', icon: LayoutDashboard, label: 'Início' },
  { to: '/receitas', icon: TrendingUp, label: 'Receitas' },
  { to: '/despesas', icon: TrendingDown, label: 'Despesas' },
  { to: '/cartoes', icon: CreditCard, label: 'Cartões' },
];

const moreLinks = [
  { to: '/previsao', icon: TrendingUpDown, label: 'Previsão' },
  { to: '/contas-fixas', icon: CalendarSync, label: 'Contas fixas' },
  { to: '/metas', icon: Target, label: 'Metas' },
  { to: '/a-receber', icon: Users, label: 'A receber' },
  { to: '/avisos', icon: Bell, label: 'Avisos' },
  { to: '/categorias', icon: Tags, label: 'Categorias' },
  { to: '/contas', icon: Landmark, label: 'Contas' },
  { to: '/calendario', icon: CalendarDays, label: 'Calendário' },
  { to: '/investimentos', icon: PiggyBank, label: 'Investimentos' },
  { to: '/insights', icon: Lightbulb, label: 'Insights' },
  { to: '/relatorio', icon: FileText, label: 'Relatório' },
  { to: '/detectadas', icon: ScanLine, label: 'Detectadas' },
  { to: '/importar', icon: Upload, label: 'Importar' },
  { to: '/feedback', icon: MessageSquarePlus, label: 'Feedback' },
  { to: '/lixeira', icon: Trash2, label: 'Lixeira' },
  { to: '/configuracoes', icon: Settings, label: 'Configurações' },
];

const adminLink = { to: '/admin/feedback', icon: Inbox, label: 'Central Feedback' };

function isActive(pathname: string, linkTo: string) {
  return pathname === linkTo;
}

export default function MobileNav() {
  const location = useLocation();
  const { user } = useAuth();
  const feedbackUnread = useFeedbackUnreadCount();
  const visibleMoreLinks = isAdminEmail(user?.email) ? [...moreLinks, adminLink] : moreLinks;
  const moreActive = visibleMoreLinks.some((link) => isActive(location.pathname, link.to));

  return (
    <nav className="lg:hidden fixed bottom-0 left-0 right-0 bg-background/95 backdrop-blur-lg border-t border-border z-50 pb-[env(safe-area-inset-bottom)]">
      <div className="flex px-1">
        {links.map(({ to, icon: Icon, label }) => {
          const active = isActive(location.pathname, to);
          return (
            <NavLink
              key={to}
              to={to}
              className={cn(
                'relative flex flex-1 flex-col items-center gap-0.5 px-1 py-2 text-[11px] font-medium transition-colors duration-200 touch-manipulation',
                active ? 'text-foreground' : 'text-muted-foreground',
              )}
            >
              <div className={cn('w-14 h-8 rounded-full flex items-center justify-center transition-colors', active ? 'bg-primary/15 text-primary' : '')}>
                <Icon className="w-5 h-5" />
              </div>
              <span className="truncate">{label}</span>
            </NavLink>
          );
        })}

        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              aria-label="Abrir mais abas"
              className={cn(
                'relative flex flex-1 flex-col items-center gap-0.5 px-1 py-2 text-[11px] font-medium transition-colors duration-200 touch-manipulation',
                moreActive ? 'text-foreground' : 'text-muted-foreground',
              )}
            >
              <div className={cn('relative w-14 h-8 rounded-full flex items-center justify-center transition-colors', moreActive ? 'bg-primary/15 text-primary' : '')}>
                <MoreHorizontal className="w-5 h-5" />
                {feedbackUnread > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 flex h-2.5 w-2.5 items-center justify-center rounded-full bg-primary ring-2 ring-card" />
                )}
              </div>
              <span>Mais</span>
            </button>
          </PopoverTrigger>
          <PopoverContent side="top" align="center" className="mb-2 w-[calc(100vw-1rem)] rounded-2xl p-2 shadow-2xl">
            <div className="grid grid-cols-2 gap-1.5">
              {visibleMoreLinks.map(({ to, icon: Icon, label }) => {
                const active = isActive(location.pathname, to);
                return (
                  <PopoverClose asChild key={to}>
                    <NavLink
                      to={to}
                      className={cn(
                        'flex min-w-0 items-center gap-2 rounded-xl px-3 py-3 text-sm font-medium transition-colors',
                        active ? 'bg-muted font-semibold' : 'text-foreground hover:bg-muted',
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{label}</span>
                      {to === '/feedback' && feedbackUnread > 0 && (
                        <span className="ml-auto shrink-0 rounded-full bg-primary px-1.5 py-0.5 text-[11px] font-semibold text-primary-foreground min-w-[18px] text-center">
                          {feedbackUnread}
                        </span>
                      )}
                    </NavLink>
                  </PopoverClose>
                );
              })}
            </div>
          </PopoverContent>
        </Popover>
      </div>
    </nav>
  );
}
