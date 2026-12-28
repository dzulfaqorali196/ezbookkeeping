<template>
    <div class="spending-chart spending-days">
        <div class="spending-figures">
            <div>
                <small>{{ selected ? selected.displayDate : tt('Total') }}</small>
                <b>{{ selected ? selected.displayAmount : summary.total }}</b>
            </div>
            <div class="spending-figure-end">
                <small>{{ tt('Average per Day') }}</small>
                <b>{{ summary.average }}</b>
            </div>
        </div>
        <div class="spending-days-plot">
            <span class="spending-allowance-line" :style="{ bottom: `${summary.allowancePercent}%` }" v-if="summary.allowancePercent > 0"></span>
            <button type="button" class="spending-day" :class="{ 'selected': day.date === selectedDate, 'dimmed': !!selectedDate && day.date !== selectedDate, 'over': day.over }"
                    :aria-label="`${day.displayDate}: ${day.displayAmount}`" :aria-pressed="day.date === selectedDate" :title="`${day.displayDate}: ${day.displayAmount}`"
                    :key="day.date" v-for="day in days" @click="selectedDate = selectedDate === day.date ? '' : day.date">
                <span class="spending-day-bar" :style="{ height: `${day.percent}%` }"></span>
            </button>
        </div>
        <div class="spending-days-labels" aria-hidden="true">
            <span :class="{ 'today': day.today }" :key="day.date" v-for="day in days">{{ day.weekday }}</span>
        </div>
        <div class="spending-notes" v-if="summary.allowance || summary.change">
            <span class="spending-key" v-if="summary.allowance"><i class="spending-key-line"></i>{{ tt('Daily Allowance') }} {{ summary.allowance }}</span>
            <span v-if="summary.change">{{ summary.change }}</span>
        </div>
    </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';

import { useI18n } from '@/locales/helpers.ts';
import type { SpendingChartDay, SpendingChartSummary } from '@/views/base/overview/SpendingChartWidgetBase.ts';

const props = defineProps<{
    days: SpendingChartDay[];
    summary: SpendingChartSummary;
}>();

const { tt } = useI18n();

const selectedDate = ref<string>('');
const selected = computed<SpendingChartDay | undefined>(() => props.days.find(day => day.date === selectedDate.value));
</script>

<style src="./spending-chart.css"></style>
