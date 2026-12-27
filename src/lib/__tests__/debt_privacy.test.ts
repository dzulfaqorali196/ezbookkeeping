import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { InternalAxiosRequestConfig } from 'axios';

import type { AccountInfoResponse } from '@/models/account.ts';
import type { TransactionCategoryInfoResponse } from '@/models/transaction_category.ts';
import type { TransactionTagInfoResponse } from '@/models/transaction_tag.ts';

import { AccountCategory } from '@/core/account.ts';
import { CategoryType } from '@/core/category.ts';
import { TransactionType } from '@/core/transaction.ts';
import {
    ACCOUNTS_URL,
    CATEGORIES_URL,
    TAGS_URL,
    enableDebtPrivacy,
    findHiddenDebts,
    forgetResponses,
    getHiddenAccountCurrency,
    getHiddenNewDebtCategoryIds,
    hasHiddenSubCategories,
    getResultWithoutDebts,
    hideDebtsInResponse,
    isDebtText,
    isDebtsHidden,
    replayResponse,
    setDebtsHidden
} from '../debt_privacy.ts';

vi.hoisted(() => {
    const items: Map<string, string> = new Map();

    // The test environment is node
    Object.assign(globalThis, {
        localStorage: {
            getItem: (key: string) => items.get(key) ?? null,
            setItem: (key: string, value: string) => items.set(key, value),
            removeItem: (key: string) => items.delete(key),
            clear: () => items.clear()
        }
    });
});

function account(id: string, category: AccountCategory, currency: string = 'IDR', subAccounts?: AccountInfoResponse[]): AccountInfoResponse {
    return { id, name: id, category: category.type, currency, subAccounts, isLiability: category.isLiability || undefined } as AccountInfoResponse;
}

function category(id: string, name: string, type: CategoryType, comment: string = '', subCategories?: TransactionCategoryInfoResponse[]): TransactionCategoryInfoResponse {
    return { id, name, type, comment, subCategories, parentId: subCategories ? '0' : 'parent' } as TransactionCategoryInfoResponse;
}

const accounts: AccountInfoResponse[] = [
    account('friends', AccountCategory.DebtAccount, 'IDR', [account('friend', AccountCategory.DebtAccount)]),
    account('card', AccountCategory.CreditCard, 'USD'),
    account('bank', AccountCategory.CheckingAccount)
];
const categories: Record<number, TransactionCategoryInfoResponse[]> = {
    [CategoryType.Expense]: [
        category('daily', 'Harian', CategoryType.Expense, '', [category('food', 'Makan', CategoryType.Expense, 'budget=100000'), category('fees', 'Bunga pinjaman', CategoryType.Expense, 'budget=50000'), category('new', 'Lain', CategoryType.Expense, 'budget=1; tipe=hutang')])
    ],
    [CategoryType.Transfer]: [
        category('debts', 'Hutang', CategoryType.Transfer, '', [category('app', 'Aplikasi', CategoryType.Transfer)]),
        category('moves', 'Pindah', CategoryType.Transfer, '', [category('move', 'Antar rekening', CategoryType.Transfer)])
    ]
};
const tags = [{ id: 'debt tag', name: 'Cicilan' }, { id: 'trip', name: 'Liburan' }] as TransactionTagInfoResponse[];
const hidden = findHiddenDebts(accounts, categories, tags);

function transaction(id: string, type: TransactionType, categoryId: string, sourceAccountId: string, destinationAccountId: string = '0', comment: string = '') {
    return { id, type, categoryId, sourceAccountId, destinationAccountId, comment, sourceAmount: 100 };
}

