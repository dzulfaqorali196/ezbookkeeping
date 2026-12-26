import { computed } from 'vue';

import { useI18n } from '@/locales/helpers.ts';

import { useSettingsStore } from '@/stores/setting.ts';
import { useUserStore } from '@/stores/user.ts';
import { useAccountsStore } from '@/stores/account.ts';
import { useTransactionCategoriesStore } from '@/stores/transactionCategory.ts';
import { useExchangeRatesStore } from '@/stores/exchangeRates.ts';

import type { BigDecimal } from '@/core/numeral.ts';
import type { SafeToSpendPeriod } from '@/core/safe_to_spend.ts';
import { OverviewWidgetType } from '@/core/overview_layout.ts';
import { DISPLAY_HIDDEN_AMOUNT, INCOMPLETE_AMOUNT_SUFFIX } from '@/consts/numeral.ts';
import { SAFE_TO_SPEND_WIDGET_DEFAULT_START_DAY } from '@/consts/overview_layout.ts';

import { parseBigDecimal } from '@/lib/numeral.ts';
import { getCurrentUnixTime } from '@/lib/datetime.ts';
import { parseMobileOverviewLayout } from '@/lib/overview_layout.ts';
import { getSafeToSpendPeriod } from '@/lib/safe_to_spend.ts';
import { type PeriodSummary, summarizeTransactions } from '@/lib/period_summary.ts';
import services from '@/lib/services.ts';
import logger from '@/lib/logger.ts';

export function usePeriodSummaryBase() {
    const { formatAmountToLocalizedNumeralsWithCurrency } = useI18n();

    const settingsStore = useSettingsStore();
    const userStore = useUserStore();
    const accountsStore = useAccountsStore();
    const transactionCategoriesStore = useTransactionCategoriesStore();
    const exchangeRatesStore = useExchangeRatesStore();

    // The period of the budget in the home page is used everywhere
    const periodSettings = computed<{ startDay: number, firstBalanceDate: string }>(() => {
        try {
            const settings = parseMobileOverviewLayout(settingsStore.appSettings.mobileOverviewPageLayout).widgets.find(widget => widget.type === OverviewWidgetType.SafeToSpend)?.settings;

            return {
                startDay: settings?.['startDay'] as number | undefined ?? SAFE_TO_SPEND_WIDGET_DEFAULT_START_DAY,
                firstBalanceDate: settings?.['firstBalanceDate'] as string | undefined ?? ''
            };
        } catch (error) {
            logger.warn('failed to read the period of the budget', error);
            return { startDay: SAFE_TO_SPEND_WIDGET_DEFAULT_START_DAY, firstBalanceDate: '' };
        }
    });

    // 0 is the current period, 1 is the one before it
    function getPeriod(periodsAgo: number): SafeToSpendPeriod {
        let period = getSafeToSpendPeriod(getCurrentUnixTime(), periodSettings.value.startDay);

        for (let i = 0; i < periodsAgo; i++) {
            period = getSafeToSpendPeriod(period.startTime - 1, periodSettings.value.startDay);
        }

        return period;
    }

    async function loadSummary(startTime: number, endTime: number): Promise<PeriodSummary> {
        await Promise.all([
            accountsStore.loadAllAccounts({ force: false }),
            transactionCategoriesStore.loadAllCategories({ force: false })
        ]);

        const response = await services.getAllTransactions({ startTime, endTime });

        if (!response.data || !response.data.success || !response.data.result) {
            throw { message: 'Unable to retrieve transaction list' };
        }

        const defaultCurrency = userStore.currentUserDefaultCurrency;

        return summarizeTransactions(response.data.result, accountsStore.allAccountsMap, transactionCategoriesStore.allTransactionCategoriesMap, (amount, currency) => {
            const value = parseBigDecimal(amount);
            return currency === defaultCurrency ? value : exchangeRatesStore.getExchangedAmount(value, currency, defaultCurrency)?.truncate() ?? null;
        });
    }

    function getDisplayAmount(amount: BigDecimal | number, incomplete?: boolean): string {
        if (!settingsStore.appSettings.showAmountInHomePage) {
            return formatAmountToLocalizedNumeralsWithCurrency(DISPLAY_HIDDEN_AMOUNT, userStore.currentUserDefaultCurrency);
        }

        return formatAmountToLocalizedNumeralsWithCurrency(typeof amount === 'number' ? parseBigDecimal(amount) : amount, userStore.currentUserDefaultCurrency) + (incomplete ? INCOMPLETE_AMOUNT_SUFFIX : '');
    }

    return {
        // computed states
        periodSettings,
        // functions
        getPeriod,
        loadSummary,
        getDisplayAmount
    };
}
