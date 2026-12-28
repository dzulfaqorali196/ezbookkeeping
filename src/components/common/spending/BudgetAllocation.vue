<template>
    <div class="spending-chart budget-allocation" :class="{ 'budget-allocation-wide': wide }">
        <div class="spending-empty" v-if="!rows.length">{{ tt('No budget has been set') }}</div>
        <template v-else>
            <div class="spending-figures">
                <div>
                    <small>{{ tt('Total') }}</small>
                    <b>{{ summary.budget }}</b>
                </div>
                <div class="spending-figure-end">
                    <small>{{ tt(summary.over ? 'Over Budget' : 'Remaining Budget') }}</small>
                    <b :class="{ 'spending-bad': summary.over }">{{ summary.remaining }}</b>
                </div>
            </div>
            <div class="budget-shares" aria-hidden="true">
                <span :class="`spending-shade-${getShade(index)}`" :style="{ flexGrow: row.share }" :key="row.id" v-for="(row, index) in shares"></span>
            </div>
            <ul class="budget-rows">
                <li :key="row.id" v-for="(row, index) in visibleRows">
                    <div class="budget-row-title">
                        <i :class="`spending-shade-${row.special ? 'others' : getShade(index)}`"></i>
                        <span>{{ row.category.name }}</span>
                        <small>{{ row.displayShare }}</small>
                        <b>{{ row.budget }}</b>
                    </div>
                    <div class="budget-row-bar"><span :class="{ 'over': row.over }" :style="{ width: `${row.usedPercent}%` }"></span></div>
                    <small :class="{ 'spending-bad': row.over }">{{ row.description }}</small>
                </li>
            </ul>
            <button type="button" class="budget-more" @click="expanded = !expanded" v-if="!wide && rows.length > COLLAPSED_ROWS">{{ tt(expanded ? 'Show Less' : 'Show All') }}</button>
        </template>
    </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';

import { useI18n } from '@/locales/helpers.ts';
import type { BudgetAllocationRow } from '@/views/base/overview/BudgetAllocationWidgetBase.ts';

const COLLAPSED_ROWS: number = 5;

const props = defineProps<{
    rows: BudgetAllocationRow[];
    summary: { budget: string, spent: string, remaining: string, over: boolean };
    wide?: boolean;
}>();

const { tt } = useI18n();

const expanded = ref<boolean>(false);

const shares = computed<BudgetAllocationRow[]>(() => props.rows.filter(row => row.share > 0));
const visibleRows = computed<BudgetAllocationRow[]>(() => props.wide || expanded.value ? props.rows : props.rows.slice(0, COLLAPSED_ROWS));

function getShade(index: number): number | string {
    return index < 5 ? index : 'others';
}
</script>

<style src="./spending-chart.css"></style>
<style>
.budget-allocation .budget-shares {
    display: flex;
    gap: 2px;
    height: 14px;
    margin: 12px 0 6px;
    border-radius: 7px;
    overflow: hidden;
}

.budget-allocation .budget-shares > span {
    flex: 1 1 0;
    min-width: 3px;
    background: currentColor;
}

.budget-allocation .budget-rows {
    margin: 0;
    padding: 0;
    list-style: none;
}

.budget-allocation .budget-rows > li {
    padding: 9px 0 7px;
}

.budget-allocation .budget-row-title {
    display: grid;
    grid-template-columns: 10px minmax(0, 1fr) auto auto;
    align-items: baseline;
    gap: 9px;
    font-size: 15px;
    line-height: 1.4;
}

.budget-allocation .budget-row-title > i {
    width: 10px;
    height: 10px;
    border-radius: 3px;
    background: currentColor;
}

.budget-allocation .budget-row-title > span {
    overflow-wrap: anywhere;
}

.budget-allocation .budget-row-title > b {
    font-weight: 600;
}

.budget-allocation .budget-row-bar {
    height: 5px;
    margin: 6px 0 4px;
    border-radius: 3px;
    background: var(--sp-track);
    overflow: hidden;
}

.budget-allocation .budget-row-bar > span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--sp-accent);
}

.budget-allocation .budget-row-bar > .over {
    background: var(--sp-over);
}

.budget-allocation .budget-more {
    width: 100%;
    margin-top: 6px;
    padding: 10px;
    border: 0;
    border-radius: 14px;
    background: var(--sp-track);
    color: var(--sp-accent);
    font: inherit;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
}

.budget-allocation-wide .budget-rows {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
    gap: 0 28px;
}
</style>
