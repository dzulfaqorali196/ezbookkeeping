<template>
    <asset-summary-widget scene="overview" :loading="loading" :height="widget.settings['height'] as number"
                          :light-background-color="widget.settings['lightBackgroundColor'] as ColorValue"
                          :dark-background-color="widget.settings['darkBackgroundColor'] as ColorValue"
                          v-if="widget.type === OverviewWidgetType.AssetSummary" />

    <account-balance-list-widget :loading="loading" :title="widgetTitle"
                                 :show-title="widget.settings['showTitle'] as boolean"
                                 :account-ids="widget.settings['accountIds'] as string[]"
                                 :item-count="widget.settings['itemCount'] as number"
                                 :sort-by="widget.settings['sortBy'] as string"
                                 :always-show-amount="widget.settings['alwaysShowAmount'] as boolean"
                                 :show-available-credit-for-credit-card="widget.settings['showAvailableCreditForCreditCard'] as boolean"
                                 v-else-if="widget.type === OverviewWidgetType.AccountBalanceList" />

    <account-unreconciled-transactions-widget :loading="loading" :editing="editing" :title="widgetTitle"
                                              :hide-when-empty="widget.settings['hideWhenEmpty'] as boolean"
                                              :show-title="widget.settings['showTitle'] as boolean"
                                              :account-ids="widget.settings['accountIds'] as string[]"
                                              :item-count="widget.settings['itemCount'] as number"
                                              :sort-by="widget.settings['sortBy'] as string"
                                              v-else-if="widget.type === OverviewWidgetType.AccountUnreconciledTransactions" />

    <monthly-expense-overview-widget :loading="loading" :height="widget.settings['height'] as number"
                                     :light-background-color="widget.settings['lightBackgroundColor'] as ColorValue"
                                     :dark-background-color="widget.settings['darkBackgroundColor'] as ColorValue"
                                     v-else-if="widget.type === OverviewWidgetType.CurrentMonthOverview" />

    <monthly-expense-progress-widget :loading="loading" :title="widgetTitle"
                                     :show-title="widget.settings['showTitle'] as boolean"
                                     v-else-if="widget.type === OverviewWidgetType.CurrentMonthExpenseProgress" />

    <safe-to-spend-hero :loading="loading" :title="widgetTitle"
                        :start-day="widget.settings['startDay'] as number"
                        :first-balance-date="widget.settings['firstBalanceDate'] as string"
                        v-else-if="widget.type === OverviewWidgetType.SafeToSpend && widget.settings['displayMode'] === SafeToSpendDisplayMode.Summary" />

    <safe-to-spend-widget :loading="loading" :title="widgetTitle"
                          :show-title="widget.settings['showTitle'] as boolean"
                          :start-day="widget.settings['startDay'] as number"
                          :first-balance-date="widget.settings['firstBalanceDate'] as string"
                          :display-mode="widget.settings['displayMode'] as SafeToSpendDisplayMode"
                          v-else-if="widget.type === OverviewWidgetType.SafeToSpend" />

    <budget-allocation-widget :loading="loading" :title="widgetTitle"
                              :start-day="widget.settings['startDay'] as number"
                              v-else-if="widget.type === OverviewWidgetType.BudgetAllocation" />

    <spending-chart-widget :loading="loading" :title="widgetTitle"
                           :show-title="widget.settings['showTitle'] as boolean"
                           :start-day="widget.settings['startDay'] as number"
                           v-else-if="widget.type === OverviewWidgetType.SpendingChart" />

    <quick-add-widget @navigate="onNavigate" v-else-if="widget.type === OverviewWidgetType.QuickAdd" />

    <account-cards-widget :title="widgetTitle" v-else-if="widget.type === OverviewWidgetType.AccountCards" />

    <savings-goals-widget :title="widgetTitle" v-else-if="widget.type === OverviewWidgetType.SavingsGoals" />

    <reminders-widget :title="widgetTitle" v-else-if="widget.type === OverviewWidgetType.Reminders" />

    <news-widget :title="widgetTitle" :show-title="widget.settings['showTitle'] as boolean"
                 v-else-if="widget.type === OverviewWidgetType.News" />

    <period-income-expense-widget :loading="loading" :date-ranges="widget.settings['dateRanges'] as number[]"
                                  v-else-if="widget.type === OverviewWidgetType.PeriodIncomeExpense" />

    <period-net-income-and-savings-rate-widget :loading="loading" :title="widgetTitle"
                                               :show-title="widget.settings['showTitle'] as boolean"
                                               :date-type="widget.settings['dateRange'] as number"
                                               v-else-if="widget.type === OverviewWidgetType.PeriodNetIncomeAndSavingsRate" />

    <expense-category-ranking-widget :loading="loading" :title="widgetTitle"
                                     :show-title="widget.settings['showTitle'] as boolean"
                                     :date-type="widget.settings['dateRange'] as number"
                                     :category-level="widget.settings['categoryLevel'] as string"
                                     :item-count="widget.settings['itemCount'] as number"
                                     v-else-if="widget.type === OverviewWidgetType.ExpenseCategoryRanking" />

    <recent-transactions-widget :loading="loading" :editing="editing" :title="widgetTitle"
                                :show-title="widget.settings['showTitle'] as boolean"
                                :item-count="widget.settings['itemCount'] as number"
                                :account-ids="widget.settings['accountIds'] as string[]"
                                :category-ids="widget.settings['categoryIds'] as string[]"
                                :tag-filter="widget.settings['tagFilter'] as string"
                                :amount-filter="widget.settings['amountFilter'] as string"
                                :keyword="widget.settings['keyword'] as string"
                                v-else-if="widget.type === OverviewWidgetType.RecentTransactions" />

    <transaction-calendar-widget :loading="loading" :editing="editing"
                                 :total-amount-type="widget.settings['totalAmountType'] as number"
                                 :transaction-types="widget.settings['transactionTypes'] as number[]"
                                 :show-alternate-date="widget.settings['showAlternateDate'] as boolean"
                                 :show-amount="widget.settings['showAmount'] as boolean"
                                 @navigate="onNavigate"
                                 v-else-if="widget.type === OverviewWidgetType.TransactionCalendar" />

    <add-transaction-button-widget :widget-id="widget.id" @navigate="onNavigate"
                                   :default-action="widget.settings['defaultAction'] as AddTransactionButtonDefaultAction"
                                   :light-background-color="widget.settings['lightBackgroundColor'] as ColorValue"
                                   :dark-background-color="widget.settings['darkBackgroundColor'] as ColorValue"
                                   v-else-if="widget.type === OverviewWidgetType.AddTransactionButton" />
