import { ref, computed, watch } from 'vue';

import { useI18n } from '@/locales/helpers.ts';

import { useSettingsStore } from '@/stores/setting.ts';
import { useUserStore } from '@/stores/user.ts';
import { useTransactionCategoriesStore } from '@/stores/transactionCategory.ts';
import { useOverviewStore } from '@/stores/overview.ts';
import { useExchangeRatesStore } from '@/stores/exchangeRates.ts';

import { usePeriodSummaryBase } from '../PeriodSummaryBase.ts';
import { useSafeToSpendWidgetBase } from './SafeToSpendWidgetBase.ts';

import type { DateTime } from '@/core/datetime.ts';
import type { BigDecimal } from '@/core/numeral.ts';
import { TimezoneTypeForStatistics } from '@/core/timezone.ts';
import { AMOUNT_FACTOR } from '@/consts/numeral.ts';
import { CategoryType } from '@/core/category.ts';
import type { TransactionCategory } from '@/models/transaction_category.ts';
import type { TransactionDailyAmountsResponseItem } from '@/models/transaction.ts';

import { BIG_DECIMAL_ZERO, parseBigDecimal } from '@/lib/numeral.ts';
import { isNewDebtCategory } from '@/lib/debt.ts';
import { keys } from '@/core/base.ts';
import { getTodayFirstUnixTime, getUnixTimeAfterUnixTime, getUnixTimeBeforeUnixTime, parseDateTimeFromUnixTime } from '@/lib/datetime.ts';
import { getHiddenExpenseCategories } from '@/lib/debt_privacy.ts';
import { getSafeToSpendBudgetDays, parseSafeToSpendDate } from '@/lib/safe_to_spend.ts';
import { compareSpending, getSpendingPace, getSpendingShares } from '@/lib/spending_chart.ts';
import services from '@/lib/services.ts';
import logger from '@/lib/logger.ts';

const SPENDING_CHART_DAYS: number = 7;
const SPENDING_CHART_MAX_CATEGORIES: number = 6;

export interface CommonSpendingChartWidgetProps {
    loading: boolean;
    title?: string;
    startDay: number;
    // The website shows each chart in its own card
    chart?: string;
}

export interface SpendingChartDay {
    readonly date: string;
    readonly weekday: string;
    readonly displayDate: string;
    readonly displayAmount: string;
    readonly percent: number;
    readonly today: boolean;
    // More than the budget of one day
    readonly over: boolean;
}

export interface SpendingChartSummary {
    readonly total: string;
    readonly average: string;
    readonly change: string;
    readonly allowance: string;
    readonly allowancePercent: number;
}

// Positions are percentages of the width and the height of the chart
export interface SpendingChartPeriod {
    readonly points: { readonly x: number, readonly y: number, readonly date: string, readonly displayAmount: string }[];
    readonly budgetY: number;
    readonly projectionY: number | null;
    readonly spent: string;
    readonly budget: string;
    readonly percent: number;
    readonly status: string;
    readonly over: boolean;
    readonly projection: string;
    readonly projectionOver: boolean;
    readonly startDate: string;
    readonly endDate: string;
}

export interface SpendingChartCategory {
    readonly id: string;
    readonly name: string;
    readonly displayAmount: string;
    readonly percent: number;
    readonly displayPercent: string;
}

