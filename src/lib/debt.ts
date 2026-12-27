import type { BigDecimal } from '@/core/numeral.ts';
import { AccountCategory, AccountType } from '@/core/account.ts';
import { CategoryType } from '@/core/category.ts';
import { TransactionType } from '@/core/transaction.ts';
import { DebtAction, DebtSource } from '@/core/debt.ts';

import type { Account } from '@/models/account.ts';
import type { RecognizedTransactionResponse } from '@/models/large_language_model.ts';
import type { TransactionCategory } from '@/models/transaction_category.ts';
import type { TransactionTemplate } from '@/models/transaction_template.ts';

import { values } from '@/core/base.ts';
import { parseBigDecimal } from './numeral.ts';
import { getHiddenNewDebtCategoryIds } from './debt_privacy.ts';

// The categories which are created for debts are recognized by their description, so the user can rename them
export const NEW_DEBT_CATEGORY_MARK: string = 'tipe=hutang';
export const BORROWED_MONEY_CATEGORY_MARK: string = 'tipe=pinjaman';

const DEBT_CATEGORY_NAME_PATTERN: RegExp = /\b(h?utang|cicil(an)?|pinjaman|debts?|loans?|installments?|repayments?)\b/i;

export interface DebtAccountGroup {
    readonly id: string;
    readonly name: string;
    readonly parent?: Account;
    readonly accounts: Account[];
}

export function hasCategoryMark(category: TransactionCategory, mark: string): boolean {
    return category.comment.split(/[;\r\n]+/).some(item => item.replace(/\s+/g, '').toLowerCase() === mark);
}

export function isNewDebtCategory(category: TransactionCategory | undefined | null): boolean {
    return !!category && category.type === CategoryType.Expense && hasCategoryMark(category, NEW_DEBT_CATEGORY_MARK);
}

// New debts are saved as expenses of the debt account, but nothing has been spent, so they are left out of the expenses
export function getNewDebtCategoryIds(allCategoriesMap: Record<string, TransactionCategory>): string[] {
    return [...new Set([...[...values(allCategoriesMap)].filter(category => isNewDebtCategory(category)).map(category => category.id), ...getHiddenNewDebtCategoryIds()])];
}

export function findMarkedCategory(categories: TransactionCategory[] | undefined, mark: string): TransactionCategory | undefined {
    const candidates: TransactionCategory[] = [];

    for (const primaryCategory of categories ?? []) {
        for (const category of primaryCategory.subCategories ?? []) {
            if (hasCategoryMark(category, mark)) {
                candidates.push(category);
            }
        }
    }

    return candidates.find(category => !category.hidden) ?? candidates[0];
}

// The primary category in which a new category for debts is created
export function findPrimaryCategoryForDebt(categories: TransactionCategory[] | undefined): TransactionCategory | undefined {
    const visibleCategories = (categories ?? []).filter(category => !category.hidden);
    return visibleCategories.find(category => DEBT_CATEGORY_NAME_PATTERN.test(category.name)) ?? visibleCategories[visibleCategories.length - 1];
}

// A template of the user which pays this debt tells the category best, otherwise the category is chosen by its name
export function findPaymentCategoryId(categories: TransactionCategory[] | undefined, templates: TransactionTemplate[], debtAccount: Account | undefined, groupName: string): string {
    const available: { primaryCategory: TransactionCategory, category: TransactionCategory }[] = [];

    for (const primaryCategory of categories ?? []) {
        if (primaryCategory.hidden) {
            continue;
        }

        for (const category of primaryCategory.subCategories ?? []) {
            if (!category.hidden && !hasCategoryMark(category, BORROWED_MONEY_CATEGORY_MARK)) {
                available.push({ primaryCategory, category });
            }
        }
    }

    const template = debtAccount ? templates.find(item => item.type === TransactionType.Transfer && item.destinationAccountId === debtAccount.id && available.some(({ category }) => category.id === item.categoryId)) : undefined;

    if (template) {
        return template.categoryId;
    }

    const debtCategories = available.filter(({ primaryCategory, category }) => DEBT_CATEGORY_NAME_PATTERN.test(category.name) || DEBT_CATEGORY_NAME_PATTERN.test(primaryCategory.name));
    const groupWords = groupName.toLowerCase().split(/\s+/).filter(word => word.length > 3 && !DEBT_CATEGORY_NAME_PATTERN.test(word));
    const sameGroup = debtCategories.find(({ category }) => groupWords.some(word => category.name.toLowerCase().includes(word)));

    return (sameGroup ?? debtCategories[0] ?? available[0])?.category.id ?? '';
}

