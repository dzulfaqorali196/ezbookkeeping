import { computed } from 'vue';

import { useI18n } from '@/locales/helpers.ts';

import { useSettingsStore } from '@/stores/setting.ts';
import { useUserStore } from '@/stores/user.ts';
import { useAccountsStore } from '@/stores/account.ts';
import { useExchangeRatesStore } from '@/stores/exchangeRates.ts';

import type { BigDecimal } from '@/core/numeral.ts';
import type { Account } from '@/models/account.ts';

import { DISPLAY_HIDDEN_AMOUNT, INCOMPLETE_AMOUNT_SUFFIX } from '@/consts/numeral.ts';

import { BIG_DECIMAL_ZERO } from '@/lib/numeral.ts';
import { getDebtAccountGroups, getOwedAmount } from '@/lib/debt.ts';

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
    const openDebtCount = computed<number>(() => groups.value.reduce((count, group) => count + group.items.filter(item => !item.settled).length, 0));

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
        openDebtCount
    };
}
