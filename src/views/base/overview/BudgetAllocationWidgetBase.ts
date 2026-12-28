import { computed } from 'vue';

import { useI18n } from '@/locales/helpers.ts';

import { useSettingsStore } from '@/stores/setting.ts';
import { useTransactionCategoriesStore } from '@/stores/transactionCategory.ts';

import { usePeriodSummaryBase } from '../PeriodSummaryBase.ts';
import { useSafeToSpendWidgetBase } from './SafeToSpendWidgetBase.ts';

import type { TransactionCategory } from '@/models/transaction_category.ts';

import { getBudgetAllocations } from '@/lib/budget_allocation.ts';
import { parseBigDecimal } from '@/lib/numeral.ts';

export interface BudgetAllocationRow {
    readonly id: string;
    readonly category: TransactionCategory;
    readonly budget: string;
    readonly displayShare: string;
    readonly share: number;
    readonly special: boolean;
    readonly usedPercent: number;
    readonly over: boolean;
    readonly description: string;
}

export function useBudgetAllocationWidgetBase(props: { loading: boolean, startDay: number }) {
    const { tt, formatNumberToLocalizedNumerals } = useI18n();

    const settingsStore = useSettingsStore();
    const transactionCategoriesStore = useTransactionCategoriesStore();
    const { periodSettings } = usePeriodSummaryBase();
    const { result, getDisplayAmount } = useSafeToSpendWidgetBase({
        get loading() { return props.loading; },
        get startDay() { return props.startDay; },
        get firstBalanceDate() { return periodSettings.value.firstBalanceDate; }
    });

    const visible = computed<boolean>(() => settingsStore.appSettings.showAmountInHomePage);
    const totalBudget = computed<number>(() => result.value?.totalBudget.toDoubleNumber() ?? 0);
    const totalSpent = computed<number>(() => result.value?.totalSpentBeforeToday.add(result.value.totalSpentToday).toDoubleNumber() ?? 0);

    const rows = computed<BudgetAllocationRow[]>(() => getBudgetAllocations((result.value?.items ?? []).filter(item => item.included).map(item => ({
        id: item.categoryId,
        budget: item.budget.toDoubleNumber(),
        spent: item.spent.toDoubleNumber(),
        special: item.special
    }))).flatMap(item => {
        const category = transactionCategoriesStore.allTransactionCategoriesMap[item.id];

        return category ? [{
            id: item.id,
            category: category,
            budget: getAmount(item.budget),
            displayShare: item.special ? tt('Special') : (visible.value ? `${formatNumberToLocalizedNumerals(item.share)}%` : ''),
            share: visible.value ? item.share : 0,
            special: item.special,
            usedPercent: visible.value ? item.usedPercent : 0,
            over: visible.value && item.over,
            description: tt(visible.value && item.over ? 'format.misc.amountOverBudget' : 'format.misc.amountRemaining', { amount: getAmount(Math.abs(item.budget - item.spent)) })
        }] : [];
    }));

    const summary = computed(() => ({
        budget: getAmount(totalBudget.value),
        spent: getAmount(totalSpent.value),
        remaining: getAmount(Math.abs(totalBudget.value - totalSpent.value)),
        over: visible.value && totalSpent.value > totalBudget.value
    }));

    function getAmount(amount: number): string {
        return getDisplayAmount(parseBigDecimal(amount));
    }

    return {
        // computed states
        rows,
        summary
    };
}
