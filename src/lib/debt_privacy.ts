import { ref } from 'vue';
import type { InternalAxiosRequestConfig } from 'axios';

import type { ApiResponse } from '@/core/api.ts';
import { AccountCategory } from '@/core/account.ts';
import { CategoryType } from '@/core/category.ts';

import type { AccountInfoResponse } from '@/models/account.ts';
import type { RecognizedTransactionResponse } from '@/models/large_language_model.ts';
import type { TransactionCategoryInfoResponse } from '@/models/transaction_category.ts';
import type { TransactionTagInfoResponse } from '@/models/transaction_tag.ts';
import type { TransactionTemplateInfoResponse } from '@/models/transaction_template.ts';
import type {
    TransactionInfoResponse,
    TransactionStatisticResponseItem,
    TransactionUnreconciledCountItem
} from '@/models/transaction.ts';

import { values } from '@/core/base.ts';

// Everything about debts can be left out of the app, so it can be used while others are watching.
// It is taken out of the responses of the server, so a page never gets something which it would have to hide.

const STORAGE_KEY: string = 'ebk_simple_view';
const MAX_REMEMBERED_RESPONSES: number = 40;

export const ACCOUNTS_URL: string = 'v1/accounts/list.json?visible_only=false';
export const CATEGORIES_URL: string = 'v1/transaction/categories/list.json';
export const TAGS_URL: string = 'v1/transaction/tags/list.json';

const REMEMBERED_URL_PATTERN: RegExp = /^v1\/(accounts\/list|transactions?\/)/;
const RECOGNITION_URL_PATTERN: RegExp = /^v1\/llm\/transactions\//;
const USED_ID_PATTERN: RegExp = /"(?:sourceAccountId|destinationAccountId|accountId|relatedAccountId|categoryId)":"(\d+)"/g;
const DEBT_TEXT_PATTERN: RegExp = /\b(h?utang\w*|(di|men)?cicil\w*|nyicil\w*|\w*(pinj|minj)[ae]m\w*|(di|meng|ng)?angsur\w*|(di|me)?lunasi\w*|pelunasan|(di|me|n)?talang(i|in|an)|nalangin|kartu kredit|credit cards?|\w*paylater|debts?|loans?|installments?|repayments?)\b/i;
const DEBT_CATEGORY_MARK_PATTERN: RegExp = /(^|[;\r\n])\s*tipe\s*=\s*(hutang|pinjaman)\s*($|[;\r\n])/i;
const NEW_DEBT_CATEGORY_MARK_PATTERN: RegExp = /(^|[;\r\n])\s*tipe\s*=\s*hutang\s*($|[;\r\n])/i;

export interface HiddenDebts {
    readonly accountIds: Set<string>;
    readonly currencies: Record<string, string>;
    // The first account with this currency which stays visible
    readonly visibleAccountIds: Record<string, string>;
    readonly categories: Record<string, TransactionCategoryInfoResponse>;
    readonly categoryIds: Set<string>;
    readonly tagIds: Set<string>;
}

interface ViewRequestConfig extends InternalAxiosRequestConfig {
    // The view for which something was requested
    viewNumber?: number;
}

type Fetch = (url: string) => Promise<unknown>;

const enabled = ref<boolean>(false);
const debtsHidden = ref<boolean>(false);
const hiddenCategories = ref<Record<string, TransactionCategoryInfoResponse>>({});
const responses: Map<string, unknown> = new Map();
const loadingUrls: Map<string, Promise<unknown>> = new Map();
const missingIds: Set<string> = new Set();
let hiddenCurrencies: Record<string, string> = {};
let viewNumber: number = 0;
let replaying: boolean = false;

// The choice is kept on the device, so it is the same when the app is opened again
export function enableDebtPrivacy(): void {
    enabled.value = true;
    debtsHidden.value = localStorage.getItem(STORAGE_KEY) === '1';
}

export function isDebtsHidden(): boolean {
    return debtsHidden.value;
}

export function setDebtsHidden(hidden: boolean): void {
    debtsHidden.value = hidden;
    viewNumber++;
    loadingUrls.clear();

    if (hidden) {
        localStorage.setItem(STORAGE_KEY, '1');
    } else {
        localStorage.removeItem(STORAGE_KEY);
        hiddenCategories.value = {};
    }
}

export function isDebtText(text: string | undefined): boolean {
    return !!text && DEBT_TEXT_PATTERN.test(text);
}

// The budget and the expenses have to be the same whether debts are hidden or not
export function getHiddenExpenseCategories(): TransactionCategoryInfoResponse[] {
    return debtsHidden.value ? [...values(hiddenCategories.value)].filter(category => category.type === CategoryType.Expense) : [];
}

