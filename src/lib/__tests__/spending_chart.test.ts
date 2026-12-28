import { describe, expect, test } from 'vitest';

import { compareSpending, getSpendingPace, getSpendingShares } from '../spending_chart.ts';

describe('spending charts', () => {
    test('the last days are compared with the days before', () => {
        expect(compareSpending([10, 0, 20], [5, 5, 5])).toEqual({ total: 30, average: 10, change: 15 });
        expect(compareSpending([10, 0, 20], [0, 0, 0]).change).toBeNull();
        expect(compareSpending([], [])).toEqual({ total: 0, average: 0, change: null });
    });

    test('the budget is compared with an even use of it', () => {
        const pace = getSpendingPace([100, 0, 50], 3000, 30);
        expect(pace.points).toEqual([{ index: 1, total: 100 }, { index: 2, total: 100 }, { index: 3, total: 150 }]);
        expect(pace).toMatchObject({ spent: 150, expected: 300, projection: null, maximum: 3000 });
    });

    test('there is only a projection when enough days have passed', () => {
        expect(getSpendingPace([100, 100, 100, 100, 100], 3000, 30).projection).toBe(3000);
        expect(getSpendingPace([200, 200, 200, 200, 200], 3000, 30)).toMatchObject({ projection: 6000, maximum: 6000 });
        expect(getSpendingPace([1, 1, 1, 1, 1], 10, 5).projection).toBeNull();
        expect(getSpendingPace([], 0, 0)).toMatchObject({ expected: 0, projection: null, maximum: 1 });
    });

    test('the percentages add up to 100', () => {
        const shares = getSpendingShares([{ id: 'a', amount: 1 }, { id: 'b', amount: 1 }, { id: 'c', amount: 1 }]);
        expect(shares.map(share => share.percent)).toEqual([34, 33, 33]);
        expect(getSpendingShares([{ id: 'a', amount: 0 }])).toEqual([]);
    });
});
