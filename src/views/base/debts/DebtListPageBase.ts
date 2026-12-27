import { computed, ref } from 'vue';

import { useI18n } from '@/locales/helpers.ts';

import { useSettingsStore } from '@/stores/setting.ts';
import { useUserStore } from '@/stores/user.ts';
import { useAccountsStore } from '@/stores/account.ts';
import { useExchangeRatesStore } from '@/stores/exchangeRates.ts';

import type { BigDecimal } from '@/core/numeral.ts';
import type { Account } from '@/models/account.ts';

import { DISPLAY_HIDDEN_AMOUNT, INCOMPLETE_AMOUNT_SUFFIX } from '@/consts/numeral.ts';

import { BIG_DECIMAL_ZERO, parseBigDecimal } from '@/lib/numeral.ts';
import { getDebtAccountGroups, getOwedAmount, isDebtAccount } from '@/lib/debt.ts';
import { type DebtSegment, type DebtShare, type PayoffProgress, getDebtSegments, getDebtShares, getHighestDebt, getPayoffProgress } from '@/lib/debt_overview.ts';
import services from '@/lib/services.ts';

export interface DebtDisplayItem {
    readonly account: Account;
    readonly owed: BigDecimal;
    readonly settled: boolean;
    readonly displayAmount: string;
}

export interface DebtDisplayGroup {
    readonly id: string;
    readonly name: string;
    readonly displayTotal: string;
    readonly items: DebtDisplayItem[];
}

export function useDebtListPageBase() {
    const { tt, formatAmountToLocalizedNumeralsWithCurrency } = useI18n();

    const settingsStore = useSettingsStore();
    const userStore = useUserStore();
    const accountsStore = useAccountsStore();
    const exchangeRatesStore = useExchangeRatesStore();

    const defaultCurrency = computed<string>(() => userStore.currentUserDefaultCurrency);

    const showAccountBalance = computed<boolean>({
        get: () => settingsStore.appSettings.showAccountBalance,
        set: (value) => settingsStore.setShowAccountBalance(value)
    });

    const groups = computed<DebtDisplayGroup[]>(() => {
        return getDebtAccountGroups(accountsStore.allAccounts).filter(group => group.accounts.length > 0).map(group => ({
            id: group.id,
            name: group.name || tt('Other Debts'),
            displayTotal: getDisplayTotal(group.accounts),
            // Debts which are still open come first, the order of the user is kept within them
            items: group.accounts.map(account => getDisplayItem(account)).sort((a, b) => Number(a.settled) - Number(b.settled))
        }));
    });

    const displayTotal = computed<string>(() => getDisplayTotal(getDebtAccountGroups(accountsStore.allAccounts).flatMap(group => group.accounts)));
    // Everything below is compared in the default currency, a debt which cannot be converted has no percentage
    const highestDebt = ref<number>(0);
    const debtAccounts = computed<Account[]>(() => getDebtAccountGroups(accountsStore.allAccounts).flatMap(group => group.accounts));
    const convertedDebts = computed<{ id: string, amount: number }[]>(() => debtAccounts.value.map(account => ({ id: account.id, amount: getConvertedAmount(getOwedAmount(account), account.currency) ?? 0 })));
    const shares = computed<DebtShare[]>(() => getDebtShares(convertedDebts.value));
    const segments = computed<{ segments: DebtSegment[], others: DebtSegment | null }>(() => getDebtSegments(shares.value));
    const progress = computed<PayoffProgress | null>(() => highestDebt.value ? getPayoffProgress(highestDebt.value, convertedDebts.value.reduce((sum, debt) => sum + Math.max(0, debt.amount), 0)) : null);

    const openDebts = computed<DebtDisplayItem[]>(() => {
        const order = shares.value.map(share => share.id);
        const getPosition = (item: DebtDisplayItem) => order.indexOf(item.account.id) < 0 ? order.length : order.indexOf(item.account.id);

        return debtAccounts.value.map(account => getDisplayItem(account)).filter(item => !item.settled).sort((a, b) => getPosition(a) - getPosition(b));
    });

    const settledDebts = computed<DebtDisplayItem[]>(() => debtAccounts.value.map(account => getDisplayItem(account)).filter(item => item.settled));
    const openDebtCount = computed<number>(() => groups.value.reduce((count, group) => count + group.items.filter(item => !item.settled).length, 0));

    function getConvertedAmount(amount: BigDecimal, currency: string): number | null {
        return (currency === defaultCurrency.value ? amount : exchangeRatesStore.getExchangedAmount(amount, currency, defaultCurrency.value)?.truncate())?.toDoubleNumber() ?? null;
    }

    // Where the debts started is not saved anywhere, it follows from the balances of the past
    async function loadHighestDebt(): Promise<void> {
        const response = await services.getTransactionStatisticsAssetTrends({ startTime: 0, endTime: 0 });

        highestDebt.value = getHighestDebt(response.data?.result ?? [], (accountId, amount) => {
            const account = accountsStore.allAccountsMap[accountId];

            const hidden = !!account && (account.hidden || !!accountsStore.allAccountsMap[account.parentId]?.hidden);

            // A debt which is hidden is not a debt which was paid
            if (!account || !isDebtAccount(account) || (hidden && getOwedAmount(account).isPositive())) {
                return null;
            }

            return getConvertedAmount(parseBigDecimal(amount), account.currency);
        });
    }

    function getDisplayItem(account: Account): DebtDisplayItem {
        const owed = getOwedAmount(account);

        return {
            account: account,
            owed: owed,
            settled: !owed.isPositive(),
            displayAmount: getDisplayAmount(owed, account.currency)
        };
    }

    function getDisplayAmount(owed: BigDecimal, currency: string): string {
        if (owed.isZero()) {
            return tt('Paid Off');
        }

        const amount = formatAmountToLocalizedNumeralsWithCurrency(showAccountBalance.value ? (owed.isNegative() ? owed.negate() : owed) : DISPLAY_HIDDEN_AMOUNT, currency);
        return owed.isNegative() ? tt('format.misc.paidTooMuch', { amount }) : amount;
    }

    function getDisplayTotal(accounts: Account[]): string {
        if (!showAccountBalance.value) {
            return formatAmountToLocalizedNumeralsWithCurrency(DISPLAY_HIDDEN_AMOUNT, defaultCurrency.value);
        }

        let total: BigDecimal = BIG_DECIMAL_ZERO;
        let incomplete: boolean = false;

        for (const account of accounts) {
            const owed = getOwedAmount(account);

            // An account which was paid too much does not lower the debts to others
            if (!owed.isPositive()) {
                continue;
            }

            const amount = account.currency === defaultCurrency.value ? owed : exchangeRatesStore.getExchangedAmount(owed, account.currency, defaultCurrency.value)?.truncate();

            if (amount) {
                total = total.add(amount);
            } else {
                incomplete = true;
            }
        }

        return formatAmountToLocalizedNumeralsWithCurrency(total, defaultCurrency.value) + (incomplete ? INCOMPLETE_AMOUNT_SUFFIX : '');
    }

    return {
        // computed states
        showAccountBalance,
        groups,
        displayTotal,
        openDebtCount,
        openDebts,
        settledDebts,
        shares,
        segments,
        progress,
        // functions
        loadHighestDebt
    };
}
