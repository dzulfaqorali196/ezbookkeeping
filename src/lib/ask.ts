import { AMOUNT_FACTOR } from '@/consts/numeral.ts';

import { isInteger, isObject, isString } from './common.ts';

// The prompt template uses this text to tell a question from a custom chart script
export const ASK_PREFIX: string = 'ASK_DIFI';

export const ASK_INTENTS = ['spending', 'top_spending', 'income', 'budget_left', 'afford', 'balance', 'debt', 'next_installment', 'payoff'] as const;
export const ASK_RANGES = ['today', 'yesterday', 'last_7_days', 'this_period', 'last_period', 'this_month', 'last_month'] as const;

export type AskIntent = typeof ASK_INTENTS[number];
export type AskRange = typeof ASK_RANGES[number];

export interface AskName {
    readonly id: string;
    readonly name: string;
}

// AI only tells what is asked, the answer is calculated by the app
export interface AskQuery {
    readonly intent: AskIntent;
    readonly range: AskRange;
    readonly categoryId: string;
    readonly accountId: string;
    readonly amount: number;
}

const ASK_MAX_AMOUNT: number = 100000000000;
const AMOUNT_PATTERN: RegExp = /\d\s*(rb|ribu|k|jt|juta)\b|\d{4,}|\d\.\d{3}/i;
const QUESTION_PATTERN: RegExp = /^(berapa|brp|kapan|apakah|apa aja|boleh|bolehkah|bisa|bisakah|cukup|aman|gimana|bagaimana|how|when|what|can)\b|\b(berapa|brp|kapan|(aman|boleh|bisa|cukup|sanggup)\s+(ga|gak|nggak|ngga|enggak|tidak|kah))(\s+ya)?$/i;
// A payment notification may also contain such words, but it has an amount
const QUESTION_WITHOUT_AMOUNT_PATTERN: RegExp = /^(total|sisa|saldo|jatah|budget|hutangku|utangku)\b|\b(berapa|brp|kapan)\b/i;

// A question which is typed in the box for new transactions should not become a transaction
export function isQuestion(text: string): boolean {
    const question = text.trim();
    return question.endsWith('?') || QUESTION_PATTERN.test(question) || (QUESTION_WITHOUT_AMOUNT_PATTERN.test(question) && !AMOUNT_PATTERN.test(question));
}

// Only names are sent, no balances and no transactions
export function buildAskInput(categories: AskName[], accounts: AskName[], today: string): string {
    const toItems = (items: AskName[]) => items.map((item, index) => ({ id: index + 1, name: item.name }));
    return `${ASK_PREFIX}\n${JSON.stringify({ today, categories: toItems(categories), accounts: toItems(accounts) })}`;
}

// The response is written by AI, nothing in it is used when any part of it is invalid
export function parseAskQuery(response: string, categories: AskName[], accounts: AskName[]): AskQuery | null {
    let data: unknown;

    try {
        data = JSON.parse(response);
    } catch {
        return null;
    }

    if (!isObject(data)) {
        return null;
    }

    const { intent, range, category, account, amount } = data as Record<string, unknown>;
    const isEmpty = (value: unknown) => value === null || value === undefined;

    if (!isString(intent) || !(ASK_INTENTS as readonly string[]).includes(intent) || (!isEmpty(range) && !(ASK_RANGES as readonly unknown[]).includes(range))) {
        return null;
    }

    const categoryItem = isInteger(category) ? categories[category - 1] : undefined;
    const accountItem = isInteger(account) ? accounts[account - 1] : undefined;

    if ((!isEmpty(category) && !categoryItem) || (!isEmpty(account) && !accountItem) || (!isEmpty(amount) && (!isInteger(amount) || amount < 0 || amount > ASK_MAX_AMOUNT))) {
        return null;
    }

    if (intent === 'afford' && !(isInteger(amount) && amount > 0)) {
        return null;
    }

    return {
        intent: intent as AskIntent,
        range: isEmpty(range) ? 'this_period' : range as AskRange,
        categoryId: categoryItem?.id ?? '',
        accountId: accountItem?.id ?? '',
        amount: isInteger(amount) ? amount * AMOUNT_FACTOR : 0
    };
}
