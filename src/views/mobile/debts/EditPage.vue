<template>
    <f7-page class="debt-edit-page" @page:afterin="onPageAfterIn">
        <f7-navbar>
            <f7-nav-left :class="{ 'disabled': submitting }" :back-link="tt('Back')"></f7-nav-left>
            <f7-nav-title :title="tt(title)"></f7-nav-title>
        </f7-navbar>

        <f7-block class="subnav-segmented-bar">
            <f7-segmented strong round>
                <f7-button round :text="tt('Add a Debt')" :active="action === DebtAction.Add" @click="action = DebtAction.Add"></f7-button>
                <f7-button round :text="tt('Pay a Debt')" :active="action === DebtAction.Pay" @click="action = DebtAction.Pay"></f7-button>
            </f7-segmented>
        </f7-block>

        <f7-list strong inset dividers class="margin-top-half debt-edit-list" :class="{ 'disabled': loading || submitting }">
            <f7-list-item class="debt-edit-amount" link="#" no-chevron
                          :class="{ 'text-expense': action === DebtAction.Add, 'text-income': action === DebtAction.Pay }"
                          :header="tt('Amount')" :title="displayAmount" @click="showAmountSheet = true">
                <number-pad-sheet :min-value="0" :max-value="TRANSACTION_MAX_AMOUNT" :currency="currency"
                                  v-model:show="showAmountSheet" v-model="amount"></number-pad-sheet>
            </f7-list-item>
            <f7-list-item class="debt-edit-pay-all" v-if="canPayAll">
                <template #title>
                    <f7-button small tonal round :text="tt('format.misc.payAll', { amount: displayOwed })" @click="fillInWholeDebt"></f7-button>
                </template>
            </f7-list-item>
            <f7-list-item :header="tt(action === DebtAction.Pay ? 'Whose debt do you pay?' : 'Who do you owe?')">
                <template #title>
                    <div class="debt-edit-choices">
                        <f7-button small round :key="account.id" :text="account.name"
                                   :fill="account.id === debtAccountId" :tonal="account.id !== debtAccountId"
                                   v-for="account in selectableDebtAccounts" @click="debtAccountId = account.id"></f7-button>
                        <f7-button small round outline icon-f7="plus" :text="tt('Someone New')" @click="openNewAccountSheet" v-if="action === DebtAction.Add"></f7-button>
                    </div>
                </template>
            </f7-list-item>
        </f7-list>

        <template v-if="action === DebtAction.Add">
            <f7-block-title>{{ tt('What was it for?') }}</f7-block-title>
            <f7-list strong inset dividers class="debt-edit-sources" :class="{ 'disabled': loading || submitting }">
                <f7-list-item radio radio-icon="start" name="debt-source" :key="item.type" :value="item.type"
                              :title="tt(item.title)" :footer="tt(item.description)"
                              :checked="source === item.type" @change="source = item.type"
                              v-for="item in DEBT_SOURCES"></f7-list-item>
            </f7-list>
        </template>

        <f7-list strong inset dividers class="margin-top debt-edit-list" :class="{ 'disabled': loading || submitting }">
            <f7-list-item class="list-item-with-header-and-title" link="#" no-chevron
                          :header="tt(action === DebtAction.Pay ? 'Paid from' : 'The money came into')"
                          :title="moneyAccount?.name ?? tt('Unspecified')"
                          @click="showAccountSheet = true" v-if="usesMoneyAccount">
                <two-column-list-item-selection-sheet primary-key-field="id" primary-value-field="category"
                                                      primary-title-field="name" primary-footer-field="displayBalance"
                                                      primary-icon-field="icon" primary-icon-type-field="iconType" primary-icon-type="account"
                                                      primary-sub-items-field="accounts"
                                                      :primary-title-i18n="true"
                                                      secondary-key-field="id" secondary-value-field="id"
                                                      secondary-title-field="name" secondary-footer-field="displayBalance"
                                                      secondary-icon-field="icon" secondary-icon-type-field="iconType" secondary-icon-type="account" secondary-color-field="color"
                                                      :items="categorizedMoneyAccounts"
                                                      v-model:show="showAccountSheet"
                                                      v-model="moneyAccountId">
                </two-column-list-item-selection-sheet>
            </f7-list-item>
            <f7-list-item class="list-item-with-header-and-title" link="#" no-chevron
                          :header="tt('Category')" :title="purchaseCategoryName || tt('Unspecified')"
                          @click="showCategorySheet = true" v-if="action === DebtAction.Add && source === DebtSource.Purchase">
                <tree-view-selection-sheet primary-key-field="id" primary-title-field="name"
                                           primary-icon-field="icon" primary-icon-type-field="iconType" primary-icon-type="category" primary-color-field="color"
                                           primary-hidden-field="hidden" primary-sub-items-field="subCategories"
                                           secondary-key-field="id" secondary-value-field="id" secondary-title-field="name"
                                           secondary-icon-field="icon" secondary-icon-type-field="iconType" secondary-icon-type="category" secondary-color-field="color"
                                           secondary-hidden-field="hidden"
                                           :enable-filter="true" :filter-placeholder="tt('Find category')" :filter-no-items-text="tt('No available category')"
                                           :items="purchaseCategories"
                                           v-model:show="showCategorySheet"
                                           v-model="purchaseCategoryId">
                </tree-view-selection-sheet>
            </f7-list-item>
            <f7-list-item class="list-item-with-header-and-title" link="#" no-chevron
                          :header="tt('Date')" :title="displayDate" @click="showDateTimeSheet = true">
                <date-time-selection-sheet init-mode="date" :timezone-utc-offset="timezoneUtcOffset"
                                           v-model:show="showDateTimeSheet" v-model="time">
                </date-time-selection-sheet>
            </f7-list-item>
            <f7-list-input type="text" autocomplete="off" :maxlength="TRANSACTION_MAX_COMMENT_LENGTH"
                           :label="tt('Note (optional)')" :placeholder="tt('For example: concert tickets')"
                           v-model:value="comment"></f7-list-input>
        </f7-list>

        <template #fixed>
            <div class="debt-edit-footer">
                <template v-if="debtAccount && amount > 0">
                    <div class="debt-edit-preview-row" :key="row.name" v-for="row in previewRows">
                        <span>{{ row.name }}</span>
                        <span class="debt-edit-preview-amounts" v-if="row.changed">
                            <span class="debt-edit-preview-before">{{ row.before }}</span>
                            <f7-icon class="icon-with-direction" f7="arrow_right" size="13px"></f7-icon>
                            <b>{{ row.after }}</b>
                        </span>
                        <span class="debt-edit-preview-amounts" v-else>
                            <b>{{ row.before }}</b>
                            <span class="debt-edit-preview-before">{{ tt('stays the same') }}</span>
                        </span>
                    </div>
                    <div class="text-color-orange" v-if="paidTooMuch">{{ tt('This is more than the debt.') }}</div>
                    <div class="text-color-orange" v-if="notEnoughMoney">{{ tt('This is more than the balance of the account.') }}</div>
                </template>
                <f7-button large fill round :class="{ 'disabled': loading || submitting }" :text="tt(action === DebtAction.Pay ? 'Save Payment' : 'Save Debt')" @click="submit"></f7-button>
            </div>
        </template>

        <f7-sheet swipe-to-close swipe-handler=".swipe-handler" class="debt-new-account-sheet" style="height: auto"
                  :opened="showNewAccountSheet" @sheet:opened="onNewAccountSheetOpened" @sheet:closed="showNewAccountSheet = false">
            <div class="swipe-handler"></div>
            <f7-page-content class="no-padding-top">
                <div class="padding-horizontal padding-top">
                    <div class="ebk-sheet-title"><b>{{ tt('Someone New') }}</b></div>
                </div>
                <f7-list strong inset dividers class="margin-vertical">
                    <f7-list-input type="text" autocomplete="off" :maxlength="64" :label="tt('Name')" :placeholder="tt('Name of the person or app')"
                                   v-model:value="newAccountName"></f7-list-input>
                </f7-list>
                <div class="padding-horizontal padding-bottom">
                    <div v-if="newAccountGroups.length > 1">{{ tt('Which group does it belong to?') }}</div>
                    <div class="debt-edit-choices margin-bottom" v-if="newAccountGroups.length > 1">
                        <f7-button small round :key="group.id" :text="group.name"
                                   :fill="group.id === newAccountGroupId" :tonal="group.id !== newAccountGroupId"
                                   v-for="group in newAccountGroups" @click="newAccountGroupId = group.id"></f7-button>
                    </div>
                    <f7-button large fill round :class="{ 'disabled': !newAccountName.trim() || submitting }" :text="tt('Add')" @click="saveNewAccount"></f7-button>
                </div>
            </f7-page-content>
        </f7-sheet>
    </f7-page>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';
