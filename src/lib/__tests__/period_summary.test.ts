import { describe, expect, test } from 'vitest';

import { AccountCategory, AccountType } from '@/core/account.ts';
import { CategoryType } from '@/core/category.ts';
import { TransactionType } from '@/core/transaction.ts';
import { Account } from '@/models/account.ts';
import { TransactionCategory } from '@/models/transaction_category.ts';

import { parseBigDecimal } from '../numeral.ts';
import { summarizeTransactions } from '../period_summary.ts';

const account = (id: string, category: AccountCategory, currency: string = 'IDR') => Account.of({ id, name: id, parentId: '0', category: category.type, type: AccountType.SingleAccount.type, icon: '1', iconType: 0, color: '000000', currency, balance: '0', comment: '', displayOrder: 1, hidden: false, isAsset: category !== AccountCategory.DebtAccount, isLiability: category === AccountCategory.DebtAccount } as never);
const category = (id: string, comment: string = '') => TransactionCategory.of({ id, name: id, parentId: 'p', type: CategoryType.Expense, icon: '1', iconType: 0, color: '000000', comment, displayOrder: 1, hidden: false } as never);
const accounts = { cash: account('cash', AccountCategory.Cash), bank: account('bank', AccountCategory.Cash), usd: account('usd', AccountCategory.Cash, 'USD'), debt: account('debt', AccountCategory.DebtAccount) };
const categories = { food: category('food'), fun: category('fun'), new: category('new', 'tipe=hutang') };
const item = (type: number, sourceAccountId: string, sourceAmount: number, categoryId: string = '', destinationAccountId: string = '0') => ({ type, sourceAccountId, sourceAmount, categoryId, destinationAccountId, destinationAmount: sourceAmount });

function summarize(...items: object[]) {
    const { categories: list, income, expense, debtPaid, debtAdded, moneyChange, ...others } = summarizeTransactions(items as never, accounts, categories, (amount, currency) => currency === 'IDR' ? parseBigDecimal(amount) : null);
    return { ...others, amounts: [income, expense, debtPaid, debtAdded, moneyChange].map(amount => amount.toDoubleNumber()), list: list.map(({ id, amount }) => `${id} ${amount.toDoubleNumber()}`) };
}

describe('summary of a period', () => {
    test('separates expenses, debts and moved money', () => {
        expect(summarize(
            item(TransactionType.ModifyBalance, 'cash', 9999),
            item(TransactionType.Income, 'cash', 1000),
            item(TransactionType.Expense, 'cash', 100, 'food'),
            item(TransactionType.Expense, 'bank', 30, 'fun'),
            item(TransactionType.Expense, 'debt', 50, 'food'),
            item(TransactionType.Expense, 'debt', 400, 'new'),
            item(TransactionType.Transfer, 'cash', 200, 'x', 'debt'),
            item(TransactionType.Transfer, 'debt', 70, 'x', 'bank'),
            item(TransactionType.Transfer, 'cash', 500, 'x', 'bank')
        )).toEqual({ amounts: [1000, 180, 200, 520, 740], list: ['food 150', 'fun 30'], count: 8, incomplete: false });
    });

    test('tells when an amount cannot be converted, and skips deleted accounts', () => {
        expect(summarize(item(TransactionType.Expense, 'usd', 5, 'food'), item(TransactionType.Expense, 'gone', 5, 'food'))).toEqual({ amounts: [0, 0, 0, 0, 0], list: [], count: 0, incomplete: true });
    });
});
