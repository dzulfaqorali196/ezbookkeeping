<template>
    <div class="due-installment">
        <span class="due-installment-date" role="img" :aria-label="item.displayDate"><small>{{ item.displayShortMonth }}</small><b>{{ item.displayDay }}</b></span>
        <f7-link class="due-installment-text" :href="detailUrl" @click="emit('open')">
            <b>{{ name }}</b>
            <small :class="item.daysLeft < 0 ? 'text-color-red' : (item.daysLeft <= 3 ? 'text-color-orange' : 'due-installment-hint')">{{ displayAmount }}, {{ item.displayDaysLeft.toLowerCase() }}</small>
        </f7-link>
        <f7-button small round :fill="item.daysLeft <= 3" :tonal="item.daysLeft > 3" :text="tt('Pay')" :href="payUrl" @click="emit('pay')"></f7-button>
    </div>
</template>

<script setup lang="ts">
import { useI18n } from '@/locales/helpers.ts';
import type { DueInstallment } from '@/views/base/debts/InstallmentBase.ts';

// An address is not needed when the click is handled by the page

defineProps<{
    item: Pick<DueInstallment, 'daysLeft' | 'displayDate' | 'displayDay' | 'displayShortMonth' | 'displayDaysLeft'>;
    name: string;
    displayAmount: string;
    detailUrl?: string;
    payUrl?: string;
}>();

const emit = defineEmits<{
    (e: 'open'): void;
    (e: 'pay'): void;
}>();

const { tt } = useI18n();
</script>

<style>
.due-installment {
    display: flex;
    align-items: center;
    gap: 12px;
}

.due-installment .due-installment-text {
    flex: 1 1 auto;
    flex-direction: column;
    align-items: flex-start;
    justify-content: center;
    gap: 2px;
    min-width: 0;
    height: auto;
    color: var(--f7-text-color);
    white-space: normal;
    text-align: start;
}

.due-installment .due-installment-text > * {
    margin: 0;
}

.due-installment .due-installment-hint {
    color: var(--ebk-muted-text-color);
}

.due-installment .due-installment-date {
    display: flex;
    flex: 0 0 46px;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    height: 48px;
    border-radius: 14px;
    background: var(--ebk-raised-surface-color);
    line-height: 1.2;
}

.due-installment .due-installment-date > small {
    color: var(--f7-theme-color);
    font-size: 12px;
    font-weight: 600;
}

.due-installment > .button {
    flex: 0 0 auto;
    width: auto;
    min-width: 76px;
    height: 36px;
}
</style>
