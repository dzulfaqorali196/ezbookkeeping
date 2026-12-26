import { ref, computed, watch } from 'vue';

import { useI18n } from '@/locales/helpers.ts';
import { useInstallmentBase } from './InstallmentBase.ts';

import { useSettingsStore } from '@/stores/setting.ts';
import { useUserStore } from '@/stores/user.ts';
import { useAccountsStore } from '@/stores/account.ts';
import { useTransactionCategoriesStore } from '@/stores/transactionCategory.ts';
import { useTransactionTemplatesStore } from '@/stores/transactionTemplate.ts';
import { useTransactionsStore } from '@/stores/transaction.ts';

import type { BigDecimal } from '@/core/numeral.ts';
import { AccountCategory } from '@/core/account.ts';
import { CategoryType } from '@/core/category.ts';
import { TransactionType } from '@/core/transaction.ts';
import { DebtAction, DebtSource } from '@/core/debt.ts';

import { DISPLAY_HIDDEN_AMOUNT } from '@/consts/numeral.ts';
import { TRANSACTION_MAX_AMOUNT } from '@/consts/transaction.ts';

import { Account } from '@/models/account.ts';
import { TransactionCategory } from '@/models/transaction_category.ts';
import { Transaction } from '@/models/transaction.ts';

import { parseBigDecimal } from '@/lib/numeral.ts';
import {
    getCurrentUnixTime,
    getSameDateTimeWithCurrentTimezone,
    getTimezoneOffsetMinutes,
    parseDateTimeFromUnixTimeWithBrowserTimezone
} from '@/lib/datetime.ts';
import { generateRandomUUID } from '@/lib/misc.ts';
import { isSubCategoryIdAvailable } from '@/lib/category.ts';
import { getPlansAfterPayment, getRemainingPlans, parseInstallmentPlans } from '@/lib/installment.ts';
import logger from '@/lib/logger.ts';
import {
    type DebtAccountGroup,
    NEW_DEBT_CATEGORY_MARK,
    BORROWED_MONEY_CATEGORY_MARK,
    findMarkedCategory,
    findPaymentCategoryId,
    findPrimaryCategoryForDebt,
    getDebtAccountGroups,
    getDebtChange,
    getDebtTransactionFields,
    getOwedAmount,
    isDebtAccount,
    isNewDebtCategory
} from '@/lib/debt.ts';

export interface DebtPreviewRow {
    readonly name: string;
    readonly before: string;
    readonly after: string;
    readonly changed: boolean;
}

