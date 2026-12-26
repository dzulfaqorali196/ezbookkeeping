import type { SafeToSpendPeriod } from '@/core/safe_to_spend.ts';
import type { TextualYearMonthDay } from '@/core/datetime.ts';

import { AMOUNT_FACTOR } from '@/consts/numeral.ts';

import { isArray, isInteger, isObject, isString } from './common.ts';
import { getCategoryBudgetAmount, parseCategoryBudget } from './safe_to_spend.ts';

// The prompt template uses this text to tell a budget plan from a custom chart script
export const BUDGET_PLAN_PREFIX: string = 'BUDGET_PLAN';
export const CATEGORY_COMMENT_MAX_LENGTH: number = 255;

const BUDGET_PLAN_MAX_AMOUNT: number = 100000000000;
const BUDGET_PLAN_TOTAL_TOLERANCE: number = 1000;

export type BudgetPlanScope = 'period' | 'always';

export interface BudgetPlanCategory {
    readonly id: string;
    readonly name: string;
    readonly comment: string;
    readonly spent: number; // in the stored unit, the same as other amounts except those sent to or received from AI
}

export interface CategoryPlanBudget {
    readonly amount: number;
    readonly daily: boolean;
}

export interface BudgetPlanChange extends CategoryPlanBudget {
    readonly categoryId: string;
    readonly oldAmount: number | null;
}

export interface BudgetPlan {
    readonly scope: BudgetPlanScope;
    readonly summary: string;
    readonly changes: BudgetPlanChange[];
}

export interface BudgetPlanContext {
    readonly period: SafeToSpendPeriod;
    readonly budgetDays: number;
    readonly startDay: number;
}

// Returns the budget of the current period, it is an amount for each day when the category has a daily budget
export function getCategoryPlanBudget(comment: string, { period, budgetDays, startDay }: BudgetPlanContext): CategoryPlanBudget | null {
    const budget = parseCategoryBudget(comment, startDay);

    if (!budget || (budget.amount === undefined && budget.dailyAmount === undefined)) {
        return null;
    }

    const daily = budget.dailyAmount !== undefined;
    const periodAmount = budget.periodAmounts[period.startDate];

    if (periodAmount !== undefined) {
        return { amount: daily ? Math.round(periodAmount / budgetDays / AMOUNT_FACTOR) * AMOUNT_FACTOR : periodAmount, daily };
    }

    return { amount: (budget.dailyAmount ?? budget.amount) as number, daily };
}

function getPeriodAmount(budget: CategoryPlanBudget | null, { budgetDays }: BudgetPlanContext): number {
    return budget ? budget.amount * (budget.daily ? budgetDays : 1) : 0;
}

export function buildBudgetPlanInput(categories: BudgetPlanCategory[], context: BudgetPlanContext): string {
    const items = categories.map((category, index) => {
        const budget = getCategoryPlanBudget(category.comment, context);

        return {
            id: index + 1,
            name: category.name,
            unit: budget?.daily ? 'per_day' : 'per_period',
            budget: budget ? budget.amount / AMOUNT_FACTOR : null,
            periodBudget: getPeriodAmount(budget, context) / AMOUNT_FACTOR,
            spentInPeriod: category.spent / AMOUNT_FACTOR,
            special: !!parseCategoryBudget(category.comment, context.startDay)?.special
        };
    });

    return `${BUDGET_PLAN_PREFIX}\n${JSON.stringify({
        periodStart: context.period.startDate,
        periodEnd: context.period.endDate,
        daysInPeriod: context.budgetDays,
        remainingDays: context.period.remainingDays,
        currentTotal: items.reduce((total, item) => item.special ? total : total + item.periodBudget, 0),
        categories: items
    })}`;
}