const transactions = [
    transaction('meal', TransactionType.Expense, 'food', 'bank'),
    transaction('paid by a friend', TransactionType.Expense, 'food', 'friend'),
    transaction('new debt', TransactionType.Expense, 'new', 'friend'),
    transaction('payment', TransactionType.Transfer, 'move', 'bank', 'friend'),
    transaction('borrowed', TransactionType.Transfer, 'move', 'friend', 'bank'),
    transaction('mentioned', TransactionType.Expense, 'food', 'bank', '0', 'bayar hutang ke Budi')
];
const ids = (result: unknown) => (result as { id: string }[]).map(item => item.id);

describe('finding debts', () => {
    test('accounts with debts are hidden together with their sub-accounts', () => {
        expect([...hidden.accountIds].sort()).toEqual(['card', 'friend', 'friends']);
        expect(hidden.visibleAccountIds).toEqual({ IDR: 'bank' });
    });

    test('categories are found by their mark, their name or the name of their primary category', () => {
        expect(Object.keys(hidden.categories).sort()).toEqual(['app', 'debts', 'fees', 'new']);
    });

    test('texts', () => {
        for (const text of ['Hutang', 'bayar utangku', 'Cicilan motor', 'nyicil HP', 'paylater', 'SPayLater', 'My debts', 'pinjam uang Budi', 'dipinjemin Andi', 'angsuran motor', 'lunasin Budi', 'ditalangin dulu', 'Kartu Kredit']) {
            expect(isDebtText(text), text).toBe(true);
        }

        for (const text of ['', undefined, 'Piutang', 'Kecil', 'Makan siang', 'Bebek', 'Minuman', 'Talang air', 'Kartu Flazz', 'pembayaran listrik']) {
            expect(isDebtText(text), text).toBe(false);
        }
    });
});

describe('taking debts out of the responses', () => {
    test('accounts and categories', () => {
        expect(ids(getResultWithoutDebts(ACCOUNTS_URL, accounts, hidden))).toEqual(['bank']);

        const result = getResultWithoutDebts(CATEGORIES_URL, categories, hidden) as Record<number, TransactionCategoryInfoResponse[]>;
        expect(ids(result[CategoryType.Transfer])).toEqual(['moves']);
        expect(ids(result[CategoryType.Expense]?.[0]?.subCategories)).toEqual(['food']);
    });

    test('transactions of debts are not listed', () => {
        const result = getResultWithoutDebts('v1/transactions/list.json?count=50', { items: transactions, totalCount: 6, nextTimeSequenceId: 7 }, hidden) as { items: unknown, totalCount: number, nextTimeSequenceId: number };
        expect(ids(result.items)).toEqual(['meal']);
        expect(result.totalCount).toBe(1);
        expect(result.nextTimeSequenceId).toBe(7);
    });

    test('templates which pay debts are not offered', () => {
        const templates = [{ ...transactions[0], name: 'Makan' }, { ...transactions[3], name: 'Bulanan' }, { ...transactions[0], name: 'Cicilan' }];
        expect((getResultWithoutDebts('v1/transaction/templates/list.json?template_type=1', templates, hidden) as { name: string }[]).map(item => item.name)).toEqual(['Makan']);
    });

    test('what was bought with a debt stays an expense, money which was moved does not become one', () => {
        const items = transactions.map(({ id, categoryId, sourceAccountId, destinationAccountId }) => ({ id, categoryId, accountId: sourceAccountId, relatedAccountId: destinationAccountId === '0' ? undefined : destinationAccountId, amount: '100' }));
        const result = getResultWithoutDebts('v1/transactions/statistics.json?start_time=1', { startTime: 1, items }, hidden) as { items: { accountId: string }[] };
        expect(ids(result.items)).toEqual(['meal', 'paid by a friend', 'mentioned']);
        expect(result.items.every(item => item.accountId === 'bank')).toBe(true);

        const all = getResultWithoutDebts('v1/transactions/list/all.json?start_time=1', transactions, hidden) as { sourceAccountId: string, destinationAccountId: string }[];
        expect(ids(all)).toEqual(['meal', 'paid by a friend', 'mentioned']);
        expect(all.map(item => [item.sourceAccountId, item.destinationAccountId])).toEqual([['bank', '0'], ['bank', '0'], ['bank', '0']]);
    });

    test('the balances of debts are not in the asset trends', () => {
        expect(getResultWithoutDebts('v1/transactions/statistics/asset_trends.json', [{ year: 2027, items: [{ accountId: 'bank' }, { accountId: 'friend' }] }], hidden)).toEqual([{ year: 2027, items: [{ accountId: 'bank' }] }]);
    });

    test('what was bought with a debt in another currency keeps its account', () => {
        const result = getResultWithoutDebts('v1/transactions/statistics.json', { items: [{ accountId: 'card', categoryId: 'food', amount: '100' }] }, hidden) as { items: unknown[] };
        expect(result.items).toEqual([{ accountId: 'card', categoryId: 'food', amount: '100' }]);
    });

    test('transactions with a tag for debts are not listed', () => {
        const items = [{ ...transactions[0], tagIds: ['trip'] }, { ...transactions[0], id: 'tagged', tagIds: ['trip', 'debt tag'] }];
        expect(ids((getResultWithoutDebts('v1/transactions/list/by_month.json?year=2027', { items }, hidden) as { items: unknown }).items)).toEqual(['meal']);
        expect(ids(getResultWithoutDebts(TAGS_URL, tags, hidden))).toEqual(['trip']);
    });

    test('a recognized debt is refused instead of being recorded for another account', () => {
        const url = 'v1/llm/transactions/recognize_text.json';

        for (const recognized of [{ sourceAccountId: 'friend', categoryId: 'food' }, { sourceAccountId: 'bank', destinationAccountId: 'friend' }, { sourceAccountId: 'bank', categoryId: 'app' }]) {
            expect(() => getResultWithoutDebts(url, recognized, hidden)).toThrow();
        }

        expect(getResultWithoutDebts(url, { sourceAccountId: 'bank', categoryId: 'food' }, hidden)).toEqual({ sourceAccountId: 'bank', categoryId: 'food' });
    });
});

