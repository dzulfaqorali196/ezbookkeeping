<template>
    <v-card class="overview-widget budget-allocation-widget h-100" :class="{ disabled: loading }">
        <template #title>
            <overview-widget-header :title="title || tt('Budget of This Month')" :icon="mdiChartArc" />
        </template>

        <v-card-text class="overview-widget__body">
            <budget-allocation wide :rows="rows" :summary="summary" />
        </v-card-text>
    </v-card>
</template>

<script setup lang="ts">
import OverviewWidgetHeader from './OverviewWidgetHeader.vue';
import BudgetAllocation from '@/components/common/spending/BudgetAllocation.vue';

import { useI18n } from '@/locales/helpers.ts';
import { useBudgetAllocationWidgetBase } from '@/views/base/overview/BudgetAllocationWidgetBase.ts';

import { mdiChartArc } from '@mdi/js';

const props = defineProps<{
    loading: boolean;
    title?: string;
    startDay: number;
}>();

const { tt } = useI18n();
const { rows, summary } = useBudgetAllocationWidgetBase(props);
</script>
