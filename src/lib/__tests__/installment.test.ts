import { describe, expect, test } from 'vitest';

import {
    addMonths,
    calculatePayoff,
    getCommentWithInstallments,
    getCommentWithoutInstallments,
    getDaysUntil,
    getHighestMonthlyInstallments,
    getSuggestedMonthlyAmount,
    getPlansAfterPayment,
    getRemainingPlans,
    getUnpaidInstallments,
    isValidDate,
    parseInstallmentPlans
} from '../installment.ts';

const rp = (amount: number) => amount * 100;

describe('dates of installments', () => {
    test('keeps the day except in shorter months', () => {
        expect([0, 1, 2, 11, 12, 13].map(months => addMonths('2027-01-31', months))).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-12-31', '2028-01-31', '2028-02-29']);
        expect(addMonths('2026-12-10', 1)).toBe('2027-01-10');
    });

    test('checks dates and counts days', () => {
        expect(['2027-02-28', '2028-02-29', '2027-02-29', '2027-13-01', '2027-00-10', '2027-1-1', 'x', ''].map(isValidDate)).toEqual([true, true, false, false, false, false, false, false]);
        expect([getDaysUntil('2027-01-10', '2026-12-27'), getDaysUntil('2026-12-27', '2026-12-27'), getDaysUntil('2026-12-26', '2026-12-27')]).toEqual([14, 0, -1]);
    });
});

describe('installments in a description', () => {
    test('reads and writes them without losing other text', () => {
        const comment = 'limit 3 juta; cicilan=1.250.000 x2 mulai 2027-03-10;cicilan = 750000 x 1 mulai 2027-03-20';
        const plans = parseInstallmentPlans(comment);
        expect(plans).toEqual([{ amount: rp(1250000), count: 2, startDate: '2027-03-10' }, { amount: rp(750000), count: 1, startDate: '2027-03-20' }]);
        expect(getCommentWithoutInstallments(comment)).toBe('limit 3 juta');
        expect(getCommentWithInstallments(comment, plans)).toBe('limit 3 juta; cicilan=1250000 x2 mulai 2027-03-10; cicilan=750000 x1 mulai 2027-03-20');
        expect(getCommentWithInstallments(comment, [])).toBe('limit 3 juta');
        expect(parseInstallmentPlans(getCommentWithInstallments('', plans) as string)).toEqual(plans);
        expect(getCommentWithInstallments('x'.repeat(240), plans)).toBeNull();
    });

    test('skips what cannot be read', () => {
        expect(parseInstallmentPlans('cicilan=0 x2 mulai 2027-03-10; cicilan=5 x0 mulai 2027-03-10; cicilan=5 x999 mulai 2027-03-10; cicilan=5 x2 mulai 2027-02-30; cicilan 5; cicilan=1.50 x2 mulai 2027-01-01')).toEqual([]);
        expect(parseInstallmentPlans('')).toEqual([]);
    });
});

describe('unpaid installments', () => {
    const plans = parseInstallmentPlans('cicilan=1000 x3 mulai 2027-01-19; cicilan=5000 x1 mulai 2027-01-24');
    const show = (owed: number) => getUnpaidInstallments(plans, rp(owed)).map(item => `${item.date.substring(5)} ${item.amount / 100}`);

    test('payments settle the earliest installments first', () => {
        expect(show(8000)).toEqual(['01-19 1000', '01-24 5000', '02-19 1000', '03-19 1000']);
        expect(show(7000)).toEqual(['01-24 5000', '02-19 1000', '03-19 1000']);
        expect(show(6500)).toEqual(['01-24 4500', '02-19 1000', '03-19 1000']);
        expect(show(1000)).toEqual(['03-19 1000']);
        expect(show(0)).toEqual([]);
        expect(show(-50)).toEqual([]);
    });

    test('a debt which is larger than its installments keeps all of them', () => {
        expect(show(9000)).toHaveLength(4);
    });

    test('remaining plans have the same unpaid installments and no paid ones', () => {
        for (const comment of ['cicilan=1000 x3 mulai 2027-01-19; cicilan=5000 x1 mulai 2027-01-24', 'cicilan=700 x14 mulai 2027-01-31', 'cicilan=700 x3 mulai 2027-12-30; cicilan=300 x5 mulai 2027-12-02']) {
            const original = parseInstallmentPlans(comment);
            const total = original.reduce((sum, plan) => sum + plan.amount * plan.count, 0);

            for (let owed = 0; owed <= total; owed += rp(50)) {
                const remaining = getRemainingPlans(original, owed);
                const withoutPlan = (items: { date: string, amount: number }[]) => items.map(({ date, amount }) => `${date} ${amount}`).sort();
                expect(remaining.reduce((sum, plan) => sum + plan.amount * plan.count, 0)).toBe(owed);
                expect(withoutPlan(getUnpaidInstallments(remaining, owed)).map(item => item.substring(0, 7))).toEqual(withoutPlan(getUnpaidInstallments(original, owed)).map(item => item.substring(0, 7)));
            }
        }
    });
});

