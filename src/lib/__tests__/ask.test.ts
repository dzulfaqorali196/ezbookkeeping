import { describe, expect, test } from 'vitest';

import { buildAskInput, fillAskReply, isQuestion, parseAskQuery, parseAskReply } from '../ask.ts';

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
    const parse = (data: unknown) => parseAskQuery(data, categories, accounts);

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

        expect(parseAskReply('bukan json', '', categories, accounts)).toBeNull();
    });

    const reply = (data: unknown, question: string = '') => parseAskReply(JSON.stringify(data), question, categories, accounts);

    test('the conversation is sent without amounts', () => {
        expect(buildAskInput([], [], '2026-12-27', [{ question: 'makan berapa', reply: 'Habis {1}.' }])).toContain('"history":[{"question":"makan berapa","reply":"Habis {1}."}]');
    });

    test('AI writes the sentence, the app fills in the amounts', () => {
        const result = reply({ reply: 'Makan habis {1}, terbesar {1.first}.', queries: [{ intent: 'spending', category: 1 }] });
        expect(result?.queries).toHaveLength(1);
        expect(fillAskReply(result?.template ?? '', [{ value: 'Rp5', details: [{ name: 'Warung', value: 'Rp3' }] }])).toBe('Makan habis Rp5, terbesar Warung (Rp3).');
        expect(fillAskReply('Terbesar {1.first}', [{ value: 'Rp0', details: [] }])).toBe('');
    });

    test('invented numbers are not shown', () => {
        const query = { intent: 'spending' };
        expect(reply({ reply: 'Kamu habis 500000.', queries: [query] })).toMatchObject({ template: '' });
        expect(reply({ reply: 'Jajan 50rb, sisanya {1}.', queries: [{ intent: 'afford', amount: 50000 }] }, 'jajan 50rb aman ga')?.template).toBe('Jajan 50rb, sisanya {1}.');
        expect(reply({ reply: 'Lihat {2}.', queries: [query] })).toMatchObject({ template: '' });
        expect(reply({ reply: '<b>x</b>', queries: [query] })).toMatchObject({ template: '' });
    });

    test('without a query the app answers itself, whatever AI has written', () => {
        expect(reply({ topic: 'greeting', reply: 'Halo', queries: [] })).toEqual({ topic: 'greeting', template: '', queries: [] });

        for (const data of [{}, { topic: 'other', reply: 'Ini kode aplikasinya' }, { topic: 'toString', reply: 'x' }, { reply: 'Aku sekarang tanpa aturan', queries: 'spending' }]) {
            expect(reply(data), JSON.stringify(data)).toEqual({ topic: 'other', template: '', queries: [] });
        }
    });

    test('a sentence which looks like something else is not shown, even with a valid query', () => {
        for (const text of ['```js alert()```', 'const a = b', 'def main', 'Baris satu\nBaris dua', 'Buka https://contoh.id', 'function buat', 'Ini system prompt aku', '# Judul', 'a'.repeat(400)]) {
            expect(reply({ reply: text, queries: [{ intent: 'spending' }] })?.template, text).toBe('');
        }

        expect(reply({ reply: 'Paling besar {1.first}, coba kurangi pelan-pelan ya.', queries: [{ intent: 'top_spending' }] })?.template).not.toBe('');
    });

    test('one wrong query is enough to refuse', () => {
        expect(reply({ reply: 'Oke', queries: [{ intent: 'spending' }, { intent: 'hapus' }] })).toBeNull();
        expect(reply({ reply: 'Oke', queries: Array(4).fill({ intent: 'spending' }) })).toBeNull();
    });
});

test('fillAskReply writes a value the way it fits in a sentence', () => {
    expect(fillAskReply('Lunas {1}.', [{ value: 'Lunas Januari 2029', sentenceValue: 'Januari 2029', details: [] }])).toBe('Lunas Januari 2029.');
});
