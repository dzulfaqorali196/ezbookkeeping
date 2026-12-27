import type { BigDecimal } from '@/core/numeral.ts';
import { TransactionType } from '@/core/transaction.ts';

import type { Account } from '@/models/account.ts';
import type { TransactionCategory } from '@/models/transaction_category.ts';
import type { TransactionInfoResponse } from '@/models/transaction.ts';

import { BIG_DECIMAL_ZERO } from './numeral.ts';
import { isDebtAccount, isNewDebtCategory } from './debt.ts';
import { getHiddenAccountCurrency } from './debt_privacy.ts';

export interface PeriodSummary {
    readonly income: BigDecimal;
    readonly expense: BigDecimal;
    readonly debtPaid: BigDecimal;
    readonly debtAdded: BigDecimal;
    // The change of the money of the user: purchases which were paid by others do not lower it, borrowed money raises it
    readonly moneyChange: BigDecimal;
    readonly categories: { readonly id: string, readonly amount: BigDecimal }[];
    readonly count: number;
    readonly incomplete: boolean;
}

export function summarizeTransactions(transactions: TransactionInfoResponse[], allAccountsMap: Record<string, Account>, allCategoriesMap: Record<string, TransactionCategory>, convert: (amount: number, currency: string) => BigDecimal | null): PeriodSummary {
    const categoryAmounts: Record<string, BigDecimal> = {};
    let income: BigDecimal = BIG_DECIMAL_ZERO;
    let expense: BigDecimal = BIG_DECIMAL_ZERO;
    let debtPaid: BigDecimal = BIG_DECIMAL_ZERO;
    let debtAdded: BigDecimal = BIG_DECIMAL_ZERO;
    let moneyChange: BigDecimal = BIG_DECIMAL_ZERO;
    let count: number = 0;
    let incomplete: boolean = false;

    for (const transaction of transactions) {
        const sourceAccount = allAccountsMap[transaction.sourceAccountId];

        // The first balance of an account is neither income nor expense
        const currency = sourceAccount?.currency ?? getHiddenAccountCurrency(transaction.sourceAccountId);

        if (!currency || transaction.type === TransactionType.ModifyBalance) {
            continue;
        }

        const amount = convert(transaction.sourceAmount, currency);

        if (!amount) {
            incomplete = true;
            continue;
        }

        const fromDebt = isDebtAccount(sourceAccount);
        count++;

        if (transaction.type === TransactionType.Income) {
            income = income.add(amount);
            moneyChange = fromDebt ? moneyChange : moneyChange.add(amount);
        } else if (transaction.type === TransactionType.Expense) {
            if (fromDebt) {
                debtAdded = debtAdded.add(amount);
            } else {
                moneyChange = moneyChange.subtract(amount);
            }

            if (!isNewDebtCategory(allCategoriesMap[transaction.categoryId])) {
                expense = expense.add(amount);
                categoryAmounts[transaction.categoryId] = (categoryAmounts[transaction.categoryId] ?? BIG_DECIMAL_ZERO).add(amount);
            }
        } else if (transaction.type === TransactionType.Transfer) {
            const toDebt = isDebtAccount(allAccountsMap[transaction.destinationAccountId]);

            if (toDebt && !fromDebt) {
                debtPaid = debtPaid.add(amount);
                moneyChange = moneyChange.subtract(amount);
            } else if (fromDebt && !toDebt) {
                debtAdded = debtAdded.add(amount);
                moneyChange = moneyChange.add(amount);
            }
        }
    }

    return {
        income,
        expense,
        debtPaid,
        debtAdded,
        moneyChange,
        categories: Object.keys(categoryAmounts).map(id => ({ id, amount: categoryAmounts[id] as BigDecimal })).sort((a, b) => b.amount.compareTo(a.amount)),
        count,
        incomplete
    };
}
