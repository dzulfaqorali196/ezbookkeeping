import { computed, ref } from 'vue';

import { useI18n } from '@/locales/helpers.ts';

import { useSettingsStore } from '@/stores/setting.ts';
import { useAccountsStore } from '@/stores/account.ts';

import type { TextualYearMonthDay } from '@/core/datetime.ts';
import { TransactionType } from '@/core/transaction.ts';
import { DISPLAY_HIDDEN_AMOUNT } from '@/consts/numeral.ts';

import type { Account } from '@/models/account.ts';

import { parseBigDecimal } from '@/lib/numeral.ts';
import { getCurrentUnixTime, parseDateTimeFromUnixTime, parseDateTimeFromString } from '@/lib/datetime.ts';
import { generateRandomUUID } from '@/lib/misc.ts';
import { getDebtAccountGroups, getOwedAmount, isDebtAccount } from '@/lib/debt.ts';
import logger from '@/lib/logger.ts';
import {
    type Installment,
    type InstallmentPlan,
    getCommentWithInstallments,
    getDaysUntil,
    getPlansAfterPayment,
    getUnpaidInstallments,
    parseInstallmentPlans
} from '@/lib/installment.ts';

export interface ScheduledDebt {
    readonly account: Account;
    readonly owed: number;
    readonly plans: InstallmentPlan[];
    readonly unpaid: Installment[];
}

export interface DueInstallment {
    readonly key: string;
    readonly account: Account;
    readonly amount: number;
    readonly date: string;
    readonly daysLeft: number;
    readonly displayAmount: string;
    readonly displayDate: string;
    readonly displayDay: string;
    readonly displayShortMonth: string;
    readonly displayDaysLeft: string;
}

