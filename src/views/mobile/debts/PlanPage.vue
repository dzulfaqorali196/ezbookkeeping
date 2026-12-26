<template>
    <f7-page @page:afterin="onPageAfterIn">
        <f7-navbar>
            <f7-nav-left :back-link="tt('Back')"></f7-nav-left>
            <f7-nav-title :title="tt('Payoff Plan')"></f7-nav-title>
        </f7-navbar>

        <f7-list strong inset dividers class="payoff-amount-list">
            <f7-list-item class="payoff-amount text-color-primary" link="#" no-chevron
                          :header="tt('Money for debts each month')" :title="getAmountText(monthlyAmount)" @click="showAmountSheet = true">
                <number-pad-sheet :min-value="0" :max-value="TRANSACTION_MAX_AMOUNT" :currency="defaultCurrency"
                                  v-model:show="showAmountSheet" v-model="monthlyAmount"></number-pad-sheet>
            </f7-list-item>
            <f7-list-item>
                <template #title>
                    <div class="payoff-choices">
                        <f7-button small tonal round :key="item" :text="(item > 0 ? '+' : '−') + getAmountText(Math.abs(item))"
                                   :class="{ 'disabled': monthlyAmount + item < 0 }"
                                   v-for="item in STEPS" @click="monthlyAmount += item"></f7-button>
                    </div>
                </template>
            </f7-list-item>
        </f7-list>

        <f7-block v-if="!loading && !includedDebts.length">{{ tt('No debts, nice!') }}</f7-block>

        <template v-if="!loading && includedDebts.length && monthlyAmount > 0">
            <f7-card class="debt-summary-card">
                <f7-card-content>
                    <div class="debt-summary-title">{{ tt(payoff.finished ? 'Debt-free in' : 'Not paid off within 20 years') }}</div>
                    <div class="debt-summary-amount" v-if="payoff.finished">{{ lastMonth ? getDisplayMonth(lastMonth.month) : '' }}</div>
                    <div class="debt-summary-title" v-if="payoff.finished">{{ tt('format.misc.payoffDuration', { n: payoff.months.length }) }}</div>
                </f7-card-content>
            </f7-card>

            <f7-block class="payoff-warning text-color-orange" v-if="shortageMonths.length">
                {{ tt('format.misc.payoffShortage', { months: shortageMonths.map(item => getDisplayMonth(item.month)).join(', '), amount: getDebtAmountText(highestDue) }) }}
            </f7-block>

            <f7-block-title>{{ tt('Order of Payment') }}</f7-block-title>
            <f7-list strong inset dividers class="payoff-list">
                <f7-list-item :key="item.account.id" v-for="item in debtOrder">
                    <template #title>
                        <div>{{ item.account.name }}</div>
                        <small class="payoff-info">{{ getDebtAmountText(item.owed) }} · {{ tt(item.unpaid.length ? 'follows its due dates' : 'no due date') }}</small>
                    </template>
                    <template #after>
                        <span class="payoff-finish">{{ payoff.finishMonths[item.account.id] ? tt('format.misc.paidOffIn', { month: getDisplayMonth(payoff.finishMonths[item.account.id]!) }) : '-' }}</span>
                    </template>
                </f7-list-item>
            </f7-list>

            <f7-block-title>{{ tt('Each Month') }}</f7-block-title>
            <f7-list strong inset dividers accordion-list class="payoff-list">
                <f7-list-item accordion-item link="#" :key="month.month" v-for="month in payoff.months">
                    <template #title>
                        <div>{{ getDisplayMonth(month.month) }}</div>
                        <small class="payoff-info">{{ tt('format.misc.debtRemaining', { amount: getDebtAmountText(month.remaining) }) }}</small>
                    </template>
                    <template #after>
                        <b :class="{ 'text-color-orange': month.shortage > 0 }">{{ getDebtAmountText(month.payments.reduce((sum, item) => sum + item.amount, 0)) }}</b>
                    </template>
                    <f7-accordion-content>
                        <f7-block class="payoff-month">
                            <div class="preview-footer-row" :key="item.id" v-for="item in month.payments">
                                <span>{{ accountNames[item.id] }}</span>
                                <span>{{ getDebtAmountText(item.amount) }}</span>
                            </div>
                            <div v-if="!month.payments.length">{{ tt('Nothing is due this month') }}</div>
                            <div class="text-color-orange" v-if="month.shortage > 0">{{ tt('format.misc.shortOf', { amount: getDebtAmountText(month.shortage) }) }}</div>
                        </f7-block>
                    </f7-accordion-content>
                </f7-list-item>
            </f7-list>
            <f7-block class="payoff-info">{{ tt('Interest and late fees are not included. Debts in other currencies are left out.') }}</f7-block>
        </template>
    </f7-page>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue';

