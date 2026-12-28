import { getSpendingShares } from './spending_chart.ts';

export interface BudgetAllocationItem {
    readonly id: string;
    readonly budget: number;
    readonly spent: number;
    // Special budgets are not a part of the monthly budget
    readonly special: boolean;
}

export interface BudgetAllocation {
    readonly id: string;
    readonly budget: number;
    readonly spent: number;
    readonly special: boolean;
    readonly share: number;
    readonly usedPercent: number;
    readonly over: boolean;
}

// The largest budget comes first, special budgets come last. Categories without a budget are only shown when something was spent.
export function getBudgetAllocations(items: BudgetAllocationItem[]): BudgetAllocation[] {
    const visibleItems = items.filter(item => item.budget > 0 || item.spent > 0);
    const shares = new Map(getSpendingShares(visibleItems.filter(item => !item.special).map(item => ({ id: item.id, amount: item.budget }))).map(share => [share.id, share.percent]));

    return visibleItems.map(item => ({
        ...item,
        share: shares.get(item.id) ?? 0,
        usedPercent: item.budget > 0 ? Math.min(100, item.spent / item.budget * 100) : 100,
        over: item.spent > item.budget
    })).sort((a, b) => Number(a.special) - Number(b.special) || b.budget - a.budget || b.spent - a.spent);
}
