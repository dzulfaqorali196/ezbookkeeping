import { describe, expect, test } from 'vitest';

import { AccountCategory, AccountType } from '@/core/account.ts';
import { CategoryType } from '@/core/category.ts';
import { TransactionType } from '@/core/transaction.ts';
import { DebtAction, DebtSource } from '@/core/debt.ts';
import { Account, type AccountInfoResponse } from '@/models/account.ts';
import { TransactionCategory } from '@/models/transaction_category.ts';
import type { TransactionTemplate } from '@/models/transaction_template.ts';

import {
    findMarkedCategory,
    findPaymentCategoryId,
    findPrimaryCategoryForDebt,
    getDebtAccountGroups,
    getDebtChange,
    getDebtPageParams,
    getDebtTransactionFields,
    getNewDebtCategoryIds,
    getOwedAmount,
    isDebtAccount,
    isNewDebtCategory
} from '../debt.ts';

function category(id: string, name: string, type: CategoryType, comment: string = '', subCategories?: TransactionCategory[], hidden: boolean = false): TransactionCategory {
    return TransactionCategory.of({ id, name, parentId: subCategories ? '0' : 'p', type, icon: '1', iconType: 0, color: '000000', comment, displayOrder: 1, hidden, subCategories } as never);
}

function account(id: string, name: string, balance: number, others: Partial<AccountInfoResponse> = {}): AccountInfoResponse {
    return { id, name, parentId: '0', category: AccountCategory.DebtAccount.type, type: AccountType.SingleAccount.type, icon: '1', iconType: 0, color: '000000', currency: 'IDR', balance: balance.toString(), comment: '', displayOrder: 1, isAsset: false, isLiability: true, hidden: false, ...others } as AccountInfoResponse;
}

const TRANSFERS = [
    category('p1', 'Hutang', CategoryType.Transfer, '', [
        category('loan', 'Uang pinjaman', CategoryType.Transfer, 'tipe=pinjaman'),
        category('people', 'Cicilan teman', CategoryType.Transfer),
        category('apps', 'Cicilan aplikasi', CategoryType.Transfer)
    ]),
    category('p2', 'Tabungan', CategoryType.Transfer, '', [category('move', 'Pindah antar rekening', CategoryType.Transfer)])
];

describe('what changes when a debt is recorded', () => {
    test('a new debt never takes money from the user', () => {
        expect(getDebtChange(DebtAction.Add, DebtSource.DebtOnly, 100)).toEqual({ debt: 100, money: 0 });
        expect(getDebtChange(DebtAction.Add, DebtSource.Purchase, 100)).toEqual({ debt: 100, money: 0 });
        expect(getDebtChange(DebtAction.Add, DebtSource.Money, 100)).toEqual({ debt: 100, money: 100 });
    });

    test('a payment lowers the debt and the money, whatever was selected for a new debt', () => {
        for (const source of [DebtSource.DebtOnly, DebtSource.Money, DebtSource.Purchase]) {
            expect(getDebtChange(DebtAction.Pay, source, 100)).toEqual({ debt: -100, money: -100 });
            expect(getDebtTransactionFields(DebtAction.Pay, source, 'debt', 'money')).toEqual({ type: TransactionType.Transfer, sourceAccountId: 'money', destinationAccountId: 'debt' });
        }
    });

    test('the transaction starts from the debt account for new debts', () => {
        const expense = { type: TransactionType.Expense, sourceAccountId: 'debt', destinationAccountId: '' };
        expect(getDebtTransactionFields(DebtAction.Add, DebtSource.DebtOnly, 'debt', 'money')).toEqual(expense);
        expect(getDebtTransactionFields(DebtAction.Add, DebtSource.Purchase, 'debt', 'money')).toEqual(expense);
        expect(getDebtTransactionFields(DebtAction.Add, DebtSource.Money, 'debt', 'money')).toEqual({ type: TransactionType.Transfer, sourceAccountId: 'debt', destinationAccountId: 'money' });
    });
});

