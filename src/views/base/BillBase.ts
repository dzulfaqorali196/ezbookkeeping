import { computed } from 'vue';

import { useI18n } from '@/locales/helpers.ts';
import { useInstallmentBase } from './debts/InstallmentBase.ts';

import { useAccountsStore } from '@/stores/account.ts';
import { useUserStore } from '@/stores/user.ts';
import { useTransactionTemplatesStore } from '@/stores/transactionTemplate.ts';

import { getCommentOfNextBill, parseBill } from '@/lib/bill.ts';
import { getDaysUntil } from '@/lib/installment.ts';

export interface DueBill {
    readonly key: string;
    readonly templateId: string;
    readonly name: string;
    readonly amount: number;
    readonly currency: string;
    readonly date: string;
    readonly url: string;
    readonly daysLeft: number;
    readonly displayDate: string;
    readonly displayDay: string;
    readonly displayShortMonth: string;
    readonly displayDaysLeft: string;
}

export function useBillBase({ today, getDisplayDate, getDisplayShortMonth, getDisplayDaysLeft }: Pick<ReturnType<typeof useInstallmentBase>, 'today' | 'getDisplayDate' | 'getDisplayShortMonth' | 'getDisplayDaysLeft'>) {
    const { formatNumberToLocalizedNumerals } = useI18n();

    const accountsStore = useAccountsStore();
    const userStore = useUserStore();
    const templatesStore = useTransactionTemplatesStore();

    const dueBills = computed<DueBill[]>(() => templatesStore.allVisibleNormalTemplates.flatMap(template => {
        const bill = parseBill(template.comment);

        if (!bill) {
            return [];
        }

        const daysLeft = getDaysUntil(bill.date, today.value);

        return [{
            key: `bill-${template.id}`,
            templateId: template.id,
            name: template.name,
            amount: template.sourceAmount,
            currency: accountsStore.allAccountsMap[template.sourceAccountId]?.currency ?? userStore.currentUserDefaultCurrency,
            date: bill.date,
            url: bill.url,
            daysLeft: daysLeft,
            displayDate: getDisplayDate(bill.date),
            displayDay: formatNumberToLocalizedNumerals(parseInt(bill.date.substring(8), 10)),
            displayShortMonth: getDisplayShortMonth(bill.date),
            displayDaysLeft: getDisplayDaysLeft(daysLeft)
        }];
    }));

    // The template may have been changed by the program which reads the emails, so the latest one is used
    async function setBillPaid(templateId: string, date?: string): Promise<void> {
        const template = await templatesStore.getTemplate({ templateId });
        const bill = parseBill(template.comment);

        if (!bill || (date && bill.date !== date)) {
            await templatesStore.loadAllNormalTemplates({ force: true }).catch(() => {});
            return;
        }

        template.comment = getCommentOfNextBill(template.comment);
        await templatesStore.saveTemplateContent({ template, isEdit: true, clientSessionId: '' });
    }

    return {
        // computed states
        dueBills,
        // functions
        setBillPaid
    };
}
