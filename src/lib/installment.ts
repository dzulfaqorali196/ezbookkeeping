import { AMOUNT_FACTOR } from '@/consts/numeral.ts';

// Dates are texts such as 2027-01-10, so they can be compared directly. Amounts are in the stored unit.

export interface InstallmentPlan {
    readonly amount: number;
    readonly count: number;
    readonly startDate: string;
}

export interface Installment {
    readonly date: string;
    readonly amount: number;
    readonly plan: number;
}

export interface PayoffDebt {
    readonly id: string;
    readonly owed: number;
    readonly installments: Installment[];
}

export interface PayoffMonth {
    readonly month: string;
    readonly due: number;
    readonly payments: { readonly id: string, readonly amount: number }[];
    readonly shortage: number;
    readonly remaining: number;
}

export interface Payoff {
    readonly months: PayoffMonth[];
    readonly finished: boolean;
    readonly finishMonths: Record<string, string>;
}

export const INSTALLMENT_MAX_COUNT: number = 360;

const COMMENT_MAX_LENGTH: number = 255;
const REMINDER_DAYS: number = 14;
const REMINDER_MAX_COUNT: number = 3;
const PAYOFF_AMOUNT_UNIT: number = 500000 * AMOUNT_FACTOR;
const PAYOFF_MAX_MONTHS: number = 240;
const PLAN_PATTERN: RegExp = /^cicilan\s*=\s*(\d+|\d{1,3}(?:\.\d{3})+)\s*x\s*(\d{1,3})\s+mulai\s+(\d{4}-\d{2}-\d{2})$/i;

function getDaysInMonth(year: number, month: number): number {
    return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export function isValidDate(date: string): boolean {
    const [, year, month, day] = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date) ?? [];
    return !!year && +year >= 1970 && +(month as string) >= 1 && +(month as string) <= 12 && +(day as string) >= 1 && +(day as string) <= getDaysInMonth(+year, +(month as string));
}

// The day is kept, except in shorter months. The 31st is followed by the 28th and then by the 31st again.
export function addMonths(date: string, months: number): string {
    const [year, month, day] = date.split('-').map(Number) as [number, number, number];
    const index = year * 12 + month - 1 + months;
    const newYear = Math.floor(index / 12);
    const newMonth = index % 12 + 1;

    return [newYear.toString().padStart(4, '0'), newMonth.toString().padStart(2, '0'), Math.min(day, getDaysInMonth(newYear, newMonth)).toString().padStart(2, '0')].join('-');
}

export function getDaysUntil(date: string, today: string): number {
    return Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86400000);
}

// The next one is always included, so it is clear that the reminders work
export function getNextInstallments<T extends { readonly daysLeft: number }>(installments: T[]): T[] {
    return installments.filter((item, index) => index === 0 || item.daysLeft <= REMINDER_DAYS).slice(0, REMINDER_MAX_COUNT);
}

function getCommentItems(comment: string): string[] {
    return comment.split(/[;\r\n]+/).map(item => item.trim()).filter(item => !!item);
}

/**
 * The installments of a debt are written in the description of its account, separated by semicolons:
 *   cicilan=150000 x6 mulai 2027-01-10
 */
export function parseInstallmentPlans(comment: string): InstallmentPlan[] {
    const plans: InstallmentPlan[] = [];

    for (const item of getCommentItems(comment)) {
        const [, textualAmount, textualCount, startDate] = PLAN_PATTERN.exec(item) ?? [];

        if (!textualAmount || !textualCount || !startDate || !isValidDate(startDate)) {
            continue;
        }

        const amount = parseInt(textualAmount.replaceAll('.', ''), 10) * AMOUNT_FACTOR;
        const count = parseInt(textualCount, 10);

        if (amount > 0 && Number.isSafeInteger(amount * count) && count > 0 && count <= INSTALLMENT_MAX_COUNT) {
            plans.push({ amount, count, startDate });
        }
    }

    return plans;
}

export function getCommentWithoutInstallments(comment: string): string {
    return getCommentItems(comment).filter(item => !/^cicilan\s*=/i.test(item)).join('; ');
}

// Returns null when the description becomes too long
export function getCommentWithInstallments(comment: string, plans: InstallmentPlan[]): string | null {
    const items = plans.map(plan => `cicilan=${Math.round(plan.amount / AMOUNT_FACTOR)} x${plan.count} mulai ${plan.startDate}`);
    const otherText = getCommentWithoutInstallments(comment);
    const newComment = [...(otherText ? [otherText] : []), ...items].join('; ');

    return newComment.length <= COMMENT_MAX_LENGTH ? newComment : null;
}

/**
 * What has been paid is not saved anywhere, it follows from the balance: payments settle the earliest installments first.
 * A debt which is larger than its installments has a part without a due date.
 */
export function getUnpaidInstallments(plans: InstallmentPlan[], owed: number): Installment[] {
    const installments: Installment[] = plans.flatMap((plan, planIndex) => Array.from({ length: plan.count }, (_, index) => ({
        date: addMonths(plan.startDate, index),
        amount: plan.amount,
        plan: planIndex
    }))).sort((a, b) => a.date.localeCompare(b.date) || a.plan - b.plan);

    let paid = Math.max(0, installments.reduce((total, item) => total + item.amount, 0) - Math.max(0, owed));
    const unpaid: Installment[] = [];

    for (const item of installments) {
        const settled = Math.min(paid, item.amount);
        paid -= settled;

        if (item.amount > settled) {
            unpaid.push({ ...item, amount: item.amount - settled });
        }
    }

    return unpaid;
}

