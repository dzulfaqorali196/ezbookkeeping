import { computed, ref } from 'vue';
import axios, { type AxiosAdapter, type AxiosRequestConfig, type AxiosResponse, type InternalAxiosRequestConfig } from 'axios';

import type { ApiResponse } from '@/core/api.ts';
import { AccountCategory } from '@/core/account.ts';
import { TransactionType } from '@/core/transaction.ts';
import { AMOUNT_FACTOR } from '@/consts/numeral.ts';

import type { AccountInfoResponse } from '@/models/account.ts';
import type { TransactionCreateRequest, TransactionInfoResponse } from '@/models/transaction.ts';

import { generateRandomUUID } from './misc.ts';
import { ACCOUNTS_URL } from './debt_privacy.ts';
import { getCurrentToken, getCurrentUserInfo } from './userstate.ts';
import logger from './logger.ts';

// Without a connection the mobile app shows the data of the last time, and new transactions are kept on the device until they can be sent

export interface PendingTransaction {
    readonly id: string;
    readonly userName: string;
    readonly request: TransactionCreateRequest;
    // The server has refused it, so it is not sent again without being asked to
    readonly error?: string;
}

export interface ResponseStore {
    get(url: string): Promise<string | undefined>;
    set(url: string, data: string): Promise<void>;
}

interface OfflineRequestConfig extends InternalAxiosRequestConfig {
    readonly pendingTransactionId?: string;
}

const PENDING_STORAGE_KEY: string = 'ebk_pending_transactions';
const DATA_CACHE_NAME: string = 'ezbookkeeping-data-cache';
const PENDING_ID_PREFIX: string = 'pending-';
const MAX_SAVED_RESPONSES: number = 80;
const NEW_TRANSACTION_URL: string = 'v1/transactions/add.json';
const SAVED_URL_PATTERN: RegExp = /^v1\/(accounts\/list\.json|transaction\/(categories|tags|templates)\/|transactions\/(amounts|statistics|list\.json)|exchange_rates\/)/;
const TIMEOUT_CODES: string[] = ['ECONNABORTED', 'ETIMEDOUT'];
const UNREACHABLE_STATUSES: number[] = [502, 503, 504];
// After a failure the saved data is shown at once for a while, instead of waiting for every request
const RETRY_DELAY: number = 15000;
const TYPED_AMOUNT_PATTERN: RegExp = /(?:rp\.?\s*)?(?:(\d+(?:[.,]\d+)?)\s*(rb|ribu|k|jt|juta)\b|(\d{1,3}(?:\.\d{3})+|\d{3,}))/i;

const offline = ref<boolean>(false);
const allPending = ref<PendingTransaction[]>([]);
const sentCount = ref<number>(0);

let enabled: boolean = false;
let retryTime: number = 0;
let sending: boolean = false;

export const isOffline = computed<boolean>(() => offline.value);
export const sentTransactionCount = computed<number>(() => sentCount.value);
export const pendingTransactions = computed<PendingTransaction[]>(() => {
    const userName = getCurrentUserInfo()?.username;
    return allPending.value.filter(item => item.userName === userName);
});

const browserStore: ResponseStore = {
    get: async url => (await (await caches.open(DATA_CACHE_NAME)).match(`/${url}`))?.text(),
    set: async (url, data) => {
        const cache = await caches.open(DATA_CACHE_NAME);
        // The oldest ones are the first ones
        await cache.delete(`/${url}`);
        await cache.put(`/${url}`, new Response(data));

        for (const request of (await cache.keys()).slice(0, -MAX_SAVED_RESPONSES)) {
            await cache.delete(request);
        }
    }
};

export function enableOfflineMode(): void {
    enabled = true;
    allPending.value = loadPendingTransactions();
    axios.defaults.adapter = createOfflineAdapter(axios.getAdapter(axios.defaults.adapter), browserStore);
    window.addEventListener('online', () => {
        retryTime = 0;
        sendPendingTransactions();
    });
}

export function clearSavedResponses(): Promise<boolean> {
    return typeof caches === 'undefined' ? Promise.resolve(false) : caches.delete(DATA_CACHE_NAME);
}