// The response is written by AI, nothing in it is used when any part of it is invalid
export function parseBudgetPlan(response: string, categories: BudgetPlanCategory[], context: BudgetPlanContext): BudgetPlan | null {
    let data: unknown;

    try {
        data = JSON.parse(response);
    } catch {
        return null;
    }

    if (!isObject(data)) {
        return null;
    }

    const plan = data as Record<string, unknown>;

    if (!isArray(plan['changes']) || (plan['scope'] !== 'period' && plan['scope'] !== 'always')) {
        return null;
    }

    const changes: BudgetPlanChange[] = [];
    const existsIds: Record<string, boolean> = {};

    for (const item of plan['changes'] as unknown[]) {
        if (!isObject(item)) {
            return null;
        }

        const { id, amount } = item as Record<string, unknown>;
        const category = isInteger(id) ? categories[id - 1] : undefined;

        if (!category || existsIds[category.id] || !isInteger(amount) || amount < 0 || amount > BUDGET_PLAN_MAX_AMOUNT) {
            return null;
        }

        existsIds[category.id] = true;

        const budget = getCategoryPlanBudget(category.comment, context);
        const newAmount = amount * AMOUNT_FACTOR;

        if (budget?.amount !== newAmount) {
            changes.push({ categoryId: category.id, oldAmount: budget?.amount ?? null, amount: newAmount, daily: !!budget?.daily });
        }
    }

    const targetTotal = plan['targetTotal'];

    // AI is not reliable at arithmetic, so a total which was asked for is checked here
    if (isInteger(targetTotal)) {
        let total = 0;

        for (const category of categories) {
            const change = changes.find(item => item.categoryId === category.id);

            if (change || !parseCategoryBudget(category.comment, context.startDay)?.special) {
                total += getPeriodAmount(change ?? getCategoryPlanBudget(category.comment, context), context);
            }
        }

        if (Math.abs(total - targetTotal * AMOUNT_FACTOR) > BUDGET_PLAN_TOTAL_TOLERANCE * AMOUNT_FACTOR) {
            return null;
        }
    }

    return {
        scope: plan['scope'],
        summary: isString(plan['summary']) ? plan['summary'].trim().substring(0, 300) : '',
        changes: changes
    };
}

function isBudgetItem(item: string): boolean {
    return /^budget\b/i.test(item);
}

function getItemDate(item: string): string {
    return /^(\d{4}-\d{2}-\d{2})\s*=/.exec(item)?.[1] ?? '';
}

// Returns null when the new description is too long to be saved
export function updateBudgetComment(comment: string, { amount, daily }: CategoryPlanBudget, scope: BudgetPlanScope, context: BudgetPlanContext): string | null {
    return updateBudgetItems(comment, amount / AMOUNT_FACTOR, (daily ? amount * context.budgetDays : amount) / AMOUNT_FACTOR, daily, scope, context);
}

// The exact budget of the current period in the stored unit, also for a category with a daily budget
export function getPeriodBudgetAmount(comment: string, { period, budgetDays, startDay }: BudgetPlanContext): number {
    const budget = parseCategoryBudget(comment, startDay);
    return budget ? getCategoryBudgetAmount(budget, period, budgetDays) ?? 0 : 0;
}

/**
 * Moves a part of the budget of the current period to another category, the total stays exactly the same.
 * Returns null when the budget is too small or a description becomes too long.
 */
export function moveBudget(sourceComment: string, targetComment: string, amount: number, context: BudgetPlanContext): { source: string, target: string } | null {
    const sourceAmount = getPeriodBudgetAmount(sourceComment, context) - amount;
    const targetAmount = getPeriodBudgetAmount(targetComment, context) + amount;

    if (!isInteger(amount) || amount <= 0 || amount % AMOUNT_FACTOR !== 0 || sourceAmount < 0 || targetAmount > BUDGET_PLAN_MAX_AMOUNT * AMOUNT_FACTOR) {
        return null;
    }

    const source = updateBudgetItems(sourceComment, 0, sourceAmount / AMOUNT_FACTOR, false, 'period', context);
    const target = updateBudgetItems(targetComment, 0, targetAmount / AMOUNT_FACTOR, false, 'period', context);

    return source !== null && target !== null ? { source, target } : null;
}

function updateBudgetItems(comment: string, value: number, periodValue: number, daily: boolean, scope: BudgetPlanScope, { period, startDay }: BudgetPlanContext): string | null {
    const startDate: TextualYearMonthDay = period.startDate;
    const budget = parseCategoryBudget(comment, startDay);
    const hasBudget = !!budget && (budget.amount !== undefined || budget.dailyAmount !== undefined);

    // The amount of the current period is always replaced, otherwise a permanent change has no effect until the next period
    let items = comment.split(/[;\r\n]+/).map(item => item.trim()).filter(item => item && getItemDate(item) !== startDate);

    if (!hasBudget) {
        items = items.filter(item => !isBudgetItem(item));
        items.unshift(scope === 'always' ? `budget=${value}` : 'budget=0');
    } else if (scope === 'always') {
        items = items.map(item => isBudgetItem(item) ? `${daily ? 'budget-harian' : 'budget'}=${value}` : item);
    }

    if (scope === 'period') {
        const index = items.findIndex(isBudgetItem);
        items.splice(index + 1, 0, `${startDate}=${periodValue}`);
    }

    if (items.join('; ').length > CATEGORY_COMMENT_MAX_LENGTH) {
        items = items.filter(item => !getItemDate(item) || getItemDate(item) >= startDate);
    }

    const newComment = items.join('; ');
    return newComment.length <= CATEGORY_COMMENT_MAX_LENGTH ? newComment : null;
}