export function getHiddenNewDebtCategoryIds(): string[] {
    return getHiddenExpenseCategories().filter(isNewDebtCategoryResponse).map(category => category.id);
}

// Something which was bought with a debt has the account of the debt when no other account has the same currency
export function getHiddenAccountCurrency(accountId: string): string | undefined {
    return debtsHidden.value ? hiddenCurrencies[accountId] : undefined;
}

// A category which looks empty may still have sub-categories for debts
export function hasHiddenSubCategories(categoryId: string): boolean {
    return debtsHidden.value && [...values(hiddenCategories.value)].some(category => category.parentId === categoryId);
}

function isNewDebtCategoryResponse(category: TransactionCategoryInfoResponse): boolean {
    return category.type === CategoryType.Expense && NEW_DEBT_CATEGORY_MARK_PATTERN.test(category.comment);
}

function isLiabilityAccount(account: AccountInfoResponse): boolean {
    return account.isLiability ?? AccountCategory.valueOf(account.category)?.isLiability ?? false;
}

export function findHiddenDebts(accounts: AccountInfoResponse[], categories: Record<number, TransactionCategoryInfoResponse[]>, tags: TransactionTagInfoResponse[]): HiddenDebts {
    const accountIds: Set<string> = new Set();
    const currencies: Record<string, string> = {};
    const visibleAccountIds: Record<string, string> = {};
    const allHiddenCategories: Record<string, TransactionCategoryInfoResponse> = {};
    const categoryIds: Set<string> = new Set();

    for (const account of accounts) {
        const hidden = isLiabilityAccount(account);

        for (const item of [account, ...(account.subAccounts ?? [])]) {
            currencies[item.id] = item.currency;

            if (hidden) {
                accountIds.add(item.id);
            } else if (!item.subAccounts?.length) {
                visibleAccountIds[item.currency] ??= item.id;
            }
        }
    }

    for (const primaryCategory of [...values(categories)].flat()) {
        const primaryHidden = isDebtCategory(primaryCategory);

        for (const category of [primaryCategory, ...(primaryCategory.subCategories ?? [])]) {
            categoryIds.add(category.id);

            if (primaryHidden || isDebtCategory(category)) {
                allHiddenCategories[category.id] = category;
            }
        }
    }

    return { accountIds, currencies, visibleAccountIds, categories: allHiddenCategories, categoryIds, tagIds: new Set(tags.filter(tag => isDebtText(tag.name)).map(tag => tag.id)) };
}

function isDebtCategory(category: TransactionCategoryInfoResponse): boolean {
    return isDebtText(category.name) || DEBT_CATEGORY_MARK_PATTERN.test(category.comment);
}

function isAboutDebt(transaction: TransactionInfoResponse, hidden: HiddenDebts): boolean {
    return hidden.accountIds.has(transaction.sourceAccountId) || hidden.accountIds.has(transaction.destinationAccountId)
        || !!hidden.categories[transaction.categoryId] || isDebtText(transaction.comment) || !!transaction.tagIds?.some(tagId => hidden.tagIds.has(tagId));
}

// Something which was bought with a debt is still an expense. It is counted for another account, because the debt account is unknown to the pages.
function getExpensesWithoutDebts<T extends { readonly accountId: string, readonly categoryId: string, readonly relatedAccountId?: string }>(items: T[], hidden: HiddenDebts): T[] {
    const ret: T[] = [];

    for (const item of items) {
        const category = hidden.categories[item.categoryId];

        const hiddenAccount = hidden.accountIds.has(item.accountId);
        const transfer = !!item.relatedAccountId && item.relatedAccountId !== '0';

        if ((transfer && (hiddenAccount || hidden.accountIds.has(item.relatedAccountId as string))) || (category && (category.type === CategoryType.Transfer || isNewDebtCategoryResponse(category)))) {
            continue;
        }

        if (!hiddenAccount) {
            ret.push(item);
            continue;
        }

        ret.push({ ...item, accountId: hidden.visibleAccountIds[hidden.currencies[item.accountId] ?? ''] ?? item.accountId });
    }

    return ret;
}

// Without its account a recognized debt would look like money of another account, so it has to be recorded while debts are shown
function getRecognizedWithoutDebts(recognized: RecognizedTransactionResponse, hidden: HiddenDebts): RecognizedTransactionResponse {
    if (hidden.accountIds.has(recognized.sourceAccountId ?? '') || hidden.accountIds.has(recognized.destinationAccountId ?? '') || hidden.categories[recognized.categoryId ?? '']) {
        throw { message: 'Unable to recognize text' };
    }

    return recognized;
}

