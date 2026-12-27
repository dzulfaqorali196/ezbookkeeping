import { ref, computed } from 'vue';

import { useI18n } from '@/locales/helpers.ts';
import { useSafeToSpendWidgetBase } from '@/views/base/overview/SafeToSpendWidgetBase.ts';

import { useTransactionCategoriesStore } from '@/stores/transactionCategory.ts';

import { CategoryType } from '@/core/category.ts';
import type { TransactionCategory } from '@/models/transaction_category.ts';
import { AMOUNT_FACTOR } from '@/consts/numeral.ts';

import { BIG_DECIMAL_ZERO, parseBigDecimal } from '@/lib/numeral.ts';
import { getSafeToSpendBudgetDays, parseSafeToSpendDate } from '@/lib/safe_to_spend.ts';
import { isNewDebtCategory } from '@/lib/debt.ts';
import { isDebtsHidden } from '@/lib/debt_privacy.ts';
import {
    type BudgetPlan,
    type BudgetPlanScope,
    type BudgetPlanCategory,
    type BudgetPlanContext,
    getCategoryPlanBudget,
    buildBudgetPlanInput,
    parseBudgetPlan,
    getPeriodBudgetAmount,
    moveBudget,
    updateBudgetComment
} from '@/lib/budget_plan.ts';

const BUDGET_UNDO_STORAGE_KEY: string = 'ebk_budget_undo';

export interface BudgetPlanDisplayChange {
    readonly id: string;
    readonly name: string;
    readonly oldAmount: string;
    readonly newAmount: string;
    readonly increased: boolean;
}

export interface BudgetMoveCategory {
    readonly category: TransactionCategory;
    readonly remaining: number; // in the stored unit, negative when more than the budget has been spent
}

