// The numbers behind the spending charts. Amounts are plain numbers here, they are only compared and drawn.

export interface SpendingComparison {
    readonly total: number;
    readonly average: number;
    // The difference to the days before, null when nothing was recorded then
    readonly change: number | null;
}

export function compareSpending(amounts: number[], previousAmounts: number[]): SpendingComparison {
    const sum = (items: number[]) => items.reduce((total, amount) => total + amount, 0);
    const total = sum(amounts);
    const previousTotal = sum(previousAmounts);

    return {
        total: total,
        average: amounts.length ? total / amounts.length : 0,
        change: previousTotal > 0 ? total - previousTotal : null
    };
}

export interface SpendingPace {
    readonly points: { readonly index: number, readonly total: number }[];
    readonly spent: number;
    // What would have been spent until today when the budget is used evenly
    readonly expected: number;
    readonly projection: number | null;
    readonly maximum: number;
}

const MIN_DAYS_FOR_PROJECTION: number = 5;

/**
 * How fast the budget of a period is used.
 * @param amounts the amounts of every day from the first one until today
 * @param days all days of the period for which the budget is meant
 */
export function getSpendingPace(amounts: number[], budget: number, days: number): SpendingPace {
    const elapsedDays = Math.min(amounts.length, days);
    const points: { index: number, total: number }[] = [];
    let spent: number = 0;

    amounts.forEach((amount, index) => {
        spent += amount;
        points.push({ index: index + 1, total: spent });
    });

    const projection = elapsedDays >= MIN_DAYS_FOR_PROJECTION && elapsedDays < days ? spent / elapsedDays * days : null;

    return {
        points: points,
        spent: spent,
        expected: days > 0 ? budget * elapsedDays / days : 0,
        projection: projection,
        maximum: Math.max(budget, spent, projection ?? 0, 1)
    };
}

export interface SpendingShare {
    readonly id: string;
    readonly amount: number;
    readonly percent: number;
}

// The percentages are whole numbers which add up to 100, the largest remainders are rounded up
export function getSpendingShares(items: { readonly id: string, readonly amount: number }[]): SpendingShare[] {
    const total = items.reduce((sum, item) => sum + item.amount, 0);

    if (total <= 0) {
        return [];
    }

    const shares = items.map(item => ({ item, exact: item.amount / total * 100 }));
    const missing = 100 - shares.reduce((sum, share) => sum + Math.floor(share.exact), 0);
    const roundedUp = new Set([...shares].sort((a, b) => (b.exact % 1) - (a.exact % 1)).slice(0, missing).map(share => share.item.id));

    return shares.map(({ item, exact }) => ({ id: item.id, amount: item.amount, percent: Math.floor(exact) + (roundedUp.has(item.id) ? 1 : 0) }));
}