export function isDebtAccount(account: Account | undefined | null): boolean {
    return !!account && account.category === AccountCategory.DebtAccount.type && account.type === AccountType.SingleAccount.type;
}

export function getDebtAccountGroups(allAccounts: Account[]): DebtAccountGroup[] {
    const groups: DebtAccountGroup[] = [];
    const singleAccounts: Account[] = [];

    for (const account of allAccounts) {
        if (account.category !== AccountCategory.DebtAccount.type || account.hidden) {
            continue;
        }

        if (account.type === AccountType.MultiSubAccounts.type) {
            groups.push({ id: account.id, name: account.name, parent: account, accounts: (account.subAccounts ?? []).filter(subAccount => !subAccount.hidden) });
        } else {
            singleAccounts.push(account);
        }
    }

    if (singleAccounts.length) {
        groups.push({ id: '', name: '', accounts: singleAccounts });
    }

    return groups;
}

// The balance of a debt account is negative when the user owes money
export function getOwedAmount(account: Account): BigDecimal {
    return parseBigDecimal(account.balance).negate();
}

export interface DebtChange {
    // positive when the debt grows
    readonly debt: number;
    // positive when the money of the user grows
    readonly money: number;
}

export function getDebtChange(action: DebtAction, source: DebtSource, amount: number): DebtChange {
    if (action === DebtAction.Pay) {
        return { debt: -amount, money: -amount };
    }

    return { debt: amount, money: source === DebtSource.Money ? amount : 0 };
}

export interface DebtTransactionFields {
    readonly type: TransactionType.Expense | TransactionType.Transfer;
    readonly sourceAccountId: string;
    readonly destinationAccountId: string;
}

export function getDebtTransactionFields(action: DebtAction, source: DebtSource, debtAccountId: string, moneyAccountId: string): DebtTransactionFields {
    if (action === DebtAction.Pay) {
        return { type: TransactionType.Transfer, sourceAccountId: moneyAccountId, destinationAccountId: debtAccountId };
    } else if (source === DebtSource.Money) {
        return { type: TransactionType.Transfer, sourceAccountId: debtAccountId, destinationAccountId: moneyAccountId };
    }

    return { type: TransactionType.Expense, sourceAccountId: debtAccountId, destinationAccountId: '' };
}

/**
 * A recognized text about a debt is shown in the page for debts, which tells what will change before it is saved.
 * Returns null when the text is not about a debt.
 */
export function getDebtPageParams(recognized: RecognizedTransactionResponse, allAccountsMap: Record<string, Account>, allCategoriesMap: Record<string, TransactionCategory>): string | null {
    const sourceAccount = allAccountsMap[recognized.sourceAccountId ?? ''];
    const destinationAccount = allAccountsMap[recognized.destinationAccountId ?? ''];
    const params: Record<string, string | number | undefined> = { amount: recognized.sourceAmount, comment: recognized.comment, time: recognized.time };

    if (recognized.type === TransactionType.Expense && isDebtAccount(sourceAccount)) {
        const category = allCategoriesMap[recognized.categoryId ?? ''];
        const purchase = !!category && !isNewDebtCategory(category);

        params['action'] = DebtAction.Add;
        params['accountId'] = recognized.sourceAccountId;
        params['source'] = purchase ? DebtSource.Purchase : DebtSource.DebtOnly;
        params['categoryId'] = purchase ? recognized.categoryId : undefined;
    } else if (recognized.type === TransactionType.Transfer && isDebtAccount(sourceAccount) && !isDebtAccount(destinationAccount)) {
        params['action'] = DebtAction.Add;
        params['accountId'] = recognized.sourceAccountId;
        params['source'] = DebtSource.Money;
        params['moneyAccountId'] = recognized.destinationAccountId;
    } else if (recognized.type === TransactionType.Transfer && isDebtAccount(destinationAccount) && !isDebtAccount(sourceAccount)) {
        params['action'] = DebtAction.Pay;
        params['accountId'] = recognized.destinationAccountId;
        params['moneyAccountId'] = recognized.sourceAccountId;
    } else {
        return null;
    }

    return Object.keys(params).filter(key => params[key]).map(key => `${key}=${encodeURIComponent(params[key] as string | number)}`).join('&');
}
