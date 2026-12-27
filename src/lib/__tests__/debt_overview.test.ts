import { describe, expect, test } from 'vitest';

import type { TransactionStatisticAssetTrendsResponseItem } from '@/models/transaction.ts';

import { getDebtSegments, getDebtShares, getHighestDebt, getPayoffProgress } from '@/lib/debt_overview.ts';

const shares = (...amounts: number[]) => getDebtShares(amounts.map((amount, index) => ({ id: `${index}`, amount })));
const day = (date: number, balances: Record<string, number>): TransactionStatisticAssetTrendsResponseItem => ({
    year: 2027, month: 1, day: date, items: Object.entries(balances).map(([accountId, balance]) => ({ accountId, accountOpeningBalance: '0', accountClosingBalance: balance.toString() }))
});

describe('getDebtShares', () => {
    test('puts the largest debt first and leaves out what is paid', () => {
        expect(shares(100, 0, 300, -50).map(({ id, percent }) => [id, percent])).toEqual([['2', 75], ['0', 25]]);
        expect(shares()).toEqual([]);
        expect(shares(0)).toEqual([]);
    });

    test('always adds up to 100', () => {
        for (const amounts of [[1, 1, 1], [1, 1, 1, 1, 1, 1, 1], [999, 1], [40, 25, 11, 6, 5, 4, 3, 3], [33, 33, 33, 1], [5]]) {
            expect(shares(...amounts).reduce((sum, item) => sum + item.percent, 0)).toBe(100);
        }
    });
});

describe('getDebtSegments', () => {
    test('puts small debts together', () => {
        const { segments, others } = getDebtSegments(shares(41, 25, 11, 6, 6, 4, 4, 3));

        expect(segments.map(item => item.percent)).toEqual([41, 25, 11]);
        expect(others?.ids).toHaveLength(5);
        expect(others?.percent).toBe(23);
        expect(others?.ratio).toBeCloseTo(23);
    });

    test('shows at most five debts', () => {
        const { segments, others } = getDebtSegments(shares(1, 1, 1, 1, 1, 1, 1));

        expect(segments).toHaveLength(5);
        expect(segments.reduce((sum, item) => sum + item.percent, others?.percent ?? 0)).toBe(100);
        expect(getDebtSegments(shares(5, 5)).others).toBeNull();
        expect(getDebtSegments([])).toEqual({ segments: [], others: null });
    });
});

describe('getHighestDebt', () => {
    const same = (_: string, amount: number) => amount;

    test('remembers the balance of accounts without transactions on a day', () => {
        expect(getHighestDebt([day(1, { a: -100, b: -50 }), day(2, { a: -80 }), day(3, { b: -90 }), day(4, { a: 0, b: 0 })], same)).toBe(170);
        expect(getHighestDebt([], same)).toBe(0);
    });

    test('sorts the days and ignores other accounts and overpaid debts', () => {
        expect(getHighestDebt([day(3, { a: -10 }), day(1, { a: -100, cash: -500, c: 40 })], (id, amount) => id === 'cash' ? null : amount)).toBe(100);
    });
});

describe('getPayoffProgress', () => {
    test('tells what is left until the next milestone', () => {
        expect(getPayoffProgress(100000, 100000)).toEqual({ percent: 0, milestone: 25, amountToMilestone: 25000 });
        expect(getPayoffProgress(100000, 75100)).toEqual({ percent: 24, milestone: 25, amountToMilestone: 100 });
        expect(getPayoffProgress(100000, 75000)).toEqual({ percent: 25, milestone: 50, amountToMilestone: 25000 });
        expect(getPayoffProgress(100000, 10000)).toEqual({ percent: 90, milestone: 100, amountToMilestone: 10000 });
        expect(getPayoffProgress(100000, 0)).toEqual({ percent: 100, milestone: 100, amountToMilestone: 0 });
    });

    test('has no cents in the amount', () => {
        expect(getPayoffProgress(1010, 1010)?.amountToMilestone).toBe(300);
    });

    test('starts again when the debts are higher than ever', () => {
        expect(getPayoffProgress(100000, 120000)).toEqual({ percent: 0, milestone: 25, amountToMilestone: 30000 });
        expect(getPayoffProgress(0, 0)).toBeNull();
    });
});
