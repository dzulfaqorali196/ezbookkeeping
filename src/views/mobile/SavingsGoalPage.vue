<template>
    <f7-page class="savings-goal-page page-with-preview-footer">
        <f7-navbar>
            <f7-nav-left :class="{ 'disabled': saving }" :back-link="tt('Back')"></f7-nav-left>
            <f7-nav-title :title="tt('Savings Goal')"></f7-nav-title>
        </f7-navbar>

        <f7-list strong inset dividers class="margin-top debt-edit-list" :class="{ 'disabled': loading || saving }">
            <f7-list-item class="debt-edit-amount" link="#" no-chevron :header="tt('How much do you need?')" :title="getAmountText(amount)" @click="openAmountSheet('amount')"></f7-list-item>
            <f7-list-item :header="tt('Where do you save it?')">
                <template #title>
                    <div class="debt-edit-choices">
                        <f7-button small round :key="item.id" :text="item.name" :fill="item.id === accountId" :tonal="item.id !== accountId"
                                   v-for="item in selectableAccounts" @click="selectAccount(item.id)"></f7-button>
                    </div>
                </template>
            </f7-list-item>
        </f7-list>

        <f7-block class="subnav-segmented-bar">
            <f7-segmented strong round>
                <f7-button round :text="tt('There is a date')" :active="hasDate" @click="hasDate = true"></f7-button>
                <f7-button round :text="tt('Fixed amount per month')" :active="!hasDate" @click="hasDate = false"></f7-button>
            </f7-segmented>
        </f7-block>

        <f7-list strong inset dividers class="debt-edit-list" :class="{ 'disabled': loading || saving }">
            <f7-list-input type="date" :label="tt('Needed on')" :value="date" @input="date = $event.target.value" v-if="hasDate"></f7-list-input>
            <f7-list-item link="#" no-chevron :header="tt('Saved every month')" :title="getAmountText(monthly)" @click="openAmountSheet('monthly')" v-else></f7-list-item>
        </f7-list>

        <f7-list strong inset dividers v-if="savedGoal">
            <f7-list-button :title="tt('Put money in now')" @click="f7router.navigate(`/transaction/add?type=${TransactionType.Transfer}&destinationAccountId=${accountId}`)"></f7-list-button>
            <f7-list-button color="red" :title="tt('Delete this goal')" @click="showConfirm('Do you want to delete this goal? The money stays where it is.', () => save(null))"></f7-list-button>
        </f7-list>

        <template #fixed>
            <div class="preview-footer">
                <div class="savings-goal-preview" v-if="account && isValidSavingsGoal(goal)">{{ getDescription(goal, account) }}</div>
                <f7-button large fill round :class="{ 'disabled': loading || saving }" :text="tt('Save')" @click="submit"></f7-button>
            </div>
        </template>

        <number-pad-sheet :min-value="0" :max-value="TRANSACTION_MAX_AMOUNT" :currency="account?.currency"
                          :model-value="editing === 'amount' ? amount : monthly" v-model:show="showAmountSheet"
                          @update:model-value="setAmount"></number-pad-sheet>
    </f7-page>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';
import type { Router } from 'framework7/types';

import { useI18n } from '@/locales/helpers.ts';
import { useI18nUIComponents, showLoading, hideLoading } from '@/lib/ui/mobile.ts';
import { useSavingsGoalBase } from '@/views/base/SavingsGoalBase.ts';

import { useAccountsStore } from '@/stores/account.ts';
import { useUserStore } from '@/stores/user.ts';

import { TransactionType } from '@/core/transaction.ts';
import { AMOUNT_FACTOR } from '@/consts/numeral.ts';
import { TRANSACTION_MAX_AMOUNT } from '@/consts/transaction.ts';
import type { Account } from '@/models/account.ts';

import { addMonths, isValidDate } from '@/lib/installment.ts';
import { parseBigDecimal } from '@/lib/numeral.ts';
import { type SavingsGoal, isValidSavingsGoal, parseSavingsGoal } from '@/lib/savings_goal.ts';

const props = defineProps<{
    f7route: Router.Route;
    f7router: Router.Router;
}>();

const { tt, formatAmountToLocalizedNumeralsWithCurrency } = useI18n();
const { showToast, showConfirm } = useI18nUIComponents();
const { today, savingsAccounts, getDescription, saveSavingsGoal } = useSavingsGoalBase();

const accountsStore = useAccountsStore();
const userStore = useUserStore();

const loading = ref<boolean>(true);
const saving = ref<boolean>(false);
const accountId = ref<string>(props.f7route.query['accountId'] ?? '');
const amount = ref<number>(0);
const monthly = ref<number>(0);
const hasDate = ref<boolean>(true);
const date = ref<string>(addMonths(today.value, 12));
const editing = ref<'amount' | 'monthly'>('amount');
const showAmountSheet = ref<boolean>(false);

const account = computed<Account | undefined>(() => savingsAccounts.value.find(item => item.id === accountId.value));
const savedGoal = computed<SavingsGoal | null>(() => account.value ? parseSavingsGoal(account.value.comment) : null);
// An account has one goal, so another goal is saved in another account
const selectableAccounts = computed<Account[]>(() => savingsAccounts.value.filter(item => props.f7route.query['accountId'] ? item.id === accountId.value : !parseSavingsGoal(item.comment)));
const goal = computed<SavingsGoal>(() => ({ amount: amount.value, date: hasDate.value ? date.value : '', monthly: hasDate.value ? 0 : monthly.value }));

function getAmountText(value: number): string {
    return formatAmountToLocalizedNumeralsWithCurrency(parseBigDecimal(value), account.value?.currency ?? userStore.currentUserDefaultCurrency);
}

function openAmountSheet(type: 'amount' | 'monthly'): void {
    editing.value = type;
    showAmountSheet.value = true;
}

function setAmount(value: number): void {
    (editing.value === 'amount' ? amount : monthly).value = value;
}

function selectAccount(id: string): void {
    accountId.value = id;
}

function showError(error: { message?: string, processed?: boolean }): void {
    if (!error.processed) {
        showToast(error.message || (error as string));
    }
}

function submit(): void {
    if (amount.value < AMOUNT_FACTOR) {
        showToast('Fill in how much you need');
        openAmountSheet('amount');
    } else if (!account.value) {
        showToast('Choose where you save it');
    } else if (hasDate.value && (!isValidDate(date.value) || date.value <= today.value)) {
        showToast('Choose a date in the future');
    } else if (!hasDate.value && monthly.value < AMOUNT_FACTOR) {
        showToast('Fill in how much you save every month');
        openAmountSheet('monthly');
    } else {
        save(goal.value);
    }
}

function save(value: SavingsGoal | null): void {
    if (saving.value || !account.value) {
        return;
    }

    saving.value = true;
    showLoading();

    saveSavingsGoal(account.value.id, value).then(() => {
        showToast(value ? 'The goal has been saved' : 'The goal has been deleted');
        props.f7router.back();
    }).catch(showError).finally(() => {
        saving.value = false;
        hideLoading();
    });
}

accountsStore.loadAllAccounts({ force: false }).catch(error => {
    if (!error.isUpToDate) {
        throw error;
    }
}).then(() => {
    if (savedGoal.value) {
        amount.value = savedGoal.value.amount;
        monthly.value = savedGoal.value.monthly;
        hasDate.value = !!savedGoal.value.date;
        date.value = savedGoal.value.date || date.value;
    }

    loading.value = false;
}).catch(showError);
</script>

<style>
.savings-goal-page .savings-goal-preview {
    text-align: center;
}
</style>
