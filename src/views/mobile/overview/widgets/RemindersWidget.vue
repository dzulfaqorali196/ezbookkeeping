<template>
    <f7-list strong inset dividers class="reminders-widget no-margin-top margin-bottom" v-if="visibleInstallments.length || showSummary">
        <f7-list-item group-title>
            <small>{{ title || tt('Reminders') }}</small>
            <f7-link class="reminders-more" href="/debt" v-if="visibleInstallments.length"><small>{{ tt('View All') }}</small></f7-link>
        </f7-list-item>
        <f7-list-item class="item-title-full-line" :key="item.key" v-for="item in visibleInstallments">
            <template #title>
                <due-installment-item :item="item" :pay-url="getPayUrl(item)" :display-amount="getHomeAmount(item)"></due-installment-item>
            </template>
        </f7-list-item>
        <f7-list-item :title="tt('The summary of the last period is ready')" link="/summary?period=previous" v-if="showSummary"></f7-list-item>
    </f7-list>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue';

import DueInstallmentItem from '@/views/mobile/debts/DueInstallmentItem.vue';

import { useI18n } from '@/locales/helpers.ts';
import { type DueInstallment, useInstallmentBase } from '@/views/base/debts/InstallmentBase.ts';
import { usePeriodSummaryBase } from '@/views/base/PeriodSummaryBase.ts';

import { useSettingsStore } from '@/stores/setting.ts';

import { DISPLAY_HIDDEN_AMOUNT } from '@/consts/numeral.ts';

import { getDaysUntil, getNextInstallments } from '@/lib/installment.ts';

const SUMMARY_DAYS: number = 5;

defineProps<{
    title?: string;
}>();

const { tt, formatAmountToLocalizedNumeralsWithCurrency } = useI18n();
const settingsStore = useSettingsStore();
const { today, dueInstallments, updateToday, getPayUrl } = useInstallmentBase();
const { periodSettings, getPeriod } = usePeriodSummaryBase();

const visibleInstallments = computed<DueInstallment[]>(() => getNextInstallments(dueInstallments.value));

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
</style>