// Returns undefined when nothing about debts can be in the response of this address
export function getResultWithoutDebts(url: string, result: unknown, hidden: HiddenDebts): unknown {
    const path = url.split('?')[0];

    switch (path) {
        case 'v1/accounts/list.json':
            return (result as AccountInfoResponse[]).filter(account => !hidden.accountIds.has(account.id));
        case 'v1/transaction/categories/list.json':
            return Object.fromEntries(Object.entries(result as Record<number, TransactionCategoryInfoResponse[]>).map(([type, categories]) => [
                type,
                categories.filter(category => !hidden.categories[category.id]).map(category => ({ ...category, subCategories: category.subCategories?.filter(subCategory => !hidden.categories[subCategory.id]) }))
            ]));
        case 'v1/transaction/tags/list.json':
        case 'v1/transaction/tags/groups/list.json':
            return (result as TransactionTagInfoResponse[]).filter(tag => !isDebtText(tag.name));
        case 'v1/transaction/templates/list.json':
            return (result as TransactionTemplateInfoResponse[]).filter(template => !isAboutDebt(template, hidden) && !isDebtText(template.name));
        case 'v1/transactions/list.json':
        case 'v1/transactions/list/by_month.json': {
            const page = result as { items: TransactionInfoResponse[], totalCount?: number };
            const items = page.items.filter(transaction => !isAboutDebt(transaction, hidden));
            return { ...page, items, totalCount: page.totalCount === undefined ? undefined : page.totalCount - (page.items.length - items.length) };
        }
        case 'v1/transactions/list/all.json':
            // Only used to add up the amounts of a period
            return getExpensesWithoutDebts((result as TransactionInfoResponse[]).map(transaction => ({ ...transaction, accountId: transaction.sourceAccountId, relatedAccountId: transaction.destinationAccountId })), hidden)
                .map(({ accountId, relatedAccountId, ...transaction }) => ({ ...transaction, sourceAccountId: accountId, destinationAccountId: relatedAccountId }));
        case 'v1/transactions/reconciliation_statements.json': {
            const statement = result as { transactions: TransactionInfoResponse[] };
            return { ...statement, transactions: statement.transactions.filter(transaction => !isAboutDebt(transaction, hidden)) };
        }
        case 'v1/transactions/unreconciled_transaction_counts.json': {
            const counts = result as { items: TransactionUnreconciledCountItem[] };
            return { ...counts, items: counts.items.filter(item => !hidden.accountIds.has(item.accountId)) };
        }
        case 'v1/transactions/statistics.json': {
            const statistics = result as { items: TransactionStatisticResponseItem[] };
            return { ...statistics, items: getExpensesWithoutDebts(statistics.items ?? [], hidden) };
        }
        case 'v1/transactions/statistics/trends.json':
            return (result as { items: TransactionStatisticResponseItem[] }[]).map(month => ({ ...month, items: getExpensesWithoutDebts(month.items ?? [], hidden) }));
        case 'v1/transactions/statistics/asset_trends.json':
            return (result as { items: { accountId: string }[] }[]).map(day => ({ ...day, items: (day.items ?? []).filter(item => !hidden.accountIds.has(item.accountId)) }));
        case 'v1/llm/transactions/recognize_text.json':
        case 'v1/llm/transactions/recognize_receipt_image.json':
            return getRecognizedWithoutDebts(result as RecognizedTransactionResponse, hidden);
        default:
            return undefined;
    }
}

function rememberResponse(url: string, data: unknown): void {
    responses.delete(url);
    responses.set(url, structuredClone(data));

    if (responses.size > MAX_REMEMBERED_RESPONSES) {
        const oldestUrl = [...responses.keys()].find(item => ![ACCOUNTS_URL, CATEGORIES_URL, TAGS_URL].includes(item));
        responses.delete(oldestUrl as string);
    }
}

// A debt which has just been added is not in the last responses, so they cannot be used to hide it
function forgetOutdatedResponses(url: string): void {
    if (/^v1\/(accounts|transactions)\//.test(url)) {
        for (const item of [...responses.keys()]) {
            if (item === ACCOUNTS_URL || item.startsWith('v1/transactions/')) {
                responses.delete(item);
            }
        }
    } else {
        const list = /^v1\/transaction\/(categories|templates|tags)\//.exec(url)?.[0];

        for (const item of [...responses.keys()]) {
            if (list && item.startsWith(list)) {
                responses.delete(item);
            }
        }
    }
}

export function forgetResponses(): void {
    responses.clear();
    missingIds.clear();
    loadingUrls.clear();
    hiddenCategories.value = {};
}

function getRememberedResult<T>(url: string): T | undefined {
    return (responses.get(url) as ApiResponse<T> | undefined)?.result;
}

