import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import moment from 'moment-timezone';

import { useRootStore } from '@/stores/index.ts';
import { useUserStore } from '@/stores/user.ts';
import { useOverviewStore } from '@/stores/overview.ts';
import { useTransactionsStore } from '@/stores/transaction.ts';

import { TransactionType } from '@/core/transaction.ts';

import { EMPTY_USER_BASIC_INFO } from '@/models/user.ts';
import { Transaction } from '@/models/transaction.ts';

import services from '@/lib/services.ts';

// The stores read window.location and localStorage when they are loaded and the test environment is node
vi.hoisted(() => {
    const data = new Map<string, string>();
    const storage = {
        getItem: (key: string) => data.has(key) ? data.get(key) as string : null,
        setItem: (key: string, value: string) => { data.set(key, String(value)); },
        removeItem: (key: string) => { data.delete(key); },
        clear: () => { data.clear(); },
        key: (index: number) => Array.from(data.keys())[index] ?? null,
        get length() { return data.size; }
    };

    Object.assign(globalThis, {
        window: { location: { pathname: '/', origin: 'http://localhost', href: 'http://localhost/' }, localStorage: storage, sessionStorage: storage },
        localStorage: storage,
        sessionStorage: storage
    });
});

describe('overview store', () => {
    beforeEach(() => {
        moment.tz.setDefault('UTC');
        vi.useFakeTimers({ toFake: ['Date'] });
        vi.setSystemTime(new Date('2026-10-18T12:00:00Z')); // Sunday
        localStorage.clear();
        setActivePinia(createPinia());
    });

    afterEach(() => {
        vi.useRealTimers();
        moment.tz.setDefault();
    });

    it('uses the first day of week of a user known before the store is created', async () => {
        useUserStore().storeUserBasicInfo({ ...EMPTY_USER_BASIC_INFO, username: 'test', firstDayOfWeek: 1 });

        const overviewStore = useOverviewStore();
        const getTransactionAmounts = vi.spyOn(services, 'getTransactionAmounts').mockResolvedValue({
            data: { success: true, result: {} }
        } as never);

        await overviewStore.loadTransactionOverview({ force: false });

        const monday = moment.utc('2026-10-12T00:00:00Z').unix();
        const nextMonday = moment.utc('2026-10-19T00:00:00Z').unix();

        expect(getTransactionAmounts.mock.calls[0]?.[0].thisWeek).toEqual({ startTime: monday, endTime: nextMonday - 1 });
    });

    it('uses the first day of week of the user who logged in', async () => {
        // The login page creates the root store, and with it the overview store, before any user is known
        const rootStore = useRootStore();
        const overviewStore = useOverviewStore();

        vi.spyOn(services, 'authorize').mockResolvedValue({
            data: { success: true, result: { token: 'token', user: { username: 'test', firstDayOfWeek: 1 } } }
        } as never);
        const getTransactionAmounts = vi.spyOn(services, 'getTransactionAmounts').mockResolvedValue({
            data: { success: true, result: {} }
        } as never);

        await rootStore.authorize({ loginName: 'test', password: 'password' });
        await overviewStore.loadTransactionOverview({ force: false });

        const monday = moment.utc('2026-10-12T00:00:00Z').unix();
        const nextMonday = moment.utc('2026-10-19T00:00:00Z').unix();

        expect(getTransactionAmounts.mock.calls[0]?.[0].thisWeek).toEqual({ startTime: monday, endTime: nextMonday - 1 });
        expect(overviewStore.transactionDataRange.thisWeek).toEqual({ startTime: monday, endTime: nextMonday - 1 });
    });

    it('loads the expenses before today and of today again after a transaction is changed and on the next day', async () => {
        const overviewStore = useOverviewStore();
        const getTransactionStatistics = vi.spyOn(services, 'getTransactionStatistics').mockImplementation(async req => ({
            data: { success: true, result: { startTime: req.startTime, endTime: req.endTime, items: [] } }
        }) as never);
        const unixTime = (time: string) => moment.utc(time).unix();
        const requestedRanges = () => getTransactionStatistics.mock.calls.map(([req]) => [req.startTime, req.endTime]);

        await overviewStore.loadSafeToSpendStatistics({ force: false, startDay: 25 });
        await overviewStore.loadSafeToSpendStatistics({ force: false, startDay: 25 });

        expect(requestedRanges()).toEqual([
            [unixTime('2026-09-25T00:00:00Z'), unixTime('2026-10-17T23:59:59Z')],
            [unixTime('2026-10-18T00:00:00Z'), unixTime('2026-10-18T23:59:59Z')]
        ]);

        overviewStore.updateTransactionOverviewInvalidState(true);
        await overviewStore.loadSafeToSpendStatistics({ force: false, startDay: 25 });
        expect(getTransactionStatistics).toHaveBeenCalledTimes(4);

        await expect(overviewStore.loadSafeToSpendStatistics({ force: true, startDay: 25 })).rejects.toMatchObject({ isUpToDate: true });
        expect(getTransactionStatistics).toHaveBeenCalledTimes(6);

        vi.setSystemTime(new Date('2026-10-19T00:00:01Z'));
        await overviewStore.loadSafeToSpendStatistics({ force: false, startDay: 25 });
        expect(requestedRanges().slice(6)).toEqual([
            [unixTime('2026-09-25T00:00:00Z'), unixTime('2026-10-18T23:59:59Z')],
            [unixTime('2026-10-19T00:00:00Z'), unixTime('2026-10-19T23:59:59Z')]
        ]);
    });

    it('loads the budget again after every saved transaction when the rest of the overview was not loaded', async () => {
        const overviewStore = useOverviewStore();
        const transactionsStore = useTransactionsStore();
        const getTransactionStatistics = vi.spyOn(services, 'getTransactionStatistics').mockResolvedValue({
            data: { success: true, result: { startTime: 0, endTime: 0, items: [] } }
        } as never);
        const transaction = Transaction.createNewTransaction(TransactionType.Expense, 1792324800, '', 0);

        vi.spyOn(services, 'addTransaction').mockResolvedValue({
            data: { success: true, result: { id: '1', type: TransactionType.Expense, categoryId: '1', time: 1792324800, utcOffset: 0, sourceAccountId: '1', sourceAmount: 100, tagIds: [], comment: '' } }
        } as never);

        for (let i = 0; i < 3; i++) {
            getTransactionStatistics.mockClear();
            await overviewStore.loadSafeToSpendStatistics({ force: false, startDay: 1 });
            expect(getTransactionStatistics).toHaveBeenCalled();

            getTransactionStatistics.mockClear();
            await overviewStore.loadSafeToSpendStatistics({ force: false, startDay: 1 });
            expect(getTransactionStatistics).not.toHaveBeenCalled();

            await transactionsStore.saveTransaction({ transaction, defaultCurrency: 'IDR', isEdit: false, clientSessionId: '' });
        }
    });

    it('does not request the expenses before today on the first day of the period', async () => {
        vi.setSystemTime(new Date('2026-10-25T08:00:00Z'));

        const getTransactionStatistics = vi.spyOn(services, 'getTransactionStatistics').mockResolvedValue({
            data: { success: true, result: { items: [] } }
        } as never);

        await useOverviewStore().loadSafeToSpendStatistics({ force: false, startDay: 25 });
        expect(getTransactionStatistics).toHaveBeenCalledTimes(1);
    });
});
