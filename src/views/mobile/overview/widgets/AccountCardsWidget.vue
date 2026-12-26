<template>
    <div class="account-cards-widget" v-if="accounts.length">
        <div class="account-cards-title">
            <h2>{{ title || tt('My Accounts') }}</h2>
            <f7-link href="/account/list" :text="tt('View All')"></f7-link>
        </div>
        <div class="account-cards">
            <a class="link account-card" :class="`account-card-${index % 3}`" :href="`/transaction/list?accountIds=${account.id}`"
               :key="account.id" v-for="(account, index) in accounts">
                <!-- drawn for this app, logos of banks are trademarks -->
                <svg viewBox="0 0 100 86" aria-hidden="true">
                    <path d="M30 86V30M46 86V8M62 86V44M78 86V22M94 86V56" v-if="index % 3 === 0"/>
                    <g v-else-if="index % 3 === 1"><path d="M22 86Q30 44 58 18M38 86Q48 54 76 34M54 86Q62 66 92 54"/><circle cx="61" cy="15" r="4"/><circle cx="79" cy="32" r="4"/><circle cx="95" cy="52" r="4"/></g>
                    <g v-else><circle cx="70" cy="34" r="14"/><circle cx="70" cy="34" r="25"/><circle cx="70" cy="34" r="37"/></g>
                </svg>
                <span class="account-card-name">{{ account.name }}</span>
                <span class="account-card-balance">{{ getBalance(account) }}</span>
            </a>
        </div>
    </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import { useI18n } from '@/locales/helpers.ts';

import { useSettingsStore } from '@/stores/setting.ts';
import { useUserStore } from '@/stores/user.ts';
import { useAccountsStore } from '@/stores/account.ts';

import { DISPLAY_HIDDEN_AMOUNT } from '@/consts/numeral.ts';

import type { Account } from '@/models/account.ts';

import { parseBigDecimal } from '@/lib/numeral.ts';
import { isEssentialAccount } from '@/lib/essential_filter.ts';

defineProps<{
    title?: string;
}>();

const { tt, formatAmountToLocalizedNumeralsWithCurrency } = useI18n();

const settingsStore = useSettingsStore();
const userStore = useUserStore();
const accountsStore = useAccountsStore();

const accounts = computed<Account[]>(() => accountsStore.allVisiblePlainAccounts.filter(account => isEssentialAccount(account, userStore.currentUserDefaultAccountId)));

function getBalance(account: Account): string {
    return formatAmountToLocalizedNumeralsWithCurrency(settingsStore.appSettings.showAmountInHomePage ? parseBigDecimal(account.balance) : DISPLAY_HIDDEN_AMOUNT, account.currency);
}
</script>

<style>
.account-cards-title {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    padding: 0 20px;
}

.account-cards-title > h2 {
    margin: 0;
    font-size: 17px;
    font-weight: 700;
}

.account-cards {
    display: flex;
    gap: 12px;
    margin-top: 10px;
    padding: 0 16px;
    overflow-x: auto;
    scroll-snap-type: x proximity;
    scroll-padding-inline: 16px;
}

.account-cards > .account-card {
    position: relative;
    display: flex;
    flex: 0 0 172px;
    flex-direction: column;
    align-items: flex-start;
    justify-content: space-between;
    height: 126px;
    padding: 16px 18px;
    border-radius: 22px;
    overflow: hidden;
    scroll-snap-align: start;
    text-align: start;
}

.account-card > svg {
    position: absolute;
    top: 0;
    inset-inline-end: 0;
    width: 84px;
    height: 72px;
    fill: none;
    stroke: currentColor;
    stroke-width: 1.6;
    opacity: 0.45;
}

.account-cards .account-card > span {
    position: relative;
    max-width: 100%;
    margin: 0;
}

.account-cards .account-card > .account-card-name {
    max-width: 60%;
    display: -webkit-box;
    overflow: hidden;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    font-size: 14px;
    font-weight: 600;
    line-height: 1.3;
    white-space: normal;
}

.account-card .account-card-balance {
    font-size: 19px;
    font-weight: 700;
    letter-spacing: -0.02em;
}

.account-card.account-card-0 {
    background: #1d4650;
    color: #e4f0f0;
}

.account-card.account-card-1 {
    background: #c9d6d4;
    color: #10191a;
}

.account-card.account-card-2 {
    background: #2c3a3e;
    color: #e7eceb;
}
</style>
