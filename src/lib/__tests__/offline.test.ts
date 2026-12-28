import { beforeEach, describe, expect, test, vi } from 'vitest';
import type { AxiosAdapter, AxiosResponse, InternalAxiosRequestConfig } from 'axios';

import type { TransactionCreateRequest, TransactionInfoResponse } from '@/models/transaction.ts';

import { createOfflineAdapter, isOffline, isPendingTransactionId, isSameTransaction, parseTypedTransaction, pendingTransactions, removePendingTransaction } from '../offline.ts';

vi.hoisted(() => {
    const items: Map<string, string> = new Map();
    vi.stubGlobal('localStorage', { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => items.set(key, value), removeItem: (key: string) => items.delete(key) });
    vi.stubGlobal('navigator', { onLine: true });
});

vi.mock('../userstate.ts', () => ({ getCurrentToken: () => null, getCurrentUserInfo: () => ({ username: 'coba' }) }));

const ACCOUNTS = 'v1/accounts/list.json?visible_only=false';
const ADD = 'v1/transactions/add.json';
const accounts = JSON.stringify({ success: true, result: [{ id: '1', category: 1 }, { id: '5', category: 5, subAccounts: [{ id: '51', category: 5 }] }] });
const request: TransactionCreateRequest = { type: 3, categoryId: '9', time: 1000, utcOffset: 420, sourceAccountId: '1', destinationAccountId: '0', sourceAmount: 1800000, destinationAmount: 0, hideAmount: false, tagIds: [], pictureIds: [], comment: 'kopi', clientSessionId: 'abc' };

const saved: Map<string, string> = new Map();
const network = vi.fn<AxiosAdapter>();
const adapter = createOfflineAdapter(network, { get: async url => saved.get(url), set: async (url, data) => void saved.set(url, data) });
const send = (method: string, url: string, data?: object) => adapter({ method, url, data: data && JSON.stringify(data) } as InternalAxiosRequestConfig);
const answer = (data: string) => network.mockImplementationOnce(async config => ({ data, status: 200, statusText: 'OK', headers: {}, config }) as AxiosResponse);
const fail = (error: object) => network.mockImplementationOnce(() => Promise.reject(error));

beforeEach(async () => {
    network.mockReset();
    saved.clear();
    pendingTransactions.value.forEach(item => removePendingTransaction(item.id));
    // Ends the time in which the saved data is shown at once
    answer('{}');
    await send('get', 'v1/anything.json');
    network.mockClear();
});

describe('createOfflineAdapter', () => {
    test('shows the latest saved data without a connection, and does not wait for every request', async () => {
        answer(accounts);
        await send('get', ACCOUNTS);
        fail({ code: 'ERR_NETWORK' });
        expect((await send('get', ACCOUNTS)).data).toBe(accounts);
        expect(isOffline.value).toBe(true);
        expect((await send('get', ACCOUNTS)).data).toBe(accounts);
        expect(network).toHaveBeenCalledTimes(2);
    });

    test('a server behind a proxy which is not running is not reachable either', async () => {
        saved.set(ACCOUNTS, accounts);
        fail({ response: { status: 502 } });
        expect((await send('get', ACCOUNTS)).data).toBe(accounts);
    });

    test('answers of the server are not hidden', async () => {
        saved.set(ACCOUNTS, accounts);
        const error = { response: { status: 401, data: { errorCode: 202003 } } };
        fail(error);
        await expect(send('get', ACCOUNTS)).rejects.toBe(error);
        expect(isOffline.value).toBe(false);
        fail(error);
        await expect(send('post', ADD, request)).rejects.toBe(error);
        expect(pendingTransactions.value).toHaveLength(0);
    });

    test('something else than the financial data is not saved', async () => {
        answer('secret');
        await send('get', 'v1/tokens/list.json');
        expect(saved.size).toBe(0);
    });

    test('a slow answer of the AI is not a lost connection', async () => {
        fail({ code: 'ECONNABORTED' });
        await expect(send('post', 'v1/llm/transactions/recognize_text.json', {})).rejects.toMatchObject({ code: 'ECONNABORTED' });
        expect(isOffline.value).toBe(false);
    });

    test('keeps a new transaction once', async () => {
        saved.set(ACCOUNTS, accounts);
        fail({ code: 'ERR_NETWORK' });
        const result = JSON.parse((await send('post', ADD, request)).data).result as TransactionInfoResponse;
        expect(isPendingTransactionId(result.id)).toBe(true);
        expect(result).toMatchObject({ sourceAmount: 1800000, comment: 'kopi' });
        fail({ code: 'ECONNABORTED' });
        await send('post', ADD, request);
        expect(pendingTransactions.value.map(item => item.request)).toStrictEqual([request]);
    });

    test('does not keep payments of debts, changes and what cannot be checked', async () => {
        const message = { response: { data: { errorMessage: 'a debt can only be changed with an internet connection' } } };
        fail({ code: 'ERR_NETWORK' });
        await expect(send('post', ADD, request)).rejects.toMatchObject(message);
        saved.set(ACCOUNTS, accounts);

        for (const destinationAccountId of ['5', '51']) {
            fail({ code: 'ERR_NETWORK' });
            await expect(send('post', ADD, { ...request, type: 4, destinationAccountId })).rejects.toMatchObject(message);
        }

        fail({ code: 'ERR_NETWORK' });
        await expect(send('post', 'v1/transactions/modify.json', request)).rejects.toMatchObject({ code: 'ERR_NETWORK' });
        expect(pendingTransactions.value).toHaveLength(0);
    });
});

test('isSameTransaction recognizes what has been saved already', () => {
    const transaction = { ...request, id: '7', timeSequenceId: '1', editable: true, geoLocation: undefined } as TransactionInfoResponse;
    expect(isSameTransaction(request, transaction)).toBe(true);
    expect(isSameTransaction(request, { ...transaction, sourceAmount: 1 })).toBe(false);
    expect(isSameTransaction(request, { ...transaction, comment: 'teh' })).toBe(false);
    expect(isSameTransaction({ ...request, type: 4, destinationAccountId: '2' }, { ...transaction, type: 4 })).toBe(false);
});

test('parseTypedTransaction finds the amount', () => {
    expect(parseTypedTransaction('kopi 18rb')).toStrictEqual({ amount: 1800000, comment: 'kopi' });
    expect(parseTypedTransaction('bensin Rp 25.000 pertamina')).toStrictEqual({ amount: 2500000, comment: 'bensin pertamina' });
    expect(parseTypedTransaction('sepatu 1,5jt')).toStrictEqual({ amount: 150000000, comment: 'sepatu' });
    expect(parseTypedTransaction('parkir 2000')).toStrictEqual({ amount: 200000, comment: 'parkir' });
    expect(parseTypedTransaction('makan siang')).toStrictEqual({ amount: 0, comment: 'makan siang' });
});