export function useDebtEditPageBase() {
    const { tt, formatAmountToLocalizedNumeralsWithCurrency } = useI18n();
    const { saveInstallmentPlans } = useInstallmentBase();

    const settingsStore = useSettingsStore();
    const userStore = useUserStore();
    const accountsStore = useAccountsStore();
    const transactionCategoriesStore = useTransactionCategoriesStore();
    const transactionTemplatesStore = useTransactionTemplatesStore();
    const transactionsStore = useTransactionsStore();

    const action = ref<DebtAction>(DebtAction.Add);
    const source = ref<DebtSource>(DebtSource.DebtOnly);
    const amount = ref<number>(0);
    const debtAccountId = ref<string>('');
    const moneyAccountId = ref<string>('');
    const purchaseCategoryId = ref<string>('');
    const comment = ref<string>('');
    const time = ref<number>(getCurrentTime());
    const submitting = ref<boolean>(false);

    // The same request is sent with the same id, so the server saves it only once when it is sent again
    let clientSessionId: string = generateRandomUUID();
    const newAccountSessionIds: Record<string, string> = {};

    const debtGroups = computed<DebtAccountGroup[]>(() => getDebtAccountGroups(accountsStore.allAccounts));
    const debtAccounts = computed<Account[]>(() => debtGroups.value.flatMap(group => group.accounts));
    const debtAccount = computed<Account | undefined>(() => debtAccounts.value.find(account => account.id === debtAccountId.value));
    const moneyAccounts = computed<Account[]>(() => accountsStore.allVisiblePlainAccounts.filter(account => account.isAsset && (!debtAccount.value || account.currency === debtAccount.value.currency)));
    const moneyAccount = computed<Account | undefined>(() => moneyAccounts.value.find(account => account.id === moneyAccountId.value));
    const currency = computed<string>(() => debtAccount.value?.currency || userStore.currentUserDefaultCurrency);
    const usesMoneyAccount = computed<boolean>(() => action.value === DebtAction.Pay || source.value === DebtSource.Money);
    const timezoneUtcOffset = computed<number>(() => getTimezoneOffsetMinutes(time.value, settingsStore.appSettings.timeZone));

    // A purchase counts in the budget, so the category which is left out of it cannot be chosen
    const purchaseCategories = computed<TransactionCategory[]>(() => (transactionCategoriesStore.allTransactionCategories[CategoryType.Expense] ?? []).map(category => {
        if (!category.subCategories?.some(subCategory => isNewDebtCategory(subCategory))) {
            return category;
        }

        const newCategory = category.clone();
        newCategory.subCategories = category.subCategories.filter(subCategory => !isNewDebtCategory(subCategory));
        return newCategory;
    }));

    // Somebody who has been paid off cannot be paid again
    const selectableDebtAccounts = computed<Account[]>(() => action.value === DebtAction.Pay
        ? debtAccounts.value.filter(account => account.id === debtAccountId.value || getOwedAmount(account).isPositive()) : debtAccounts.value);

    const title = computed<string>(() => action.value === DebtAction.Pay ? 'Pay a Debt' : 'Add a Debt');
    const displayAmount = computed<string>(() => formatAmountToLocalizedNumeralsWithCurrency(parseBigDecimal(amount.value), currency.value));

    const problemMessage = computed<string | null>(() => {
        if (amount.value <= 0) {
            return 'Please enter the amount';
        } else if (amount.value > TRANSACTION_MAX_AMOUNT) {
            return 'The amount is invalid';
        } else if (!debtAccount.value) {
            return 'Please choose who the debt is with';
        } else if (usesMoneyAccount.value && !moneyAccount.value) {
            return 'Please choose an account';
        } else if (action.value === DebtAction.Add && source.value === DebtSource.Purchase && !isSubCategoryIdAvailable(purchaseCategories.value, purchaseCategoryId.value)) {
            return 'Please choose a category';
        }

        return null;
    });

    const previewRows = computed<DebtPreviewRow[]>(() => {
        const rows: DebtPreviewRow[] = [];
        const change = getDebtChange(action.value, source.value, amount.value);

        if (debtAccount.value) {
            rows.push(getPreviewRow(tt('format.misc.debtTo', { name: debtAccount.value.name }), getOwedAmount(debtAccount.value), change.debt));
        }

        const account = moneyAccount.value;

        if (account) {
            rows.push(getPreviewRow(tt('format.misc.balanceOf', { name: account.name }), parseBigDecimal(account.balance), change.money));
        }

        return rows;
    });

    const paidTooMuch = computed<boolean>(() => action.value === DebtAction.Pay && !!debtAccount.value && amount.value > 0 && getOwedAmount(debtAccount.value).lessThan(amount.value));
    const notEnoughMoney = computed<boolean>(() => action.value === DebtAction.Pay && !!moneyAccount.value && amount.value > 0 && parseBigDecimal(moneyAccount.value.balance).lessThan(amount.value));

    function getCurrentTime(): number {
        return getSameDateTimeWithCurrentTimezone(parseDateTimeFromUnixTimeWithBrowserTimezone(getCurrentUnixTime())).getUnixTime();
    }

    function getPreviewRow(name: string, before: BigDecimal, change: number): DebtPreviewRow {
        const visible = settingsStore.appSettings.showAccountBalance;

        return {
            name: name,
            before: formatAmountToLocalizedNumeralsWithCurrency(visible ? before : DISPLAY_HIDDEN_AMOUNT, currency.value),
            after: formatAmountToLocalizedNumeralsWithCurrency(visible ? before.add(change) : DISPLAY_HIDDEN_AMOUNT, currency.value),
            changed: change !== 0
        };
    }

    function setInitialValues(query: Record<string, string | undefined>): void {
        const queryAmount = parseInt(query['amount'] || '', 10);
        const queryTime = parseInt(query['time'] || '', 10);

        action.value = query['action'] === DebtAction.Pay ? DebtAction.Pay : DebtAction.Add;
        source.value = query['source'] === DebtSource.Money || query['source'] === DebtSource.Purchase ? query['source'] : DebtSource.DebtOnly;
        amount.value = queryAmount > 0 && queryAmount <= TRANSACTION_MAX_AMOUNT ? queryAmount : 0;
        comment.value = query['comment'] || '';

        if (queryTime > 0) {
            time.value = queryTime;
        }

        if (query['categoryId'] && isSubCategoryIdAvailable(purchaseCategories.value, query['categoryId'])) {
            purchaseCategoryId.value = query['categoryId'];
        }

        if (query['accountId'] && debtAccounts.value.some(account => account.id === query['accountId'])) {
            debtAccountId.value = query['accountId'];
        } else if (debtAccounts.value.length === 1) {
            debtAccountId.value = (debtAccounts.value[0] as Account).id;
        }

        moneyAccountId.value = query['moneyAccountId'] || '';
        chooseSuitableMoneyAccount();
    }

    function chooseSuitableMoneyAccount(): void {
        if (moneyAccount.value) {
            return;
        }

        const defaultAccount = moneyAccounts.value.find(account => account.id === userStore.currentUserDefaultAccountId);
        moneyAccountId.value = (defaultAccount ?? moneyAccounts.value[0])?.id ?? '';
    }

    // Adds a person or an app to an existing group of debts, or as a debt of its own when there is no group
    async function addDebtAccount(name: string, groupId: string): Promise<void> {
        const accountName = name.trim();
        const existingAccount = debtAccounts.value.find(account => account.name.trim().toLowerCase() === accountName.toLowerCase());

        if (existingAccount) {
            debtAccountId.value = existingAccount.id;
            return;
        }

        // The AI finds accounts by their name, so two accounts should not share a name
        const sameNameAccount = accountsStore.allMixedPlainAccounts.find(account => account.name.trim().toLowerCase() === accountName.toLowerCase());

        if (sameNameAccount) {
            throw { message: isDebtAccount(sameNameAccount) ? 'This person is already in the account list, but hidden. Show them there first.' : 'This name is already used by another account' };
        }

        // The same name keeps its id, so a person who was saved although the answer got lost is not added twice
        const sessionId = newAccountSessionIds[accountName + groupId] ??= generateRandomUUID();

        if (!groupId) {
            const account = Account.createNewAccount(AccountCategory.DebtAccount, userStore.currentUserDefaultCurrency, getCurrentTime());
            account.name = accountName;
            debtAccountId.value = (await accountsStore.saveAccount({ account, subAccounts: [], isEdit: false, clientSessionId: sessionId })).id;
            return;
        }

        // The whole group is sent to the server, so it has to be the latest one
        const group = await accountsStore.getAccount({ accountId: groupId });
        const oldSubAccounts = group.subAccounts ?? [];
        const addedAccount = oldSubAccounts.find(account => account.name.trim().toLowerCase() === accountName.toLowerCase());

        if (addedAccount) {
            accountsStore.updateAccountListInvalidState(true);
            await accountsStore.loadAllAccounts({ force: false });
            debtAccountId.value = addedAccount.id;
            return;
        }

        const newSubAccount = group.createNewSubAccount(oldSubAccounts[0]?.currency || userStore.currentUserDefaultCurrency, getCurrentTime());

        if (oldSubAccounts[0]) {
            newSubAccount.icon = oldSubAccounts[0].icon;
            newSubAccount.iconType = oldSubAccounts[0].iconType;
            newSubAccount.color = oldSubAccounts[0].color;
        }

        newSubAccount.name = accountName;

        const savedGroup = await accountsStore.saveAccount({ account: group, subAccounts: [...oldSubAccounts, newSubAccount], isEdit: true, clientSessionId: sessionId });
        const oldIds = new Set(oldSubAccounts.map(account => account.id));
        const savedAccount = (savedGroup.subAccounts ?? []).find(account => !oldIds.has(account.id));

        await accountsStore.loadAllAccounts({ force: false });

        if (savedAccount) {
            debtAccountId.value = savedAccount.id;
        }
    }

    async function getCategoryIdToSave(): Promise<string> {
        if (action.value === DebtAction.Pay) {
            const group = debtGroups.value.find(item => item.accounts.some(account => account.id === debtAccountId.value));
            const categoryId = findPaymentCategoryId(transactionCategoriesStore.allTransactionCategories[CategoryType.Transfer], transactionTemplatesStore.allVisibleNormalTemplates, debtAccount.value, group?.name ?? '');
            return categoryId || createCategory(CategoryType.Transfer, tt('Debt Payment'), '');
        } else if (source.value === DebtSource.Purchase) {
            return purchaseCategoryId.value;
        } else if (source.value === DebtSource.Money) {
            return getMarkedCategoryId(CategoryType.Transfer, tt('Borrowed Money'), BORROWED_MONEY_CATEGORY_MARK);
        }

        return getMarkedCategoryId(CategoryType.Expense, tt('New Debt'), NEW_DEBT_CATEGORY_MARK);
    }

    async function getMarkedCategoryId(type: CategoryType, name: string, mark: string): Promise<string> {
        const category = findMarkedCategory(transactionCategoriesStore.allTransactionCategories[type], mark);

        if (!category) {
            return createCategory(type, name, mark);
        }

        // The server refuses hidden categories
        for (const item of [transactionCategoriesStore.allTransactionCategoriesMap[category.parentId], category]) {
            if (item?.hidden) {
                await transactionCategoriesStore.hideCategory({ category: item, hidden: false });
            }
        }

        return category.id;
    }

    async function createCategory(type: CategoryType, name: string, mark: string): Promise<string> {
        // Another device may have created the category in the meantime
        await transactionCategoriesStore.loadAllCategories({ force: true }).catch(error => {
            if (!error.isUpToDate) {
                throw error;
            }
        });

        const existingCategory = mark ? findMarkedCategory(transactionCategoriesStore.allTransactionCategories[type], mark) : undefined;

        if (existingCategory) {
            return existingCategory.id;
        }

        let primaryCategory = findPrimaryCategoryForDebt(transactionCategoriesStore.allTransactionCategories[type]);

        if (!primaryCategory) {
            const newPrimaryCategory = TransactionCategory.createNewCategory(type);
            newPrimaryCategory.name = tt('Debts');
            primaryCategory = await transactionCategoriesStore.saveCategory({ category: newPrimaryCategory, isEdit: false, clientSessionId: generateRandomUUID() });
        }

        const category = TransactionCategory.createNewCategory(type, primaryCategory.id);
        category.name = name;
        category.comment = mark;
        category.icon = primaryCategory.icon;
        category.iconType = primaryCategory.iconType;
        category.color = primaryCategory.color;

        return (await transactionCategoriesStore.saveCategory({ category, isEdit: false, clientSessionId: generateRandomUUID() })).id;
    }

    // What has been paid follows from the balance, so paid installments are removed before the debt grows
    async function removePaidInstallments(): Promise<void> {
        const plans = parseInstallmentPlans(debtAccount.value?.comment ?? '');

        if (action.value === DebtAction.Add && debtAccount.value && plans.length) {
            await saveInstallmentPlans(debtAccount.value.id, getRemainingPlans(plans, getOwedAmount(debtAccount.value).toDoubleNumber()));
        }
    }

    async function save(): Promise<Transaction> {
        await removePaidInstallments();

        const paidPlans = action.value === DebtAction.Pay && debtAccount.value
            ? getPlansAfterPayment(parseInstallmentPlans(debtAccount.value.comment), getOwedAmount(debtAccount.value).toDoubleNumber(), amount.value) : null;
        const fields = getDebtTransactionFields(action.value, source.value, debtAccountId.value, moneyAccountId.value);
        const transaction = Transaction.createNewTransaction(fields.type, time.value, settingsStore.appSettings.timeZone, timezoneUtcOffset.value);

        transaction.setCategoryId(await getCategoryIdToSave());
        transaction.sourceAccountId = fields.sourceAccountId;
        transaction.destinationAccountId = fields.destinationAccountId;
        transaction.sourceAmount = amount.value;
        transaction.destinationAmount = fields.type === TransactionType.Transfer ? amount.value : 0;
        transaction.comment = comment.value.trim();

        const savedTransaction = await transactionsStore.saveTransaction({
            transaction: transaction,
            defaultCurrency: userStore.currentUserDefaultCurrency,
            isEdit: false,
            clientSessionId: clientSessionId
        });

        clientSessionId = generateRandomUUID();

        if (paidPlans) {
            // The payment itself is saved already, so it should not be sent again when only this fails
            await saveInstallmentPlans(debtAccountId.value, paidPlans).catch(error => logger.error('failed to update installments', error));
        }

        return savedTransaction;
    }

    function fillInWholeDebt(): void {
        if (debtAccount.value) {
            amount.value = Math.max(0, getOwedAmount(debtAccount.value).toDoubleNumber());
        }
    }

    watch(debtAccountId, () => chooseSuitableMoneyAccount());

    // A changed form is another debt, it should not be mistaken for the previous one which is sent again
    watch([action, source, amount, debtAccountId, moneyAccountId, purchaseCategoryId, comment, time], () => {
        clientSessionId = generateRandomUUID();
    });

    return {
        // states
        action,
        source,
        amount,
        debtAccountId,
        moneyAccountId,
        purchaseCategoryId,
        comment,
        time,
        submitting,
        // computed states
        debtGroups,
        debtAccounts,
        selectableDebtAccounts,
        debtAccount,
        moneyAccounts,
        moneyAccount,
        currency,
        usesMoneyAccount,
        timezoneUtcOffset,
        purchaseCategories,
        title,
        displayAmount,
        problemMessage,
        previewRows,
        paidTooMuch,
        notEnoughMoney,
        // functions
        setInitialValues,
        fillInWholeDebt,
        addDebtAccount,
        save
    };
}
