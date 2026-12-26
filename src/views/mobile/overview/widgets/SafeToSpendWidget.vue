<template>
    <f7-list strong inset dividers class="overview-transaction-list safe-to-spend-widget no-margin-top margin-bottom">
        <f7-list-item group-title v-if="showTitle">
            <small>{{ title || tt(displayMode === SafeToSpendDisplayMode.TopCategories ? 'Budget' : 'Safe to Spend Today') }}</small>
            <f7-link class="safe-to-spend-more" :href="budgetPageUrl" v-if="displayMode === SafeToSpendDisplayMode.TopCategories"><small>{{ tt('View All') }}</small></f7-link>
        </f7-list-item>
        <f7-list-item class="item-title-full-line" :link="hasBudget && displayMode === SafeToSpendDisplayMode.Summary ? budgetPageUrl : undefined" no-chevron v-if="displayMode !== SafeToSpendDisplayMode.TopCategories">
            <template #title>
                <div class="overview-widget-primary-amount safe-to-spend-amount skeleton-text" v-if="loading && !result">0.00 USD</div>
                <div class="overview-widget-primary-amount safe-to-spend-amount" :class="{ 'text-color-red': isNothingLeft }" v-else-if="hasBudget">{{ displaySafeAmount }}</div>
                <div class="safe-to-spend-hint" v-else>{{ tt('No budget has been set, add budget=150000 to the description of an expense category') }}</div>
            </template>
            <template #footer v-if="hasBudget">
                <div class="overview-transaction-footer default-text-color display-flex justify-content-space-between" :key="item.id" v-for="item in displayDailyItems">
                    <span>{{ item.name }}</span>
                    <span class="margin-left-half text-truncate" :class="{ 'text-color-red': item.overspent }">{{ item.amount }}</span>
                </div>
                <div class="overview-transaction-footer display-flex justify-content-space-between" v-if="displayMode !== SafeToSpendDisplayMode.Summary">
                    <span>{{ tt('Spent today') }}</span>
                    <span class="margin-left-half text-truncate">{{ displaySpentToday }}</span>
                </div>
                <div class="overview-transaction-footer display-flex justify-content-space-between" v-if="displayMode !== SafeToSpendDisplayMode.Summary">
                    <span>{{ tt('Today\'s allowance') }}</span>
                    <span class="margin-left-half text-truncate">{{ displayTodayAllowance }}</span>
                </div>
                <div class="overview-transaction-footer display-flex justify-content-space-between">
                    <span>{{ tt('Days until payday') }}</span>
                    <span class="margin-left-half text-truncate">{{ displayRemainingDays }}</span>
                </div>
                <div class="overview-transaction-footer text-color-orange" :key="warning" v-for="warning in warnings">{{ warning }}</div>
            </template>
        </f7-list-item>
        <f7-list-item :title="tt(hasBudget ? 'No budget has been used yet' : 'No budget has been set')" :link="budgetPageUrl"
                      v-if="displayMode === SafeToSpendDisplayMode.TopCategories && !loading && !visibleItems.length"></f7-list-item>
        <f7-list-item class="item-title-full-line" :link="budgetPageUrl" no-chevron :key="item.id" v-for="item in visibleItems">
            <template #media>
                <ItemIcon :icon-type="getCategoryIconType(item.category.iconType)" :icon-id="item.category.icon" :color="item.category.color" />
            </template>
            <template #title>
                <div class="display-flex justify-content-space-between">
                    <span class="text-truncate">{{ item.category.name }}</span>
                    <small class="safe-to-spend-item-amount" :class="{ 'text-color-red': item.overspent }">{{ item.amount }}</small>
                </div>
                <f7-progressbar class="margin-top-half" :progress="item.percent" :color="item.overspent ? 'red' : undefined" v-if="item.amount"></f7-progressbar>
            </template>
            <template #footer>
                <div class="safe-to-spend-item-footer" :class="{ 'text-color-red': item.overspent }" v-if="item.description">{{ item.description }}</div>
                <div class="safe-to-spend-item-footer text-color-orange" v-if="item.warning">{{ item.warning }}</div>
            </template>
        </f7-list-item>
    </f7-list>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import { useI18n } from '@/locales/helpers.ts';
import {
    type CommonSafeToSpendWidgetProps,
    type SafeToSpendDisplayItem,
    useSafeToSpendWidgetBase
} from '@/views/base/overview/SafeToSpendWidgetBase.ts';

import { SafeToSpendDisplayMode } from '@/core/overview_layout.ts';

import { getCategoryIconType } from '@/lib/icon.ts';

interface MobileSafeToSpendWidgetProps extends CommonSafeToSpendWidgetProps {
    showTitle: boolean;
    displayMode: SafeToSpendDisplayMode;
}

const props = defineProps<MobileSafeToSpendWidgetProps>();

const { tt } = useI18n();
const {
    result,
    hasBudget,
    displaySafeAmount,
    displayTodayAllowance,
    displaySpentToday,
    displayRemainingDays,
    displayDailyItems,
    displayItems,
    topDisplayItems,
    isNothingLeft,
    warnings
} = useSafeToSpendWidgetBase(props);

const budgetPageUrl = computed<string>(() => `/budget?startDay=${props.startDay}&firstBalanceDate=${encodeURIComponent(props.firstBalanceDate || '')}`);

const visibleItems = computed<SafeToSpendDisplayItem[]>(() => {
    if (props.displayMode === SafeToSpendDisplayMode.Summary) {
        return [];
    }

    return props.displayMode === SafeToSpendDisplayMode.TopCategories ? topDisplayItems.value : displayItems.value;
});
</script>

<style>
.safe-to-spend-widget .safe-to-spend-amount {
    font-size: 2.2em;
    font-weight: 600;
    line-height: 1.2;
}

.safe-to-spend-widget .safe-to-spend-more {
    margin-inline-start: auto;
}

.safe-to-spend-widget .safe-to-spend-hint {
    white-space: normal;
}

.safe-to-spend-widget .safe-to-spend-item-amount {
    flex: 0 0 auto;
    margin-inline-start: 8px;
}

.safe-to-spend-widget .overview-transaction-footer,
.safe-to-spend-widget .safe-to-spend-item-footer {
    line-height: 1.4;
}

.safe-to-spend-widget .safe-to-spend-item-footer {
    padding-top: 4px;
    white-space: normal;
}
</style>
