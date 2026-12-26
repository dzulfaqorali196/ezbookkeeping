import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import moment from 'moment-timezone';

import { getSafeToSpendPeriod, parseCategoryBudget } from '../safe_to_spend.ts';
import {
    type BudgetPlanCategory,
    type BudgetPlanContext,
    getCategoryPlanBudget,
    getPeriodBudgetAmount,
    moveBudget,
    buildBudgetPlanInput,
    parseBudgetPlan,
    updateBudgetComment
} from '../budget_plan.ts';

describe('budget plan', () => {
    let context: BudgetPlanContext;

    beforeEach(() => {
        moment.tz.setDefault('Asia/Jakarta');
        context = { period: getSafeToSpendPeriod(moment('2026-12-26').unix(), 25), budgetDays: 30, startDay: 25 };
    });

    afterEach(() => {
        moment.tz.setDefault();
    });

    const categories: BudgetPlanCategory[] = [
        { id: '901', name: 'Makan', comment: 'budget-harian=40000', spent: 2500000 },
        { id: '902', name: 'Hobi', comment: 'budget=300000; 2026-12-25=100000', spent: 0 },
        { id: '903', name: 'Kado', comment: 'budget=0; tipe=khusus', spent: 0 },
        { id: '904', name: 'Baru', comment: 'catatan', spent: 0 }
    ];
    const plan = (data: unknown) => parseBudgetPlan(JSON.stringify(data), categories, context);
    const update = (comment: string, amount: number, daily: boolean, scope: 'period' | 'always') => updateBudgetComment(comment, { amount: amount * 100, daily }, scope, context);

    test('sends amounts in rupiah and the budget of the current period', () => {
        const input = buildBudgetPlanInput(categories, context);
        const data = JSON.parse(input.substring('BUDGET_PLAN\n'.length));

        expect(input.startsWith('BUDGET_PLAN\n')).toBe(true);
        expect(data).toMatchObject({ periodStart: '2026-12-25', periodEnd: '2027-01-24', daysInPeriod: 30, remainingDays: 30, currentTotal: 1300000 });
        expect(data.categories).toEqual([
            { id: 1, name: 'Makan', unit: 'per_day', budget: 40000, periodBudget: 1200000, spentInPeriod: 25000, special: false },
            { id: 2, name: 'Hobi', unit: 'per_period', budget: 100000, periodBudget: 100000, spentInPeriod: 0, special: false },
            { id: 3, name: 'Kado', unit: 'per_period', budget: 0, periodBudget: 0, spentInPeriod: 0, special: true },
            { id: 4, name: 'Baru', unit: 'per_period', budget: null, periodBudget: 0, spentInPeriod: 0, special: false }
        ]);
        expect(input).not.toContain('901');
    });

    test('reads the changes and skips amounts which are not changed', () => {
        expect(plan({ scope: 'period', summary: ' ok ', changes: [{ id: 1, amount: 35000 }, { id: 2, amount: 100000 }, { id: 4, amount: 50000 }] })).toEqual({
            scope: 'period',
            summary: 'ok',
            changes: [
                { categoryId: '901', oldAmount: 4000000, amount: 3500000, daily: true },
                { categoryId: '904', oldAmount: null, amount: 5000000, daily: false }
            ]
        });
    });

    test.each([
        null, [], 'text', {}, { scope: 'period' }, { scope: 'forever', changes: [] },
        { scope: 'period', changes: [{ id: 5, amount: 1 }] }, { scope: 'period', changes: [{ id: 0, amount: 1 }] },
        { scope: 'period', changes: [{ id: '1', amount: 1 }] }, { scope: 'period', changes: [{ id: 1, amount: -1 }] },
        { scope: 'period', changes: [{ id: 1, amount: '35000' }] }, { scope: 'period', changes: [{ id: 1, amount: 1.5 }] },
        { scope: 'period', changes: [{ id: 1, amount: 1e15 }] }, { scope: 'period', changes: [{ id: 1, amount: 1 }, { id: 1, amount: 2 }] },
        { scope: 'period', changes: [{ id: 2, amount: 1 }, null] }
    ])('rejects the whole plan %j', data => {
        expect(plan(data)).toBeNull();
    });

    test('rejects a plan whose total is not the requested one', () => {
        // 1200000 + 100000 = 1300000 before the changes
        expect(plan({ scope: 'period', targetTotal: 1250000, changes: [{ id: 2, amount: 50000 }] })?.changes.length).toBe(1);
        expect(plan({ scope: 'period', targetTotal: 1250000, changes: [{ id: 2, amount: 60000 }] })).toBeNull();
        expect(plan({ scope: 'period', targetTotal: 1150000, changes: [{ id: 1, amount: 35000 }] })?.changes.length).toBe(1);
        expect(plan({ scope: 'period', targetTotal: null, changes: [{ id: 2, amount: 60000 }] })?.changes.length).toBe(1);
    });

    test('rejects text which is not JSON', () => {
        expect(parseBudgetPlan('maaf, tidak bisa', categories, context)).toBeNull();
    });

    test('changes only the current period', () => {
        expect(update('budget=300000; 2027-01-25=250000', 150000, false, 'period')).toBe('budget=300000; 2026-12-25=150000; 2027-01-25=250000');
        expect(update('budget=300000; 2026-12-25=100000; tipe=khusus', 150000, false, 'period')).toBe('budget=300000; 2026-12-25=150000; tipe=khusus');
        expect(update('budget-harian=50000', 40000, true, 'period')).toBe('budget-harian=50000; 2026-12-25=1200000');
        expect(update('catatan', 50000, false, 'period')).toBe('budget=0; 2026-12-25=50000; catatan');
    });

    test('changes the budget permanently, including the current period', () => {
        expect(update('budget=300000; 2026-12-25=100000; 2027-01-25=250000', 200000, false, 'always')).toBe('budget=200000; 2027-01-25=250000');
        expect(update('Budget-Harian = 50.000', 45000, true, 'always')).toBe('budget-harian=45000');
        expect(update('', 50000, false, 'always')).toBe('budget=50000');
        expect(update('budget=abc', 50000, false, 'always')).toBe('budget=50000');
    });

    test('the new description is read back as the same amount', () => {
        for (const scope of ['period', 'always'] as const) {
            for (const { comment } of categories) {
                const daily = comment.startsWith('budget-harian');
                const newComment = update(comment, 41000, daily, scope) as string;

                expect(parseCategoryBudget(newComment, 25)?.valid).toBe(true);
                expect(getCategoryPlanBudget(newComment, context)).toEqual({ amount: 4100000, daily });
            }
        }
    });

    test('removes past periods when the description is too long and never cuts it', () => {
        const past = Array.from({ length: 24 }, (_, index) => `${2025 + Math.floor(index / 12)}-${String(index % 12 + 1).padStart(2, '0')}-25=100000`).slice(0, 23).join('; ');

        expect(update(`budget=300000; ${past}`, 150000, false, 'period')).toBe('budget=300000; 2026-12-25=150000');
        expect(update(`budget=300000; ${'x'.repeat(240)}`, 150000, false, 'period')).toBeNull();
    });

    test('moves a part of the budget and keeps the total exactly the same', () => {
        for (const [source, target, amount] of [['budget-harian=40000', 'budget=300000; 2026-12-25=100000', 50000], ['budget=300000', 'catatan', 1], ['budget-harian=33333', 'budget-harian=1000', 12345], ['budget=5000; tipe=khusus', '', 5000]] as [string, string, number][]) {
            const moved = moveBudget(source, target, amount * 100, context);
            expect(moved).not.toBeNull();
            expect(getPeriodBudgetAmount(moved!.source, context)).toBe(getPeriodBudgetAmount(source, context) - amount * 100);
            expect(getPeriodBudgetAmount(moved!.target, context)).toBe(getPeriodBudgetAmount(target, context) + amount * 100);
            expect(parseCategoryBudget(moved!.source, 25)?.valid).toBe(true);
            expect(parseCategoryBudget(moved!.target, 25)?.valid).toBe(true);
        }

        expect(moveBudget('budget-harian=40000', 'budget=300000; tipe=khusus', 50000 * 100, context)).toEqual({ source: 'budget-harian=40000; 2026-12-25=1150000', target: 'budget=300000; 2026-12-25=350000; tipe=khusus' });
    });

    test('moving the amount back restores the budgets, and later periods never change', () => {
        const moved = moveBudget('budget-harian=40000', 'budget=300000', 7700 * 100, context)!;
        const restored = moveBudget(moved.target, moved.source, 7700 * 100, context)!;
        const nextPeriod = { ...context, period: getSafeToSpendPeriod(moment('2027-02-01').unix(), 25), budgetDays: 31 };

        expect([getPeriodBudgetAmount(restored.target, context), getPeriodBudgetAmount(restored.source, context)]).toEqual([120000000, 30000000]);
        expect([getPeriodBudgetAmount(moved.source, nextPeriod), getPeriodBudgetAmount(moved.target, nextPeriod)]).toEqual([124000000, 30000000]);
    });

    test('rejects amounts which cannot be moved', () => {
        for (const amount of [0, -100, 150, 1.5, NaN, 30000100]) {
            expect(moveBudget('budget=300000', 'budget=1', amount, context)).toBeNull();
        }

        expect(moveBudget('catatan', 'budget=1', 100, context)).toBeNull();
        expect(moveBudget('budget=300000', 'x'.repeat(250), 100, context)).toBeNull();
    });
});
