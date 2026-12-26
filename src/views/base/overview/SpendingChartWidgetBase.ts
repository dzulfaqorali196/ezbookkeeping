import { ref, computed } from 'vue';

import { useI18n } from '@/locales/helpers.ts';

import { useSettingsStore } from '@/stores/setting.ts';
import { useUserStore } from '@/stores/user.ts';
import { useTransactionCategoriesStore } from '@/stores/transactionCategory.ts';
import { useOverviewStore } from '@/stores/overview.ts';
import { useExchangeRatesStore } from '@/stores/exchangeRates.ts';

import { useSafeToSpendWidgetBase } from './SafeToSpendWidgetBase.ts';

import type { BigDecimal } from '@/core/numeral.ts';
import type { TransactionCategory } from '@/models/transaction_category.ts';

import { BIG_DECIMAL_ZERO, parseBigDecimal } from '@/lib/numeral.ts';
import { isNewDebtCategory } from '@/lib/debt.ts';
import { keys } from '@/core/base.ts';
import { getTodayFirstUnixTime, getUnixTimeBeforeUnixTime, parseDateTimeFromUnixTime } from '@/lib/datetime.ts';

const SPENDING_CHART_DAYS: number = 7;
const SPENDING_CHART_MAX_CATEGORIES: number = 6;

export interface CommonSpendingChartWidgetProps {
    loading: boolean;
    title?: string;
    startDay: number;
}

export interface SpendingChartDay {
    readonly date: string;
    readonly weekday: string;
    readonly displayDate: string;
    readonly displayAmount: string;
    readonly percent: number;
    readonly today: boolean;
}

export interface SpendingChartCategory {
    readonly id: string;
    readonly name: string;
    readonly displayAmount: string;
    readonly percent: number;
}

export function useSpendingChartWidgetBase(props: CommonSpendingChartWidgetProps) {
    const { tt, getWeekdayShortName, formatDateTimeToShortDate } = useI18n();

    const settingsStore = useSettingsStore();
    const userStore = useUserStore();
    const categoriesStore = useTransactionCategoriesStore();
    const overviewStore = useOverviewStore();
    const exchangeRatesStore = useExchangeRatesStore();

    const { statistics, beforeToday, today, getDisplayAmount } = useSafeToSpendWidgetBase({
        loading: props.loading,
        get startDay() { return props.startDay; },
        firstBalanceDate: ''
    });

    const selectedDate = ref<string>('');

    const showAmountInHomePage = computed<boolean>(() => settingsStore.appSettings.showAmountInHomePage);

    const days = computed<SpendingChartDay[]>(() => {
        const amounts: Record<string, BigDecimal> = {};

        for (const item of overviewStore.transactionDailyAmountsData) {
            let total: BigDecimal = BIG_DECIMAL_ZERO;

            for (const amountItem of item.amounts) {
                const amount = parseBigDecimal(amountItem.expenseAmount);
                const finalAmount = amountItem.currency === userStore.currentUserDefaultCurrency ? amount :
                    exchangeRatesStore.getExchangedAmount(amount, amountItem.currency, userStore.currentUserDefaultCurrency)?.truncate();

                if (finalAmount) {
                    total = total.add(finalAmount);
                }
            }

            amounts[item.date] = total;
        }

        // The start time of today comes from the loaded data, so all the widgets show the same day
        const todayTime = statistics.value?.period.todayStartTime ?? getTodayFirstUnixTime();
        const items = Array.from({ length: SPENDING_CHART_DAYS }, (_, index) => {
            const dateTime = parseDateTimeFromUnixTime(getUnixTimeBeforeUnixTime(todayTime, SPENDING_CHART_DAYS - 1 - index, 'days'));
            const date = dateTime.getGregorianCalendarYearDashMonthDashDay();

            return { dateTime, date, amount: amounts[date] ?? BIG_DECIMAL_ZERO };
        });

        const maxAmount = items.reduce((max, item) => item.amount.greaterThan(max) ? item.amount : max, BIG_DECIMAL_ZERO);

        return items.map(({ dateTime, date, amount }, index) => ({
            date: date,
            weekday: getWeekdayShortName(dateTime.getWeekDay()),
            displayDate: index === SPENDING_CHART_DAYS - 1 ? tt('Today') : formatDateTimeToShortDate(dateTime),
            displayAmount: getDisplayAmount(amount),
            percent: getPercent(amount, maxAmount),
            today: index === SPENDING_CHART_DAYS - 1
        }));
    });

    const selectedDay = computed<SpendingChartDay | undefined>(() => days.value.find(day => day.date === selectedDate.value) ?? days.value[days.value.length - 1]);

    const categories = computed<SpendingChartCategory[]>(() => {
        const items: { category: TransactionCategory, amount: BigDecimal }[] = [];
        const amounts: Record<string, BigDecimal> = { ...beforeToday.value.amounts };

        for (const id of keys(today.value.amounts)) {
            amounts[id] = (amounts[id] ?? BIG_DECIMAL_ZERO).add(today.value.amounts[id] as BigDecimal);
        }

        for (const id of keys(amounts)) {
            const category = categoriesStore.allTransactionCategoriesMap[id];
            const amount = amounts[id];

            if (category && !isNewDebtCategory(category) && amount && amount.isPositive()) {
                items.push({ category, amount });
            }
        }

        items.sort((a, b) => b.amount.compareTo(a.amount));

        const visibleItems = items.slice(0, items.length > SPENDING_CHART_MAX_CATEGORIES ? SPENDING_CHART_MAX_CATEGORIES - 1 : SPENDING_CHART_MAX_CATEGORIES);
        const otherItems = items.slice(visibleItems.length);
        const rows = visibleItems.map(item => ({ id: item.category.id, name: item.category.name, amount: item.amount }));

        if (otherItems.length) {
            rows.push({ id: 'others', name: tt('Others'), amount: otherItems.reduce((total, item) => total.add(item.amount), BIG_DECIMAL_ZERO) });
        }

        const maxAmount = rows.reduce((max, item) => item.amount.greaterThan(max) ? item.amount : max, BIG_DECIMAL_ZERO);

        return rows.map(item => ({
            id: item.id,
            name: item.name,
            displayAmount: getDisplayAmount(item.amount),
            percent: getPercent(item.amount, maxAmount)
        }));
    });

    // The size of a bar also reveals the amount, so it is hidden together with the amount
    function getPercent(amount: BigDecimal, maxAmount: BigDecimal): number {
        if (!showAmountInHomePage.value || !maxAmount.isPositive() || !amount.isPositive()) {
            return 0;
        }

        return Math.max(2, amount.divide(maxAmount).multiply(100).toDoubleNumber());
    }

    return {
        // states
        selectedDate,
        // computed states
        days,
        selectedDay,
        categories
    };
}
