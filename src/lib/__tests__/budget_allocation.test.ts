import { describe, expect, test } from 'vitest';

import { getBudgetAllocations } from '../budget_allocation.ts';

describe('the parts of the monthly budget', () => {
    test('add up to 100 percent without special budgets', () => {
        const items = getBudgetAllocations([
            { id: 'fun', budget: 100, spent: 150, special: false },
            { id: 'gift', budget: 900, spent: 0, special: true },
            { id: 'food', budget: 300, spent: 75, special: false },
            { id: 'server', budget: 0, spent: 25, special: false },
            { id: 'unused', budget: 0, spent: 0, special: false }
        ]);

        expect(items.map(item => [item.id, item.share, item.usedPercent, item.over])).toEqual([
            ['food', 75, 25, false], ['fun', 25, 100, true], ['server', 0, 100, true], ['gift', 0, 0, false]
        ]);
    });

    test('there is nothing to share without a budget', () => {
        expect(getBudgetAllocations([])).toEqual([]);
    });
});