describe('payment of a debt with a part without a due date', () => {
    const plans = parseInstallmentPlans('cicilan=1000 x3 mulai 2027-01-31');

    test('removes the installments which were paid', () => {
        expect(getPlansAfterPayment(plans, rp(5000), rp(1000))).toEqual([{ amount: rp(1000), count: 1, startDate: '2027-02-28' }, { amount: rp(1000), count: 1, startDate: '2027-03-31' }]);
        expect(getPlansAfterPayment(plans, rp(5000), rp(400))?.[0]).toEqual({ amount: rp(600), count: 1, startDate: '2027-01-31' });
        expect(getPlansAfterPayment(plans, rp(5000), rp(4000))).toEqual([]);
    });

    test('a later purchase does not make paid installments due again', () => {
        const paid = getPlansAfterPayment(plans, rp(3000), rp(1000));
        expect(getUnpaidInstallments(paid, rp(2000 + 5000)).map(item => item.date)).toEqual(['2027-02-28', '2027-03-31']);
        // Paid in a way which did not change the plans
        expect(getUnpaidInstallments(getPlansAfterPayment(plans, rp(1000), 0), rp(1000 + 5000)).map(item => item.date)).toEqual(['2027-03-31']);
    });

    test('nothing changes without a payment, and no plan stays without a debt', () => {
        expect(getPlansAfterPayment(plans, rp(3000), 0)).toEqual(plans);
        expect(getPlansAfterPayment(plans, rp(9000), 0)).toEqual(plans);
        expect(getPlansAfterPayment(plans, rp(-100), rp(100))).toEqual([]);
        expect(getPlansAfterPayment([], rp(2000), rp(1000))).toEqual([]);
    });

    test('the highest month does not include what was left over from earlier months', () => {
        expect(getHighestMonthlyInstallments(getUnpaidInstallments(parseInstallmentPlans('cicilan=300 x6 mulai 2027-01-10; cicilan=50 x1 mulai 2027-03-01'), rp(1850)), '2027-01')).toBe(rp(350));
        expect(getHighestMonthlyInstallments([], '2027-01')).toBe(0);
    });

    test('suggests an amount which is enough for the plan, also when installments are due before its first month', () => {
        const unpaid = getUnpaidInstallments(parseInstallmentPlans('cicilan=1000000 x5 mulai 2026-12-28'), rp(5000000));
        const highestDue = getHighestMonthlyInstallments(unpaid, '2027-01');

        expect(highestDue).toBe(rp(2000000));
        expect(calculatePayoff([{ id: '1', owed: rp(5000000), installments: unpaid }], getSuggestedMonthlyAmount(highestDue), '2027-01').months.some(month => month.shortage > 0)).toBe(false);
        expect(getSuggestedMonthlyAmount(0)).toBe(rp(1000000));
        expect(getSuggestedMonthlyAmount(rp(1000001))).toBe(rp(1500000));
    });
});

describe('payoff', () => {
    const debt = (id: string, owed: number, comment: string = '') => ({ id, owed: rp(owed), installments: getUnpaidInstallments(parseInstallmentPlans(comment), rp(owed)) });

    test('pays what is due first, then the smallest debt', () => {
        const result = calculatePayoff([debt('big', 900), debt('small', 200), debt('app', 300, 'cicilan=100 x3 mulai 2027-01-10')], rp(400), '2027-01');
        expect(result.months.map(item => [item.month, item.due / 100, item.remaining / 100, item.payments.map(payment => `${payment.id} ${payment.amount / 100}`).join(', ')])).toEqual([
            ['2027-01', 100, 1000, 'big 100, small 200, app 100'],
            ['2027-02', 100, 600, 'big 300, app 100'],
            ['2027-03', 100, 200, 'big 300, app 100'],
            ['2027-04', 0, 0, 'big 200']
        ]);
        expect(result).toMatchObject({ finished: true, finishMonths: { small: '2027-01', app: '2027-03', big: '2027-04' } });
    });

    test('does not pay installments before their month', () => {
        const result = calculatePayoff([debt('app', 200, 'cicilan=100 x2 mulai 2027-03-15')], rp(1000), '2027-01');
        expect(result.months.map(item => item.remaining / 100)).toEqual([200, 200, 100, 0]);
    });

    test('shows the shortage and carries it over', () => {
        const result = calculatePayoff([debt('app', 300, 'cicilan=300 x1 mulai 2027-01-10')], rp(100), '2027-01');
        expect(result.months.map(item => [item.due / 100, item.shortage / 100])).toEqual([[300, 200], [200, 100], [100, 0]]);
    });

    test('overdue installments are due in the first month, and every payment adds up', () => {
        const debts = [debt('a', 750, 'cicilan=250 x2 mulai 2026-10-31'), debt('b', 1234), debt('paid', 0)];
        const result = calculatePayoff(debts, rp(300), '2027-01');
        expect(result.months[0]?.due).toBe(rp(500));
        expect(result.months.flatMap(item => item.payments).reduce((sum, item) => sum + item.amount, 0)).toBe(rp(1984));
        expect(Object.keys(result.finishMonths).sort()).toEqual(['a', 'b']);
    });

    test('ends when nothing is paid', () => {
        expect(calculatePayoff([debt('a', 100)], 0, '2027-01')).toMatchObject({ finished: false, finishMonths: {} });
        expect(calculatePayoff([], rp(100), '2027-01')).toEqual({ months: [], finished: true, finishMonths: {} });
    });
});
