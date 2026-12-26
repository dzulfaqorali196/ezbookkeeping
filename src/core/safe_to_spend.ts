import type { BigDecimal } from './numeral.ts';
import type { TextualYearMonthDay } from './datetime.ts';

export interface SafeToSpendPeriod {
    readonly startTime: number;
    readonly endTime: number;
    readonly todayStartTime: number;
    readonly todayEndTime: number;
    readonly startDate: TextualYearMonthDay;
    readonly endDate: TextualYearMonthDay;
    readonly totalDays: number;
    readonly remainingDays: number; // including today, which is also the number of days until the next period starts
}

export interface CategoryBudget {
    readonly amount?: number; // amount for the whole period
    readonly dailyAmount?: number; // amount for each day of the period
    readonly periodAmounts: Record<string, number>; // amount for the period which starts on the specified date
    readonly special: boolean; // displayed, but not included in the amount which is safe to spend
    readonly valid: boolean;
}

export interface SafeToSpendCategory {
    readonly id: string;
    readonly comment: string;
    readonly primary: boolean;
    readonly hidden: boolean;
}

export interface SafeToSpendItem {
    readonly categoryId: string;
    readonly budget: BigDecimal;
    readonly dailyBudget?: BigDecimal;
    readonly spent: BigDecimal;
    readonly spentToday: BigDecimal;
    readonly remaining: BigDecimal;
    readonly overspent: boolean;
    readonly special: boolean;
    readonly included: boolean; // whether the budget can be read, the item only has a warning when it is false
    readonly valid: boolean;
}

export interface SafeToSpendResult {
    readonly items: SafeToSpendItem[];
    readonly totalBudget: BigDecimal;
    readonly totalSpentBeforeToday: BigDecimal;
    readonly totalSpentToday: BigDecimal;
    readonly todayAllowance: BigDecimal;
    readonly safeAmount: BigDecimal;
}
