import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import moment from 'moment-timezone';

import type { SafeToSpendCategory } from '@/core/safe_to_spend.ts';

import { parseBigDecimal } from '../numeral.ts';
import {
    parseSafeToSpendDate,
    getSafeToSpendPeriod,
    getSafeToSpendBudgetDays,
    parseCategoryBudget,
    calculateSafeToSpend
} from '../safe_to_spend.ts';

const START_DAY: number = 25;

// Amounts in this file are in rupiah, the stored amounts are 100 times larger
function toStored(amounts: Record<string, number>) {
    return Object.fromEntries(Object.entries(amounts).map(([id, amount]) => [id, parseBigDecimal(amount * 100)]));
}

function category(id: string, comment: string, others?: Partial<SafeToSpendCategory>): SafeToSpendCategory {
    return { id, comment, primary: false, hidden: false, ...others };
}

function calculate(date: string, categories: SafeToSpendCategory[], spentBeforeToday: Record<string, number> = {}, spentToday: Record<string, number> = {}, firstBalanceDate: string = '') {
    const result = calculateSafeToSpend({
        period: getSafeToSpendPeriod(moment(`${date}T15:30:00`).unix(), START_DAY),
        startDay: START_DAY,
        firstBalanceDate: parseSafeToSpendDate(firstBalanceDate),
        categories: categories,
        spentBeforeToday: toStored(spentBeforeToday),
        spentToday: toStored(spentToday),
        currencyFraction: 0
    });

    return {
        items: result.items,
        budget: result.totalBudget.toDoubleNumber() / 100,
        allowance: result.todayAllowance.toDoubleNumber() / 100,
        safe: result.safeAmount.toDoubleNumber() / 100
    };
}

describe.each(['Asia/Jakarta', 'UTC', 'America/New_York'])('safe to spend in %s', timezone => {
    beforeEach(() => {
        moment.tz.setDefault(timezone);
    });

    afterEach(() => {
        moment.tz.setDefault();
    });

    test.each([
        // today, start, end, total days, remaining days
        ['2026-12-24', '2026-11-25', '2026-12-24', 30, 1],
        ['2026-12-25', '2026-12-25', '2027-01-24', 31, 31],
        ['2026-12-26', '2026-12-25', '2027-01-24', 31, 30],
        ['2027-01-01', '2026-12-25', '2027-01-24', 31, 24],
        ['2027-01-24', '2026-12-25', '2027-01-24', 31, 1],
        ['2027-02-28', '2027-02-25', '2027-03-24', 28, 25],
        ['2027-03-14', '2027-02-25', '2027-03-24', 28, 11],
        ['2028-02-29', '2028-02-25', '2028-03-24', 29, 25],
        ['2027-03-31', '2027-03-25', '2027-04-24', 31, 25]
    ])('period on %s is from %s to %s', (today, startDate, endDate, totalDays, remainingDays) => {
        const period = getSafeToSpendPeriod(moment(`${today}T23:59:59`).unix(), START_DAY);

        expect(period).toMatchObject({ startDate, endDate, totalDays, remainingDays });
        expect(period.startTime).toBe(moment(`${startDate}T00:00:00`).unix());
        expect(period.endTime).toBe(moment(`${endDate}T23:59:59`).unix());
        expect(period.todayStartTime).toBe(moment(`${today}T00:00:00`).unix());
        expect(period.todayEndTime).toBe(moment(`${today}T23:59:59`).unix());
    });

    test('period can start on the first and the 28th day of a month', () => {
        expect(getSafeToSpendPeriod(moment('2027-02-15').unix(), 1)).toMatchObject({ startDate: '2027-02-01', endDate: '2027-02-28', remainingDays: 14 });
        expect(getSafeToSpendPeriod(moment('2027-02-27').unix(), 28)).toMatchObject({ startDate: '2027-01-28', endDate: '2027-02-27', remainingDays: 1 });
    });

    test('daily budget only counts the days since the first balance date', () => {
        const first = getSafeToSpendPeriod(moment('2026-12-28').unix(), START_DAY);
        const second = getSafeToSpendPeriod(moment('2027-01-25').unix(), START_DAY);

        expect(getSafeToSpendBudgetDays(first, '2026-12-26')).toBe(30);
        expect(getSafeToSpendBudgetDays(first, '2026-12-25')).toBe(31);
        expect(getSafeToSpendBudgetDays(first, null)).toBe(31);
        expect(getSafeToSpendBudgetDays(second, '2026-12-26')).toBe(31);
    });

    test('daily budget and period budget are added up in the first period', () => {
        const categories = [category('food', 'budget-harian=40000'), category('fun', 'budget=100000')];

        expect(calculate('2026-12-26', categories, {}, {}, '2026-12-26').budget).toBe(1300000);
        expect(calculate('2026-12-26', categories).budget).toBe(1340000);
    });
});

