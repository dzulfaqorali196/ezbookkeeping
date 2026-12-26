<template>
    <f7-page ptr @ptr:refresh="reload" @page:afterin="onPageAfterIn">
        <f7-navbar>
            <f7-nav-left :back-link="tt('Back')"></f7-nav-left>
            <f7-nav-title :title="tt('Debts')"></f7-nav-title>
            <f7-nav-right>
                <f7-link :icon-f7="showAccountBalance ? 'eye_slash' : 'eye'" :aria-label="tt(showAccountBalance ? 'Hide Amount' : 'Show Amount')" @click="showAccountBalance = !showAccountBalance"></f7-link>
            </f7-nav-right>
        </f7-navbar>

        <f7-card class="debt-summary-card">
            <f7-card-content>
                <div class="debt-summary-title">{{ tt('Total Debt') }}</div>
                <div class="debt-summary-amount">{{ loading ? '…' : displayTotal }}</div>
                <div class="debt-summary-title" v-if="!loading">{{ openDebtCount ? tt('format.misc.unpaidDebts', { count: openDebtCount }) : tt('No debts, nice!') }}</div>
            </f7-card-content>
        </f7-card>

        <div class="debt-main-buttons margin-horizontal">
            <f7-button large fill round icon-f7="plus" :text="tt('Add')" :aria-label="tt('Add a Debt')" href="/debt/add"></f7-button>
            <f7-button large tonal round icon-f7="checkmark_alt" :text="tt('Pay')" :aria-label="tt('Pay a Debt')" href="/debt/add?action=pay" v-if="openDebtCount"></f7-button>
        </div>

        <f7-list strong inset dividers class="debt-tools" v-if="openDebtCount">
            <f7-list-item :title="tt('Payoff Plan')" :footer="tt('See when every debt is paid off')" link="/debt/plan"></f7-list-item>
        </f7-list>

        <template :key="group.id" v-for="group in groups">
            <f7-block-title class="debt-group-title">
                <span>{{ group.name }}</span>
                <small>{{ group.displayTotal }}</small>
            </f7-block-title>
            <f7-list strong inset dividers class="debt-list">
                <f7-list-item class="item-title-full-line" :key="item.account.id" v-for="item in group.items">
                    <template #media>
                        <ItemIcon :icon-type="getAccountIconType(item.account.iconType)" :icon-id="item.account.icon" :color="item.account.color" />
                    </template>
                    <template #title>
                        <f7-link class="debt-item-link" :href="'/transaction/list?accountIds=' + item.account.id">
                            <span class="debt-item-name">{{ item.account.name }}</span>
                            <span class="debt-item-amount" :class="{ 'debt-item-settled': item.settled }">{{ item.displayAmount }}</span>
                            <f7-icon class="icon-with-direction" f7="chevron_right" size="14px"></f7-icon>
                        </f7-link>
                        <f7-link class="debt-item-due" :href="'/debt/schedule?accountId=' + item.account.id" v-if="!item.settled">
                            <small :class="{ 'text-color-red': (nextDue[item.account.id]?.daysLeft ?? 0) < 0 }" v-if="nextDue[item.account.id]">{{ nextDue[item.account.id]!.displayAmount }} · {{ nextDue[item.account.id]!.displayDate }} ({{ nextDue[item.account.id]!.displayDaysLeft }})</small>
                            <small v-else>{{ tt('Set due dates') }}</small>
                        </f7-link>
                        <div class="debt-item-buttons">
                            <f7-button small tonal round :text="tt('Add')" :aria-label="tt('Add a Debt')" :href="'/debt/add?accountId=' + item.account.id"></f7-button>
                            <f7-button small fill round :text="tt('Pay')" :aria-label="tt('Pay a Debt')" :href="'/debt/add?action=pay&accountId=' + item.account.id" v-if="!item.settled"></f7-button>
                        </div>
                    </template>
                </f7-list-item>
            </f7-list>
        </template>
    </f7-page>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';

import { useI18n } from '@/locales/helpers.ts';
import { useI18nUIComponents } from '@/lib/ui/mobile.ts';
import { useDebtListPageBase } from '@/views/base/debts/DebtListPageBase.ts';
import { type DueInstallment, useInstallmentBase } from '@/views/base/debts/InstallmentBase.ts';

import { useAccountsStore } from '@/stores/account.ts';

import { getAccountIconType } from '@/lib/icon.ts';

const { tt } = useI18n();
const { showToast } = useI18nUIComponents();
const { showAccountBalance, groups, displayTotal, openDebtCount } = useDebtListPageBase();
const { dueInstallments, updateToday } = useInstallmentBase();

const accountsStore = useAccountsStore();

const loading = ref<boolean>(true);

const nextDue = computed<Record<string, DueInstallment>>(() => {
    const items: Record<string, DueInstallment> = {};

    for (const item of dueInstallments.value) {
        items[item.account.id] ??= item;
    }

    return items;
});

function reload(done?: () => void): void {
    accountsStore.loadAllAccounts({ force: !!done }).catch(error => {
        if (!error.processed && !error.isUpToDate) {
            showToast(error.message || error);
        }
    }).finally(() => {
        loading.value = false;
        done?.();
    });
}

function onPageAfterIn(): void {
    updateToday();

    if (accountsStore.accountListStateInvalid && !loading.value) {
        reload();
    }
}

reload();
</script>

<style>
.debt-summary-card {
    background-color: var(--f7-theme-color);
    color: var(--ebk-on-theme-color);
}

.debt-summary-card .debt-summary-title {
    opacity: 0.85;
}

.debt-summary-card .debt-summary-amount {
    font-size: 30px;
    font-weight: 600;
    line-height: 1.4;
}

.debt-main-buttons {
    display: flex;
    gap: 8px;
}

.debt-main-buttons > .button {
    flex: 1 1 0;
    min-width: 0;
}

.debt-group-title {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 12px;
    white-space: normal;
}

.debt-group-title > small {
    flex: 0 0 auto;
    color: var(--ebk-muted-text-color);
}

.debt-list .debt-item-link {
    display: flex;
    justify-content: flex-start;
    gap: 8px;
    min-height: 32px;
    color: var(--f7-text-color);
}

.debt-list .debt-item-name {
    flex: 1 1 auto;
    min-width: 0;
    white-space: normal;
    overflow-wrap: anywhere;
}

.debt-list .debt-item-amount {
    flex: 0 1 auto;
    max-width: 62%;
    white-space: normal;
    text-align: end;
    font-weight: 600;
}

.debt-list .debt-item-settled,
.debt-list .debt-item-link .icon {
    color: var(--ebk-muted-text-color);
}

.debt-tools .item-footer {
    white-space: normal;
}

.debt-list .debt-item-due {
    display: inline-flex;
    height: auto;
    min-height: 28px;
    white-space: normal;
    text-align: start;
}

.debt-list .debt-item-buttons {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    padding-top: 6px;
}

.debt-list .debt-item-buttons > .button {
    width: auto;
    min-width: 92px;
    height: 36px;
}
</style>