function loadPendingTransactions(): PendingTransaction[] {
    try {
        const items = JSON.parse(localStorage.getItem(PENDING_STORAGE_KEY) ?? '[]');
        return Array.isArray(items) ? items.filter(item => item?.id && item?.request) : [];
    } catch (error) {
        logger.error('failed to read the pending transactions', error);
        return [];
    }
}

// Another window may have changed them, so the saved ones are always the current ones
function updatePendingTransactions(update: (items: PendingTransaction[]) => PendingTransaction[]): void {
    const items = update(loadPendingTransactions());
    localStorage.setItem(PENDING_STORAGE_KEY, JSON.stringify(items));
    allPending.value = items;
}

export function removePendingTransaction(id: string): void {
    updatePendingTransactions(items => items.filter(item => item.id !== id));
}

export function isPendingTransactionId(id: string): boolean {
    return id.startsWith(PENDING_ID_PREFIX);
}

function isUnreachable(error: { code?: string, response?: AxiosResponse }): boolean {
    return error.response ? UNREACHABLE_STATUSES.includes(error.response.status) : error.code !== 'ERR_CANCELED';
}

function getResponse(config: InternalAxiosRequestConfig, data: string): AxiosResponse {
    return { data, status: 200, statusText: 'OK', headers: {}, config };
}

function hasDebt(request: TransactionCreateRequest, savedAccounts: string | undefined): boolean {
    const accounts = savedAccounts ? (JSON.parse(savedAccounts) as ApiResponse<AccountInfoResponse[]>).result : [];
    const debtIds = accounts.filter(account => account.category === AccountCategory.DebtAccount.type).flatMap(account => [account.id, ...(account.subAccounts ?? []).map(subAccount => subAccount.id)]);

    // Nothing is known without the accounts
    return !accounts.length || debtIds.includes(request.sourceAccountId) || debtIds.includes(request.destinationAccountId);
}

export function createOfflineAdapter(sendRequest: AxiosAdapter, store: ResponseStore): AxiosAdapter {
    const getSaved = (url: string) => store.get(url).catch(() => undefined);

    async function keepTransaction(config: InternalAxiosRequestConfig, originalError: unknown): Promise<AxiosResponse> {
        const request = JSON.parse(config.data) as TransactionCreateRequest;
        const userName = getCurrentUserInfo()?.username;

        if (!userName) {
            throw originalError;
        }

        // The installments of a debt change together with its payment, which the server has to do
        if (hasDebt(request, await getSaved(ACCOUNTS_URL))) {
            const data = { success: false, errorCode: 1, errorMessage: 'a debt can only be changed with an internet connection', path: '' };
            throw { response: { data, status: 400, config }, config };
        }

        const id = request.clientSessionId || generateRandomUUID();
        updatePendingTransactions(items => [...items.filter(item => item.id !== id), { id, userName, request: { ...request, clientSessionId: id } }]);

        const result: TransactionInfoResponse = { ...request, id: `${PENDING_ID_PREFIX}${id}`, timeSequenceId: '0', geoLocation: undefined, editable: false };
        return getResponse(config, JSON.stringify({ success: true, result }));
    }

    return async config => {
        const url = config.url ?? '';
        const isSaved = config.method === 'get' && SAVED_URL_PATTERN.test(url);

        if (isSaved && (navigator.onLine === false || Date.now() < retryTime)) {
            const data = await getSaved(url);

            if (data) {
                offline.value = true;
                return getResponse(config, data);
            }
        }

        try {
            const response = await sendRequest(config);

            offline.value = false;
            retryTime = 0;

            if (isSaved && typeof response.data === 'string') {
                store.set(url, response.data).catch(error => logger.warn('failed to save the response', error));
            }

            if (!(config as OfflineRequestConfig).pendingTransactionId && hasSendableTransactions()) {
                setTimeout(sendPendingTransactions);
            }

            return response;
        } catch (error) {
            const isNew = config.method === 'post' && url === NEW_TRANSACTION_URL;

            // Other requests can take long while there is a connection, for example those of the AI
            if (!isUnreachable(error as { code?: string, response?: AxiosResponse }) || (!isSaved && !isNew && TIMEOUT_CODES.includes((error as { code?: string }).code ?? ''))) {
                throw error;
            }

            offline.value = true;
            retryTime = Date.now() + RETRY_DELAY;

            const data = isSaved ? await getSaved(url) : undefined;

            if (data) {
                return getResponse(config, data);
            } else if (isNew && !(config as OfflineRequestConfig).pendingTransactionId) {
                return keepTransaction(config, error);
            }

            throw error;
        }
    };
}

