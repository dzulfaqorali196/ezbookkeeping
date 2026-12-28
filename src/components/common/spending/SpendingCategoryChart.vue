<template>
    <div class="spending-chart spending-categories">
        <div class="spending-empty" v-if="!categories.length">{{ tt('No expenses in this period') }}</div>
        <template v-else>
            <div class="spending-ring" v-if="arcs.length">
                <svg viewBox="0 0 120 120" aria-hidden="true">
                    <circle cx="60" cy="60" r="53" :class="`spending-shade-${arc.shade}`" :stroke-dasharray="`${arc.length} ${CIRCUMFERENCE - arc.length}`" :stroke-dashoffset="-arc.start" :key="arc.id" v-for="arc in arcs"></circle>
                </svg>
                <div class="spending-ring-center"><small>{{ tt('Total') }}</small><b>{{ total }}</b></div>
            </div>
            <ul class="spending-legend">
                <li :key="category.id" v-for="(category, index) in categories">
                    <i :class="`spending-shade-${getShade(category.id, index)}`"></i>
                    <span class="spending-legend-name">{{ category.name }}</span>
                    <small>{{ category.displayPercent }}</small>
                    <b>{{ category.displayAmount }}</b>
                </li>
            </ul>
        </template>
    </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import { useI18n } from '@/locales/helpers.ts';
import type { SpendingChartCategory } from '@/views/base/overview/SpendingChartWidgetBase.ts';

const CIRCUMFERENCE: number = 2 * Math.PI * 53;
const GAP: number = 2.5;

const props = defineProps<{
    categories: SpendingChartCategory[];
    total: string;
}>();

const { tt } = useI18n();

const arcs = computed<{ id: string, start: number, length: number, shade: number | string }[]>(() => {
    const items = props.categories.map((category, index) => ({ ...category, shade: getShade(category.id, index) })).filter(category => category.percent > 0);
    let position: number = 0;

    return items.map(({ id, percent, shade }) => {
        const size = percent / 100 * CIRCUMFERENCE;
        const start = position;
        position += size;
        return { id, start, length: items.length > 1 ? Math.max(0.5, size - GAP) : size, shade };
    });
});

// The largest category has the strongest shade. The names stand next to the shades, so they do not have to be told apart by colour.
function getShade(id: string, index: number): number | string {
    return id === 'others' ? 'others' : Math.min(index, 4);
}
</script>

<style src="./spending-chart.css"></style>
