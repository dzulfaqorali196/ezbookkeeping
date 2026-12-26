import { describe, expect, test } from 'vitest';

import { buildAskInput, isQuestion, parseAskQuery } from '../ask.ts';

describe('questions', () => {
    test('are told apart from transactions', () => {
        for (const text of ['makan bulan ini habis berapa', 'Berapa sisa budget transport', 'aman ga jajan 50rb?', 'boleh beli sepatu 300rb', 'kapan lunas', 'cicilan berikutnya kapan', 'sisa budget makan', 'saldo jago', 'kopi 18rb?', 'bisa ga nabung 1jt', 'jajan 50rb aman ga', 'beli hp 3jt boleh gak ya', 'kalo bayar 5jt per bulan lunas kapan']) {
            expect(isQuestion(text), text).toBe(true);
        }

        for (const text of ['kopi 18rb', 'hutang ke budi 1jt', 'bayar hutang budi 500rb', 'total belanja 50rb', 'sisa bayar kos 200.000', 'makan siang 25000', 'gajian 5jt', 'beli apa aja 20rb', 'transfer ke bca 100rb', 'bisabeli 20rb', 'Pembayaran Rp25.000 berhasil, bayar kapan saja di mana saja', '']) {
            expect(isQuestion(text), text).toBe(false);
        }
    });

    const categories = [{ id: 'c1', name: 'Makan' }, { id: 'c2', name: 'Transport' }];
    const accounts = [{ id: 'a1', name: 'Dompet' }];
    const parse = (data: unknown) => parseAskQuery(JSON.stringify(data), categories, accounts);

    test('only names are sent', () => {
        expect(buildAskInput(categories, accounts, '2026-12-27')).toBe('ASK_DIFI\n{"today":"2026-12-27","categories":[{"id":1,"name":"Makan"},{"id":2,"name":"Transport"}],"accounts":[{"id":1,"name":"Dompet"}]}');
    });

    test('reads a valid query', () => {
        expect(parse({ intent: 'spending', range: 'last_month', category: 2, account: null, amount: null })).toEqual({ intent: 'spending', range: 'last_month', categoryId: 'c2', accountId: '', amount: 0 });
        expect(parse({ intent: 'afford', amount: 50000 })).toEqual({ intent: 'afford', range: 'this_period', categoryId: '', accountId: '', amount: 5000000 });
    });

    test('rejects a query when any part is wrong', () => {
        for (const data of [{}, null, [], 'x', { intent: 'delete' }, { intent: 'spending', range: 'forever' }, { intent: 'spending', category: 3 }, { intent: 'spending', category: 0 }, { intent: 'spending', category: 'Makan' }, { intent: 'balance', account: 2 }, { intent: 'afford' }, { intent: 'afford', amount: 0 }, { intent: 'afford', amount: -5 }, { intent: 'payoff', amount: 1.5 }]) {
            expect(parse(data), JSON.stringify(data)).toBeNull();
        }

        expect(parseAskQuery('bukan json', categories, accounts)).toBeNull();
    });
});