// The same unpaid installments without the paid ones, it is saved before a new debt is added to an account which has installments
export function getRemainingPlans(plans: InstallmentPlan[], owed: number): InstallmentPlan[] {
    const unpaid = getUnpaidInstallments(plans, owed);
    const remaining: InstallmentPlan[] = [];

    plans.forEach((plan, planIndex) => {
        const items = unpaid.filter(item => item.plan === planIndex);
        const partial = items.find(item => item.amount !== plan.amount);
        const whole = items.filter(item => item !== partial);

        if (partial) {
            remaining.push({ amount: partial.amount, count: 1, startDate: partial.date });
        }

        if (whole[0]) {
            // The original day is used, so the 31st does not become the 28th for good
            const day = plan.startDate.substring(8);
            const date = `${whole[0].date.substring(0, 8)}${day}`;
            const startsInShorterMonth = !isValidDate(date);

            if (startsInShorterMonth) {
                remaining.push({ amount: plan.amount, count: 1, startDate: whole[0].date });
                whole.shift();
            }

            if (whole[0]) {
                remaining.push({ amount: plan.amount, count: whole.length, startDate: startsInShorterMonth ? whole[0].date : date });
            }
        }
    });

    return remaining;
}

/**
 * The balance no longer tells what has been paid when a debt grows, so the paid installments are removed from the plans whenever
 * a payment is saved (with its amount) and before the debt grows (with 0). A new part of the debt then has no due date.
 */
export function getPlansAfterPayment(plans: InstallmentPlan[], owed: number, amount: number): InstallmentPlan[] {
    const scheduled = plans.reduce((total, plan) => total + plan.amount * plan.count, 0);
    return getRemainingPlans(plans, Math.max(0, Math.min(owed, scheduled) - amount));
}

/**
 * Every month the installments which are due are paid first. The rest goes to debts without a due date, the smallest one first,
 * so debts are finished as early as possible. Interest is not known, so it is not included.
 */
export function calculatePayoff(debts: PayoffDebt[], monthlyAmount: number, startMonth: string): Payoff {
    const states = debts.filter(debt => debt.owed > 0).map(debt => {
        const installments = debt.installments.map(item => ({ ...item }));
        const scheduled = installments.reduce((total, item) => total + item.amount, 0);
        return { id: debt.id, installments, flexible: Math.max(0, debt.owed - scheduled) };
    });
    const months: PayoffMonth[] = [];
    const finishMonths: Record<string, string> = {};
    const getRemaining = () => states.reduce((total, state) => total + state.flexible + state.installments.reduce((sum, item) => sum + item.amount, 0), 0);

    for (let index = 0; index < PAYOFF_MAX_MONTHS && getRemaining() > 0; index++) {
        const month = addMonths(`${startMonth}-01`, index).substring(0, 7);
        const payments: Record<string, number> = {};
        const dueItems = states.flatMap(state => state.installments.filter(item => item.date.substring(0, 7) <= month).map(item => ({ state, item })))
            .sort((a, b) => a.item.date.localeCompare(b.item.date));
        const due = dueItems.reduce((total, { item }) => total + item.amount, 0);
        let available = monthlyAmount;

        for (const { state, item } of dueItems) {
            const amount = Math.min(available, item.amount);
            item.amount -= amount;
            available -= amount;
            payments[state.id] = (payments[state.id] ?? 0) + amount;
        }

        for (const state of [...states].filter(item => item.flexible > 0).sort((a, b) => a.flexible - b.flexible)) {
            const amount = Math.min(available, state.flexible);
            state.flexible -= amount;
            available -= amount;
            payments[state.id] = (payments[state.id] ?? 0) + amount;
        }

        for (const state of states) {
            state.installments = state.installments.filter(item => item.amount > 0);

            if (!state.installments.length && state.flexible <= 0 && !finishMonths[state.id]) {
                finishMonths[state.id] = month;
            }
        }

        months.push({
            month: month,
            due: due,
            payments: states.map(state => ({ id: state.id, amount: payments[state.id] ?? 0 })).filter(payment => payment.amount > 0),
            shortage: Math.max(0, due - monthlyAmount),
            remaining: getRemaining()
        });
    }

    return { months, finished: getRemaining() <= 0, finishMonths };
}

// The highest total of the installments in one month, those from before the first month of the plan are paid in that month
export function getHighestMonthlyInstallments(installments: Installment[], startMonth: string): number {
    const months: Record<string, number> = {};

    for (const { date, amount } of installments) {
        const month = date.substring(0, 7) < startMonth ? startMonth : date.substring(0, 7);
        months[month] = (months[month] ?? 0) + amount;
    }

    return Math.max(0, ...Object.values(months));
}

// Enough for the installments of the most expensive month is a useful start when the user has not chosen an amount
export function getSuggestedMonthlyAmount(highestDue: number): number {
    return Math.max(PAYOFF_AMOUNT_UNIT * 2, Math.ceil(highestDue / PAYOFF_AMOUNT_UNIT) * PAYOFF_AMOUNT_UNIT);
}
