<template>
    <f7-page ptr @ptr:refresh="load">
        <f7-navbar>
            <f7-nav-left :back-link="tt('Back')"></f7-nav-left>
            <f7-nav-title :title="tt('Period Summary')"></f7-nav-title>
        </f7-navbar>

        <f7-block class="subnav-segmented-bar">
            <f7-segmented strong round>
                <f7-button round :text="tt('Current Period')" :active="periodsAgo === 0" @click="periodsAgo = 0"></f7-button>
                <f7-button round :text="tt('Previous Period')" :active="periodsAgo === 1" @click="periodsAgo = 1"></f7-button>
            </f7-segmented>
        </f7-block>
        <f7-block class="summary-period">{{ displayPeriod }}</f7-block>

        <f7-block v-if="!loading && summary && !summary.count">{{ tt('Nothing was recorded in this period') }}</f7-block>

        <template v-if="summary && summary.count">
            <f7-list strong inset dividers class="summary-list" :class="{ 'disabled': loading }">
                <f7-list-item :title="tt('Income')"><template #after><b class="text-income">{{ getDisplayAmount(summary.income, summary.incomplete) }}</b></template></f7-list-item>
                <f7-list-item :title="tt('Expense')" :footer="expenseChange"><template #after><b class="text-expense">{{ getDisplayAmount(summary.expense, summary.incomplete) }}</b></template></f7-list-item>
                <f7-list-item v-if="!isDebtsHidden()" :title="tt('Paid for debts')" :footer="summary.debtAdded.isPositive() ? tt('format.misc.newDebts', { amount: getDisplayAmount(summary.debtAdded) }) : ''"><template #after><b>{{ getDisplayAmount(summary.debtPaid) }}</b></template></f7-list-item>
                <f7-list-item v-if="!isDebtsHidden()" :title="tt(summary.moneyChange.isNegative() ? 'Your money went down' : 'Your money went up')"><template #after><b>{{ getDisplayAmount(summary.moneyChange.isNegative() ? summary.moneyChange.negate() : summary.moneyChange, summary.incomplete) }}</b></template></f7-list-item>
            </f7-list>

            <template v-if="topCategories.length">
                <f7-block-title>{{ tt('Where the Money Went') }}</f7-block-title>
                <f7-list strong inset dividers class="summary-list">
                    <f7-list-item class="item-title-full-line" :key="item.id" v-for="item in topCategories">
                        <template #title>
                            <div class="name-and-amount"><span>{{ item.name }}</span><small :class="{ 'text-color-red': item.over }">{{ item.amount }}</small></div>
                            <f7-progressbar class="margin-top-half" :progress="item.percent" :color="item.over ? 'red' : undefined"></f7-progressbar>
                            <small class="text-color-red" v-if="item.over">{{ item.over }}</small>
                        </template>
                    </f7-list-item>
                </f7-list>
            </template>

            <f7-block-title v-if="!isDebtsHidden()">{{ tt('Debts') }}</f7-block-title>
            <f7-list strong inset dividers class="summary-list" v-if="!isDebtsHidden()">
                <f7-list-item :title="tt('Total Debt')" :after="displayTotalDebt" link="/debt"></f7-list-item>
                <f7-list-item :title="tt('Payoff Plan')" link="/debt/plan"></f7-list-item>
            </f7-list>
        </template>
    </f7-page>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue';
import type { Router } from 'framework7/types';

import { useI18n } from '@/locales/helpers.ts';
import { useI18nUIComponents } from '@/lib/ui/mobile.ts';
import { usePeriodSummaryBase } from '@/views/base/PeriodSummaryBase.ts';
import { useDebtListPageBase } from '@/views/base/debts/DebtListPageBase.ts';

import { useSettingsStore } from '@/stores/setting.ts';
import { useTransactionCategoriesStore } from '@/stores/transactionCategory.ts';

import type { SafeToSpendPeriod } from '@/core/safe_to_spend.ts';