export function useInstallmentBase() {
    const { tt, formatAmountToLocalizedNumeralsWithCurrency, formatGregorianTextualYearMonthDayToLongDate, formatDateTimeToGregorianLikeLongYearMonth, formatDateTimeToGregorianLikeShortMonth, formatNumberToLocalizedNumerals } = useI18n();

    const settingsStore = useSettingsStore();
    const accountsStore = useAccountsStore();

    const today = ref<string>(getToday());

    const debts = computed<ScheduledDebt[]>(() => getDebtAccountGroups(accountsStore.allAccounts).flatMap(group => group.accounts).map(account => {
        const owed = getOwedAmount(account).toDoubleNumber();
        const plans = parseInstallmentPlans(account.comment);
        return { account, owed, plans, unpaid: getUnpaidInstallments(plans, owed) };
    }));

    const dueInstallments = computed<DueInstallment[]>(() => debts.value.flatMap(({ account, unpaid }) => unpaid.map((item, index) => {
        const daysLeft = getDaysUntil(item.date, today.value);

        return {
            key: `${account.id}-${index}`,
            account: account,
            amount: item.amount,
            date: item.date,
            daysLeft: daysLeft,
            displayAmount: getDisplayAmount(item.amount, account.currency),
            displayDate: getDisplayDate(item.date),
            displayDay: formatNumberToLocalizedNumerals(parseInt(item.date.substring(8), 10)),
            displayShortMonth: getDisplayShortMonth(item.date),
            displayDaysLeft: getDisplayDaysLeft(daysLeft)
        };
    })).sort((a, b) => a.date.localeCompare(b.date)));

    function getToday(): string {
        return parseDateTimeFromUnixTime(getCurrentUnixTime()).getGregorianCalendarYearDashMonthDashDay();
    }

    // An installed app can stay open for days
    function updateToday(): void {
        today.value = getToday();
    }

    function getDisplayAmount(amount: number, currency: string): string {
        return formatAmountToLocalizedNumeralsWithCurrency(settingsStore.appSettings.showAccountBalance ? parseBigDecimal(amount) : DISPLAY_HIDDEN_AMOUNT, currency);
    }

    function getDisplayDate(date: string): string {
        return formatGregorianTextualYearMonthDayToLongDate(date as TextualYearMonthDay);
    }

    function getDisplayShortMonth(date: string): string {
        const dateTime = parseDateTimeFromString(date, 'YYYY-MM-DD');
        return dateTime ? formatDateTimeToGregorianLikeShortMonth(dateTime) : '';
    }

    function getDisplayMonth(month: string): string {
        const dateTime = parseDateTimeFromString(`${month}-01`, 'YYYY-MM-DD');
        return dateTime ? formatDateTimeToGregorianLikeLongYearMonth(dateTime) : month;
    }

    // Short enough for a large font, for example Sep 2027
    function getDisplayShortYearMonth(month: string): string {
        return `${getDisplayShortMonth(`${month}-01`)} ${formatNumberToLocalizedNumerals(parseInt(month.substring(0, 4), 10)).replace(/\P{Nd}/gu, '')}`;
    }

    function getDisplayDaysLeft(daysLeft: number): string {
        if (daysLeft < 0) {
            return tt('format.misc.daysLate', { n: -daysLeft });
        } else if (daysLeft === 0) {
            return tt('Due today');
        } else if (daysLeft === 1) {
            return tt('Due tomorrow');
        }

        return tt('format.misc.dueInDays', { n: daysLeft });
    }

    function getPayUrl(item: DueInstallment): string {
        return `/debt/add?action=pay&accountId=${item.account.id}&amount=${item.amount}`;
    }

    async function saveAccountComment(accountId: string, getComment: (comment: string) => string | null, tooLongMessage: string): Promise<void> {
        const parentId = accountsStore.allAccountsMap[accountId]?.parentId;
        const isSubAccount = !!parentId && parentId !== '0';

        // The whole group is sent to the server, so it has to be the latest one
        const account = await accountsStore.getAccount({ accountId: isSubAccount ? parentId : accountId });
        const savedAccount = isSubAccount ? account.subAccounts?.find(item => item.id === accountId) : account;

        if (!savedAccount) {
            throw { message: 'Unable to save account' };
        }

        const comment = getComment(savedAccount.comment);

        if (comment === null) {
            throw { message: tooLongMessage };
        } else if (comment === savedAccount.comment) {
            return;
        }

        savedAccount.comment = comment;
        await accountsStore.saveAccount({ account, subAccounts: account.subAccounts ?? [], isEdit: true, clientSessionId: generateRandomUUID() });
        await accountsStore.loadAllAccounts({ force: false });
    }

    function saveInstallmentPlans(accountId: string, plans: InstallmentPlan[]): Promise<void> {
        return saveAccountComment(accountId, comment => getCommentWithInstallments(comment, plans), 'There are too many installments');
    }

    async function removePaidInstallments(accountId: string, amount: number): Promise<void> {
        const account = accountsStore.allAccountsMap[accountId];
        const plans = isDebtAccount(account) ? parseInstallmentPlans(account?.comment ?? '') : [];

        if (account && plans.length) {
            await saveInstallmentPlans(accountId, getPlansAfterPayment(plans, getOwedAmount(account).toDoubleNumber(), amount));
        }
    }

    // Every new transaction of a debt account has to be saved with this function, otherwise paid installments can become due again
    async function saveWithInstallments<T>(transaction: { type: number, sourceAccountId: string, destinationAccountId: string, destinationAmount: number }, save: () => Promise<T>): Promise<T> {
        const paidAccount = transaction.type === TransactionType.Transfer ? accountsStore.allAccountsMap[transaction.destinationAccountId] : undefined;
        const paidAmount = transaction.destinationAmount;

        await removePaidInstallments(transaction.sourceAccountId, 0);

        const savedTransaction = await save();

        if (paidAccount) {
            // The payment itself is saved already, so it should not be sent again when only this fails
            await removePaidInstallments(paidAccount.id, paidAmount).catch(error => logger.error('failed to update installments', error));
        }

        return savedTransaction;
    }

    return {
        // states
        today,
        // computed states
        debts,
        dueInstallments,
        // functions
        updateToday,
        getDisplayAmount,
        getDisplayDate,
        getDisplayMonth,
        getDisplayShortMonth,
        getDisplayShortYearMonth,
        getDisplayDaysLeft,
        getPayUrl,
        saveAccountComment,
        saveInstallmentPlans,
        saveWithInstallments
    };
}
