import { useCallback, useMemo } from 'react';
import { toast } from 'sonner';
import { useCategories, useExpenses } from './useFinanceData';
import { useCreditCardTransactions } from './useCreditCards';
import { useClassificationRules, useSaveClassificationRule } from './useClassification';
import { buildModel, signature, suggestCategory, type Suggestion } from '@/lib/categorize';

/** Sugere e aprende categorias a partir do histórico e das correções do usuário. */
export function useCategorizer() {
  const { data: categories = [] } = useCategories();
  const { data: expenses = [] } = useExpenses();
  const { data: cardTxns = [] } = useCreditCardTransactions();
  const { data: rules = [] } = useClassificationRules();
  const { mutate: saveRule } = useSaveClassificationRule();

  // O espelho do cartão em `expenses` repetiria o voto da mesma compra.
  const model = useMemo(
    () => buildModel([...expenses.filter((e) => !/\[Cartao de credito/i.test(e.notes ?? '')), ...cardTxns], categories),
    [expenses, cardTxns, categories],
  );
  const learned = useMemo(() => rules.filter((r) => r.type === 'expense'), [rules]);

  const suggest = useCallback(
    (description: string): Suggestion | null => suggestCategory(description, model, learned),
    [model, learned],
  );

  /** Chame quando a pessoa ESCOLHE a categoria. Só grava se ela discordou da sugestão. */
  const learn = useCallback((description: string | null | undefined, categoryId: string | null | undefined) => {
    const keyword = signature(description ?? '');
    if (!keyword || !categoryId) return;
    if (suggestCategory(description!, model, learned)?.categoryId === categoryId) return;
    saveRule({ keyword, type: 'expense', category_id: categoryId }, {
      onSuccess: () => {
        const c = categories.find((x) => x.id === categoryId);
        toast.success(`Aprendi: “${keyword}” é ${c?.name ?? 'esta categoria'}`, { description: 'Vou sugerir assim nos próximos lançamentos.' });
      },
    });
  }, [model, learned, saveRule, categories]);

  return { suggest, learn, categories };
}