describe('responses of the server', () => {
    const fetch = vi.fn<(url: string) => Promise<unknown>>();
    const load = (url: string, result: unknown) => hideDebtsInResponse({ method: 'get', url }, { success: true, result }, fetch) as Promise<{ result: unknown }>;
    const list = async () => ids(((await load('v1/transactions/list.json?count=50', { items: transactions })).result as { items: unknown }).items);

    let serverAccounts: AccountInfoResponse[] = accounts;

    beforeEach(() => {
        serverAccounts = accounts;
        localStorage.clear();
        forgetResponses();
        fetch.mockImplementation(url => hideDebtsInResponse({ method: 'get', url }, { success: true, result: url === ACCOUNTS_URL ? serverAccounts : (url === TAGS_URL ? tags : categories) }, fetch));
        enableDebtPrivacy();
    });

    test('nothing is changed while debts are shown', async () => {
        expect(isDebtsHidden()).toBe(false);
        expect(await list()).toHaveLength(6);
        expect(fetch).not.toHaveBeenCalled();
    });

    test('the choice is still known after the app was closed', () => {
        setDebtsHidden(true);
        enableDebtPrivacy();
        expect(isDebtsHidden()).toBe(true);
        setDebtsHidden(false);
        enableDebtPrivacy();
        expect(isDebtsHidden()).toBe(false);
    });

    test('transactions wait until the debts are known', async () => {
        setDebtsHidden(true);
        expect(await list()).toEqual(['meal']);
        expect(fetch).toHaveBeenCalledTimes(3);
        expect(getHiddenNewDebtCategoryIds()).toEqual(['new']);
        expect(await list()).toEqual(['meal']);
        expect(fetch).toHaveBeenCalledTimes(3);
    });

    test('nothing is shown when the debts cannot be loaded', async () => {
        setDebtsHidden(true);
        await expect(hideDebtsInResponse({ method: 'get', url: 'v1/transactions/list.json' }, { success: true, result: { items: transactions } }, () => Promise.reject(new Error('offline')))).rejects.toThrow('offline');
    });

    test('the accounts are loaded again after something was saved', async () => {
        setDebtsHidden(true);
        await list();
        await hideDebtsInResponse({ method: 'post', url: 'v1/accounts/add.json' }, { success: true, result: {} }, fetch);
        fetch.mockClear();
        await list();
        expect(fetch.mock.calls.map(call => call[0])).toEqual([ACCOUNTS_URL]);
    });

    test('saving does not wait for anything else', async () => {
        setDebtsHidden(true);
        const saved = { success: true, result: transactions[0] };
        expect(await hideDebtsInResponse({ method: 'post', url: 'v1/transactions/add.json' }, saved, fetch)).toBe(saved);
        expect(fetch).not.toHaveBeenCalled();
    });

    test('a debt which was added on another device is found', async () => {
        setDebtsHidden(true);
        await list();
        serverAccounts = [...accounts, account('new card', AccountCategory.CreditCard)];
        const result = (await load('v1/transactions/list.json?count=50', { items: [transaction('unknown', TransactionType.Expense, 'food', '99')] })).result as { items: unknown };
        // An id which stays unknown is only looked up once
        expect(ids(result.items)).toEqual(['unknown']);
        fetch.mockClear();
        await load('v1/transactions/list.json?count=50', { items: [transaction('unknown', TransactionType.Expense, 'food', '99')] });
        expect(fetch).not.toHaveBeenCalled();

        serverAccounts = [...accounts, account('77', AccountCategory.CreditCard)];
        const later = (await load('v1/transactions/list.json?count=50', { items: [transaction('card', TransactionType.Expense, 'food', '77')] })).result as { items: unknown };
        expect(ids(later.items)).toEqual([]);
        expect(getHiddenAccountCurrency('77')).toBe('IDR');
    });

    test('responses which arrive together wait for the same load', async () => {
        setDebtsHidden(true);
        await list();
        fetch.mockClear();
        serverAccounts = [...accounts, account('88', AccountCategory.CreditCard)];
        const page = () => load('v1/transactions/list.json?count=50', { items: [transaction('card', TransactionType.Expense, 'food', '88')] });
        const results = await Promise.all([page(), page()]);
        expect(results.map(item => ids((item.result as { items: unknown }).items))).toEqual([[], []]);
        expect(fetch).toHaveBeenCalledTimes(2);
    });

    test('a debt is looked up again after the load has failed', async () => {
        setDebtsHidden(true);
        await list();
        const page = (request: (url: string) => Promise<unknown>) => hideDebtsInResponse({ method: 'get', url: 'v1/transactions/list.json' }, { success: true, result: { items: [transaction('card', TransactionType.Expense, 'food', '89')] } }, request);
        await expect(page(() => Promise.reject(new Error('offline')))).rejects.toThrow('offline');
        serverAccounts = [...accounts, account('89', AccountCategory.CreditCard)];
        expect(ids(((await page(fetch)) as { result: { items: unknown } }).result.items)).toEqual([]);
    });

    test('what was requested before the change does not arrive after it', async () => {
        const config = { method: 'get', url: 'v1/transactions/list.json?count=50' } as InternalAxiosRequestConfig;
        replayResponse(config);
        setDebtsHidden(true);
        await expect(hideDebtsInResponse(config, { success: true, result: { items: transactions } }, fetch)).rejects.toEqual({ processed: true });
    });

    test('a category with hidden sub-categories is not empty', async () => {
        setDebtsHidden(true);
        await list();
        expect(hasHiddenSubCategories('parent')).toBe(true);
        expect(hasHiddenSubCategories('daily')).toBe(false);
        setDebtsHidden(false);
        expect(hasHiddenSubCategories('parent')).toBe(false);
    });
});