import { getPeriodBudgetAmount } from '@/lib/budget_plan.ts';
import { isDebtsHidden } from '@/lib/debt_privacy.ts';
import { getSafeToSpendBudgetDays, parseSafeToSpendDate } from '@/lib/safe_to_spend.ts';
import type { PeriodSummary } from '@/lib/period_summary.ts';

const SUMMARY_MAX_CATEGORIES: number = 6;

const props = defineProps<{
    f7route: Router.Route;
}>();

const { tt, formatGregorianTextualYearMonthDayToLongDate } = useI18n();
const { showToast } = useI18nUIComponents();
const { periodSettings, getPeriod, loadSummary, getDisplayAmount } = usePeriodSummaryBase();
const { displayTotal: displayTotalDebt } = useDebtListPageBase();

const settingsStore = useSettingsStore();
const transactionCategoriesStore = useTransactionCategoriesStore();

const loading = ref<boolean>(true);
const periodsAgo = ref<number>(props.f7route.query['period'] === 'previous' ? 1 : 0);
const summary = ref<PeriodSummary | null>(null);
const previousSummary = ref<PeriodSummary | null>(null);

const period = computed<SafeToSpendPeriod>(() => getPeriod(periodsAgo.value));
const displayPeriod = computed<string>(() => `${formatGregorianTextualYearMonthDayToLongDate(period.value.startDate)} – ${formatGregorianTextualYearMonthDayToLongDate(period.value.endDate)}`);

// A period which is still running cannot be compared with a whole one
const expenseChange = computed<string>(() => {
    if (!summary.value || periodsAgo.value === 0 || !previousSummary.value?.count) {
        return '';
    }

    const change = summary.value.expense.subtract(previousSummary.value.expense);
    return change.isZero() ? '' : tt(change.isPositive() ? 'format.misc.moreThanBefore' : 'format.misc.lessThanBefore', { amount: getDisplayAmount(change.isNegative() ? change.negate() : change) });
});

const topCategories = computed(() => {
    const visible = settingsStore.appSettings.showAmountInHomePage;
    const items = summary.value?.categories ?? [];
    const highest = items[0]?.amount.toDoubleNumber() ?? 0;
    const context = {
        period: period.value,
        budgetDays: getSafeToSpendBudgetDays(period.value, parseSafeToSpendDate(periodSettings.value.firstBalanceDate)),
        startDay: periodSettings.value.startDay
    };

    return items.slice(0, SUMMARY_MAX_CATEGORIES).map(item => {
        const category = transactionCategoriesStore.allTransactionCategoriesMap[item.id];
        const amount = item.amount.toDoubleNumber();
        const budget = category ? getPeriodBudgetAmount(category.comment, context) : 0;

        return {
            id: item.id,
            name: category?.name ?? tt(isDebtsHidden() ? 'Others' : 'Unknown'),
            amount: getDisplayAmount(item.amount),
            percent: visible && highest > 0 ? amount / highest * 100 : 0,
            over: visible && budget > 0 && amount > budget ? tt('format.misc.amountOverBudget', { amount: getDisplayAmount(amount - budget) }) : ''
        };
    });
});

function load(done?: () => void): void {
    const ago = periodsAgo.value;
    const current = getPeriod(ago);
    const previous = getPeriod(ago + 1);

    loading.value = true;

    Promise.all([
        loadSummary(current.startTime, current.endTime),
        loadSummary(previous.startTime, previous.endTime)
    ]).then(([currentSummary, olderSummary]) => {
        // Another period may have been chosen in the meantime
        if (ago === periodsAgo.value) {
            summary.value = currentSummary;
            previousSummary.value = olderSummary;
        }
    }).catch(error => {
        if (!error.processed) {
            showToast(error.message || error);
        }
    }).finally(() => {
        if (ago === periodsAgo.value) {
            loading.value = false;
        }

        done?.();
    });
}

watch(periodsAgo, () => {
    summary.value = null;
    load();
});

load();
</script>

<style>
.summary-period {
    margin-block: 8px 0;
    font-size: 14px;
    text-align: center;
    opacity: 0.6;
}

.summary-list .item-title,
.summary-list .item-footer {
    white-space: normal;
}
</style>
