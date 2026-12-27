import { computed, ref } from 'vue';

import { type ScheduledDebt, useInstallmentBase } from './InstallmentBase.ts';
import { usePeriodSummaryBase } from '../PeriodSummaryBase.ts';

import { useUserStore } from '@/stores/user.ts';

import { type Payoff, type PayoffMonth, calculatePayoff, getHighestMonthlyInstallments, getSuggestedMonthlyAmount } from '@/lib/installment.ts';
import { getPayoffMonthlyAmount } from '@/lib/payoff_setting.ts';

export function usePayoffBase() {
    const installmentBase = useInstallmentBase();
    const { getPeriod } = usePeriodSummaryBase();

    const userStore = useUserStore();

    const monthlyAmount = ref<number>(getPayoffMonthlyAmount());

    const defaultCurrency = computed<string>(() => userStore.currentUserDefaultCurrency);
    const includedDebts = computed<ScheduledDebt[]>(() => installmentBase.debts.value.filter(item => item.owed > 0 && item.account.currency === defaultCurrency.value));
    // The salary of the end of a month pays for the next month, so the plan starts with the month in which the current period ends
    const startMonth = computed<string>(() => getPeriod(0).endDate.substring(0, 7));
    const payoff = computed<Payoff>(() => calculatePayoff(includedDebts.value.map(item => ({ id: item.account.id, owed: item.owed, installments: item.unpaid })), monthlyAmount.value, startMonth.value));
    const lastMonth = computed<PayoffMonth | undefined>(() => payoff.value.months[payoff.value.months.length - 1]);
    const shortageMonths = computed<PayoffMonth[]>(() => payoff.value.months.filter(item => item.shortage > 0).slice(0, 3));
    const highestDue = computed<number>(() => getHighestMonthlyInstallments(includedDebts.value.flatMap(item => item.unpaid), startMonth.value));

    function updateMonthlyAmount(): void {
        monthlyAmount.value = getPayoffMonthlyAmount() || getSuggestedMonthlyAmount(highestDue.value);
    }

    return {
        ...installmentBase,
        // states
        monthlyAmount,
        // computed states
        defaultCurrency,
        includedDebts,
        payoff,
        lastMonth,
        shortageMonths,
        highestDue,
        // functions
        updateMonthlyAmount
    };
}