</template>

<script setup lang="ts">
import { computed } from 'vue';

import AssetSummaryWidget from './widgets/AssetSummaryWidget.vue';
import AccountBalanceListWidget from './widgets/AccountBalanceListWidget.vue';
import AccountUnreconciledTransactionsWidget from './widgets/AccountUnreconciledTransactionsWidget.vue';
import MonthlyExpenseOverviewWidget from './widgets/MonthlyExpenseOverviewWidget.vue';
import MonthlyExpenseProgressWidget from './widgets/MonthlyExpenseProgressWidget.vue';
import SafeToSpendWidget from './widgets/SafeToSpendWidget.vue';
import SafeToSpendHero from './widgets/SafeToSpendHero.vue';
import AccountCardsWidget from './widgets/AccountCardsWidget.vue';
import SpendingChartWidget from './widgets/SpendingChartWidget.vue';
import SavingsGoalsWidget from './widgets/SavingsGoalsWidget.vue';
import BudgetAllocationWidget from './widgets/BudgetAllocationWidget.vue';
import QuickAddWidget from './widgets/QuickAddWidget.vue';
import NewsWidget from './widgets/NewsWidget.vue';
import RemindersWidget from './widgets/RemindersWidget.vue';
import PeriodIncomeExpenseWidget from './widgets/PeriodIncomeExpenseWidget.vue';
import PeriodNetIncomeAndSavingsRateWidget from './widgets/PeriodNetIncomeAndSavingsRateWidget.vue';
import ExpenseCategoryRankingWidget from './widgets/ExpenseCategoryRankingWidget.vue';
import RecentTransactionsWidget from './widgets/RecentTransactionsWidget.vue';
import TransactionCalendarWidget from './widgets/TransactionCalendarWidget.vue';
import AddTransactionButtonWidget from './widgets/AddTransactionButtonWidget.vue';

import type { ColorValue } from '@/core/color.ts';
import {
    type MobileOverviewWidgetLayout,
    OverviewWidgetType,
    MobileOverviewWidgetNavigationType,
    SafeToSpendDisplayMode,
    AddTransactionButtonDefaultAction
} from '@/core/overview_layout.ts';

const props = defineProps<{
    widget: MobileOverviewWidgetLayout;
    loading: boolean;
    editing?: boolean;
}>();

const emit = defineEmits<{
    (e: 'navigate', type: MobileOverviewWidgetNavigationType, path?: string): void;
}>();

const widgetTitle = computed<string>(() => {
    const title = props.widget.settings['title'];
    return typeof title === 'string' ? title.trim() : '';
});

function onNavigate(type: MobileOverviewWidgetNavigationType, path?: string): void {
    emit('navigate', type, path);
}
</script>

<style>
.overview-widget-list .item-after {
    max-width: 70%;
}

.overview-widget-primary-amount {
    margin-top: 2px;
    margin-bottom: 6px;
    font-size: 1.5em;
    overflow: hidden;
    text-overflow: ellipsis;
}
</style>
