<template>
    <v-card class="overview-widget spending-chart-widget h-100" :class="{ disabled: loading }">
        <template #title>
            <overview-widget-header :title="title || tt(TITLES[chart] ?? 'Spending Chart')" :icon="ICONS[chart] ?? mdiChartBar" />
        </template>

        <v-card-text class="overview-widget__body">
            <spending-days-chart :days="days" :summary="summary" v-if="chart === 'days'" />
            <spending-category-chart :categories="categories" :total="displayCategoryTotal" v-else-if="chart === 'categories'" />
            <spending-period-chart :period="period" v-else />
        </v-card-text>
    </v-card>
</template>

<script setup lang="ts">
import OverviewWidgetHeader from './OverviewWidgetHeader.vue';
import SpendingDaysChart from '@/components/common/spending/SpendingDaysChart.vue';
import SpendingPeriodChart from '@/components/common/spending/SpendingPeriodChart.vue';
import SpendingCategoryChart from '@/components/common/spending/SpendingCategoryChart.vue';

import { useI18n } from '@/locales/helpers.ts';
import {
    type CommonSpendingChartWidgetProps,
    useSpendingChartWidgetBase
} from '@/views/base/overview/SpendingChartWidgetBase.ts';

import { mdiChartBar, mdiChartDonut, mdiChartLine } from '@mdi/js';

const TITLES: Record<string, string> = { days: 'Spending of the Last 7 Days', period: 'Budget of This Period', categories: 'Spending by Category' };
const ICONS: Record<string, string> = { days: mdiChartBar, period: mdiChartLine, categories: mdiChartDonut };

interface DesktopSpendingChartWidgetProps extends CommonSpendingChartWidgetProps {
    chart: string;
}

const props = defineProps<DesktopSpendingChartWidgetProps>();

const { tt } = useI18n();
const { days, summary, period, categories, displayCategoryTotal } = useSpendingChartWidgetBase(props);
</script>

<style>
.overview-widget.spending-chart-widget {
    --sp-accent: rgb(var(--v-theme-primary));
    --sp-text: rgb(var(--v-theme-on-surface));
    --sp-muted: rgba(var(--v-theme-on-surface), 0.64);
    --sp-track: rgba(var(--ebk-border), 0.14);
    --sp-surface: rgb(var(--v-theme-surface));
    --sp-over: rgb(var(--v-theme-error));

    .overview-widget__body {
        display: flex;
        flex-direction: column;
    }

    /** the plot takes the height which is left in the card **/
    .spending-days,
    .spending-period {
        display: flex;
        flex: 1 1 auto;
        flex-direction: column;
    }

    .spending-days-plot,
    .spending-period-plot {
        flex: 1 1 96px;
        height: auto;
        min-height: 96px;
    }

    .spending-period-plot > svg {
        position: absolute;
        inset: 0;
    }

    .spending-categories {
        flex: 1 1 auto;
    }
}
</style>