function hasSendableTransactions(): boolean {
    return pendingTransactions.value.some(item => !item.error);
}

export function isSameTransaction(request: TransactionCreateRequest, transaction: TransactionInfoResponse): boolean {
    return transaction.type === request.type && transaction.time === request.time && transaction.categoryId === request.categoryId
        && transaction.sourceAccountId === request.sourceAccountId && transaction.sourceAmount === request.sourceAmount
        && transaction.comment === request.comment
        && (request.type !== TransactionType.Transfer || (transaction.destinationAccountId === request.destinationAccountId && transaction.destinationAmount === request.destinationAmount));
}

// The connection may have been lost after the server had saved it, so it is only sent when it is not there
async function sendPendingTransaction({ id, request }: PendingTransaction): Promise<void> {
    const config = { pendingTransactionId: id } as AxiosRequestConfig;
    const saved = await axios.get<ApiResponse<TransactionInfoResponse[]>>(`v1/transactions/list/all.json?trim_account=true&with_pictures=false&trim_category=true&trim_tag=true&start_time=${request.time}&end_time=${request.time}`, config);

    if (!(saved.data.result ?? []).some(transaction => isSameTransaction(request, transaction))) {
        await axios.post(NEW_TRANSACTION_URL, request, config);
    }
}

async function sendAll(retryRefused: boolean): Promise<void> {
    for (const item of pendingTransactions.value) {
        // It can be removed while others are being sent, and the token is not known while the app is locked
        if ((item.error && !retryRefused) || !allPending.value.some(({ id }) => id === item.id)) {
            continue;
        } else if (!getCurrentToken()) {
            return;
        }

        try {
            await sendPendingTransaction(item);
            removePendingTransaction(item.id);
            sentCount.value++;
        } catch (error) {
            const message = (error as { response?: AxiosResponse }).response?.data?.errorMessage;

            if (!message) {
                return;
            }

            logger.error('failed to send a pending transaction', error);
            updatePendingTransactions(items => items.map(other => other.id === item.id ? { ...other, error: message } : other));
        }
    }
}

export async function sendPendingTransactions(retryRefused: boolean = false): Promise<void> {
    if (!enabled || sending || !getCurrentToken() || !pendingTransactions.value.some(item => retryRefused || !item.error)) {
        return;
    }

    sending = true;

    try {
        // Only one window sends them
        if (navigator.locks) {
            await navigator.locks.request(PENDING_STORAGE_KEY, { ifAvailable: true }, async lock => {
                if (lock) {
                    allPending.value = loadPendingTransactions();
                    await sendAll(retryRefused);
                }
            });
        } else {
            await sendAll(retryRefused);
        }
    } finally {
        sending = false;
    }
}

// The AI cannot be asked without a connection, but the amount is easy to find
export function parseTypedTransaction(text: string): { amount: number, comment: string } {
    const match = TYPED_AMOUNT_PATTERN.exec(text);

    if (!match) {
        return { amount: 0, comment: text.trim() };
    }

    const amount = match[1] ? parseFloat(match[1].replace(',', '.')) * (/^j/i.test(match[2] as string) ? 1000000 : 1000) : parseInt((match[3] as string).replaceAll('.', ''), 10);
    return { amount: Math.round(amount * AMOUNT_FACTOR), comment: `${text.slice(0, match.index)} ${text.slice(match.index + match[0].length)}`.replace(/\s+/g, ' ').trim() };
}
