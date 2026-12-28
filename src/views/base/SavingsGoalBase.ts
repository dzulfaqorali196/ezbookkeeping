import { computed } from 'vue';

import { useI18n } from '@/locales/helpers.ts';
import { useInstallmentBase } from './debts/InstallmentBase.ts';

import { useSettingsStore } from '@/stores/setting.ts';
import { useAccountsStore } from '@/stores/account.ts';

import { AccountType } from '@/core/account.ts';
import type { Account } from '@/models/account.ts';

import { isDebtAccount } from '@/lib/debt.ts';
import { type SavingsGoal, getCommentWithSavingsGoal, getSavingsGoalProgress, parseSavingsGoal } from '@/lib/savings_goal.ts';

export interface SavingsGoalRow {
    readonly id: string;
    readonly name: string;
    readonly saved: string;
    readonly target: string;
    readonly percent: number;
    readonly displayPercent: string;
    readonly description: string;
    readonly reached: boolean;
    readonly late: boolean;
}

export function useSavingsGoalBase() {
    const { tt, formatNumberToLocalizedNumerals } = useI18n();

    const settingsStore = useSettingsStore();
    const accountsStore = useAccountsStore();
    const { today, updateToday, getDisplayAmount, getDisplayShortYearMonth, saveAccountComment } = useInstallmentBase();

    // Accounts which money can be saved in
    const savingsAccounts = computed<Account[]>(() => accountsStore.allAccounts.filter(account => !account.hidden)
        .flatMap(account => account.type === AccountType.MultiSubAccounts.type ? (account.subAccounts ?? []).filter(subAccount => !subAccount.hidden) : [account])
        .filter(account => account.isAsset && !isDebtAccount(account)));

    const rows = computed<SavingsGoalRow[]>(() => savingsAccounts.value.flatMap(account => {
        const goal = parseSavingsGoal(account.comment);

        if (!goal) {
            return [];
        }

        const progress = getSavingsGoalProgress(goal, getBalance(account), today.value);
        const visible = settingsStore.appSettings.showAccountBalance;

        return [{
            id: account.id,
            name: account.name,
            saved: getDisplayAmount(getBalance(account), account.currency),
            target: getDisplayAmount(goal.amount, account.currency),
            percent: visible ? progress.percent : 0,
            displayPercent: visible ? `${formatNumberToLocalizedNumerals(Math.floor(progress.percent))}%` : '',
            description: getDescription(goal, account),
            reached: visible && progress.reached,
            late: visible && progress.late
        }];
    }));

    function getBalance(account: Account): number {
        return parseInt(account.balance, 10) || 0;
    }

    function getDescription(goal: SavingsGoal, account: Account): string {
        const progress = getSavingsGoalProgress(goal, getBalance(account), today.value);

        if (progress.reached) {
            return tt('Goal reached');
        } else if (progress.late) {
            return tt('format.misc.savingsGoalLate', { amount: getDisplayAmount(progress.remaining, account.currency) });
        } else if (!progress.finishMonth) {
            return tt('This takes more than 100 years');
        }

        return tt(goal.date ? 'format.misc.savingsGoalMonthly' : 'format.misc.savingsGoalFinish', {
            amount: getDisplayAmount(progress.monthly, account.currency),
            month: getDisplayShortYearMonth(progress.finishMonth)
        });
    }

    function saveSavingsGoal(accountId: string, goal: SavingsGoal | null): Promise<void> {
        return saveAccountComment(accountId, comment => getCommentWithSavingsGoal(comment, goal), 'The description of the account is too long');
    }

    return {
        // states
        today,
        // computed states
        savingsAccounts,
        rows,
        // functions
        updateToday,
        getDescription,
        saveSavingsGoal
    };
}
