<template>
    <f7-list strong inset dividers class="reminders-widget no-margin-top margin-bottom" v-if="visibleInstallments.length || showSummary">
        <f7-list-item group-title>
            <small>{{ title || tt('Reminders') }}</small>
            <f7-link class="reminders-more" href="/debt" v-if="visibleInstallments.length"><small>{{ tt('View All') }}</small></f7-link>
        </f7-list-item>
        <f7-list-item class="item-title-full-line" :key="item.key" v-for="item in visibleInstallments">
            <template #title>
                <div class="reminders-item">
                    <span class="reminders-item-date" role="img" :aria-label="item.displayDate"><small>{{ item.displayShortMonth }}</small><b>{{ item.displayDay }}</b></span>
                    <f7-link class="reminders-item-text" :href="`/debt/schedule?accountId=${item.account.id}`">
                        <b>{{ item.account.name }}</b>
                        <small :class="item.daysLeft < 0 ? 'text-color-red' : (item.daysLeft <= 3 ? 'text-color-orange' : 'reminders-item-hint')">{{ getHomeAmount(item) }}, {{ item.displayDaysLeft.toLowerCase() }}</small>
                    </f7-link>
                    <f7-button small round :fill="item.daysLeft <= 3" :tonal="item.daysLeft > 3" :text="tt('Pay')" :href="getPayUrl(item)"></f7-button>
                </div>
            </template>
        </f7-list-item>
        <f7-list-item :title="tt('The summary of the last period is ready')" link="/summary?period=previous" v-if="showSummary"></f7-list-item>
    </f7-list>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue';

import { useI18n } from '@/locales/helpers.ts';
import { type DueInstallment, useInstallmentBase } from '@/views/base/debts/InstallmentBase.ts';
import { usePeriodSummaryBase } from '@/views/base/PeriodSummaryBase.ts';

import { useSettingsStore } from '@/stores/setting.ts';

import { DISPLAY_HIDDEN_AMOUNT } from '@/consts/numeral.ts';

import { getDaysUntil } from '@/lib/installment.ts';

const REMINDER_DAYS: number = 14;
const REMINDER_MAX_ITEMS: number = 3;
const SUMMARY_DAYS: number = 5;

defineProps<{
    title?: string;
}>();

const { tt, formatAmountToLocalizedNumeralsWithCurrency } = useI18n();
const settingsStore = useSettingsStore();
const { today, dueInstallments, updateToday, getPayUrl } = useInstallmentBase();
const { periodSettings, getPeriod } = usePeriodSummaryBase();

// The next one is always shown, so it is clear that the reminders work
const visibleInstallments = computed<DueInstallment[]>(() => dueInstallments.value.filter((item, index) => index === 0 || item.daysLeft <= REMINDER_DAYS).slice(0, REMINDER_MAX_ITEMS));

const showSummary = computed<boolean>(() => {
    const startDate = getPeriod(0).startDate;
    // There is nothing to summarize before the first balance was recorded
    return getDaysUntil(today.value, startDate) < SUMMARY_DAYS && !(periodSettings.value.firstBalanceDate >= startDate);
});

// The amounts of the home page are hidden together
function getHomeAmount(item: DueInstallment): string {
    return settingsStore.appSettings.showAmountInHomePage ? item.displayAmount : formatAmountToLocalizedNumeralsWithCurrency(DISPLAY_HIDDEN_AMOUNT, item.account.currency);
}

onMounted(() => document.addEventListener('visibilitychange', updateToday));
onUnmounted(() => document.removeEventListener('visibilitychange', updateToday));
</script>

<style>
.reminders-widget .reminders-more {
    margin-inline-start: auto;
}

.reminders-widget .reminders-item {
    display: flex;
    align-items: center;
    gap: 12px;
}

.reminders-widget .reminders-item-text {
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

.reminders-widget .reminders-item-text > * {
    margin: 0;
}

.reminders-widget .reminders-item-hint {
    color: var(--ebk-muted-text-color);
}

.reminders-widget .reminders-item-date {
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

.reminders-widget .reminders-item-date > small {
    color: var(--f7-theme-color);
    font-size: 12px;
    font-weight: 600;
}

.reminders-widget .reminders-item > .button {
    flex: 0 0 auto;
    width: auto;
    min-width: 76px;
    height: 36px;
}
</style>
