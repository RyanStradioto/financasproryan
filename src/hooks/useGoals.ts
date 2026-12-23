import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';
import { useAuth } from './useAuth';
import { usePortfolio } from './useInvestments';
import { planGoal, type GoalPlan } from '@/lib/goals';

export type Goal = Tables<'goals'>;
export type GoalWithPlan = Goal & { plan: GoalPlan; investmentName?: string };
export type GoalForm = Pick<Goal, 'name' | 'icon' | 'target_amount' | 'saved_amount' | 'target_date' | 'investment_id'>;

export function useGoals() {
  const { user } = useAuth();
  const { investments, isLoading: loadingInv } = usePortfolio();
  const query = useQuery({
    queryKey: ['goals', user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase.from('goals').select('*').eq('archived', false).order('created_at');
      if (error) throw error;
      return data;
    },
  });
  const goals: GoalWithPlan[] = (query.data ?? []).map((g) => {
    const inv = g.investment_id ? investments.find((i) => i.id === g.investment_id) : undefined;
    return { ...g, investmentName: inv?.name, plan: planGoal(g, inv ? Number(inv.value) : Number(g.saved_amount)) };
  });
  return { goals, isLoading: query.isLoading || loadingInv, error: query.error };
}

export function useSaveGoal() {
  const qc = useQueryClient();
  const { user } = useAuth();
  return useMutation({
    mutationFn: async ({ id, ...form }: Partial<GoalForm> & { id?: string }) => {
      const { error } = id
        ? await supabase.from('goals').update({ ...form, updated_at: new Date().toISOString() }).eq('id', id)
        : await supabase.from('goals').insert({ ...(form as GoalForm), user_id: user!.id });
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['goals'] }),
  });
}

export function useDeleteGoal() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('goals').delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['goals'] }),
  });
}