export function useSpendingChartWidgetBase(props: CommonSpendingChartWidgetProps) {
    const { tt, getWeekdayShortName, formatDateTimeToGregorianLikeShortMonth, formatNumberToLocalizedNumerals } = useI18n();

    const settingsStore = useSettingsStore();
    const userStore = useUserStore();
    const categoriesStore = useTransactionCategoriesStore();
    const overviewStore = useOverviewStore();
    const exchangeRatesStore = useExchangeRatesStore();

    const { periodSettings } = usePeriodSummaryBase();
    const { result, statistics, beforeToday, today, getDisplayAmount } = useSafeToSpendWidgetBase({
        loading: props.loading,
        get startDay() { return props.startDay; },
        get firstBalanceDate() { return periodSettings.value.firstBalanceDate; }
    });

    const selectedDate = ref<string>('');

    const showAmountInHomePage = computed<boolean>(() => settingsStore.appSettings.showAmountInHomePage);

    // Special expenses and expenses without a budget are not compared with the budget
    const budgetDailyAmounts = ref<TransactionDailyAmountsResponseItem[] | null>(null);

    const dailyAmounts = computed<Record<string, number>>(() => getDailyAmounts(overviewStore.transactionDailyAmountsData));

    // The start time of today comes from the loaded data, so all the widgets show the same day
    const todayTime = computed<number>(() => statistics.value?.period.todayStartTime ?? getTodayFirstUnixTime());

    const budgetDays = computed<number>(() => statistics.value ? getSafeToSpendBudgetDays(statistics.value.period, parseSafeToSpendDate(periodSettings.value.firstBalanceDate)) : 0);
    const totalBudget = computed<number>(() => result.value?.totalBudget.toDoubleNumber() ?? 0);
    const dailyAllowance = computed<number>(() => budgetDays.value > 0 ? totalBudget.value / budgetDays.value : 0);

    const lastDays = computed<{ dateTime: DateTime, date: string, amount: number }[]>(() => Array.from({ length: SPENDING_CHART_DAYS * 2 }, (_, index) => {
        const dateTime = parseDateTimeFromUnixTime(getUnixTimeBeforeUnixTime(todayTime.value, SPENDING_CHART_DAYS * 2 - 1 - index, 'days'));
        const date = dateTime.getGregorianCalendarYearDashMonthDashDay();

        return { dateTime, date, amount: dailyAmounts.value[date] ?? 0 };
    }));

    const maxDayAmount = computed<number>(() => Math.max(dailyAllowance.value, ...lastDays.value.slice(SPENDING_CHART_DAYS).map(item => item.amount)));

    const days = computed<SpendingChartDay[]>(() => lastDays.value.slice(SPENDING_CHART_DAYS).map(({ dateTime, date, amount }, index) => ({
        date: date,
        weekday: getWeekdayShortName(dateTime.getWeekDay()),
        displayDate: index === SPENDING_CHART_DAYS - 1 ? tt('Today') : getDisplayDate(dateTime),
        displayAmount: getDisplayAmount(parseBigDecimal(amount)),
        percent: getPercent(amount, maxDayAmount.value),
        today: index === SPENDING_CHART_DAYS - 1,
        over: showAmountInHomePage.value && dailyAllowance.value > 0 && amount > dailyAllowance.value
    })));

    const summary = computed<SpendingChartSummary>(() => {
        const amounts = lastDays.value.map(item => item.amount);
        const { total, average, change } = compareSpending(amounts.slice(SPENDING_CHART_DAYS), amounts.slice(0, SPENDING_CHART_DAYS));

        return {
            total: getRoundedDisplayAmount(total),
            average: getRoundedDisplayAmount(average),
            change: change === null || !showAmountInHomePage.value ? '' : tt(change > 0 ? 'format.misc.moreThanWeekBefore' : 'format.misc.lessThanWeekBefore', { amount: getRoundedDisplayAmount(Math.abs(change)) }),
            allowance: dailyAllowance.value > 0 ? getRoundedDisplayAmount(dailyAllowance.value) : '',
            allowancePercent: dailyAllowance.value > 0 && showAmountInHomePage.value ? dailyAllowance.value / maxDayAmount.value * 100 : 0
        };
    });

    const period = computed<SpendingChartPeriod | null>(() => {
        if (!statistics.value || !budgetDailyAmounts.value || totalBudget.value <= 0) {
            return null;
        }

        const { endTime } = statistics.value.period;
        const firstTime = getUnixTimeBeforeUnixTime(endTime + 1, budgetDays.value, 'days');
        const amountsOfDays = getDailyAmounts(budgetDailyAmounts.value);
        const items: { dateTime: DateTime, amount: number }[] = [];

        for (let time = firstTime; time <= todayTime.value; time = getUnixTimeAfterUnixTime(time, 1, 'days')) {
            const dateTime = parseDateTimeFromUnixTime(time);
            items.push({ dateTime, amount: amountsOfDays[dateTime.getGregorianCalendarYearDashMonthDashDay()] ?? 0 });
        }

        const visible = showAmountInHomePage.value;
        const pace = getSpendingPace(items.map(item => item.amount), totalBudget.value, budgetDays.value);
        const difference = pace.expected - pace.spent;
        const getY = (amount: number) => visible ? amount / pace.maximum * 100 : 0;

        return {
            points: pace.points.map(({ index, total }) => ({
                x: index / budgetDays.value * 100,
                y: getY(total),
                date: getDisplayDate((items[index - 1] as { dateTime: DateTime }).dateTime),
                displayAmount: getRoundedDisplayAmount(total)
            })),
            budgetY: getY(totalBudget.value),
            projectionY: pace.projection === null || !visible ? null : getY(pace.projection),
            spent: getRoundedDisplayAmount(pace.spent),
            budget: getRoundedDisplayAmount(totalBudget.value),
            percent: visible ? Math.round(pace.spent / totalBudget.value * 100) : 0,
            status: visible ? tt(difference >= 0 ? 'format.misc.belowBudgetPace' : 'format.misc.aboveBudgetPace', { amount: getRoundedDisplayAmount(Math.abs(difference)) }) : '',
            over: visible && difference < 0,
            projection: pace.projection === null || !visible ? '' : getRoundedDisplayAmount(pace.projection),
            projectionOver: visible && pace.projection !== null && pace.projection > totalBudget.value,
            startDate: getDisplayDate(parseDateTimeFromUnixTime(firstTime)),
            endDate: getDisplayDate(parseDateTimeFromUnixTime(endTime))
        };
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

        const shares = getSpendingShares(rows.map(item => ({ id: item.id, amount: item.amount.toDoubleNumber() })));

        return rows.map((item, index) => ({
            id: item.id,
            name: item.name,
            displayAmount: getDisplayAmount(item.amount),
            percent: showAmountInHomePage.value ? shares[index]?.percent ?? 0 : 0,
            displayPercent: showAmountInHomePage.value ? `${shares[index]?.percent ? '' : '<'}${formatNumberToLocalizedNumerals(shares[index]?.percent || 1)}%` : ''
        }));
    });

    const displayCategoryTotal = computed<string>(() => {
        let total: BigDecimal = BIG_DECIMAL_ZERO;

        for (const amounts of [beforeToday.value.amounts, today.value.amounts]) {
            for (const id of keys(amounts)) {
                const category = categoriesStore.allTransactionCategoriesMap[id];

                if (category && !isNewDebtCategory(category)) {
                    total = total.add(amounts[id] as BigDecimal);
                }
            }
        }

        return getDisplayAmount(total);
    });

    function getDailyAmounts(items: TransactionDailyAmountsResponseItem[]): Record<string, number> {
        const amounts: Record<string, number> = {};

        for (const item of items) {
            let total: BigDecimal = BIG_DECIMAL_ZERO;

            for (const amountItem of item.amounts) {
                const amount = parseBigDecimal(amountItem.expenseAmount);
                const finalAmount = amountItem.currency === userStore.currentUserDefaultCurrency ? amount :
                    exchangeRatesStore.getExchangedAmount(amount, amountItem.currency, userStore.currentUserDefaultCurrency)?.truncate();

                if (finalAmount) {
                    total = total.add(finalAmount);
                }
            }

            amounts[item.date] = total.toDoubleNumber();
        }

        return amounts;
    }

    // Short enough for the ends of an axis, for example 26 Dec
    function getDisplayDate(dateTime: DateTime): string {
        return `${formatNumberToLocalizedNumerals(dateTime.getGregorianCalendarDay())} ${formatDateTimeToGregorianLikeShortMonth(dateTime)}`;
    }

    // Averages and projections are estimates, so they have no decimals
    function getRoundedDisplayAmount(amount: number): string {
        return getDisplayAmount(parseBigDecimal(Math.round(amount / AMOUNT_FACTOR) * AMOUNT_FACTOR));
    }

    // The size of a bar also reveals the amount, so it is hidden together with the amount
    function getPercent(amount: number, maxAmount: number): number {
        return showAmountInHomePage.value && maxAmount > 0 && amount > 0 ? Math.max(2, amount / maxAmount * 100) : 0;
    }

    function loadBudgetDailyAmounts(): void {
        const currentStatistics = statistics.value;

        if (!currentStatistics || !result.value || (props.chart && props.chart !== 'period')) {
            return;
        }

        const budgetCategoryIds = new Set(result.value.items.filter(item => item.included && !item.special).map(item => item.categoryId));
        const excludeCategoryIds = [
            ...(categoriesStore.allTransactionCategories[CategoryType.Expense] ?? []).flatMap(category => category.subCategories ?? []),
            ...getHiddenExpenseCategories()
        ].map(category => category.id).filter(id => !budgetCategoryIds.has(id));

        services.getTransactionDailyAmounts({
            startTime: currentStatistics.period.startTime,
            endTime: currentStatistics.period.todayEndTime,
            useTransactionTimezone: settingsStore.appSettings.timezoneUsedForStatisticsInHomePage === TimezoneTypeForStatistics.TransactionTimezone.type,
            excludeAccountIds: [],
            excludeCategoryIds: [...new Set(excludeCategoryIds)],
            tagFilter: ''
        }).then(response => {
            // The statistics may have been loaded again in the meantime
            if (statistics.value === currentStatistics && response.data?.success) {
                budgetDailyAmounts.value = response.data.result ?? [];
            }
        }).catch(error => logger.warn('failed to load the daily amounts of the budget', error));
    }

    watch(statistics, loadBudgetDailyAmounts, { immediate: true });
    watch(() => result.value?.items.length, loadBudgetDailyAmounts);

    return {
        // states
        selectedDate,
        // computed states
        days,
        summary,
        period,
        selectedDay,
        categories,
        displayCategoryTotal
    };
}
