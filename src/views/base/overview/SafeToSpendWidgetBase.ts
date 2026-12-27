import { computed } from 'vue';

import { useI18n } from '@/locales/helpers.ts';

import { useSettingsStore } from '@/stores/setting.ts';
import { useUserStore } from '@/stores/user.ts';
import { useAccountsStore } from '@/stores/account.ts';
import { useTransactionCategoriesStore } from '@/stores/transactionCategory.ts';
import { type SafeToSpendStatistics, useOverviewStore } from '@/stores/overview.ts';
import { useExchangeRatesStore } from '@/stores/exchangeRates.ts';

import type { BigDecimal } from '@/core/numeral.ts';
import { CategoryType } from '@/core/category.ts';
import type { SafeToSpendCategory, SafeToSpendItem, SafeToSpendResult } from '@/core/safe_to_spend.ts';
import { DISPLAY_HIDDEN_AMOUNT, INCOMPLETE_AMOUNT_SUFFIX } from '@/consts/numeral.ts';

import type { TransactionStatisticResponseItem } from '@/models/transaction.ts';
import type { TransactionCategory } from '@/models/transaction_category.ts';

import { BIG_DECIMAL_ZERO, parseBigDecimal } from '@/lib/numeral.ts';
import { getHiddenAccountCurrency, getHiddenExpenseCategories } from '@/lib/debt_privacy.ts';
import { getCurrencyFraction } from '@/lib/currency.ts';
import { parseSafeToSpendDate, calculateSafeToSpend } from '@/lib/safe_to_spend.ts';

export interface CommonSafeToSpendWidgetProps {
    loading: boolean;
    title?: string;
    startDay: number;
    firstBalanceDate: string;
}

export interface SafeToSpendDisplayItem {
    readonly id: string;
    readonly category: TransactionCategory;
    readonly amount: string;
    readonly description: string;
    readonly warning: string;
    readonly percent: number;
    readonly overspent: boolean;
}

export interface SafeToSpendDisplayDailyItem {
    readonly id: string;
    readonly name: string;
    readonly amount: string;
    readonly overspent: boolean;
}