describe('categories of debts', () => {
    test('a category is recognized by its description after it was renamed', () => {
        expect(isNewDebtCategory(category('1', 'Apa saja', CategoryType.Expense, 'catatan; Tipe = Hutang'))).toBe(true);
        expect(isNewDebtCategory(category('1', 'Hutang baru', CategoryType.Expense))).toBe(false);
        expect(isNewDebtCategory(category('1', 'Kado', CategoryType.Expense, 'budget=5000; tipe=khusus'))).toBe(false);
        expect(isNewDebtCategory(category('1', 'Hutang', CategoryType.Transfer, 'tipe=hutang'))).toBe(false);
        expect(isNewDebtCategory(undefined)).toBe(false);
        expect(getNewDebtCategoryIds({ a: category('a', 'A', CategoryType.Expense, 'tipe=hutang'), b: category('b', 'B', CategoryType.Expense) })).toEqual(['a']);
    });

    test('a visible category is preferred to a hidden one', () => {
        const parent = category('p', 'P', CategoryType.Expense, '', [category('old', 'X', CategoryType.Expense, 'tipe=hutang', undefined, true), category('new', 'Y', CategoryType.Expense, 'tipe=hutang')]);
        expect(findMarkedCategory([parent], 'tipe=hutang')?.id).toBe('new');
        expect(findMarkedCategory([], 'tipe=hutang')).toBeUndefined();
        expect(findMarkedCategory(undefined, 'tipe=hutang')).toBeUndefined();
    });

    test('a payment uses the category of the template, then the group, then the first one about debts', () => {
        const debt = Account.of(account('d1', 'Orang A', -100));
        const template = { type: TransactionType.Transfer, destinationAccountId: 'd1', categoryId: 'move' } as TransactionTemplate;
        expect(findPaymentCategoryId(TRANSFERS, [template], debt, 'Cicilan aplikasi')).toBe('move');
        expect(findPaymentCategoryId(TRANSFERS, [{ ...template, categoryId: 'deleted' } as TransactionTemplate], debt, 'Cicilan aplikasi')).toBe('apps');
        expect(findPaymentCategoryId(TRANSFERS, [], debt, 'Hutang ke orang')).toBe('people');
        expect(findPaymentCategoryId([TRANSFERS[1] as TransactionCategory], [], debt, '')).toBe('move');
        expect(findPaymentCategoryId([], [], debt, '')).toBe('');
    });

    test('new categories are created next to the ones about debts', () => {
        expect(findPrimaryCategoryForDebt([...TRANSFERS].reverse())?.id).toBe('p1');
        expect(findPrimaryCategoryForDebt([category('a', 'Kebutuhan', CategoryType.Expense, '', []), category('b', 'Khusus', CategoryType.Expense, '', [])])?.id).toBe('b');
        expect(findPrimaryCategoryForDebt(undefined)).toBeUndefined();
    });
});

describe('debt accounts', () => {
    const accounts = Account.ofMulti([
        account('g', 'Hutang ke orang', 0, { type: AccountType.MultiSubAccounts.type, subAccounts: [account('a', 'A', -150, { parentId: 'g' }), account('b', 'B', 0, { parentId: 'g', hidden: true })] }),
        account('s', 'Sendiri', -20),
        account('h', 'Tersembunyi', -20, { hidden: true }),
        account('w', 'Dompet', 500, { category: AccountCategory.Cash.type, isAsset: true, isLiability: false })
    ]);

    test('only visible debts are listed', () => {
        expect(getDebtAccountGroups(accounts).map(group => [group.id, group.accounts.map(item => item.id)])).toEqual([['g', ['a']], ['', ['s']]]);
        expect(getDebtAccountGroups([])).toEqual([]);
    });

    test('the owed amount is positive and an account which was paid too much is negative', () => {
        expect(getOwedAmount(Account.of(account('a', 'A', -150))).toDoubleNumber()).toBe(150);
        expect(getOwedAmount(Account.of(account('a', 'A', 30))).toDoubleNumber()).toBe(-30);
    });

    test('groups and other accounts are not debt accounts', () => {
        expect(accounts.map(item => isDebtAccount(item))).toEqual([false, true, true, false]);
        expect(isDebtAccount(undefined)).toBe(false);
    });
});

describe('texts which are recognized by the AI', () => {
    const accounts = Object.fromEntries([account('debt', 'A', -10), account('wallet', 'Dompet', 500, { category: AccountCategory.Cash.type, isAsset: true, isLiability: false })].map(item => [item.id, Account.of(item)]));
    const categories = { new: category('new', 'Hutang baru', CategoryType.Expense, 'tipe=hutang'), food: category('food', 'Makan', CategoryType.Expense) };
    const open = (recognized: object) => getDebtPageParams(recognized as never, accounts, categories);

    test('new debts, purchases, borrowed money and payments are told apart', () => {
        expect(open({ type: TransactionType.Expense, sourceAccountId: 'debt', categoryId: 'new', sourceAmount: 100, comment: 'a & b' })).toBe('amount=100&comment=a%20%26%20b&action=add&accountId=debt&source=debt');
        expect(open({ type: TransactionType.Expense, sourceAccountId: 'debt', sourceAmount: 100 })).toBe('amount=100&action=add&accountId=debt&source=debt');
        expect(open({ type: TransactionType.Expense, sourceAccountId: 'debt', categoryId: 'food', sourceAmount: 100 })).toBe('amount=100&action=add&accountId=debt&source=purchase&categoryId=food');
        expect(open({ type: TransactionType.Transfer, sourceAccountId: 'debt', destinationAccountId: 'wallet', sourceAmount: 100 })).toBe('amount=100&action=add&accountId=debt&source=money&moneyAccountId=wallet');
        expect(open({ type: TransactionType.Transfer, sourceAccountId: 'wallet', destinationAccountId: 'debt', sourceAmount: 100 })).toBe('amount=100&action=pay&accountId=debt&moneyAccountId=wallet');
        expect(open({ type: TransactionType.Transfer, destinationAccountId: 'debt', sourceAmount: 100 })).toBe('amount=100&action=pay&accountId=debt');
    });

    test('other transactions stay in the normal form', () => {
        expect(open({ type: TransactionType.Expense, sourceAccountId: 'wallet', categoryId: 'food' })).toBeNull();
        expect(open({ type: TransactionType.Expense, categoryId: 'food' })).toBeNull();
        expect(open({ type: TransactionType.Income, sourceAccountId: 'debt' })).toBeNull();
        expect(open({ type: TransactionType.Transfer, sourceAccountId: 'debt', destinationAccountId: 'debt' })).toBeNull();
        expect(open({})).toBeNull();
    });
});
