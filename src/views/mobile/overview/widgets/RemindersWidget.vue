<template>
    <f7-list strong inset dividers class="reminders-widget no-margin-top margin-bottom" v-if="visibleItems.length || showSummary">
        <f7-list-item group-title>
            <small>{{ title || tt('Reminders') }}</small>
            <f7-link class="reminders-more" href="/debt" v-if="dueInstallments.length"><small>{{ tt('View All') }}</small></f7-link>
        </f7-list-item>
        <f7-list-item class="item-title-full-line" :key="item.key" v-for="item in visibleItems">
            <template #title>
                <due-installment-item :item="item" :name="item.name" :display-amount="getBillAmount(item)" :pay-url="item.url ? undefined : `/transaction/add?templateId=${item.templateId}`"
                                      @open="confirmPaid(item)" @pay="openPaymentPage(item)" v-if="'templateId' in item"></due-installment-item>
                <due-installment-item :item="item" :name="item.account.name" :display-amount="getHomeAmount(item)" :detail-url="`/debt/schedule?accountId=${item.account.id}`" :pay-url="getPayUrl(item)" v-else></due-installment-item>
            </template>
        </f7-list-item>
        <f7-list-item :title="tt('The summary of the last period is ready')" link="/summary?period=previous" v-if="showSummary"></f7-list-item>
    </f7-list>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted } from 'vue';

import DueInstallmentItem from '@/views/mobile/debts/DueInstallmentItem.vue';

import { useI18n } from '@/locales/helpers.ts';
import { useI18nUIComponents } from '@/lib/ui/mobile.ts';
import { type DueBill, useBillBase } from '@/views/base/BillBase.ts';
import { type DueInstallment, useInstallmentBase } from '@/views/base/debts/InstallmentBase.ts';
import { usePeriodSummaryBase } from '@/views/base/PeriodSummaryBase.ts';

import { useSettingsStore } from '@/stores/setting.ts';

import { DISPLAY_HIDDEN_AMOUNT } from '@/consts/numeral.ts';

import { getDaysUntil, getNextInstallments } from '@/lib/installment.ts';
import { parseBigDecimal } from '@/lib/numeral.ts';

const SUMMARY_DAYS: number = 5;

defineProps<{
    title?: string;
}>();

const { tt, formatAmountToLocalizedNumeralsWithCurrency } = useI18n();
const settingsStore = useSettingsStore();
const { showConfirm, showToast, openExternalUrl } = useI18nUIComponents();
const installmentBase = useInstallmentBase();
const { today, dueInstallments, updateToday, getPayUrl } = installmentBase;
const { dueBills, setBillPaid } = useBillBase(installmentBase);
const { periodSettings, getPeriod } = usePeriodSummaryBase();

const visibleItems = computed<(DueInstallment | DueBill)[]>(() => {
    const bills = [...dueBills.value].sort((a, b) => a.date.localeCompare(b.date));
    // The next debt and the next bill are always shown
    return [...getNextInstallments(dueInstallments.value), ...getNextInstallments(bills)].sort((a, b) => a.date.localeCompare(b.date));
});

const showSummary = computed<boolean>(() => {
    const startDate = getPeriod(0).startDate;
    // There is nothing to summarize before the first balance was recorded
    return getDaysUntil(today.value, startDate) < SUMMARY_DAYS && !(periodSettings.value.firstBalanceDate >= startDate);
});

// The amounts of the home page are hidden together
function getHomeAmount(item: DueInstallment): string {
    return settingsStore.appSettings.showAmountInHomePage ? item.displayAmount : formatAmountToLocalizedNumeralsWithCurrency(DISPLAY_HIDDEN_AMOUNT, item.account.currency);
}

function getBillAmount(item: DueBill): string {
    return formatAmountToLocalizedNumeralsWithCurrency(settingsStore.appSettings.showAmountInHomePage ? parseBigDecimal(item.amount) : DISPLAY_HIDDEN_AMOUNT, item.currency);
}

function openPaymentPage(item: DueBill): void {
    if (item.url) {
        openExternalUrl(item.url);
    }
}

function confirmPaid(item: DueBill): void {
    showConfirm(tt('format.misc.billPaid', { name: item.name }), () => {
        setBillPaid(item.templateId, item.date).then(() => {
            showToast('The reminder has been moved to the next month');
        }).catch(error => {
            if (!error.processed) {
                showToast(error.message || error);
            }
        });
    });
}

onMounted(() => document.addEventListener('visibilitychange', updateToday));
onUnmounted(() => document.removeEventListener('visibilitychange', updateToday));
</script>

<style>
.reminders-widget .reminders-more {
    margin-inline-start: auto;
}
</style>
