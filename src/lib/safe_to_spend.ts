import type { BigDecimal } from '@/core/numeral.ts';
import type { TextualYearMonthDay } from '@/core/datetime.ts';
import type {
    SafeToSpendPeriod,
    CategoryBudget,
    SafeToSpendCategory,
    SafeToSpendItem,
    SafeToSpendResult
} from '@/core/safe_to_spend.ts';

import { AMOUNT_FACTOR } from '@/consts/numeral.ts';

import { BIG_DECIMAL_ZERO, parseBigDecimal } from './numeral.ts';
import {
    parseDateTimeFromUnixTime,
    parseDateTimeFromString,
    getUnixTimeAfterUnixTime,
    getUnixTimeBeforeUnixTime,
    getDayDifference,
    getDayFirstDateTimeBySpecifiedUnixTime,
    getBillingCycleFirstUnixTimeBySpecifiedUnixTime,
    getBillingCycleLastUnixTimeBySpecifiedUnixTime
} from './datetime.ts';

const BUDGET_KEYWORD_PATTERN: RegExp = /\bbudget\b/i;
const BUDGET_AMOUNT_PATTERN: RegExp = /^(\d+|\d{1,3}(\.\d{3})+)$/;
const DATE_PATTERN: RegExp = /^\d{4}-\d{2}-\d{2}$/;

export function parseSafeToSpendDate(value: string): TextualYearMonthDay | null {
    const date = value.trim();

    if (!DATE_PATTERN.test(date) || !parseDateTimeFromString(date, 'YYYY-MM-DD')) {
        return null;
    }

    return date as TextualYearMonthDay;
}

function getDaysBetween(startDate: TextualYearMonthDay, endDate: TextualYearMonthDay): number {
    const start = parseDateTimeFromString(startDate, 'YYYY-MM-DD');
    const end = parseDateTimeFromString(endDate, 'YYYY-MM-DD');

    if (!start || !end) {
        return 0;
    }

    return getDayDifference(start.toGregorianCalendarYearMonthDay(), end.toGregorianCalendarYearMonthDay());
}

// The start day should be between 1 and 28, so that every month has this day
export function getSafeToSpendPeriod(unixTime: number, startDay: number): SafeToSpendPeriod {
    const todayStartTime = getDayFirstDateTimeBySpecifiedUnixTime(unixTime).getUnixTime();
    const todayEndTime = getUnixTimeBeforeUnixTime(getUnixTimeAfterUnixTime(todayStartTime, 1, 'days'), 1, 'seconds');
    const start = getBillingCycleFirstUnixTimeBySpecifiedUnixTime(todayStartTime, startDay - 1);
    const end = getBillingCycleLastUnixTimeBySpecifiedUnixTime(todayStartTime, startDay - 1);
    const startDate = start.getGregorianCalendarYearDashMonthDashDay();
    const endDate = end.getGregorianCalendarYearDashMonthDashDay();

    return {
        startTime: start.getUnixTime(),
        endTime: end.getUnixTime(),
        todayStartTime: todayStartTime,
        todayEndTime: todayEndTime,
        startDate: startDate,
        endDate: endDate,
        totalDays: getDaysBetween(startDate, endDate) + 1,
        remainingDays: getDaysBetween(parseDateTimeFromUnixTime(todayStartTime).getGregorianCalendarYearDashMonthDashDay(), endDate) + 1
    };
}

// The days whose daily budget is counted, a period in which the first balance was recorded starts on that day
export function getSafeToSpendBudgetDays(period: SafeToSpendPeriod, firstBalanceDate: TextualYearMonthDay | null): number {
    if (firstBalanceDate && firstBalanceDate > period.startDate && firstBalanceDate <= period.endDate) {
        return getDaysBetween(firstBalanceDate, period.endDate) + 1;
    }

    return period.totalDays;
}

/**
 * Supported formats, separated by semicolons or line breaks:
 *   budget=150000              amount for each period
 *   budget-harian=50000        amount for each day
 *   2027-01-25=250000          amount for the period which starts on this date
 *   tipe=khusus                not included in the amount which is safe to spend
 */
