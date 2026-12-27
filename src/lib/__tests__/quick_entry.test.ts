import { describe, expect, test } from 'vitest';

import { CategoryType } from '@/core/category.ts';
import type { TransactionCategory } from '@/models/transaction_category.ts';

import { addCategoryUsage, appendAmountDigits, getQuickCategories, parseCategoryUsage, removeLastAmountDigit } from '@/lib/quick_entry.ts';

const MAX = 999999999999999;

function category(id: string, others: Partial<TransactionCategory> = {}): TransactionCategory {
    return { id, name: id, type: CategoryType.Expense, comment: '', hidden: false, ...others } as TransactionCategory;
}

const primaryCategories = [
    category('needs', { subCategories: [category('food'), category('bus'), category('old', { hidden: true }), category('laundry')] }),
    category('hidden', { hidden: true, subCategories: [category('secret')] }),
    category('fun', { subCategories: [category('snacks'), category('sport'), category('debt', { comment: 'tipe=hutang' })] })
];
const ids = (usage: Record<string, number>, maxCount: number) => getQuickCategories(primaryCategories, usage, maxCount).categories.map(item => item.id);

describe('amount', () => {
    test('adds digits to the end', () => {
        expect(appendAmountDigits(0, '1', MAX)).toBe(100);
        expect(appendAmountDigits(100, '8', MAX)).toBe(1800);
        expect(appendAmountDigits(1800, '000', MAX)).toBe(1800000);
        expect(appendAmountDigits(0, '000', MAX)).toBe(0);
    });

    test('ignores digits which make the amount too large', () => {
        expect(appendAmountDigits(999999999999900, '9', MAX)).toBe(999999999999900);
        expect(appendAmountDigits(99999999999900, '000', MAX)).toBe(99999999999900);
    });

    test('removes the last digit, and decimals before that', () => {
        expect(removeLastAmountDigit(1800000)).toBe(180000);
        expect(removeLastAmountDigit(500)).toBe(0);
        expect(removeLastAmountDigit(0)).toBe(0);
        expect(removeLastAmountDigit(1250)).toBe(1200);
        expect(appendAmountDigits(1250, '5', MAX)).toBe(12500);
    });
});

describe('getQuickCategories', () => {
    test('shows every category when there is enough room', () => {
        expect(getQuickCategories(primaryCategories, {}, 5)).toEqual({ categories: expect.anything(), hasMore: false });
        expect(ids({ sport: 9 }, 5)).toEqual(['food', 'bus', 'laundry', 'snacks', 'sport']);
    });

    test('leaves one place for the other categories and keeps the order of the user', () => {
        expect(ids({}, 4)).toEqual(['food', 'bus', 'laundry']);
        expect(ids({ sport: 3, snacks: 1 }, 4)).toEqual(['food', 'snacks', 'sport']);
        expect(getQuickCategories(primaryCategories, {}, 4).hasMore).toBe(true);
    });

    test('works without categories', () => {
        expect(getQuickCategories(undefined, {}, 8)).toEqual({ categories: [], hasMore: false });
    });
});

describe('category usage', () => {
    test('counts and makes room for new habits', () => {
        expect(addCategoryUsage({ food: 1 }, 'food')).toEqual({ food: 2 });
        expect(addCategoryUsage({ food: 50, bus: 7, snacks: 1 }, 'food')).toEqual({ food: 25, bus: 3 });
    });

    test('ignores broken data', () => {
        for (const value of [null, '', 'x', '[]', 'null', '3', '{"food":"many","bus":-1,"sport":1.5}']) {
            expect(parseCategoryUsage(value)).toEqual({});
        }

        expect(parseCategoryUsage('{"food":3,"bus":null}')).toEqual({ food: 3 });
    });
});
