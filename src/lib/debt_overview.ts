import type { TransactionStatisticAssetTrendsResponseItem } from '@/models/transaction.ts';

import { AMOUNT_FACTOR } from '@/consts/numeral.ts';

// Smaller parts of the bar have no room for their percentage
const SEGMENT_MIN_PERCENT: number = 8;
const SEGMENT_MAX_COUNT: number = 5;
const MILESTONES: number[] = [25, 50, 75, 100];

export interface DebtShare {
    readonly id: string;
    readonly ratio: number; // 0 - 100, not rounded
    readonly percent: number; // rounded, the total is always 100
}

export interface DebtSegment {
    readonly ids: string[];
    readonly ratio: number;
    readonly percent: number;
}

export interface PayoffProgress {
    readonly percent: number;
    readonly milestone: number;
    readonly amountToMilestone: number;
}

// Largest first. The percentages are rounded together, because seven rounded numbers easily add up to 101.
export function getDebtShares(debts: { id: string, amount: number }[]): DebtShare[] {
    const open = debts.filter(debt => debt.amount > 0).sort((a, b) => b.amount - a.amount);
    const total = open.reduce((sum, debt) => sum + debt.amount, 0);
    const shares = open.map(debt => ({ id: debt.id, ratio: debt.amount / total * 100, percent: Math.floor(debt.amount / total * 100) }));
    const missing = 100 - shares.reduce((sum, share) => sum + share.percent, 0);

    for (const share of [...shares].sort((a, b) => (b.ratio - b.percent) - (a.ratio - a.percent)).slice(0, shares.length ? missing : 0)) {
        share.percent++;
    }

    return shares;
}

export function getDebtSegments(shares: DebtShare[]): { segments: DebtSegment[], others: DebtSegment | null } {
    const large = shares.filter(share => share.percent >= SEGMENT_MIN_PERCENT).slice(0, SEGMENT_MAX_COUNT);
    const small = shares.filter(share => !large.includes(share));

    return {
        segments: large.map(share => ({ ids: [share.id], ratio: share.ratio, percent: share.percent })),
        others: small.length ? {
            ids: small.map(share => share.id),
            ratio: small.reduce((sum, share) => sum + share.ratio, 0),
            percent: small.reduce((sum, share) => sum + share.percent, 0)
        } : null
    };
}

// The highest total at the end of a day. The balances of an account stay the same on the days which are not in the list.
export function getHighestDebt(days: TransactionStatisticAssetTrendsResponseItem[], convert: (accountId: string, amount: number) => number | null): number {
    const debts: Record<string, number> = {};
    let highest: number = 0;

    for (const day of [...days].sort((a, b) => a.year - b.year || a.month - b.month || a.day - b.day)) {
        for (const item of day.items) {
            const amount = convert(item.accountId, -parseInt(item.accountClosingBalance, 10));

            if (amount !== null) {
                debts[item.accountId] = Math.max(0, amount);
            }
        }

        highest = Math.max(highest, Object.values(debts).reduce((sum, amount) => sum + amount, 0));
    }

    return highest;
}

// What has been paid is compared with the time when the debts were highest, a new debt makes the percentage smaller again
export function getPayoffProgress(highest: number, current: number): PayoffProgress | null {
    const start = Math.max(highest, current);

    if (start <= 0) {
        return null;
    }

    const percent = Math.min(100, Math.floor((start - current) / start * 100));
    const milestone = MILESTONES.find(item => (start - current) / start * 100 < item) ?? 100;

    return { percent, milestone, amountToMilestone: Math.max(0, Math.ceil((current - start * (100 - milestone) / 100) / AMOUNT_FACTOR) * AMOUNT_FACTOR) };
}