export function parseCategoryBudget(comment: string, startDay: number): CategoryBudget | null {
    if (!comment || !BUDGET_KEYWORD_PATTERN.test(comment)) {
        return null;
    }

    const periodAmounts: Record<string, number> = {};
    let amount: number | undefined = undefined;
    let dailyAmount: number | undefined = undefined;
    let special: boolean = false;
    let valid: boolean = true;

    for (const item of comment.split(/[;\r\n]+/)) {
        const text = item.trim();
        const separatorIndex = text.indexOf('=');

        if (separatorIndex < 0) {
            if (BUDGET_KEYWORD_PATTERN.test(text)) {
                valid = false;
            }

            continue;
        }

        const key = text.substring(0, separatorIndex).trim().toLowerCase();
        const value = text.substring(separatorIndex + 1).trim();

        if (key === 'tipe') {
            if (value.toLowerCase() === 'khusus') {
                special = true;
            } else {
                valid = false;
            }

            continue;
        }

        if (!BUDGET_AMOUNT_PATTERN.test(value)) {
            valid = false;
            continue;
        }

        const itemAmount = parseInt(value.replaceAll('.', ''), 10) * AMOUNT_FACTOR;

        if (!Number.isSafeInteger(itemAmount)) {
            valid = false;
        } else if (key === 'budget' && amount === undefined) {
            amount = itemAmount;
        } else if (key === 'budget-harian' && dailyAmount === undefined) {
            dailyAmount = itemAmount;
        } else if (parseSafeToSpendDate(key) && parseInt(key.substring(8), 10) === startDay && periodAmounts[key] === undefined) {
            periodAmounts[key] = itemAmount;
        } else {
            valid = false;
        }
    }

    if (amount !== undefined && dailyAmount !== undefined) {
        // It is unclear which one should be used
        amount = undefined;
        dailyAmount = undefined;
        valid = false;
    }

    return { amount, dailyAmount, periodAmounts, special, valid };
}

export function getCategoryBudgetAmount(budget: CategoryBudget, period: SafeToSpendPeriod, budgetDays: number): number | null {
    if (budget.amount === undefined && budget.dailyAmount === undefined) {
        return null;
    }

    const periodAmount = budget.periodAmounts[period.startDate];

    if (periodAmount !== undefined) {
        return periodAmount;
    }

    return budget.amount ?? (budget.dailyAmount as number) * budgetDays;
}

function roundAmount(amount: BigDecimal, unit: number): BigDecimal {
    return amount.divide(unit).add(amount.isNegative() ? -0.5 : 0.5).truncate().multiply(unit);
}

export function calculateSafeToSpend({ period, startDay, firstBalanceDate, categories, spentBeforeToday, spentToday, currencyFraction }: {
    period: SafeToSpendPeriod;
    startDay: number;
    firstBalanceDate: TextualYearMonthDay | null;
    categories: SafeToSpendCategory[];
    spentBeforeToday: Record<string, BigDecimal>;
    spentToday: Record<string, BigDecimal>;
    currencyFraction: number;
}): SafeToSpendResult {
    const budgetDays = getSafeToSpendBudgetDays(period, firstBalanceDate);
    const roundingUnit = AMOUNT_FACTOR / (10 ** currencyFraction);
    const items: SafeToSpendItem[] = [];
    let totalBudget: BigDecimal = BIG_DECIMAL_ZERO;
    let totalSpentBeforeToday: BigDecimal = BIG_DECIMAL_ZERO;
    let totalSpentToday: BigDecimal = BIG_DECIMAL_ZERO;

    for (const category of categories) {
        const categoryBudget = parseCategoryBudget(category.comment, startDay);

        if (!categoryBudget) {
            continue;
        }

        const beforeToday = spentBeforeToday[category.id] ?? BIG_DECIMAL_ZERO;
        const today = spentToday[category.id] ?? BIG_DECIMAL_ZERO;
        const spent = beforeToday.add(today);

        if (category.hidden && spent.isZero()) {
            continue;
        }

        // Transactions cannot use primary categories, so only the budgets of secondary categories can be compared with the expenses
        const budgetAmount = category.primary ? null : getCategoryBudgetAmount(categoryBudget, period, budgetDays);
        const budget = parseBigDecimal(budgetAmount ?? 0);
        const included = budgetAmount !== null;

        items.push({
            categoryId: category.id,
            budget: budget,
            dailyBudget: included && categoryBudget.dailyAmount !== undefined ? roundAmount(budget.divide(budgetDays), roundingUnit) : undefined,
            spent: spent,
            spentToday: today,
            remaining: budget.subtract(spent),
            overspent: included && spent.greaterThan(budget),
            special: categoryBudget.special,
            included: included,
            valid: categoryBudget.valid && included
        });

        if (included && !categoryBudget.special) {
            totalBudget = totalBudget.add(budget);
            totalSpentBeforeToday = totalSpentBeforeToday.add(beforeToday);
            totalSpentToday = totalSpentToday.add(today);
        }
    }

    const todayAllowance = roundAmount(totalBudget.subtract(totalSpentBeforeToday).divide(period.remainingDays), roundingUnit);
    const safeAmount = todayAllowance.subtract(totalSpentToday);

    return {
        items: items,
        totalBudget: totalBudget,
        totalSpentBeforeToday: totalSpentBeforeToday,
        totalSpentToday: totalSpentToday,
        todayAllowance: todayAllowance,
        safeAmount: safeAmount.isNegative() ? BIG_DECIMAL_ZERO : safeAmount
    };
}
