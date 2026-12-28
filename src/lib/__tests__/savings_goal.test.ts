import { describe, expect, test } from 'vitest';

import { getCommentWithSavingsGoal, getSavingsGoalProgress, parseSavingsGoal } from '../savings_goal.ts';

describe('parseSavingsGoal', () => {
    test('reads a goal with a date or with a monthly amount', () => {
        expect(parseSavingsGoal('catatan; target=15000000 sampai 2027-12-01')).toStrictEqual({ amount: 1500000000, date: '2027-12-01', monthly: 0 });
        expect(parseSavingsGoal('Target = 15.000.000 nabung 500.000')).toStrictEqual({ amount: 1500000000, date: '', monthly: 50000000 });
    });

    test('ignores what cannot be a goal', () => {
        for (const comment of ['', 'target', 'target=0 nabung 1000', 'target=1000 nabung 0', 'target=1000', 'target=1000 sampai 2027-02-30', 'target=1000 sampai besok', 'target=99999999999999999999 nabung 1000', 'targetku=1000 nabung 10']) {
            expect(parseSavingsGoal(comment), comment).toBeNull();
        }
    });
});

describe('getCommentWithSavingsGoal', () => {
    test('replaces, adds and removes the goal and keeps the other text', () => {
        const comment = getCommentWithSavingsGoal('catatan; target=1000 nabung 100; lain', { amount: 200000, date: '2027-12-01', monthly: 0 });
        expect(comment).toBe('catatan; lain; target=2000 sampai 2027-12-01');
        expect(getCommentWithSavingsGoal(comment as string, null)).toBe('catatan; lain');
        expect(getCommentWithSavingsGoal('', { amount: 200000, date: '', monthly: 10000 })).toBe('target=2000 nabung 100');
    });

    test('returns null when it is too long', () => {
        expect(getCommentWithSavingsGoal('a'.repeat(250), { amount: 200000, date: '', monthly: 10000 })).toBeNull();
    });
});

describe('getSavingsGoalProgress', () => {
    const until = (date: string, amount: number = 120000000) => ({ amount, date, monthly: 0 });

    test('divides what is left by the months which are left, rounded up', () => {
        expect(getSavingsGoalProgress(until('2027-12-29'), 0, '2026-12-29')).toMatchObject({ percent: 0, remaining: 120000000, monthly: 10000000, late: false, reached: false, finishMonth: '2027-12' });
        // One day more is one month more
        expect(getSavingsGoalProgress(until('2027-12-30'), 0, '2026-12-29').monthly).toBe(9300000);
        expect(getSavingsGoalProgress(until('2027-01-05'), 0, '2026-12-29').monthly).toBe(120000000);
        expect(getSavingsGoalProgress(until('2026-12-29'), 119950000, '2026-12-29').monthly).toBe(50000);
    });

    test('knows when the date has passed', () => {
        expect(getSavingsGoalProgress(until('2026-12-28'), 60000000, '2026-12-29')).toMatchObject({ late: true, percent: 50, monthly: 60000000 });
        expect(getSavingsGoalProgress(until('2026-12-28'), 120000000, '2026-12-29')).toMatchObject({ late: false, reached: true, remaining: 0 });
    });

    test('estimates the month from what is saved every month', () => {
        const goal = { amount: 120000000, date: '', monthly: 50000000 };
        expect(getSavingsGoalProgress(goal, 0, '2026-12-31')).toMatchObject({ finishMonth: '2027-03', monthly: 50000000 });
        expect(getSavingsGoalProgress(goal, 200000000, '2026-12-31')).toMatchObject({ reached: true, percent: 100, finishMonth: '2026-12' });
        expect(getSavingsGoalProgress({ ...goal, amount: 1e15, monthly: 100 }, 0, '2026-12-31').finishMonth).toBe('');
    });

    test('a negative balance is not a negative progress', () => {
        expect(getSavingsGoalProgress(until('2027-12-29'), -1000, '2026-12-29')).toMatchObject({ percent: 0, remaining: 120001000 });
    });
});
