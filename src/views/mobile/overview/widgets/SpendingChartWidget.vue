<template>
    <f7-list strong inset dividers class="spending-chart-widget no-margin-top margin-bottom">
        <f7-list-item group-title v-if="showTitle">
            <small>{{ title || tt('Spending Chart') }}</small>
        </f7-list-item>
        <f7-list-item class="item-title-full-line">
            <template #title>
                <f7-segmented strong round class="margin-bottom">
                    <f7-button round small :text="tt('Last 7 Days')" :active="activeTab === 'days'" @click="activeTab = 'days'"></f7-button>
                    <f7-button round small :text="tt('Category')" :active="activeTab === 'categories'" @click="activeTab = 'categories'"></f7-button>
                </f7-segmented>

                <template v-if="activeTab === 'days'">
                    <div class="display-flex justify-content-space-between align-items-center">
                        <small>{{ selectedDay?.displayDate }}</small>
                        <b>{{ selectedDay?.displayAmount }}</b>
                    </div>
                    <div class="spending-chart-days">
                        <button type="button" class="spending-chart-day"
                                :class="{ 'selected': day.date === selectedDay?.date }"
                                :aria-label="`${day.displayDate}: ${day.displayAmount}`"
                                :aria-pressed="day.date === selectedDay?.date"
                                :key="day.date" v-for="day in days"
                                @click="selectedDate = day.date">
                            <span class="spending-chart-day-plot"><span class="spending-chart-day-bar" :style="{ height: `${day.percent}%` }"></span></span>
                            <span class="spending-chart-day-label">{{ day.weekday }}</span>
                        </button>
                    </div>
                </template>

                <template v-else>
                    <div class="spending-chart-empty" v-if="!categories.length">{{ tt('No expenses in this period') }}</div>
                    <div class="spending-chart-category" :key="category.id" v-for="category in categories">
                        <div class="display-flex justify-content-space-between">
                            <small class="text-truncate">{{ category.name }}</small>
                            <small class="spending-chart-category-amount">{{ category.displayAmount }}</small>
                        </div>
                        <div class="spending-chart-category-bar" :style="{ width: `${category.percent}%` }"></div>
                    </div>
                </template>
            </template>
        </f7-list-item>
    </f7-list>
</template>

<script setup lang="ts">
import { ref } from 'vue';

import { useI18n } from '@/locales/helpers.ts';
import {
    type CommonSpendingChartWidgetProps,
    useSpendingChartWidgetBase
} from '@/views/base/overview/SpendingChartWidgetBase.ts';

interface MobileSpendingChartWidgetProps extends CommonSpendingChartWidgetProps {
    showTitle: boolean;
}

const props = defineProps<MobileSpendingChartWidgetProps>();

const { tt } = useI18n();
const { selectedDate, days, selectedDay, categories } = useSpendingChartWidgetBase(props);

const activeTab = ref<'days' | 'categories'>('days');
</script>

<style>
.spending-chart-widget .spending-chart-days {
    display: flex;
    gap: 2px;
    margin-top: 12px;
}

.spending-chart-widget .spending-chart-day {
    display: flex;
    flex: 1 1 0;
    flex-direction: column;
    align-items: center;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    cursor: pointer;
}

.spending-chart-widget .spending-chart-day-plot {
    display: flex;
    align-items: flex-end;
    justify-content: center;
    width: 100%;
    height: 96px;
    border-bottom: 1px solid var(--f7-list-item-border-color);
}

.spending-chart-widget .spending-chart-day-bar {
    width: 60%;
    max-width: 24px;
    border-radius: 4px 4px 0 0;
    background-color: var(--f7-theme-color);
    opacity: 0.45;
}

.spending-chart-widget .spending-chart-day.selected .spending-chart-day-bar {
    opacity: 1;
}

.spending-chart-widget .spending-chart-day-label {
    margin-top: 6px;
    font-size: 12px;
    line-height: 1.4;
    opacity: 0.6;
}

.spending-chart-widget .spending-chart-day.selected .spending-chart-day-label {
    font-weight: 600;
    opacity: 1;
}

.spending-chart-widget .spending-chart-category {
    margin-top: 10px;
}

.spending-chart-widget .spending-chart-category-amount {
    flex: 0 0 auto;
    margin-inline-start: 8px;
}

.spending-chart-widget .spending-chart-category-bar {
    height: 8px;
    margin-top: 4px;
    border-radius: 0 4px 4px 0;
    background-color: var(--f7-theme-color);
}

.spending-chart-widget .spending-chart-empty {
    padding: 24px 0;
    text-align: center;
    opacity: 0.6;
}
</style>
