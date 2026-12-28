<template>
    <div class="pending-transactions" v-if="pendingTransactions.length || isOffline">
        <f7-link class="pending-transactions-bar" :class="{ 'refused': refusedCount }" :href="false" @click="pendingTransactions.length && (showSheet = true)">
            <f7-icon :f7="refusedCount ? 'exclamationmark_circle' : (isOffline ? 'wifi_slash' : 'arrow_up_circle')" size="20px" aria-hidden="true"></f7-icon>
            <span>{{ message }}</span>
            <f7-icon class="icon-with-direction" f7="chevron_right" size="16px" aria-hidden="true" v-if="pendingTransactions.length"></f7-icon>
        </f7-link>

        <f7-sheet swipe-to-close swipe-handler=".swipe-handler" class="pending-transactions-sheet" style="height: auto; max-height: 80%"
                  :opened="showSheet && !!pendingTransactions.length" @sheet:closed="showSheet = false">
            <div class="swipe-handler"></div>
            <f7-page-content class="no-padding-top">
                <div class="padding-horizontal padding-top">
                    <div class="ebk-sheet-title"><b>{{ tt('Not Sent Yet') }}</b></div>
                    <div class="text-color-gray">{{ tt('These count as soon as they are sent. That happens by itself when there is a connection.') }}</div>
                </div>
                <f7-list strong inset dividers class="margin-vertical">
                    <f7-list-item :key="item.id" :title="item.name" :after="item.amount" :footer="item.description" v-for="item in rows">
                        <template #inner>
                            <f7-button small class="pending-transaction-delete" color="red" icon-f7="trash" :aria-label="tt('Delete')"
                                       @click="showConfirm('Do you want to delete this transaction? It has not been sent yet.', () => removePendingTransaction(item.id))"></f7-button>
                        </template>
                    </f7-list-item>
                </f7-list>
                <div class="padding-horizontal padding-bottom">
                    <f7-button large fill round :text="tt('Send Now')" @click="sendNow"></f7-button>
                </div>
            </f7-page-content>
        </f7-sheet>
    </div>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';

import { useI18n } from '@/locales/helpers.ts';
import { useI18nUIComponents, showLoading, hideLoading } from '@/lib/ui/mobile.ts';

import { useSettingsStore } from '@/stores/setting.ts';
import { useAccountsStore } from '@/stores/account.ts';
import { useTransactionCategoriesStore } from '@/stores/transactionCategory.ts';
import { useUserStore } from '@/stores/user.ts';

import { DISPLAY_HIDDEN_AMOUNT } from '@/consts/numeral.ts';

import { parseDateTimeFromUnixTime } from '@/lib/datetime.ts';
import { parseBigDecimal } from '@/lib/numeral.ts';
import { isOffline, pendingTransactions, removePendingTransaction, sendPendingTransactions } from '@/lib/offline.ts';

const { tt, formatAmountToLocalizedNumeralsWithCurrency, formatDateTimeToShortDateTime } = useI18n();
const { showToast, showConfirm } = useI18nUIComponents();

const settingsStore = useSettingsStore();
const accountsStore = useAccountsStore();
const transactionCategoriesStore = useTransactionCategoriesStore();
const userStore = useUserStore();

const showSheet = ref<boolean>(false);

const refusedCount = computed<number>(() => pendingTransactions.value.filter(item => item.error).length);

const message = computed<string>(() => {
    if (refusedCount.value) {
        return tt('format.misc.transactionsRefused', { count: refusedCount.value });
    } else if (pendingTransactions.value.length) {
        return tt('format.misc.transactionsPending', { count: pendingTransactions.value.length });
    }

    return tt('No connection, this is the latest saved data');
});

const rows = computed(() => pendingTransactions.value.map(({ id, request, error }) => ({
    id: id,
    name: transactionCategoriesStore.allTransactionCategoriesMap[request.categoryId]?.name ?? tt('Transaction'),
    amount: formatAmountToLocalizedNumeralsWithCurrency(settingsStore.appSettings.showAmountInHomePage ? parseBigDecimal(request.sourceAmount) : DISPLAY_HIDDEN_AMOUNT,
        accountsStore.allAccountsMap[request.sourceAccountId]?.currency ?? userStore.currentUserDefaultCurrency),
    description: [error ? tt(`error.${error}`) : '', formatDateTimeToShortDateTime(parseDateTimeFromUnixTime(request.time)), request.comment].filter(text => !!text).join(' · ')
})));

function sendNow(): void {
    showLoading();

    sendPendingTransactions(true).finally(() => {
        hideLoading();

        if (pendingTransactions.value.length) {
            showToast(isOffline.value ? 'There is still no connection' : 'The server has refused it');
        }
    });
}
</script>

<style>
.pending-transactions {
    margin: 0 16px 12px;
}

.pending-transactions .pending-transactions-bar {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 10px;
    width: 100%;
    min-height: 44px;
    padding: 10px 14px;
    box-sizing: border-box;
    border-radius: 16px;
    background: var(--ebk-raised-surface-color);
    color: var(--f7-text-color);
    font-size: 14px;
    line-height: 1.35;
}

.pending-transactions .pending-transactions-bar > span {
    flex: 1 1 auto;
}

.pending-transactions .refused {
    color: var(--ebk-over-color);
}

.pending-transactions-sheet .item-footer {
    white-space: normal;
}

.pending-transactions-sheet .pending-transaction-delete {
    flex: 0 0 44px;
    width: 44px;
    height: 44px;
    margin-inline-start: 4px;
}
</style>