import { useI18n } from '@/locales/helpers.ts';
import { useI18nUIComponents } from '@/lib/ui/mobile.ts';
import { type ScheduledDebt, useInstallmentBase } from '@/views/base/debts/InstallmentBase.ts';
import { usePeriodSummaryBase } from '@/views/base/PeriodSummaryBase.ts';

import { useUserStore } from '@/stores/user.ts';
import { useAccountsStore } from '@/stores/account.ts';

import { AMOUNT_FACTOR } from '@/consts/numeral.ts';
import { TRANSACTION_MAX_AMOUNT } from '@/consts/transaction.ts';

import { parseBigDecimal } from '@/lib/numeral.ts';
import { type Payoff, type PayoffMonth, calculatePayoff, getHighestMonthlyInstallments } from '@/lib/installment.ts';
import { getPayoffMonthlyAmount, setPayoffMonthlyAmount } from '@/lib/payoff_setting.ts';

const STEPS: number[] = [-500000, -100000, 100000, 500000, 1000000].map(amount => amount * AMOUNT_FACTOR);

const { tt, formatAmountToLocalizedNumeralsWithCurrency } = useI18n();
const { showToast } = useI18nUIComponents();
const { debts, updateToday, getDisplayAmount, getDisplayMonth } = useInstallmentBase();
const { getPeriod } = usePeriodSummaryBase();

const userStore = useUserStore();
const accountsStore = useAccountsStore();

const loading = ref<boolean>(true);
const monthlyAmount = ref<number>(getPayoffMonthlyAmount());
const showAmountSheet = ref<boolean>(false);

const defaultCurrency = computed<string>(() => userStore.currentUserDefaultCurrency);
const includedDebts = computed<ScheduledDebt[]>(() => debts.value.filter(item => item.owed > 0 && item.account.currency === defaultCurrency.value));
const accountNames = computed<Record<string, string>>(() => Object.fromEntries(debts.value.map(item => [item.account.id, item.account.name])));
// The salary of the end of a month pays for the next month, so the plan starts with the month in which the current period ends
const payoff = computed<Payoff>(() => calculatePayoff(includedDebts.value.map(item => ({ id: item.account.id, owed: item.owed, installments: item.unpaid })), monthlyAmount.value, getPeriod(0).endDate.substring(0, 7)));
const lastMonth = computed<PayoffMonth | undefined>(() => payoff.value.months[payoff.value.months.length - 1]);
const shortageMonths = computed<PayoffMonth[]>(() => payoff.value.months.filter(item => item.shortage > 0).slice(0, 3));
const highestDue = computed<number>(() => getHighestMonthlyInstallments(includedDebts.value.flatMap(item => item.unpaid)));
const debtOrder = computed<ScheduledDebt[]>(() => [...includedDebts.value].sort((a, b) =>
    (payoff.value.finishMonths[a.account.id] ?? '9').localeCompare(payoff.value.finishMonths[b.account.id] ?? '9') || a.owed - b.owed));

function getAmountText(amount: number): string {
    return formatAmountToLocalizedNumeralsWithCurrency(parseBigDecimal(amount), defaultCurrency.value);
}

function getDebtAmountText(amount: number): string {
    return getDisplayAmount(amount, defaultCurrency.value);
}

function load(): void {
    accountsStore.loadAllAccounts({ force: false }).then(() => {
        loading.value = false;

        // Enough for the installments of the most expensive month is a useful start
        if (!monthlyAmount.value) {
            const unit = 500000 * AMOUNT_FACTOR;
            monthlyAmount.value = Math.max(unit * 2, Math.ceil(highestDue.value / unit) * unit);
        }
    }).catch(error => {
        if (!error.processed) {
            showToast(error.message || error);
        }
    });
}

function onPageAfterIn(): void {
    updateToday();
    load();
}

watch(monthlyAmount, value => setPayoffMonthlyAmount(value));

load();
</script>

<style>
.payoff-amount .item-title {
    font-size: 32px;
    font-weight: 600;
    line-height: 1.3;
}

.payoff-choices {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
}

.payoff-choices > .button {
    width: auto;
    height: 36px;
    padding-inline: 12px;
}

.payoff-list .item-title {
    white-space: normal;
}

.payoff-list .payoff-finish {
    max-width: 130px;
    white-space: normal;
    text-align: end;
}

.payoff-info {
    font-size: 13px;
    opacity: 0.6;
}

.payoff-month {
    margin-block: 4px 12px;
}

.payoff-warning {
    margin-block: 12px 0;
}
</style>
