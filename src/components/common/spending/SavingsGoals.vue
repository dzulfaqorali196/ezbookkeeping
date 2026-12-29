<template>
    <div class="spending-chart savings-goals">
        <component :is="linkable ? 'button' : 'div'" class="savings-goal" :key="row.id" v-for="row in rows" @click="linkable && emit('open', row.id)">
            <span class="savings-goal-title"><span>{{ row.name }}</span><b>{{ row.displayPercent }}</b></span>
            <span class="savings-goal-bar"><span :style="{ width: `${row.percent}%` }"></span></span>
            <span class="savings-goal-title"><small>{{ tt('format.misc.amountOfTotal', { amount: row.saved, total: row.target }) }}</small></span>
            <small :class="{ 'savings-goal-reached': row.reached, 'spending-bad': row.late }"><mascot-image pose="thumb" v-if="row.reached" />{{ row.description }}</small>
        </component>
    </div>
</template>

<script setup lang="ts">
import { useI18n } from '@/locales/helpers.ts';
import MascotImage from '../MascotImage.vue';

import type { SavingsGoalRow } from '@/views/base/SavingsGoalBase.ts';

defineProps<{
    rows: SavingsGoalRow[];
    linkable?: boolean;
}>();

const emit = defineEmits<{
    (e: 'open', accountId: string): void;
}>();

const { tt } = useI18n();
</script>

<style src="./spending-chart.css"></style>
<style>
.savings-goals {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 230px), 1fr));
    gap: 18px 28px;
}

.savings-goals .savings-goal {
    display: flex;
    flex-direction: column;
    width: 100%;
    min-width: 0;
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
    font: inherit;
    text-align: start;
}

.savings-goals button.savings-goal {
    cursor: pointer;
}

.savings-goals .savings-goal-title {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
    font-size: 16px;
    line-height: 1.4;
}

.savings-goals .savings-goal-title > span {
    min-width: 0;
    overflow-wrap: anywhere;
}

.savings-goals .savings-goal-bar {
    display: block;
    height: 10px;
    margin: 8px 0 6px;
    border-radius: 5px;
    background: var(--sp-track);
    overflow: hidden;
}

.savings-goals .savings-goal-bar > span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--sp-accent);
}

.savings-goals .savings-goal-reached {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--sp-accent);
}

.savings-goals .savings-goal-reached > .mascot {
    flex: 0 0 auto;
    height: 48px;
}
</style>