export function useBudgetPageBase(startDay: number, firstBalanceDate: string) {
    const { tt } = useI18n();

    const categoriesStore = useTransactionCategoriesStore();
    const safeToSpend = useSafeToSpendWidgetBase({ loading: false, startDay, firstBalanceDate });
    const { result, statistics, getDisplayAmount } = safeToSpend;

    const plan = ref<BudgetPlan | null>(null);
    const planScope = ref<BudgetPlanScope>('period');
    const savedComments = ref<Record<string, string>>(loadSavedComments());

    const canUndo = computed<boolean>(() => {
        const ids = Object.keys(savedComments.value);
        const exists = (id: string) => !!categoriesStore.allTransactionCategoriesMap[id];
        // Restoring only one of two categories would change the total budget
        return ids.some(exists) && (!isDebtsHidden() || ids.every(exists));
    });

    const context = computed<BudgetPlanContext | null>(() => statistics.value ? {
        period: statistics.value.period,
        budgetDays: getSafeToSpendBudgetDays(statistics.value.period, parseSafeToSpendDate(firstBalanceDate)),
        startDay: startDay
    } : null);

    const planCategories = computed<BudgetPlanCategory[]>(() => {
        const spent: Record<string, number> = {};

        for (const { amounts } of [safeToSpend.beforeToday.value, safeToSpend.today.value]) {
            for (const [id, amount] of Object.entries(amounts)) {
                spent[id] = (spent[id] ?? 0) + amount.toDoubleNumber();
            }
        }

        return (categoriesStore.allTransactionCategories[CategoryType.Expense] ?? []).filter(category => !category.hidden)
            .flatMap(category => category.subCategories ?? []).filter(category => !category.hidden && !isNewDebtCategory(category))
            .map(category => ({ id: category.id, name: category.name, comment: category.comment, spent: spent[category.id] ?? 0 }));
    });

    const displayTotalBudget = computed<string>(() => getDisplayAmount(result.value?.totalBudget ?? BIG_DECIMAL_ZERO));
    const displayTotalSpent = computed<string>(() => getDisplayAmount((result.value?.totalSpentBeforeToday ?? BIG_DECIMAL_ZERO).add(result.value?.totalSpentToday ?? BIG_DECIMAL_ZERO)));
    const displayTotalRemaining = computed<string>(() => getDisplayAmount((result.value?.totalBudget ?? BIG_DECIMAL_ZERO)
        .subtract(result.value?.totalSpentBeforeToday ?? BIG_DECIMAL_ZERO).subtract(result.value?.totalSpentToday ?? BIG_DECIMAL_ZERO)));

    const displayChanges = computed<BudgetPlanDisplayChange[]>(() => (plan.value?.changes ?? []).map(change => ({
        id: change.categoryId,
        name: categoriesStore.allTransactionCategoriesMap[change.categoryId]?.name ?? '',
        oldAmount: change.oldAmount === null ? '-' : getPlanDisplayAmount(change.oldAmount, change.daily),
        newAmount: getPlanDisplayAmount(change.amount, change.daily),
        increased: change.amount > (change.oldAmount ?? 0)
    })));

    const moveCategories = computed<BudgetMoveCategory[]>(() => {
        const currentContext = context.value;

        if (!currentContext) {
            return [];
        }

        return planCategories.value.map(({ id, comment, spent }) => ({
            category: categoriesStore.allTransactionCategoriesMap[id] as TransactionCategory,
            remaining: getPeriodBudgetAmount(comment, currentContext) - spent
        }));
    });

    // The difference of the budget for the whole period
    const planDifference = computed<number>(() => (plan.value?.changes ?? []).reduce((total, change) =>
        total + (change.amount - (change.oldAmount ?? 0)) * (change.daily ? context.value?.budgetDays ?? 0 : 1), 0));
    const displayPlanDifference = computed<string>(() => (planDifference.value > 0 ? '+' : '') + getDisplayAmount(parseBigDecimal(planDifference.value)));

    function getPlanDisplayAmount(amount: number, daily: boolean): string {
        const displayAmount = getDisplayAmount(parseBigDecimal(amount));
        return daily ? tt('format.misc.amountPerDay', { amount: displayAmount }) : displayAmount;
    }

    function loadSavedComments(): Record<string, string> {
        try {
            return JSON.parse(localStorage.getItem(BUDGET_UNDO_STORAGE_KEY) || '{}');
        } catch {
            return {};
        }
    }

    function setSavedComments(comments: Record<string, string>): void {
        savedComments.value = comments;
        localStorage.setItem(BUDGET_UNDO_STORAGE_KEY, JSON.stringify(comments));
    }

    function setPlan(newPlan: BudgetPlan | null): void {
        plan.value = newPlan;
        planScope.value = newPlan?.scope ?? 'period';
    }

    function requestPlan(userPrompt: string): Promise<BudgetPlan> {
        const currentContext = context.value;

        if (!currentContext) {
            return Promise.reject({ message: 'Unable to change budgets' });
        }

        const currentCategories = planCategories.value;

        return categoriesStore.generateBudgetPlan({ userPrompt, budgetPlanInput: buildBudgetPlanInput(currentCategories, currentContext) }).then(response => {
            const newPlan = parseBudgetPlan(response, currentCategories, currentContext);

            if (!newPlan) {
                return Promise.reject({ message: 'The answer from AI cannot be used, please try again' });
            } else if (!newPlan.changes.length) {
                return Promise.reject({ message: newPlan.summary || 'There are no budget changes' });
            }

            setPlan(newPlan);
            return newPlan;
        });
    }

    function getEditableAmount(categoryId: string): { amount: string, daily: boolean } {
        const category = categoriesStore.allTransactionCategoriesMap[categoryId];
        const budget = category && context.value ? getCategoryPlanBudget(category.comment, context.value) : null;

        return { amount: budget ? (budget.amount / AMOUNT_FACTOR).toString() : '', daily: !!budget?.daily };
    }

    function planSingleChange(categoryId: string, textualAmount: string): boolean {
        const value = textualAmount.replace(/[.\s]/g, '');
        const index = planCategories.value.findIndex(category => category.id === categoryId);

        if (!/^\d+$/.test(value) || index < 0 || !context.value) {
            return false;
        }

        const newPlan = parseBudgetPlan(JSON.stringify({ scope: 'period', changes: [{ id: index + 1, amount: parseInt(value, 10) }] }), planCategories.value, context.value);

        if (!newPlan) {
            return false;
        }

        setPlan(newPlan.changes.length ? newPlan : null);
        return true;
    }

    async function saveComments(comments: Record<string, string>): Promise<Record<string, string>> {
        const previousComments: Record<string, string> = {};

        for (const [id, comment] of Object.entries(comments)) {
            const category = categoriesStore.allTransactionCategoriesMap[id];

            if (!category || category.comment === comment) {
                continue;
            }

            const newCategory = category.clone();
            const previousComment = category.comment;
            newCategory.comment = comment;
            await categoriesStore.saveCategory({ category: newCategory, isEdit: true, clientSessionId: '' });

            // Kept after each category, so the saved ones can still be restored when a later one fails
            previousComments[id] = previousComment;
            setSavedComments({ ...previousComments });
        }

        return previousComments;
    }

    async function applyPlan(): Promise<void> {
        if (!plan.value || !context.value) {
            return;
        }

        const comments: Record<string, string> = {};

        for (const change of plan.value.changes) {
            const category = categoriesStore.allTransactionCategoriesMap[change.categoryId];
            const comment = category ? updateBudgetComment(category.comment, change, planScope.value, context.value) : null;

            if (comment === null) {
                throw { message: 'The category description is too long' };
            }

            comments[change.categoryId] = comment;
        }

        await saveComments(comments);
        setPlan(null);
    }

    async function moveBudgetToCategory(sourceId: string, targetId: string, amount: number): Promise<void> {
        const source = categoriesStore.allTransactionCategoriesMap[sourceId];
        const target = categoriesStore.allTransactionCategoriesMap[targetId];
        const comments = source && target && sourceId !== targetId && context.value ? moveBudget(source.comment, target.comment, amount, context.value) : null;

        if (!comments) {
            throw { message: 'Unable to change budgets' };
        }

        try {
            await saveComments({ [sourceId]: comments.source, [targetId]: comments.target });
        } catch (error) {
            // Only one of the two categories may have been saved, then the total would no longer be the same
            await undo().catch(() => {});
            throw error;
        }
    }

    // The budget may have been changed in another page
    function reloadSavedComments(): void {
        savedComments.value = loadSavedComments();
    }

    async function undo(): Promise<void> {
        await saveComments({ ...savedComments.value });
        setSavedComments({});
    }

    return {
        ...safeToSpend,
        // states
        plan,
        planScope,
        // computed states
        canUndo,
        moveCategories,
        displayTotalBudget,
        displayTotalSpent,
        displayTotalRemaining,
        displayChanges,
        displayPlanDifference,
        // functions
        setPlan,
        requestPlan,
        getEditableAmount,
        planSingleChange,
        applyPlan,
        moveBudgetToCategory,
        reloadSavedComments,
        undo
    };
}
