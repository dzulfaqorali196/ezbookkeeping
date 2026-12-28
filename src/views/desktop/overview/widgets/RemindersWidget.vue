<template>
    <v-card class="overview-widget reminders-widget h-100" :class="{ disabled: loading }">
        <template #title>
            <overview-widget-header :title="title || tt('Upcoming Bills')" :icon="mdiBellOutline" />
        </template>

        <v-card-text class="overview-widget__body">
            <div class="overview-widget__empty text-center" v-if="!items.length">
                <v-icon :icon="mdiBellOutline" size="32" />
                <span>{{ tt('Nothing has to be paid soon') }}</span>
            </div>
            <div class="reminders-widget__item" :key="item.key" v-for="item in items">
                <span class="reminders-widget__date" role="img" :aria-label="item.displayDate"><small>{{ item.displayShortMonth }}</small><b>{{ item.displayDay }}</b></span>
                <span class="reminders-widget__text">
                    <span class="font-weight-medium">{{ item.name }}</span>
                    <small :class="item.daysLeft < 0 ? 'text-error' : (item.daysLeft <= 3 ? 'text-warning' : 'overview-widget__caption')">{{ item.displayDaysLeft }}</small>
                </span>
                <span class="overview-widget__amount font-weight-bold">{{ item.amount }}</span>
                <v-btn size="small" variant="tonal" rounded="pill" target="_blank" rel="noopener noreferrer" :href="item.url" v-if="item.url">{{ tt('Pay') }}</v-btn>
            </div>
        </v-card-text>
    </v-card>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import OverviewWidgetHeader from './OverviewWidgetHeader.vue';

import { useI18n } from '@/locales/helpers.ts';
import { useBillBase } from '@/views/base/BillBase.ts';
import { useInstallmentBase } from '@/views/base/debts/InstallmentBase.ts';

import { useSettingsStore } from '@/stores/setting.ts';
import { useTransactionTemplatesStore } from '@/stores/transactionTemplate.ts';

import { DISPLAY_HIDDEN_AMOUNT } from '@/consts/numeral.ts';

import { parseBigDecimal } from '@/lib/numeral.ts';
import logger from '@/lib/logger.ts';

import { mdiBellOutline } from '@mdi/js';

const MAX_ITEMS: number = 3;

defineProps<{
    loading: boolean;
    title?: string;
}>();

const { tt, formatAmountToLocalizedNumeralsWithCurrency } = useI18n();
const settingsStore = useSettingsStore();
const transactionTemplatesStore = useTransactionTemplatesStore();
const installmentBase = useInstallmentBase();
const { dueInstallments } = installmentBase;
const { dueBills } = useBillBase(installmentBase);

const items = computed(() => [
    ...dueInstallments.value.map(item => ({ ...item, name: item.account.name, url: '', amount: getAmount(item.amount, item.account.currency) })),
    ...dueBills.value.map(item => ({ ...item, amount: getAmount(item.amount, item.currency) }))
].sort((a, b) => a.date.localeCompare(b.date)).slice(0, MAX_ITEMS));

function getAmount(amount: number, currency: string): string {
    return formatAmountToLocalizedNumeralsWithCurrency(settingsStore.appSettings.showAmountInHomePage ? parseBigDecimal(amount) : DISPLAY_HIDDEN_AMOUNT, currency);
}

transactionTemplatesStore.loadAllNormalTemplates({ force: false }).catch(error => logger.warn('failed to load the bills', error));
</script>

<style>
.reminders-widget .reminders-widget__item {
    display: flex;
    align-items: center;
    gap: 14px;
    padding-block: 8px;

    + .reminders-widget__item {
        border-block-start: 1px solid rgba(var(--ebk-border), 0.08);
    }

    > .overview-widget__amount {
        font-size: 0.9375rem;
        white-space: nowrap;
    }
}

.reminders-widget .reminders-widget__date {
    display: flex;
    flex: 0 0 44px;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    height: 46px;
    border-radius: 13px;
    background: rgba(var(--v-theme-on-surface), 0.07);
    line-height: 1.2;

    > small {
        color: rgb(var(--v-theme-primary));
        font-weight: 600;
    }

    > b {
        font-size: 1rem;
    }
}

.reminders-widget .reminders-widget__text {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    min-width: 0;
    font-size: 0.9375rem;
}
</style>
