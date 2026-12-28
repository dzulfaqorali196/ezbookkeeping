<template>
    <div class="spending-chart spending-period">
        <div class="spending-empty" v-if="!period">{{ tt('Set a budget to compare your expenses with it') }}</div>
        <template v-else>
            <div class="spending-figures">
                <div>
                    <small>{{ selected ? selected.date : tt('Spent so far') }}</small>
                    <b>{{ selected ? selected.displayAmount : period.spent }}</b>
                </div>
                <div class="spending-figure-end">
                    <small>{{ tt('Budget') }}</small>
                    <b>{{ period.budget }}</b>
                </div>
            </div>
            <div class="spending-period-plot" :class="{ 'over': period.over }" @pointermove="select" @pointerdown="select" @pointerleave="selectedIndex = -1">
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" role="img" :aria-label="`${period.spent} / ${period.budget}. ${period.status}`">
                    <line class="spending-pace" x1="0" y1="100" x2="100" :y2="100 - period.budgetY" vector-effect="non-scaling-stroke" v-if="period.budgetY > 0"></line>
                    <line class="spending-projection" :x1="last.x" :y1="100 - last.y" x2="100" :y2="100 - period.projectionY" vector-effect="non-scaling-stroke" v-if="period.projectionY !== null && last"></line>
                    <path class="spending-area" :d="`M0,100 ${line} L${last?.x ?? 0},100 Z`"></path>
                    <path class="spending-line" :d="`M0,100 ${line}`" vector-effect="non-scaling-stroke"></path>
                </svg>
                <span class="spending-marker" :style="{ left: `${marker.x}%`, bottom: `${marker.y}%` }" v-if="marker"></span>
            </div>
            <div class="spending-period-labels"><span>{{ period.startDate }}</span><span>{{ period.endDate }}</span></div>
            <div class="spending-notes">
                <span class="spending-key"><i class="spending-key-line"></i>{{ tt('Budget Pace') }}</span>
                <span :class="period.over ? 'spending-bad' : 'spending-good'" v-if="period.status">{{ period.status }}</span>
                <span v-if="period.projection">{{ tt('At this pace') }} <b :class="{ 'spending-bad': period.projectionOver }">{{ period.projection }}</b></span>
            </div>
        </template>
    </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';

import { useI18n } from '@/locales/helpers.ts';
import type { SpendingChartPeriod } from '@/views/base/overview/SpendingChartWidgetBase.ts';

type SpendingChartPoint = SpendingChartPeriod['points'][number];

const props = defineProps<{
    period: SpendingChartPeriod | null;
}>();

const { tt } = useI18n();

const selectedIndex = ref<number>(-1);

const points = computed<SpendingChartPoint[]>(() => props.period?.points ?? []);
const last = computed<SpendingChartPoint | undefined>(() => points.value[points.value.length - 1]);
const selected = computed<SpendingChartPoint | undefined>(() => points.value[selectedIndex.value]);
const marker = computed<SpendingChartPoint | undefined>(() => selected.value ?? last.value);
const line = computed<string>(() => points.value.map(point => `L${point.x},${100 - point.y}`).join(' '));

// The nearest day, the lines themselves are too thin for a finger
function select(event: PointerEvent): void {
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width * 100;
    let nearest: number = -1;

    points.value.forEach((point, index) => {
        if (nearest < 0 || Math.abs(point.x - x) < Math.abs((points.value[nearest] as SpendingChartPoint).x - x)) {
            nearest = index;
        }
    });

    selectedIndex.value = nearest;
}
</script>

<style src="./spending-chart.css"></style>
