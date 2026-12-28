import { AMOUNT_FACTOR } from '@/consts/numeral.ts';

import { addMonths, isValidDate } from './installment.ts';

/**
 * A savings goal is written in the description of the account which the money is saved in, separated by semicolons:
 *   target=15000000 sampai 2027-12-01     how much has to be saved every month follows from the date
 *   target=15000000 nabung 500000         the date follows from what is saved every month
 */
export interface SavingsGoal {
    readonly amount: number;
    readonly date: string;
    readonly monthly: number;
}

export interface SavingsGoalProgress {
    readonly percent: number;
    readonly remaining: number;
    readonly reached: boolean;
    // The date of the goal has passed
    readonly late: boolean;
    readonly monthly: number;
    // Such as 2027-12
    readonly finishMonth: string;
}

const COMMENT_MAX_LENGTH: number = 255;
const MAX_MONTHS: number = 1200;
const MONTHLY_AMOUNT_UNIT: number = 1000 * AMOUNT_FACTOR;
const TEXTUAL_AMOUNT: string = '(\\d+|\\d{1,3}(?:\\.\\d{3})+)';
const GOAL_ITEM_PATTERN: RegExp = /^target\s*=/i;
const GOAL_PATTERN: RegExp = new RegExp(`^target\\s*=\\s*${TEXTUAL_AMOUNT}\\s+(?:sampai\\s+(\\d{4}-\\d{2}-\\d{2})|nabung\\s+${TEXTUAL_AMOUNT})$`, 'i');

function getItems(comment: string): string[] {
    return comment.split(/[;\r\n]+/).map(item => item.trim()).filter(item => !!item);
}

function parseAmount(text: string | undefined): number {
    const amount = parseInt((text ?? '0').replaceAll('.', ''), 10) * AMOUNT_FACTOR;
    return Number.isSafeInteger(amount) ? amount : 0;
}

export function parseSavingsGoal(comment: string): SavingsGoal | null {
    for (const item of getItems(comment)) {
        const match = GOAL_PATTERN.exec(item);
        const goal = match && { amount: parseAmount(match[1]), date: match[2] ?? '', monthly: parseAmount(match[3]) };

        if (goal && isValidSavingsGoal(goal)) {
            return goal;
        }
    }

    return null;
}

export function isValidSavingsGoal(goal: SavingsGoal): boolean {
    return goal.amount >= AMOUNT_FACTOR && (goal.date ? isValidDate(goal.date) : goal.monthly >= AMOUNT_FACTOR);
}

export function getCommentWithoutSavingsGoal(comment: string): string {
    return getItems(comment).filter(item => !GOAL_ITEM_PATTERN.test(item)).join('; ');
}

// Returns null when the description becomes too long
export function getCommentWithSavingsGoal(comment: string, goal: SavingsGoal | null): string | null {
    const otherText = getCommentWithoutSavingsGoal(comment);
    const goalText = goal ? `target=${Math.round(goal.amount / AMOUNT_FACTOR)} ${goal.date ? `sampai ${goal.date}` : `nabung ${Math.round(goal.monthly / AMOUNT_FACTOR)}`}` : '';
    const newComment = [otherText, goalText].filter(item => !!item).join('; ');

    return newComment.length <= COMMENT_MAX_LENGTH ? newComment : null;
}

// How many times something can be saved until the date, when it is saved once a month from now on
function getMonthsUntil(date: string, today: string): number {
    const months = (+date.substring(0, 4) - +today.substring(0, 4)) * 12 + (+date.substring(5, 7) - +today.substring(5, 7));
    return Math.max(1, addMonths(today, Math.max(0, months)) < date ? months + 1 : months);
}

export function getSavingsGoalProgress(goal: SavingsGoal, balance: number, today: string): SavingsGoalProgress {
    const remaining = Math.max(0, goal.amount - balance);
    const reached = remaining === 0;
    const percent = Math.max(0, Math.min(100, balance / goal.amount * 100));

    if (goal.date) {
        return {
            percent, remaining, reached,
            late: !reached && goal.date < today,
            // Rounded up, so the goal is not missed by a little
            monthly: Math.min(remaining, Math.ceil(remaining / getMonthsUntil(goal.date, today) / MONTHLY_AMOUNT_UNIT) * MONTHLY_AMOUNT_UNIT),
            finishMonth: goal.date.substring(0, 7)
        };
    }

    const months = Math.ceil(remaining / goal.monthly);

    return {
        percent, remaining, reached,
        late: false,
        monthly: goal.monthly,
        finishMonth: months <= MAX_MONTHS ? addMonths(today, months).substring(0, 7) : ''
    };
}