import type { Router } from 'framework7/types';

import { useI18n } from '@/locales/helpers.ts';
import { useI18nUIComponents, showLoading, hideLoading } from '@/lib/ui/mobile.ts';
import { useDebtEditPageBase } from '@/views/base/debts/DebtEditPageBase.ts';

import { useSettingsStore } from '@/stores/setting.ts';
import { useAccountsStore } from '@/stores/account.ts';
import { useTransactionCategoriesStore } from '@/stores/transactionCategory.ts';
import { useTransactionTemplatesStore } from '@/stores/transactionTemplate.ts';

import { DebtAction, DebtSource } from '@/core/debt.ts';
import { CategoryType } from '@/core/category.ts';
import { DISPLAY_HIDDEN_AMOUNT } from '@/consts/numeral.ts';
import { TRANSACTION_MAX_AMOUNT, TRANSACTION_MAX_COMMENT_LENGTH } from '@/consts/transaction.ts';

import { parseDateTimeFromUnixTimeWithTimezoneOffset } from '@/lib/datetime.ts';
import { getTransactionSecondaryCategoryName } from '@/lib/category.ts';
import { type DebtAccountGroup, getOwedAmount } from '@/lib/debt.ts';

const DEBT_SOURCES: { type: DebtSource, title: string, description: string }[] = [
    { type: DebtSource.DebtOnly, title: 'Just record the debt', description: 'Only the debt grows. Your balance and your budget stay the same.' },
    { type: DebtSource.Money, title: 'I borrowed money', description: 'The debt grows, and the money is added to your account.' },
    { type: DebtSource.Purchase, title: 'They paid for my purchase', description: 'The debt grows, and it counts as your spending in the budget.' }
];

