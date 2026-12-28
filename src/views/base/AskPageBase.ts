import { useI18n } from '@/locales/helpers.ts';
import { usePeriodSummaryBase } from './PeriodSummaryBase.ts';
import { useInstallmentBase } from './debts/InstallmentBase.ts';
import { useDebtListPageBase } from './debts/DebtListPageBase.ts';
import { useSafeToSpendWidgetBase } from './overview/SafeToSpendWidgetBase.ts';

import { useSettingsStore } from '@/stores/setting.ts';
import { useUserStore } from '@/stores/user.ts';
import { useAccountsStore } from '@/stores/account.ts';
import { useTransactionCategoriesStore } from '@/stores/transactionCategory.ts';
import { useOverviewStore } from '@/stores/overview.ts';
import { type AskAnswer, useAskStore } from '@/stores/ask.ts';

import { CategoryType } from '@/core/category.ts';
import { DateRange } from '@/core/datetime.ts';
import { DISPLAY_HIDDEN_AMOUNT } from '@/consts/numeral.ts';

import { BudgetPlanAssistantType } from '@/models/large_language_model.ts';

import { parseBigDecimal } from '@/lib/numeral.ts';
import {
    getTodayFirstUnixTime,
    getUnixTimeAfterUnixTime,
    getUnixTimeBeforeUnixTime,
    getThisMonthFirstUnixTime,
    getThisMonthLastUnixTime
} from '@/lib/datetime.ts';
import { isDebtsHidden } from '@/lib/debt_privacy.ts';
import { getOwedAmount, isDebtAccount, isNewDebtCategory } from '@/lib/debt.ts';
import { calculatePayoff, getHighestMonthlyInstallments, getSuggestedMonthlyAmount } from '@/lib/installment.ts';
import { getPayoffMonthlyAmount } from '@/lib/payoff_setting.ts';
import { type AskName, type AskQuery, type AskRange, buildAskInput, ASK_TOPIC_REPLIES, fillAskReply, parseAskReply } from '@/lib/ask.ts';
import services from '@/lib/services.ts';
import logger from '@/lib/logger.ts';

const ASK_MAX_ITEMS: number = 5;
const ASK_RETRY_DELAY: number = 3000;
const ASK_HISTORY_LENGTH: number = 4;

const RANGE_NAMES: Record<AskRange, string> = {
    'today': 'Today',
    'yesterday': 'Yesterday',
    'last_7_days': 'Last 7 Days',
    'this_period': 'Current Period',
    'last_period': 'Previous Period',
    'this_month': 'This month',
    'last_month': 'Last month'
};

