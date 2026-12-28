<template>
    <f7-list strong inset dividers class="budget-allocation-widget no-margin-top margin-bottom">
        <f7-list-item group-title>
            <small>{{ title || tt('Budget of This Month') }}</small>
            <f7-link class="budget-allocation-more" :href="`/budget?startDay=${startDay}&firstBalanceDate=${encodeURIComponent(periodSettings.firstBalanceDate)}`"><small>{{ tt('Change') }}</small></f7-link>
        </f7-list-item>
        <f7-list-item class="item-title-full-line">
            <template #title><budget-allocation :rows="rows" :summary="summary" /></template>
        </f7-list-item>
    </f7-list>
</template>

<script setup lang="ts">
import BudgetAllocation from '@/components/common/spending/BudgetAllocation.vue';

import { useI18n } from '@/locales/helpers.ts';
import { useBudgetAllocationWidgetBase } from '@/views/base/overview/BudgetAllocationWidgetBase.ts';
import { usePeriodSummaryBase } from '@/views/base/PeriodSummaryBase.ts';

const props = defineProps<{
    loading: boolean;
    title?: string;
    startDay: number;
}>();

const { tt } = useI18n();
const { periodSettings } = usePeriodSummaryBase();
const { rows, summary } = useBudgetAllocationWidgetBase(props);
</script>

<style>
.budget-allocation-widget .budget-allocation-more {
    margin-inline-start: auto;
}
</style>