const props = defineProps<{
    f7route: Router.Route;
    f7router: Router.Router;
}>();

const { tt, formatAmountToLocalizedNumeralsWithCurrency, formatDateTimeToLongDate, getCategorizedAccountsWithDisplayBalance } = useI18n();
const { showToast, showConfirm, routeBackOnError } = useI18nUIComponents();
const {
    action,
    source,
    amount,
    debtAccountId,
    moneyAccountId,
    purchaseCategoryId,
    comment,
    time,
    submitting,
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
    setInitialValues,
    fillInWholeDebt,
    addDebtAccount,
    save
} = useDebtEditPageBase();

const settingsStore = useSettingsStore();
const accountsStore = useAccountsStore();
const transactionCategoriesStore = useTransactionCategoriesStore();
const transactionTemplatesStore = useTransactionTemplatesStore();

const loading = ref<boolean>(true);
const loadingError = ref<unknown | null>(null);
const pageShown = ref<boolean>(false);
const showAmountSheet = ref<boolean>(false);
const showAccountSheet = ref<boolean>(false);
const showCategorySheet = ref<boolean>(false);
const showDateTimeSheet = ref<boolean>(false);
const showNewAccountSheet = ref<boolean>(false);
const newAccountName = ref<string>('');
const newAccountGroupId = ref<string>('');

const categorizedMoneyAccounts = computed(() => getCategorizedAccountsWithDisplayBalance(moneyAccounts.value, settingsStore.appSettings.showAccountBalance, settingsStore.appSettings.accountCategoryOrders));
const newAccountGroups = computed<DebtAccountGroup[]>(() => debtGroups.value.filter(group => !!group.parent));
const purchaseCategoryName = computed<string>(() => getTransactionSecondaryCategoryName(purchaseCategoryId.value, transactionCategoriesStore.allTransactionCategories[CategoryType.Expense]));
const canPayAll = computed<boolean>(() => action.value === DebtAction.Pay && !!debtAccount.value && getOwedAmount(debtAccount.value).isPositive() && !getOwedAmount(debtAccount.value).equals(amount.value));
const displayOwed = computed<string>(() => debtAccount.value ? formatAmountToLocalizedNumeralsWithCurrency(settingsStore.appSettings.showAccountBalance ? getOwedAmount(debtAccount.value) : DISPLAY_HIDDEN_AMOUNT, currency.value) : '');
const displayDate = computed<string>(() => formatDateTimeToLongDate(parseDateTimeFromUnixTimeWithTimezoneOffset(time.value, timezoneUtcOffset.value)));

function showError(error: { message?: string, processed?: boolean }): void {
    if (!error.processed) {
        showToast(error.message || (error as string));
    }
}

