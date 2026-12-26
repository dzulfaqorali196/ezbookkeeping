<template>
    <div class="hero">
        <div class="hero-row">
            <span>{{ title || tt('Safe to Spend Today') }}</span>
            <span v-if="hasBudget">{{ tt('format.misc.paydayIn', { days: displayRemainingDays.toLowerCase() }) }}</span>
        </div>
        <template v-if="hasBudget">
            <!-- one tap hides every amount in the home page, for example in public transport -->
            <button type="button" class="hero-amount" :aria-label="tt(showAmount ? 'Hide Amount' : 'Show Amount')" @click="toggleAmounts">{{ displayAmount }}</button>
            <f7-link class="hero-budget" :href="budgetPageUrl" :aria-label="tt('Budget')">
                <span class="hero-bar"><span :class="{ 'hero-bar-over': overAllowance }" :style="{ width: `${percent}%` }"></span></span>
                <span class="hero-row">
                    <span :class="{ 'hero-over': overAllowance }">{{ spentText }}</span>
                    <span>{{ tt('format.misc.allowanceOf', { amount: displayTodayAllowance }) }}</span>
                </span>
                <span class="hero-row" :key="item.id" v-for="item in displayDailyItems">
                    <span>{{ item.name }}</span>
                    <span :class="{ 'hero-over': item.overspent }">{{ item.amount }}</span>
                </span>
            </f7-link>
        </template>
        <div class="hero-hint" v-else-if="!loading">{{ tt('No budget has been set, add budget=150000 to the description of an expense category') }}</div>
        <div class="hero-amount skeleton-text" v-else>Rp 00.000</div>
        <div class="hero-row text-color-orange" :key="warning" v-for="warning in warnings">{{ warning }}</div>
    </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onUnmounted } from 'vue';

import { useI18n } from '@/locales/helpers.ts';
import { type CommonSafeToSpendWidgetProps, useSafeToSpendWidgetBase } from '@/views/base/overview/SafeToSpendWidgetBase.ts';

import { useSettingsStore } from '@/stores/setting.ts';

import { AMOUNT_FACTOR } from '@/consts/numeral.ts';

import { parseBigDecimal } from '@/lib/numeral.ts';
import { isEnableAnimate } from '@/lib/settings.ts';

const ANIMATION_DURATION: number = 450;

const props = defineProps<CommonSafeToSpendWidgetProps>();

const { tt } = useI18n();
const {
    result,
    hasBudget,
    displayTodayAllowance,
    displaySpentToday,
    displayRemainingDays,
    displayDailyItems,
    warnings,
    getDisplayAmount
} = useSafeToSpendWidgetBase(props);

const settingsStore = useSettingsStore();

const animatedAmount = ref<number>(0);

let animationFrame: number = 0;

const budgetPageUrl = computed<string>(() => `/budget?startDay=${props.startDay}&firstBalanceDate=${encodeURIComponent(props.firstBalanceDate || '')}`);

const showAmount = computed<boolean>(() => settingsStore.appSettings.showAmountInHomePage);
const safeAmount = computed<number>(() => result.value?.safeAmount.toDoubleNumber() ?? 0);
const displayAmount = computed<string>(() => getDisplayAmount(parseBigDecimal(animatedAmount.value)));

const exceededAmount = computed<number>(() => result.value ? result.value.totalSpentToday.subtract(result.value.todayAllowance).toDoubleNumber() : 0);
const overAllowance = computed<boolean>(() => showAmount.value && exceededAmount.value > 0);

const percent = computed<number>(() => {
    const allowance = result.value?.todayAllowance.toDoubleNumber() ?? 0;
    const spent = result.value?.totalSpentToday.toDoubleNumber() ?? 0;

    if (!showAmount.value) {
        return 0;
    }

    return allowance > 0 ? Math.min(100, spent / allowance * 100) : (overAllowance.value ? 100 : 0);
});

const spentText = computed<string>(() => overAllowance.value
    ? tt('format.misc.overAllowance', { amount: getDisplayAmount(parseBigDecimal(exceededAmount.value)) })
    : tt('format.misc.spentOf', { amount: displaySpentToday.value }));

function toggleAmounts(): void {
    settingsStore.setShowAmountInHomePage(!showAmount.value);
}

// The number moves to its new value, so it is noticed that a transaction has changed it
function animateTo(target: number): void {
    const start = animatedAmount.value;
    const startTime = performance.now();

    cancelAnimationFrame(animationFrame);

    if (start === target || !isEnableAnimate() || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        animatedAmount.value = target;
        return;
    }

    const step = (time: number) => {
        const progress = Math.min(1, Math.max(0, (time - startTime) / ANIMATION_DURATION));
        const value = start + (target - start) * (1 - (1 - progress) ** 3);
        animatedAmount.value = progress < 1 ? Math.round(value / AMOUNT_FACTOR) * AMOUNT_FACTOR : target;

        if (progress < 1) {
            animationFrame = requestAnimationFrame(step);
        }
    };

    animationFrame = requestAnimationFrame(step);
}

watch(safeAmount, animateTo, { immediate: true });
onUnmounted(() => cancelAnimationFrame(animationFrame));
</script>

<style>
.hero {
    padding: 4px 20px 0;
}

.hero .hero-row {
    display: flex;
    justify-content: space-between;
    flex-wrap: wrap;
    column-gap: 12px;
    color: var(--ebk-muted-text-color);
    font-size: 14px;
    line-height: 1.5;
}

.hero .hero-amount {
    display: block;
    width: 100%;
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--f7-text-color);
    font: inherit;
    font-size: clamp(38px, 13vw, 54px);
    font-weight: 800;
    letter-spacing: -0.04em;
    line-height: 1.2;
    text-align: start;
    overflow-wrap: anywhere;
}

.hero .hero-budget {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 3px;
    height: auto;
    padding-top: 8px;
}

.hero .hero-budget > span {
    margin: 0;
}

.hero .hero-bar {
    display: block;
    height: 8px;
    margin-bottom: 4px !important;
    border-radius: 4px;
    background: var(--ebk-raised-surface-color);
    overflow: hidden;
}

.hero .hero-bar > span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--f7-theme-color);
    transition: width 450ms ease-out;
}

.hero .hero-bar > .hero-bar-over {
    background: var(--ebk-over-color);
}

.hero .hero-over {
    color: var(--ebk-over-color);
}

.hero .hero-hint {
    padding: 8px 0;
    line-height: 1.5;
}
</style>
