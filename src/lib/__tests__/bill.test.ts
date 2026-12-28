import { describe, expect, test } from 'vitest';

import { getCommentOfNextBill, getCommentWithoutBill, isPaymentOfBill, parseBill } from '../bill.ts';

describe('bills', () => {
    const comment = 'Server; jatuh-tempo=2027-01-28; penerima=CONTOH PAY; tautan=https://contoh.id/bayar';

    test('are read from the description of a template', () => {
        expect(parseBill(comment)).toEqual({ date: '2027-01-28', day: 28, url: 'https://contoh.id/bayar' });
        expect(parseBill('Jatuh-Tempo = 2027-02-28 tgl 31')).toEqual({ date: '2027-02-28', day: 31, url: '' });

        for (const text of ['', 'makan siang', 'jatuh-tempo=2027-02-30', 'jatuh-tempo=besok', 'penerima=A']) {
            expect(parseBill(text), text).toBeNull();
        }
    });

    test('only secure addresses are opened', () => {
        expect(parseBill('jatuh-tempo=2027-01-28; tautan=javascript:alert(1)')?.url).toBe('');
        expect(parseBill('jatuh-tempo=2027-01-28; tautan=http://contoh.id')?.url).toBe('');
    });

    test('do not end up in the description of the payment', () => {
        expect(getCommentWithoutBill(comment)).toBe('Server');
        expect(getCommentWithoutBill('kopi; susu')).toBe('kopi; susu');
    });

    test('are due again one month later', () => {
        expect(getCommentOfNextBill(comment)).toBe('Server; jatuh-tempo=2027-02-28; penerima=CONTOH PAY; tautan=https://contoh.id/bayar');
        expect(getCommentOfNextBill('jatuh-tempo=2027-12-05')).toBe('jatuh-tempo=2028-01-05');
        expect(getCommentOfNextBill('kopi')).toBe('kopi');
    });

    test('are only paid shortly before they are due', () => {
        const bill = { date: '2027-01-28', day: 28, url: '' };
        expect(['2027-01-07', '2027-01-08', '2027-01-28', '2027-02-03'].map(today => isPaymentOfBill(bill, today))).toEqual([false, true, true, true]);
    });

    test('keep their day after a shorter month', () => {
        const february = getCommentOfNextBill('jatuh-tempo=2027-01-31');
        expect(february).toBe('jatuh-tempo=2027-02-28 tgl 31');
        expect(getCommentOfNextBill(february)).toBe('jatuh-tempo=2027-03-31');
        expect(getCommentOfNextBill('jatuh-tempo=2027-03-31')).toBe('jatuh-tempo=2027-04-30 tgl 31');
        expect(getCommentOfNextBill('jatuh-tempo=2028-01-30')).toBe('jatuh-tempo=2028-02-29 tgl 30');
    });
});