// The number pad is opened first, because the amount is always needed
function openAmountSheetIfNeeded(): void {
    if (pageShown.value && !loading.value && !amount.value && (debtAccountId.value || !debtAccounts.value.length)) {
        showAmountSheet.value = true;
    }
}

function init(): void {
    const promises: Promise<unknown>[] = [
        accountsStore.loadAllAccounts({ force: false }),
        transactionCategoriesStore.loadAllCategories({ force: false }),
        transactionTemplatesStore.loadAllNormalTemplates({ force: false })
    ];

    // A refresh of the previous page may still be running, it is rejected when nothing has changed
    Promise.all(promises.map(promise => promise.catch(error => {
        if (!error.isUpToDate) {
            throw error;
        }
    }))).then(() => {
        setInitialValues(props.f7route.query);
        loading.value = false;
        openAmountSheetIfNeeded();
    }).catch(error => {
        loadingError.value = error;
        showError(error);
    });
}

function openNewAccountSheet(): void {
    newAccountName.value = '';
    newAccountGroupId.value = newAccountGroups.value[0]?.id ?? '';
    showNewAccountSheet.value = true;
}

function saveNewAccount(): void {
    if (submitting.value) {
        return;
    }

    submitting.value = true;
    showLoading();

    addDebtAccount(newAccountName.value, newAccountGroupId.value).then(() => {
        showNewAccountSheet.value = false;
    }).catch(showError).finally(() => {
        submitting.value = false;
        hideLoading();
    });
}

function submit(): void {
    if (submitting.value) {
        return;
    }

    if (problemMessage.value) {
        showToast(problemMessage.value);

        if (!amount.value) {
            showAmountSheet.value = true;
        } else if (debtAccount.value && !usesMoneyAccount.value && source.value === DebtSource.Purchase) {
            showCategorySheet.value = true;
        }

        return;
    }

    if (paidTooMuch.value) {
        showConfirm('This is more than the debt. Do you want to save it anyway?', saveAndGoBack);
        return;
    }

    saveAndGoBack();
}

function saveAndGoBack(): void {
    if (submitting.value) {
        return;
    }

    submitting.value = true;
    showLoading();

    save().then(() => {
        showToast(action.value === DebtAction.Pay ? 'The payment has been saved' : 'The debt has been saved');
        props.f7router.back();
    }).catch(showError).finally(() => {
        submitting.value = false;
        hideLoading();
    });
}

function onPageAfterIn(): void {
    pageShown.value = true;
    routeBackOnError(props.f7router, loadingError);
    openAmountSheetIfNeeded();
}

function onNewAccountSheetOpened(): void {
    document.querySelector<HTMLInputElement>('.debt-new-account-sheet.modal-in input[type=text]')?.focus();
}

init();
</script>

<style>
.debt-edit-amount .item-title {
    font-size: 36px;
    font-weight: 600;
    line-height: 1.3;
}

.debt-edit-choices {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    padding-top: 8px;
}

.debt-edit-choices > .button {
    width: auto;
    max-width: 100%;
    height: auto;
    min-height: 38px;
    padding: 8px 16px;
    line-height: 1.3;
    white-space: normal;
    overflow-wrap: anywhere;
}

.debt-edit-list .item-title,
.debt-edit-sources .item-title,
.debt-edit-sources .item-footer {
    white-space: normal;
}

.debt-edit-sources .item-footer {
    padding-top: 2px;
    line-height: 1.4;
}

.debt-edit-page .page-content {
    padding-bottom: calc(190px + var(--f7-safe-area-bottom));
}

.debt-edit-footer {
    position: absolute;
    inset-inline: 0;
    bottom: 0;
    z-index: 500;
    padding: 12px 16px calc(12px + var(--f7-safe-area-bottom));
    border-radius: 20px 20px 0 0;
    background-color: var(--f7-list-strong-bg-color);
    box-shadow: 0 -4px 16px rgba(0, 0, 0, 0.25);
    font-size: 14px;
    line-height: 1.5;
}

.debt-edit-footer > .button {
    margin-top: 8px;
}

.debt-edit-preview-row {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    column-gap: 12px;
}

.debt-edit-preview-amounts {
    display: flex;
    align-items: center;
    gap: 5px;
    margin-inline-start: auto;
    white-space: nowrap;
}

.debt-edit-preview-before {
    opacity: 0.6;
}

.debt-edit-pay-all .button {
    width: auto;
    height: 36px;
    padding-inline: 14px;
}
</style>