export function useAskPageBase() {
    const { tt, formatAmountToLocalizedNumeralsWithCurrency } = useI18n();
    const { periodSettings, getPeriod, loadSummary, getDisplayAmount } = usePeriodSummaryBase();
    const { today, debts, dueInstallments, updateToday, getDisplayMonth } = useInstallmentBase();
    const { displayTotal: displayTotalDebt } = useDebtListPageBase();
    const { result: safeToSpend } = useSafeToSpendWidgetBase({
        loading: false,
        get startDay() { return periodSettings.value.startDay; },
        get firstBalanceDate() { return periodSettings.value.firstBalanceDate; }
    });

    const settingsStore = useSettingsStore();
    const userStore = useUserStore();
    const accountsStore = useAccountsStore();
    const transactionCategoriesStore = useTransactionCategoriesStore();
    const overviewStore = useOverviewStore();

    const askStore = useAskStore();

    function getAskCategories(): AskName[] {
        return [CategoryType.Expense, CategoryType.Income].flatMap(type => transactionCategoriesStore.allTransactionCategories[type] ?? []).filter(category => !category.hidden)
            .flatMap(category => category.subCategories ?? []).filter(category => !category.hidden && !isNewDebtCategory(category));
    }

    function getRangeTimes(range: AskRange): [number, number] {
        const todayTime = getTodayFirstUnixTime();
        const endOfToday = getUnixTimeAfterUnixTime(todayTime, 1, 'days') - 1;

        switch (range) {
            case 'today':
                return [todayTime, endOfToday];
            case 'yesterday':
                return [getUnixTimeBeforeUnixTime(todayTime, 1, 'days'), todayTime - 1];
            case 'last_7_days':
                return [getUnixTimeBeforeUnixTime(todayTime, 6, 'days'), endOfToday];
            case 'last_period':
                return [getPeriod(1).startTime, getPeriod(1).endTime];
            case 'this_month':
                return [getThisMonthFirstUnixTime(), getThisMonthLastUnixTime()];
            case 'last_month':
                return [getUnixTimeBeforeUnixTime(getThisMonthFirstUnixTime(), 1, 'months'), getThisMonthFirstUnixTime() - 1];
            default:
                return [getPeriod(0).startTime, getPeriod(0).endTime];
        }
    }

    function getBalanceText(balance: number, currency: string): string {
        return formatAmountToLocalizedNumeralsWithCurrency(settingsStore.appSettings.showAccountBalance ? parseBigDecimal(balance) : DISPLAY_HIDDEN_AMOUNT, currency);
    }

    async function getSummaryAnswer(query: AskQuery): Promise<AskAnswer> {
        const categoryType = transactionCategoriesStore.allTransactionCategoriesMap[query.categoryId]?.type;

        // An answer about something else than what was asked would be misleading
        if (query.accountId || (query.categoryId && (query.intent !== 'spending' || categoryType !== CategoryType.Expense))) {
            throw { message: 'This question cannot be answered yet' };
        }

        const [startTime, endTime] = getRangeTimes(query.range);
        const summary = await loadSummary(startTime, endTime);
        const summaryUrl = ({ 'this_period': '/summary', 'last_period': '/summary?period=previous' } as Partial<Record<AskRange, string>>)[query.range];
        const rangeName = tt(RANGE_NAMES[query.range]);
        const categoryName = (id: string) => transactionCategoriesStore.allTransactionCategoriesMap[id]?.name ?? tt(isDebtsHidden() ? 'Others' : 'Unknown');
        const categoryDetails = summary.categories.slice(0, ASK_MAX_ITEMS).map(item => ({ name: categoryName(item.id), value: getDisplayAmount(item.amount) }));

        if (query.intent === 'income') {
            return { title: `${tt('Income')} · ${rangeName}`, value: getDisplayAmount(summary.income, summary.incomplete), details: [] };
        } else if (query.intent === 'top_spending') {
            const highest = summary.categories[0];
            return { title: `${tt('Where the Money Went')} · ${rangeName}`, value: highest ? categoryName(highest.id) : tt('No expenses in this period'), details: categoryDetails, link: summaryUrl };
        } else if (query.categoryId) {
            const amount = summary.categories.find(item => item.id === query.categoryId)?.amount ?? 0;
            return { title: `${categoryName(query.categoryId)} · ${rangeName}`, value: getDisplayAmount(amount, summary.incomplete), details: [], link: `/transaction/list?categoryIds=${query.categoryId}&dateType=${DateRange.Custom.type}&minTime=${startTime}&maxTime=${endTime}` };
        }

        return { title: `${tt('Expense')} · ${rangeName}`, value: getDisplayAmount(summary.expense, summary.incomplete), details: categoryDetails, link: summaryUrl };
    }

    function getBudgetAnswer(query: AskQuery): AskAnswer {
        const budgetUrl = `/budget?startDay=${periodSettings.value.startDay}&firstBalanceDate=${encodeURIComponent(periodSettings.value.firstBalanceDate)}`;
        const items = (safeToSpend.value?.items ?? []).filter(item => item.included);
        const categoryItem = items.find(item => item.categoryId === query.categoryId);
        const categoryName = transactionCategoriesStore.allTransactionCategoriesMap[query.categoryId]?.name ?? '';

        if (!safeToSpend.value || !items.length || (query.categoryId && !categoryItem && query.intent === 'budget_left')) {
            return { title: categoryName || tt('Budget'), value: tt('No budget has been set'), details: [], link: budgetUrl };
        }

        const safeAmount = safeToSpend.value.safeAmount;
        const totalLeft = safeToSpend.value.totalBudget.subtract(safeToSpend.value.totalSpentBeforeToday).subtract(safeToSpend.value.totalSpentToday);

        if (query.intent === 'budget_left') {
            const left = categoryItem?.remaining ?? totalLeft;

            return {
                title: tt(left.isNegative() ? 'Over Budget' : 'Remaining Budget') + (categoryName ? ` · ${categoryName}` : ''),
                value: getDisplayAmount(left.isNegative() ? left.negate() : left),
                tone: left.isNegative() ? 'bad' : undefined,
                details: [{ name: tt('Safe to Spend Today'), value: getDisplayAmount(safeAmount) }],
                link: budgetUrl
            };
        }

        const details = [{ name: tt('Safe to Spend Today'), value: getDisplayAmount(safeAmount) }];

        if (categoryItem) {
            details.push({ name: `${tt('Remaining Budget')} · ${categoryName}`, value: getDisplayAmount(categoryItem.remaining) });
        }

        details.push({ name: tt('Remaining Budget'), value: getDisplayAmount(totalLeft) });

        // Special budgets are not a part of the total and of the daily allowance
        const fitsCategory = !categoryItem?.remaining.lessThan(query.amount);
        const fitsBudget = fitsCategory && (!!categoryItem?.special || !totalLeft.lessThan(query.amount));
        const fitsToday = !!categoryItem?.special || !safeAmount.lessThan(query.amount);
        const amountText = getDisplayAmount(query.amount);

        return {
            title: tt('format.misc.canSpend', { amount: amountText }),
            value: tt(fitsBudget ? (fitsToday ? 'Yes, it is within today\'s allowance' : 'It fits the budget, but not today\'s allowance') : 'Better not, it does not fit the budget'),
            tone: fitsBudget && fitsToday ? 'good' : (fitsBudget ? undefined : 'bad'),
            details: details,
            link: budgetUrl
        };
    }

    function getAccountAnswer(query: AskQuery): AskAnswer {
        const account = accountsStore.allAccountsMap[query.accountId];

        if (account && isDebtAccount(account)) {
            const next = dueInstallments.value.find(item => item.account.id === account.id);

            return {
                title: tt('format.misc.debtTo', { name: account.name }),
                value: getOwedAmount(account).isPositive() ? getBalanceText(getOwedAmount(account).toDoubleNumber(), account.currency) : tt('Paid Off'),
                details: next ? [{ name: tt('Next Installment'), value: `${next.displayAmount} · ${next.displayDate}` }] : [],
                link: '/debt'
            };
        } else if (query.intent === 'debt') {
            return {
                title: tt('Total Debt'),
                value: displayTotalDebt.value,
                details: debts.value.filter(item => item.owed > 0).sort((a, b) => b.owed - a.owed).map(item => ({ name: item.account.name, value: getBalanceText(item.owed, item.account.currency) })),
                link: '/debt'
            };
        } else if (account) {
            return { title: tt('format.misc.balanceOf', { name: account.name }), value: getBalanceText(parseBigDecimal(account.balance).toDoubleNumber(), account.currency), details: [], link: `/transaction/list?accountIds=${account.id}` };
        }

        const assets = accountsStore.allVisiblePlainAccounts.filter(item => item.isAsset);
        const total = assets.filter(item => item.currency === userStore.currentUserDefaultCurrency).reduce((sum, item) => sum + parseBigDecimal(item.balance).toDoubleNumber(), 0);

        return {
            title: tt('Your Money'),
            value: getBalanceText(total, userStore.currentUserDefaultCurrency),
            details: assets.filter(item => !parseBigDecimal(item.balance).isZero()).map(item => ({ name: item.name, value: getBalanceText(parseBigDecimal(item.balance).toDoubleNumber(), item.currency) })),
            link: '/account/list'
        };
    }

    function getInstallmentAnswer(query: AskQuery): AskAnswer {
        const items = dueInstallments.value.filter(item => !query.accountId || item.account.id === query.accountId);
        const next = items[0];

        if (!next) {
            return { title: tt('Next Installment'), value: tt('No installments with a due date'), details: [], link: '/debt' };
        }

        return {
            title: `${tt('Next Installment')} · ${next.account.name}`,
            value: `${next.displayAmount} · ${next.displayDaysLeft}`,
            sentenceValue: `${next.displayDate} (${next.displayAmount})`,
            tone: next.daysLeft < 0 ? 'bad' : undefined,
            details: items.slice(1, ASK_MAX_ITEMS).map(item => ({ name: `${item.account.name} · ${item.displayDate}`, value: item.displayAmount })),
            link: '/debt'
        };
    }

    function getPayoffAnswer(query: AskQuery): AskAnswer {
        const startMonth = getPeriod(0).endDate.substring(0, 7);
        const includedDebts = debts.value.filter(item => item.owed > 0 && item.account.currency === userStore.currentUserDefaultCurrency);
        const monthlyAmount = query.amount || getPayoffMonthlyAmount() || getSuggestedMonthlyAmount(getHighestMonthlyInstallments(includedDebts.flatMap(item => item.unpaid), startMonth));

        if (query.accountId && !includedDebts.some(item => item.account.id === query.accountId)) {
            return getAccountAnswer(query);
        } else if (!includedDebts.length) {
            return { title: tt('Payoff Plan'), value: tt('No debts, nice!'), tone: 'good', details: [] };
        }

        const payoff = calculatePayoff(includedDebts.map(item => ({ id: item.account.id, owed: item.owed, installments: item.unpaid })), monthlyAmount, startMonth);
        const finishMonth = query.accountId ? payoff.finishMonths[query.accountId] : payoff.months[payoff.months.length - 1]?.month;
        const finished = query.accountId ? !!finishMonth : payoff.finished;

        return {
            title: query.accountId ? tt('format.misc.debtTo', { name: accountsStore.allAccountsMap[query.accountId]?.name ?? '' }) : tt('Payoff Plan'),
            value: finished && finishMonth ? tt('format.misc.paidOffIn', { month: getDisplayMonth(finishMonth) }) : tt('Not paid off within 20 years'),
            sentenceValue: finished && finishMonth ? getDisplayMonth(finishMonth) : undefined,
            tone: finished ? undefined : 'bad',
            details: [{ name: tt('Money for debts each month'), value: getBalanceText(monthlyAmount, userStore.currentUserDefaultCurrency) }],
            link: '/debt/plan'
        };
    }

    function getAnswer(query: AskQuery): AskAnswer | Promise<AskAnswer> {
        switch (query.intent) {
            case 'budget_left':
            case 'afford':
                return getBudgetAnswer(query);
            case 'balance':
            case 'debt':
                return getAccountAnswer(query);
            case 'next_installment':
                return getInstallmentAnswer(query);
            case 'payoff':
                return getPayoffAnswer(query);
            default:
                return getSummaryAnswer(query);
        }
    }

    function getHistory(): { question: string, reply: string }[] {
        const messages = askStore.messages;

        return messages.flatMap((message, index) => {
            const next = messages[index + 1];
            return message.fromUser && next && !next.fromUser && next.template ? [{ question: message.text, reply: next.template }] : [];
        }).slice(-ASK_HISTORY_LENGTH);
    }

    async function getReply(question: string, history: { question: string, reply: string }[]): Promise<{ text: string, template: string, answers: AskAnswer[] }> {
        updateToday();

        await Promise.all([
            accountsStore.loadAllAccounts({ force: true }),
            transactionCategoriesStore.loadAllCategories({ force: false }),
            overviewStore.loadSafeToSpendStatistics({ force: false, startDay: periodSettings.value.startDay })
        ].map(promise => (promise as Promise<unknown>).catch(error => {
            if (!error.isUpToDate) {
                throw error;
            }
        })));

        const categories = getAskCategories();
        const accounts: AskName[] = accountsStore.allVisiblePlainAccounts;
        const sendQuestion = () => services.generateCode({
            type: BudgetPlanAssistantType.BudgetPlan,
            userPrompt: question,
            code: buildAskInput(categories, accounts, today.value, history)
        });
        // The free AI is sometimes busy for a moment
        const response = await sendQuestion().catch(() => new Promise(resolve => setTimeout(resolve, ASK_RETRY_DELAY)).then(sendQuestion)).catch(error => {
            logger.error('failed to ask a question', error);
            throw error.processed ? error : { message: 'AI is busy, please try again' };
        });

        const generated = response.data?.result;

        // The reason is written freely by AI, so it is never shown
        if (generated?.failureReason) {
            return { text: tt(ASK_TOPIC_REPLIES.other), template: '', answers: [] };
        }

        const reply = generated ? parseAskReply(generated.code, question, categories, accounts) : null;

        if (!reply || (isDebtsHidden() && reply.queries.some(query => ['debt', 'next_installment', 'payoff'].includes(query.intent)))) {
            throw { message: 'This question cannot be answered yet' };
        }

        if (reply.topic) {
            return { text: tt(ASK_TOPIC_REPLIES[reply.topic]), template: '', answers: [] };
        }

        const answers = await Promise.all(reply.queries.map(query => getAnswer(query)));
        return { text: fillAskReply(reply.template, answers), template: reply.template, answers };
    }

    async function ask(text: string): Promise<void> {
        const question = text.trim();

        if (!question || askStore.asking) {
            return;
        }

        const history = getHistory();
        askStore.addMessage({ fromUser: true, text: question, answers: [] });
        askStore.asking = true;

        const { messages } = askStore;

        try {
            const reply = await getReply(question, history);

            // The conversation may have been cleared in the meantime
            if (askStore.messages === messages) {
                askStore.addMessage({ fromUser: false, ...reply });
            }
        } catch (error) {
            if (askStore.messages === messages) {
                askStore.addMessage({ fromUser: false, text: tt((error as { message?: string }).message || 'An error occurred'), answers: [], failed: true });
            }
        } finally {
            askStore.asking = false;
        }
    }

    return {
        // functions
        ask
    };
}
