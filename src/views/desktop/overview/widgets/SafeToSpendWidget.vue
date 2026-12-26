<template>
    <v-card class="overview-widget safe-to-spend-widget h-100" :class="{ disabled: loading }">
        <template #title>
            <overview-widget-header :title="title || tt('Safe to Spend Today')" :icon="mdiWalletOutline" />
        </template>

        <v-card-text class="overview-widget__body">
            <v-skeleton-loader class="skeleton-no-margin pt-2 mb-2" type="text" width="160px" :loading="true" v-if="loading && !result"></v-skeleton-loader>
            <template v-else-if="hasBudget">
                <div class="overview-widget__amount text-headline-large font-weight-bold" :class="{ 'text-error': isNothingLeft }">{{ displaySafeAmount }}</div>
                <div class="overview-widget__detail-row mt-2" :key="item.id" v-for="item in displayDailyItems">
                    <span class="text-truncate">{{ item.name }}</span>
                    <span class="overview-widget__amount font-weight-medium" :class="{ 'text-error': item.overspent }">{{ item.amount }}</span>
                </div>
                <div class="overview-widget__detail-row overview-widget__caption">
                    <span class="text-truncate">{{ tt('Spent today') }}</span>
                    <span class="overview-widget__amount">{{ displaySpentToday }}</span>
                </div>
                <div class="overview-widget__detail-row overview-widget__caption">
                    <span class="text-truncate">{{ tt('Today\'s allowance') }}</span>
                    <span class="overview-widget__amount">{{ displayTodayAllowance }}</span>
                </div>
                <div class="overview-widget__detail-row overview-widget__caption">
                    <span class="text-truncate">{{ tt('Days until payday') }}</span>
                    <span class="overview-widget__amount">{{ displayRemainingDays }}</span>
                </div>
                <small class="d-block text-warning" :key="warning" v-for="warning in warnings">{{ warning }}</small>

                <v-list class="py-0 mt-3" lines="two">
                    <v-list-item class="px-0 py-1 mb-1 no-min-height" density="compact" :key="item.id" v-for="item in displayItems">
                        <template #prepend>
                            <span class="overview-widget__item-icon">
                                <ItemIcon size="28px" :icon-type="getCategoryIconType(item.category.iconType)"
                                          :icon-id="item.category.icon" :color="item.category.color" />
                            </span>
                        </template>
                        <div class="expense-ranking-widget__label-row">
                            <span class="text-truncate" :title="item.category.name">{{ item.category.name }}</span>
                            <span class="overview-widget__amount safe-to-spend-widget__item-amount" :class="{ 'text-error': item.overspent }">{{ item.amount }}</span>
                        </div>
                        <v-progress-linear rounded height="5" :bg-opacity="0.1" :color="item.overspent ? 'error' : 'primary'"
                                           :aria-label="item.category.name" :model-value="item.percent" v-if="item.amount" />
                        <small class="d-block" :class="item.overspent ? 'text-error' : 'overview-widget__caption'" v-if="item.description">{{ item.description }}</small>
                        <small class="d-block text-warning" v-if="item.warning">{{ item.warning }}</small>
                    </v-list-item>
                </v-list>
            </template>
            <div class="overview-widget__empty text-center" v-else>
                <v-icon :icon="mdiWalletOutline" size="32" />
                <span>{{ tt('No budget has been set, add budget=150000 to the description of an expense category') }}</span>
            </div>
        </v-card-text>
    </v-card>
</template>

<script setup lang="ts">
import OverviewWidgetHeader from './OverviewWidgetHeader.vue';

import { useI18n } from '@/locales/helpers.ts';
import {
    type CommonSafeToSpendWidgetProps,
    useSafeToSpendWidgetBase
} from '@/views/base/overview/SafeToSpendWidgetBase.ts';

import { getCategoryIconType } from '@/lib/icon.ts';

import { mdiWalletOutline } from '@mdi/js';

const props = defineProps<CommonSafeToSpendWidgetProps>();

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
    isNothingLeft,
    warnings
} = useSafeToSpendWidgetBase(props);
</script>

<style scoped>
.safe-to-spend-widget__item-amount {
    flex: 0 0 auto;
    font-size: 0.8125rem;
}
</style>