export function useSafeToSpendWidgetBase(props: CommonSafeToSpendWidgetProps) {
    const { tt, formatAmountToLocalizedNumeralsWithCurrency, formatNumberToLocalizedNumerals } = useI18n();

    const settingsStore = useSettingsStore();
    const userStore = useUserStore();
    const accountsStore = useAccountsStore();
    const categoriesStore = useTransactionCategoriesStore();
    const overviewStore = useOverviewStore();
    const exchangeRatesStore = useExchangeRatesStore();

    const showAmountInHomePage = computed<boolean>(() => settingsStore.appSettings.showAmountInHomePage);
    const defaultCurrency = computed<string>(() => userStore.currentUserDefaultCurrency);
    const statistics = computed<SafeToSpendStatistics | undefined>(() => overviewStore.safeToSpendStatisticsData[props.startDay]);

    const beforeToday = computed(() => getCategoryAmounts(statistics.value?.beforeToday ?? []));
    const today = computed(() => getCategoryAmounts(statistics.value?.today ?? []));
    const incomplete = computed<boolean>(() => beforeToday.value.incomplete || today.value.incomplete);

    const result = computed<SafeToSpendResult | null>(() => {
        if (!statistics.value) {
            return null;
        }

        const categories: SafeToSpendCategory[] = [];

        for (const primaryCategory of categoriesStore.allTransactionCategories[CategoryType.Expense] ?? []) {
            categories.push({ id: primaryCategory.id, comment: primaryCategory.comment, primary: true, hidden: primaryCategory.hidden });

            for (const category of primaryCategory.subCategories ?? []) {
                categories.push({ id: category.id, comment: category.comment, primary: false, hidden: primaryCategory.hidden || category.hidden });
            }
        }

        // The amount which is safe to spend stays the same when debts are hidden
        for (const category of getHiddenExpenseCategories()) {
            if (!categoriesStore.allTransactionCategoriesMap[category.id]) {
                categories.push({ id: category.id, comment: category.comment, primary: category.parentId === '0', hidden: category.hidden });
            }
        }

        return calculateSafeToSpend({
            period: statistics.value.period,
            startDay: props.startDay,
            firstBalanceDate: parseSafeToSpendDate(props.firstBalanceDate || ''),
            categories: categories,
            spentBeforeToday: beforeToday.value.amounts,
            spentToday: today.value.amounts,
            currencyFraction: getCurrencyFraction(defaultCurrency.value) ?? 2
        });
    });

    // The categories which are closest to or over their budget come first
    const topDisplayItems = computed<SafeToSpendDisplayItem[]>(() => {
        return displayItems.value.filter(item => item.percent > 0 || item.warning).sort((a, b) => Number(b.overspent) - Number(a.overspent) || b.percent - a.percent).slice(0, 3);
    });

    const hasBudget = computed<boolean>(() => !!result.value && result.value.items.length > 0);
    const displaySafeAmount = computed<string>(() => getDisplayAmount(result.value?.safeAmount ?? BIG_DECIMAL_ZERO));
    const displayTodayAllowance = computed<string>(() => getDisplayAmount(result.value?.todayAllowance ?? BIG_DECIMAL_ZERO));
    const displaySpentToday = computed<string>(() => getDisplayAmount(result.value?.totalSpentToday ?? BIG_DECIMAL_ZERO));
    const displayRemainingDays = computed<string>(() => {
        const days = statistics.value?.period.remainingDays ?? 0;
        return tt(days === 1 ? 'format.misc.nDay' : 'format.misc.nDays', { n: formatNumberToLocalizedNumerals(days) });
    });
    const isNothingLeft = computed<boolean>(() => showAmountInHomePage.value && !!result.value && result.value.safeAmount.isZero());

    const warnings = computed<string[]>(() => {
        const allWarnings: string[] = [];

        if (props.firstBalanceDate && !parseSafeToSpendDate(props.firstBalanceDate)) {
            allWarnings.push(tt('The first balance date is invalid'));
        }

        if (incomplete.value) {
            allWarnings.push(tt('Some amounts cannot be converted to the default currency'));
        }

        return allWarnings;
    });

    const displayDailyItems = computed<SafeToSpendDisplayDailyItem[]>(() => {
        const items: SafeToSpendDisplayDailyItem[] = [];

        for (const item of result.value?.items ?? []) {
            const category = categoriesStore.allTransactionCategoriesMap[item.categoryId];

            if (!category || !item.dailyBudget) {
                continue;
            }

            items.push({
                id: item.categoryId,
                name: tt('format.misc.categorySpentToday', { name: category.name }),
                amount: tt('format.misc.amountOfTotal', { amount: getDisplayAmount(item.spentToday), total: getDisplayAmount(item.dailyBudget) }),
                overspent: showAmountInHomePage.value && item.spentToday.greaterThan(item.dailyBudget)
            });
        }

        return items;
    });

    const displayItems = computed<SafeToSpendDisplayItem[]>(() => {
        const items: SafeToSpendDisplayItem[] = [];

        for (const item of result.value?.items ?? []) {
            const category = categoriesStore.allTransactionCategoriesMap[item.categoryId];

            if (!category) {
                continue;
            }

            items.push({
                id: item.categoryId,
                category: category,
                amount: item.included ? tt('format.misc.amountOfTotal', { amount: getDisplayAmount(item.spent), total: getDisplayAmount(item.budget) }) : '',
                description: getItemDescription(item),
                warning: item.valid ? '' : tt('The budget in the category description cannot be read'),
                percent: getItemPercent(item),
                overspent: showAmountInHomePage.value && item.overspent
            });
        }

        return items;
    });

    function getCategoryAmounts(items: TransactionStatisticResponseItem[]): { amounts: Record<string, BigDecimal>, incomplete: boolean } {
        const amounts: Record<string, BigDecimal> = {};
        let hasIncompleteAmount: boolean = false;

        for (const item of items) {
            const currency = accountsStore.allAccountsMap[item.accountId]?.currency ?? getHiddenAccountCurrency(item.accountId);
            const category = categoriesStore.allTransactionCategoriesMap[item.categoryId] ?? getHiddenExpenseCategories().find(hiddenCategory => hiddenCategory.id === item.categoryId);

            // Transfers use transfer categories, so they are not counted as expenses
            if (!currency || !category || category.type !== CategoryType.Expense) {
                continue;
            }

            let amount = parseBigDecimal(item.amount);

            if (currency !== defaultCurrency.value) {
                const exchangedAmount = exchangeRatesStore.getExchangedAmount(amount, currency, defaultCurrency.value);

                if (!exchangedAmount) {
                    hasIncompleteAmount = true;
                    continue;
                }

                amount = exchangedAmount.truncate();
            }

            amounts[category.id] = (amounts[category.id] ?? BIG_DECIMAL_ZERO).add(amount);
        }

        return { amounts: amounts, incomplete: hasIncompleteAmount };
    }

    function getItemDescription(item: SafeToSpendItem): string {
        if (!item.included) {
            return '';
        }

        const remaining = item.overspent && showAmountInHomePage.value
            ? tt('format.misc.amountOverBudget', { amount: getDisplayAmount(item.remaining.negate()) })
            : tt('format.misc.amountRemaining', { amount: getDisplayAmount(item.remaining) });

        return item.special ? `${remaining} · ${tt('Not included in the amount which is safe to spend')}` : remaining;
    }

    function getItemPercent(item: SafeToSpendItem): number {
        if (!showAmountInHomePage.value || !item.included) {
            return 0;
        } else if (item.overspent) {
            return 100;
        } else if (!item.budget.isPositive() || !item.spent.isPositive()) {
            return 0;
        }

        return item.spent.divide(item.budget).multiply(100).toDoubleNumber();
    }

    function getDisplayAmount(amount: BigDecimal): string {
        if (!showAmountInHomePage.value) {
            return formatAmountToLocalizedNumeralsWithCurrency(DISPLAY_HIDDEN_AMOUNT, defaultCurrency.value);
        }

        return formatAmountToLocalizedNumeralsWithCurrency(amount, defaultCurrency.value) + (incomplete.value ? INCOMPLETE_AMOUNT_SUFFIX : '');
    }

    return {
        // computed states
        result,
        hasBudget,
        displaySafeAmount,
        displayTodayAllowance,
        displaySpentToday,
        displayRemainingDays,
        displayDailyItems,
        displayItems,
        topDisplayItems,
        statistics,
        beforeToday,
        today,
        isNothingLeft,
        warnings,
        // functions
        getDisplayAmount
    };
}
