<template>
    <f7-list strong inset dividers class="spending-chart-widget no-margin-top margin-bottom">
        <f7-list-item group-title v-if="showTitle">
            <small>{{ title || tt('Spending Chart') }}</small>
        </f7-list-item>
        <f7-list-item class="item-title-full-line">
            <template #title>
                <f7-segmented strong round class="margin-bottom">
                    <f7-button round small :text="tt('Last 7 Days')" :active="activeTab === 'days'" @click="activeTab = 'days'"></f7-button>
                    <f7-button round small :text="tt('Period')" :active="activeTab === 'period'" @click="activeTab = 'period'"></f7-button>
                    <f7-button round small :text="tt('Category')" :active="activeTab === 'categories'" @click="activeTab = 'categories'"></f7-button>
                </f7-segmented>
                <spending-days-chart :days="days" :summary="summary" v-if="activeTab === 'days'" />
                <spending-period-chart :period="period" v-else-if="activeTab === 'period'" />
                <spending-category-chart :categories="categories" :total="displayCategoryTotal" v-else />
            </template>
        </f7-list-item>
    </f7-list>
</template>

<script setup lang="ts">
import { ref } from 'vue';

import SpendingDaysChart from '@/components/common/spending/SpendingDaysChart.vue';
import SpendingPeriodChart from '@/components/common/spending/SpendingPeriodChart.vue';
import SpendingCategoryChart from '@/components/common/spending/SpendingCategoryChart.vue';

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
const { days, summary, period, categories, displayCategoryTotal } = useSpendingChartWidgetBase(props);

const activeTab = ref<'days' | 'period' | 'categories'>('days');
</script>

<style>
.spending-chart-widget {
    --sp-accent: var(--f7-theme-color);
    --sp-text: var(--f7-text-color);
    --sp-muted: var(--ebk-muted-text-color);
    --sp-track: var(--f7-list-item-border-color);
    --sp-surface: var(--ebk-surface-color);
    --sp-over: var(--ebk-over-color);
}
</style>