// These responses are remembered on their way through hideDebtsInResponse
function loadOnce(url: string, fetch: Fetch): Promise<unknown> {
    const current = loadingUrls.get(url);

    if (current) {
        return current;
    }

    const loading = fetch(url).finally(() => {
        if (loadingUrls.get(url) === loading) {
            loadingUrls.delete(url);
        }
    });

    loadingUrls.set(url, loading);
    return loading;
}

async function loadHiddenDebts(fetch: Fetch): Promise<HiddenDebts> {
    await Promise.all([ACCOUNTS_URL, CATEGORIES_URL, TAGS_URL].filter(url => !responses.has(url)).map(url => loadOnce(url, fetch)));

    const accounts = getRememberedResult<AccountInfoResponse[]>(ACCOUNTS_URL);
    const categories = getRememberedResult<Record<number, TransactionCategoryInfoResponse[]>>(CATEGORIES_URL);
    const tags = getRememberedResult<TransactionTagInfoResponse[]>(TAGS_URL);

    // It is better to show nothing than to show too much
    if (!accounts || !categories || !tags) {
        throw { message: 'An error occurred' };
    }

    const hidden = findHiddenDebts(accounts, categories, tags);
    hiddenCurrencies = Object.fromEntries([...hidden.accountIds].map(id => [id, hidden.currencies[id] ?? '']));
    return hidden;
}

// A debt may have been added on another device after the accounts were loaded
async function loadHiddenDebtsForResult(result: unknown, fetch: Fetch): Promise<HiddenDebts> {
    const hidden = await loadHiddenDebts(fetch);
    const usedIds = [...(JSON.stringify(result) ?? '').matchAll(USED_ID_PATTERN)].map(match => match[1] as string);
    const newIds = usedIds.filter(id => id !== '0' && !(id in hidden.currencies) && !hidden.categoryIds.has(id) && !missingIds.has(id));

    if (!newIds.length) {
        return hidden;
    }

    await Promise.all([ACCOUNTS_URL, CATEGORIES_URL].map(url => loadOnce(url, fetch)));
    const updated = await loadHiddenDebts(fetch);

    // An id which is still unknown now is not looked up again and again
    if (!replaying) {
        newIds.filter(id => !(id in updated.currencies) && !updated.categoryIds.has(id)).forEach(id => missingIds.add(id));
    }

    return updated;
}

export async function hideDebtsInResponse(config: { readonly method?: string, readonly url?: string }, data: unknown, fetch: Fetch): Promise<unknown> {
    const { method, url } = config;
    const response = data as ApiResponse<unknown> | undefined;

    if (!enabled.value || !url || !response?.success) {
        return data;
    }

    if (method === 'post' && !RECOGNITION_URL_PATTERN.test(url)) {
        forgetOutdatedResponses(url);
        return data;
    }

    const remembered = method === 'get' && REMEMBERED_URL_PATTERN.test(url);
    const requestedView = (config as ViewRequestConfig).viewNumber ?? viewNumber;

    // What was requested for the other view must not arrive in this one, it is requested again after the change
    const checkView = () => {
        if (remembered && requestedView !== viewNumber) {
            throw { processed: true };
        }
    };

    checkView();

    if (remembered && (!replaying || !responses.has(url))) {
        rememberResponse(url, data);
    }

    if (!debtsHidden.value) {
        return data;
    }

    let hidden: HiddenDebts;

    // Finding the debts needs these responses, so they cannot wait for it
    if (url === ACCOUNTS_URL) {
        hidden = findHiddenDebts(response.result as AccountInfoResponse[], {}, []);
    } else if (url === CATEGORIES_URL) {
        hidden = findHiddenDebts([], response.result as Record<number, TransactionCategoryInfoResponse[]>, []);
        hiddenCategories.value = hidden.categories;
    } else if (url === TAGS_URL) {
        hidden = findHiddenDebts([], {}, []);
    } else if (remembered || RECOGNITION_URL_PATTERN.test(url)) {
        hidden = await loadHiddenDebtsForResult(response.result, fetch);
    } else {
        return data;
    }

    checkView();

    const result = getResultWithoutDebts(url, response.result, hidden);
    return result === undefined ? data : { ...response, result };
}

// Hiding debts must not wait for the server, so the last responses are used again for it
export async function withRememberedResponses<T>(action: () => Promise<T>): Promise<T> {
    replaying = true;

    try {
        return await action();
    } finally {
        replaying = false;
    }
}

export function replayResponse(config: InternalAxiosRequestConfig): void {
    (config as ViewRequestConfig).viewNumber = viewNumber;

    if (replaying && config.method === 'get' && config.url && responses.has(config.url)) {
        const data = structuredClone(responses.get(config.url));
        config.adapter = () => Promise.resolve({ data, status: 200, statusText: 'OK', headers: {}, config });
    }
}
