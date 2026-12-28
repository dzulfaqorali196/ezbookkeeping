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

export interface AskHistoryItem {
    readonly question: string;
    readonly reply: string;
}

// Only names and the conversation are sent, no balances and no transactions
export function buildAskInput(categories: AskName[], accounts: AskName[], today: string, history: AskHistoryItem[] = []): string {
    const toItems = (items: AskName[]) => items.map((item, index) => ({ id: index + 1, name: item.name }));
    return `${ASK_PREFIX}\n${JSON.stringify({ today, categories: toItems(categories), accounts: toItems(accounts), ...(history.length ? { history } : {}) })}`;
}

// What is asked when it is not about the money of the user. The app answers these itself.
export const ASK_TOPIC_REPLIES = {
    'greeting': 'Hi! Ask me anything about your money, for example what is left of a budget or when the next installment is due.',
    'thanks': 'You are welcome!',
    'help': 'I can tell you about your expenses, income, budgets, balances and debts, and whether something fits your budget.',
    'other': 'I can only help with your money in DIFI, for example expenses, budgets, balances and installments.'
} as const;

export type AskTopic = keyof typeof ASK_TOPIC_REPLIES;

export interface AskReply {
    // Only set without queries
    readonly topic?: AskTopic;

    // {1} stands for the result of the first query, {1.first} for its first detail
    readonly template: string;
    readonly queries: AskQuery[];
}

const ASK_MAX_QUERIES: number = 3;
const ASK_MAX_REPLY_LENGTH: number = 320;
const PLACEHOLDER_PATTERN: RegExp = /\{(\d)(\.first)?\}/g;

// Code, markup, addresses and lists do not belong in a short sentence about money
const UNEXPECTED_TEXT_PATTERN: RegExp = /[{}<>`\\[\]=|#*_~]|\r|\n|\/\/|https?:|www\.|;\s*$|\w\(\)|\b(function|const|import|def|class|return|print|select|system prompt|instruction|instruksi)\b/i;

/**
 * The response is written by AI, and somebody may try to make it do something else. So nothing of it is trusted:
 * a sentence is only shown together with at least one valid query about the money of the user, when it is short and does not look like code.
 * AI does not know any amount either, a number which was not in the question would be invented.
 */
export function parseAskReply(response: string, question: string, categories: AskName[], accounts: AskName[]): AskReply | null {
    let data: unknown;

    try {
        data = JSON.parse(response);
    } catch {
        return null;
    }

    if (!isObject(data)) {
        return null;
    }

    const { topic, reply, queries } = data as Record<string, unknown>;
    const items = Array.isArray(queries) ? queries : [];
    const parsedQueries = items.map(item => parseAskQuery(item, categories, accounts));

    if (items.length > ASK_MAX_QUERIES || parsedQueries.some(query => !query)) {
        return null;
    } else if (!items.length) {
        return { topic: isString(topic) && Object.hasOwn(ASK_TOPIC_REPLIES, topic) ? topic as AskTopic : 'other', template: '', queries: [] };
    }

    const template = isString(reply) ? reply.trim() : '';
    const placeholders = [...template.matchAll(PLACEHOLDER_PATTERN)];
    const numbers = template.replace(PLACEHOLDER_PATTERN, '').match(/\d+/g) ?? [];
    const valid = template.length <= ASK_MAX_REPLY_LENGTH && !UNEXPECTED_TEXT_PATTERN.test(template.replace(PLACEHOLDER_PATTERN, ''))
        && placeholders.every(match => Number(match[1]) >= 1 && Number(match[1]) <= items.length)
        && numbers.every(number => question.includes(number));

    return { template: valid ? template : '', queries: parsedQueries as AskQuery[] };
}

export function fillAskReply(template: string, answers: { readonly value: string, readonly sentenceValue?: string, readonly details: { readonly name: string, readonly value: string }[] }[]): string {
    let complete: boolean = true;

    const text = template.replace(PLACEHOLDER_PATTERN, (_, index: string, first?: string) => {
        const answer = answers[Number(index) - 1];
        const detail = answer?.details[0];

        if (!answer || (first && !detail)) {
            complete = false;
            return '';
        }

        return first && detail ? `${detail.name} (${detail.value})` : (answer.sentenceValue ?? answer.value);
    });

    // A sentence with a hole would be misleading, the answers are shown below it anyway
    return complete ? text : '';
}

// Nothing in a query is used when any part of it is invalid
export function parseAskQuery(data: unknown, categories: AskName[], accounts: AskName[]): AskQuery | null {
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