describe('safe to spend amount', () => {
    beforeEach(() => {
        moment.tz.setDefault('Asia/Jakarta');
    });

    afterEach(() => {
        moment.tz.setDefault();
    });

    const all = [category('all', 'budget=2450000')];

    test('divides the budget by the remaining days', () => {
        expect(calculate('2026-12-26', all)).toMatchObject({ allowance: 81667, safe: 81667 });
    });

    test('expenses of today are subtracted from the allowance of today', () => {
        expect(calculate('2026-12-26', all, {}, { all: 50000 })).toMatchObject({ allowance: 81667, safe: 31667 });
    });

    test('expenses before today lower the allowance of the remaining days', () => {
        // (2450000 - 50000) / 29 = 82758.6
        expect(calculate('2026-12-27', all, { all: 50000 })).toMatchObject({ allowance: 82759, safe: 82759 });
    });

    test('is never negative', () => {
        expect(calculate('2026-12-26', all, {}, { all: 90000 }).safe).toBe(0);
        expect(calculate('2027-01-24', all, { all: 2500000 })).toMatchObject({ allowance: -50000, safe: 0 });
    });

    test('keeps the fraction of the currencies which have one', () => {
        const result = calculateSafeToSpend({
            period: getSafeToSpendPeriod(moment('2026-12-26').unix(), START_DAY), startDay: START_DAY, firstBalanceDate: null,
            categories: [category('all', 'budget=100')], spentBeforeToday: {}, spentToday: {}, currencyFraction: 2
        });

        expect(result.todayAllowance.toString()).toBe('333');
    });

    test('special categories are listed but not included', () => {
        const result = calculate('2026-12-26', [...all, category('gift', 'budget=500000; tipe=khusus')], { gift: 200000 }, { gift: 10000 });

        expect(result).toMatchObject({ budget: 2450000, safe: 81667 });
        expect(result.items[1]).toMatchObject({ categoryId: 'gift', special: true, overspent: false, valid: true });
        expect(result.items[1]?.remaining.toDoubleNumber()).toBe(29000000);
    });

    test('overspent categories are marked and lower the amount', () => {
        const result = calculate('2026-12-26', [category('a', 'budget=300000'), category('b', 'budget=10000')], {}, { b: 15000 });

        // 310000 / 30 = 10333.3, minus 15000
        expect(result).toMatchObject({ allowance: 10333, safe: 0 });
        expect(result.items.map(item => item.overspent)).toEqual([false, true]);
        expect(calculate('2026-12-26', [category('b', 'budget=10000')], {}, { b: 10000 }).items[0]?.overspent).toBe(false);
    });

    test('a refund recorded as a negative expense gives the budget back', () => {
        expect(calculate('2026-12-26', all, {}, { all: -10000 }).safe).toBe(91667);
    });

    test('uses the amount for the specified period', () => {
        const categories = [category('fun', 'budget=300000; 2027-01-25=250000')];

        expect(calculate('2027-01-24', categories).budget).toBe(300000);
        expect(calculate('2027-01-25', categories).budget).toBe(250000);
        expect(calculate('2027-02-24', categories).budget).toBe(250000);
        expect(calculate('2027-02-25', categories).budget).toBe(300000);
    });

    test('the daily amount follows the amount for the specified period', () => {
        const daily = (comment: string) => (calculate('2026-12-26', [category('food', comment)], {}, {}, '2026-12-26').items[0]?.dailyBudget?.toDoubleNumber() ?? 0) / 100;

        expect(daily('budget-harian=50000')).toBe(50000);
        expect(daily('budget-harian=50000; 2026-12-25=1200000')).toBe(40000);
    });

    test('ignores categories without budget and hidden categories without expenses', () => {
        const hidden = category('hidden', 'budget=100000', { hidden: true });

        expect(calculate('2026-12-26', [category('none', 'catatan biasa'), category('empty', ''), hidden], { none: 5000 }).items).toEqual([]);
        expect(calculate('2026-12-26', [hidden], { hidden: 5000 }).items.length).toBe(1);
    });

    test('invalid budgets only have a warning', () => {
        const result = calculate('2026-12-26', [...all, category('bad', 'budget=abc'), category('primary', 'budget=900000', { primary: true })], { bad: 70000 });

        expect(result).toMatchObject({ budget: 2450000, safe: 81667 });
        expect(result.items.slice(1).map(item => [item.valid, item.included, item.overspent])).toEqual([[false, false, false], [false, false, false]]);
    });
});

describe('parse category budget', () => {
    test.each([
        ['budget=150000', { amount: 15000000, valid: true, special: false }],
        ['budget=0', { amount: 0, valid: true }],
        ['budget-harian=50000', { dailyAmount: 5000000, amount: undefined, valid: true }],
        ['budget=0; tipe=khusus', { amount: 0, special: true, valid: true }],
        ['budget=300000; 2026-12-25=100000; 2027-01-25=250000', { amount: 30000000, periodAmounts: { '2026-12-25': 10000000, '2027-01-25': 25000000 }, valid: true }],
        ['  Budget = 1.500.000 ;\n TIPE = Khusus ; ', { amount: 150000000, special: true, valid: true }],
        ['jatah bulanan; budget=5000', { amount: 500000, valid: true }]
    ])('reads "%s"', (comment, expected) => {
        expect(parseCategoryBudget(comment, START_DAY)).toMatchObject(expected);
    });

    test.each([
        'budget', 'budget 150000', 'budget=', 'budget=abc', 'budget=-5000', 'budget=1,5', 'budget=1.50', 'budget=99999999999999999999',
        'budget=5000; tipe=lain', 'budget=5000; budget=6000', 'budget=5000; 2027-01-26=1', 'budget=5000; 2027-13-25=1', 'budget=5000; jatah=1',
        'budget=5000; budget-harian=100', '=; budget=1; ===', 'budget-mingguan=5000'
    ])('marks "%s" as invalid', comment => {
        expect(parseCategoryBudget(comment, START_DAY)?.valid).toBe(false);
    });

    test.each(['', 'makan siang', 'https://example.com/?a=1', 'budgeting'])('ignores "%s"', comment => {
        expect(parseCategoryBudget(comment, START_DAY)).toBeNull();
    });

    test('dates have to exist', () => {
        expect(parseSafeToSpendDate(' 2026-12-26 ')).toBe('2026-12-26');
        expect(['', '2027-02-30', '26-12-2026', '2026-1-5', 'besok'].map(parseSafeToSpendDate)).toEqual([null, null, null, null, null]);
    });
});
