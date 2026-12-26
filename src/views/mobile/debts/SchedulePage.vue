<template>
    <f7-page class="debt-schedule-page page-with-preview-footer">
        <f7-navbar>
            <f7-nav-left :class="{ 'disabled': saving }" :back-link="tt('Back')"></f7-nav-left>
            <f7-nav-title :title="tt('Installments')"></f7-nav-title>
        </f7-navbar>

        <f7-block-title>{{ debt?.account.name }}</f7-block-title>
        <f7-block v-if="!plans.length && !loading">{{ tt('This debt has no due date. Add an installment to be reminded before it is due.') }}</f7-block>

        <f7-list strong inset dividers class="debt-schedule-list" :class="{ 'disabled': loading || saving }" :key="plan.key" v-for="plan in plans">
            <f7-list-item link="#" no-chevron :header="tt('Amount of each installment')" :title="getAmountText(plan.amount)" @click="editingPlan = plan; showAmountSheet = true"></f7-list-item>
            <f7-list-item :title="tt('How many are left')">
                <template #after>
                    <div class="debt-schedule-count">
                        <f7-button small tonal round text="−" :class="{ 'disabled': plan.count <= 1 }" :aria-label="tt('Fewer')" @click="plan.count--"></f7-button>
                        <b>{{ plan.count }}×</b>
                        <f7-button small tonal round text="+" :class="{ 'disabled': plan.count >= INSTALLMENT_MAX_COUNT }" :aria-label="tt('Add')" @click="plan.count++"></f7-button>
                    </div>
                </template>
            </f7-list-item>
            <f7-list-input type="date" :label="tt('Next due date')" :value="plan.startDate" @input="plan.startDate = $event.target.value"></f7-list-input>
            <f7-list-button color="red" :title="tt('Delete')" @click="plans = plans.filter(item => item !== plan)"></f7-list-button>
        </f7-list>

        <f7-block>
            <f7-button large tonal round icon-f7="plus" :class="{ 'disabled': loading || saving || plans.length >= 5 }" :text="tt('Add Installments')" @click="addPlan"></f7-button>
        </f7-block>

        <template #fixed>
            <div class="preview-footer">
                <div class="preview-footer-row">
                    <span>{{ tt('Total of the installments') }}</span>
                    <b class="preview-footer-amounts">{{ getAmountText(total) }}</b>
                </div>
                <div class="preview-footer-row">
                    <span>{{ tt('Total Debt') }}</span>
                    <b class="preview-footer-amounts">{{ getDisplayAmount(debt?.owed ?? 0, debt?.account.currency ?? '') }}</b>
                </div>
                <div class="text-color-orange" v-if="plans.length && difference !== 0">{{ tt(difference > 0 ? 'format.misc.debtWithoutDueDate' : 'format.misc.installmentsTooHigh', { amount: getAmountText(Math.abs(difference)) }) }}</div>
                <f7-button large fill round :class="{ 'disabled': loading || saving }" :text="tt('Save')" @click="save"></f7-button>
            </div>
        </template>

        <number-pad-sheet :min-value="0" :max-value="TRANSACTION_MAX_AMOUNT" :currency="debt?.account.currency"
                          :model-value="editingPlan?.amount ?? 0" v-model:show="showAmountSheet"
                          @update:model-value="editingPlan && (editingPlan.amount = $event)"></number-pad-sheet>
    </f7-page>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';
import type { Router } from 'framework7/types';

import { useI18n } from '@/locales/helpers.ts';
import { useI18nUIComponents, showLoading, hideLoading } from '@/lib/ui/mobile.ts';
import { type ScheduledDebt, useInstallmentBase } from '@/views/base/debts/InstallmentBase.ts';

import { useAccountsStore } from '@/stores/account.ts';

import { AMOUNT_FACTOR } from '@/consts/numeral.ts';
import { TRANSACTION_MAX_AMOUNT } from '@/consts/transaction.ts';

import { parseBigDecimal } from '@/lib/numeral.ts';
import { INSTALLMENT_MAX_COUNT, addMonths, getRemainingPlans, isValidDate } from '@/lib/installment.ts';

interface EditablePlan {
    key: number;
    amount: number;
    count: number;
    startDate: string;
}

const props = defineProps<{
    f7route: Router.Route;
    f7router: Router.Router;
}>();

const { tt, formatAmountToLocalizedNumeralsWithCurrency } = useI18n();
const { showToast } = useI18nUIComponents();
const { today, debts, getDisplayAmount, saveInstallmentPlans } = useInstallmentBase();

const accountsStore = useAccountsStore();

const loading = ref<boolean>(true);
const saving = ref<boolean>(false);
const plans = ref<EditablePlan[]>([]);
const editingPlan = ref<EditablePlan | null>(null);
const showAmountSheet = ref<boolean>(false);

let nextKey: number = 0;

const debt = computed<ScheduledDebt | undefined>(() => debts.value.find(item => item.account.id === props.f7route.query['accountId']));
const total = computed<number>(() => plans.value.reduce((sum, plan) => sum + plan.amount * plan.count, 0));
const difference = computed<number>(() => (debt.value?.owed ?? 0) - total.value);

function getAmountText(amount: number): string {
    return formatAmountToLocalizedNumeralsWithCurrency(parseBigDecimal(amount), debt.value?.account.currency ?? '');
}

function showError(error: { message?: string, processed?: boolean }): void {
    if (!error.processed) {
        showToast(error.message || (error as string));
    }
}

function addPlan(): void {
    const plan: EditablePlan = { key: nextKey++, amount: 0, count: 1, startDate: addMonths(today.value, 1) };
    plans.value.push(plan);
    editingPlan.value = plans.value[plans.value.length - 1] ?? null;
    showAmountSheet.value = true;
}

function save(): void {
    if (saving.value || !debt.value) {
        return;
    } else if (plans.value.some(plan => plan.amount < AMOUNT_FACTOR || !isValidDate(plan.startDate))) {
        showToast('Fill in the amount and the date of every installment');
        return;
    }

    // The balance tells what has been paid, so the first installments would count as paid
    if (plans.value.length && difference.value < 0) {
        showToast('The installments are more than the debt. Add the rest to the debt first, for example the interest.', 4000);
        return;
    }

    saving.value = true;
    showLoading();

    saveInstallmentPlans(debt.value.account.id, plans.value.map(plan => ({ amount: Math.round(plan.amount / AMOUNT_FACTOR) * AMOUNT_FACTOR, count: plan.count, startDate: plan.startDate }))).then(() => {
        showToast('The installments have been saved');
        props.f7router.back();
    }).catch(showError).finally(() => {
        saving.value = false;
        hideLoading();
    });
}

accountsStore.loadAllAccounts({ force: false }).then(() => {
    if (debt.value) {
        // Paid installments are not shown again
        plans.value = getRemainingPlans(debt.value.plans, debt.value.owed).map(plan => ({ ...plan, key: nextKey++ }));
    }

    loading.value = false;
}).catch(showError);
</script>

<style>
.debt-schedule-list .debt-schedule-count {
    display: flex;
    align-items: center;
    gap: 10px;
    color: var(--f7-text-color);
}

.debt-schedule-list .debt-schedule-count > b {
    min-width: 36px;
    text-align: center;
}

.debt-schedule-list .debt-schedule-count > .button {
    width: 44px;
    height: 40px;
    padding: 0;
    font-size: 20px;
}

.debt-schedule-list .item-title {
    white-space: normal;
}
</style>
