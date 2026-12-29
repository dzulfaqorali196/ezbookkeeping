<template>
    <f7-page ptr class="debt-page glow-page" @ptr:refresh="reload" @page:afterin="onPageAfterIn">
        <f7-navbar>
            <f7-nav-left :back-link="tt('Back')"></f7-nav-left>
            <f7-nav-title :title="tt('Debts')"></f7-nav-title>
            <f7-nav-right>
                <f7-link :icon-f7="showAccountBalance ? 'eye_slash' : 'eye'" :aria-label="tt(showAccountBalance ? 'Hide Amount' : 'Show Amount')" @click="showAccountBalance = !showAccountBalance"></f7-link>
            </f7-nav-right>
        </f7-navbar>

        <div class="hero">
            <template v-if="loading">
                <div class="hero-row"><span>{{ tt('Debt-free in') }}</span></div>
                <div class="hero-amount skeleton-text">Jan 2030</div>
            </template>
            <template v-else-if="loadFailed">
                <div class="hero-row"><span>{{ tt('Unable to retrieve account list') }}</span></div>
                <f7-button large tonal round class="margin-top" :text="tt('Refresh')" @click="retry"></f7-button>
            </template>
            <template v-else-if="!openDebts.length">
                <div class="hero-row"><span>{{ tt('Total Debt') }}</span></div>
                <div class="hero-amount">{{ displayTotal }}</div>
                <div class="hero-row"><span>{{ tt('No debts, nice!') }}</span></div>
                <mascot-image class="debt-free-mascot" pose="thumb" />
            </template>
            <template v-else>
                <div class="hero-row"><span>{{ tt(lastMonth && payoff.finished ? 'Debt-free in' : (lastMonth ? 'Not paid off within 20 years' : 'Total Debt')) }}</span></div>
                <div class="hero-amount">{{ lastMonth && payoff.finished ? getDisplayShortYearMonth(lastMonth.month) : displayTotal }}</div>
                <f7-link class="debt-plan-link" href="/debt/plan" v-if="lastMonth">
                    <span>{{ tt('format.misc.payoffBasis', { amount: getDisplayAmount(plannedDebt, defaultCurrency), monthly: getDisplayAmount(monthlyAmount, defaultCurrency) }) }}</span>
                    <f7-icon class="icon-with-direction" f7="chevron_right" size="13px" aria-hidden="true"></f7-icon>
                </f7-link>
                <div class="debt-shortage" v-if="lastMonth && hasOtherCurrency">{{ tt('Interest and late fees are not included. Debts in other currencies are left out.') }}</div>
                <div class="debt-shortage text-color-orange" v-if="shortageMonths.length">
                    {{ tt('format.misc.payoffShortage', { months: shortageMonths.map(item => getDisplayMonth(item.month)).join(', '), amount: getDisplayAmount(highestDue, defaultCurrency) }) }}
                </div>
                <div class="debt-bar" role="img" :aria-label="barDescription" v-if="shares.length">
                    <span class="debt-bar-part" :class="part.tone" :style="{ flexGrow: part.ratio }" :key="part.tone" v-for="part in barParts">{{ part.label }}<small v-if="part.name">{{ part.name }}</small></span>
                </div>
            </template>
        </div>

        <div class="debt-card" v-if="!loading && nextInstallments.length">
            <due-installment-item :item="item" :name="item.account.name" :display-amount="item.displayAmount" :detail-url="`/debt/schedule?accountId=${item.account.id}`" :pay-url="getPayUrl(item)" :key="item.key" v-for="item in nextInstallments"></due-installment-item>
        </div>

        <div class="debt-card" v-if="!loading && progress && openDebts.length">
            <div class="debt-progress" aria-hidden="true">
                <span :key="milestone" v-for="milestone in MILESTONES"><span :style="{ width: `${Math.min(25, Math.max(0, progress.percent - milestone + 25)) * 4}%` }"></span></span>
            </div>
            <div class="debt-progress-text">
                <b>{{ tt('format.misc.paidShare', { percent: getPercentText(progress.percent) }) }}</b>
                <span>{{ tt(progress.milestone === 100 ? 'format.misc.amountToDebtFree' : 'format.misc.amountToMilestone', { amount: getDisplayAmount(progress.amountToMilestone, defaultCurrency), percent: getPercentText(progress.milestone) }) }}</span>
            </div>
        </div>

        <template v-if="!loading && openDebts.length">
            <h2 class="debt-list-title">{{ tt('Share of Each Debt') }}</h2>
            <div class="debt-rows">
                <button type="button" class="debt-row" :key="item.account.id" v-for="item in openDebts" @click="openMenu(item)">
                    <span class="debt-row-head">
                        <span class="debt-row-name"><b>{{ item.account.name }}</b> <span class="debt-row-percent" v-if="sharesById[item.account.id]">{{ sharesById[item.account.id]!.percent ? getPercentText(sharesById[item.account.id]!.percent) : `<${getPercentText(1)}` }}</span></span>
                        <b class="debt-row-amount">{{ item.displayAmount }}</b>
                    </span>
                    <span class="debt-row-bar" v-if="sharesById[item.account.id]"><span :class="tonesById[item.account.id]" :style="{ width: `${sharesById[item.account.id]!.ratio}%` }"></span></span>
                    <span class="debt-row-info">
                        <span :class="{ 'debt-row-late': nextDue[item.account.id]!.daysLeft < 0 }" v-if="nextDue[item.account.id]">{{ nextDue[item.account.id]!.displayAmount }}, {{ nextDue[item.account.id]!.displayDaysLeft.toLowerCase() }}</span>
                        <span v-if="payoff.finishMonths[item.account.id]">{{ tt('format.misc.paidOffIn', { month: getDisplayMonth(payoff.finishMonths[item.account.id]!) }) }}</span>
                    </span>
                </button>
            </div>
        </template>

        <template v-if="!loading && settledDebts.length">
            <h2 class="debt-list-title">{{ tt('Already Paid Off') }}</h2>
            <div class="debt-rows">
                <button type="button" class="debt-row debt-row-settled" :key="item.account.id" v-for="item in settledDebts" @click="openMenu(item)">
                    <span class="debt-row-head">
                        <span class="debt-row-name">{{ item.account.name }}</span>
                        <span class="debt-row-amount">{{ item.displayAmount }}</span>
                    </span>
                </button>
            </div>
        </template>

        <template #fixed>
            <div class="debt-buttons">
                <f7-button large round icon-f7="plus" :tonal="!!openDebtCount" :fill="!openDebtCount" :text="tt('Add')" :aria-label="tt('Add a Debt')" href="/debt/add"></f7-button>
                <f7-button large fill round icon-f7="checkmark_alt" :text="tt('Pay')" :aria-label="tt('Pay a Debt')" href="/debt/add?action=pay" v-if="openDebtCount"></f7-button>
            </div>
        </template>

        <f7-actions close-by-outside-click close-on-escape :opened="showMenu" @actions:closed="onMenuClosed">
            <f7-actions-group>
                <f7-actions-label>{{ selectedDebt?.account.name }} · {{ selectedDebt?.displayAmount }}</f7-actions-label>
                <f7-actions-button :key="action.title" v-for="action in menuActions" @click="menuTarget = action.url">{{ tt(action.title) }}</f7-actions-button>
            </f7-actions-group>
            <f7-actions-group>
                <f7-actions-button bold close>{{ tt('Cancel') }}</f7-actions-button>
            </f7-actions-group>
        </f7-actions>
    </f7-page>
</template>

<script setup lang="ts">
import { ref, computed, onMounted } from 'vue';
import type { Router } from 'framework7/types';

import DueInstallmentItem from './DueInstallmentItem.vue';
import MascotImage from '@/components/common/MascotImage.vue';

import { useI18n } from '@/locales/helpers.ts';
import { useI18nUIComponents, markScrolledPage } from '@/lib/ui/mobile.ts';
import { type DebtDisplayItem, useDebtListPageBase } from '@/views/base/debts/DebtListPageBase.ts';
import type { DueInstallment } from '@/views/base/debts/InstallmentBase.ts';
import { usePayoffBase } from '@/views/base/debts/PayoffBase.ts';

import { useAccountsStore } from '@/stores/account.ts';

import type { DebtShare } from '@/lib/debt_overview.ts';
import { getNextInstallments } from '@/lib/installment.ts';
import logger from '@/lib/logger.ts';

interface DebtBarPart {
    readonly tone: string;
    readonly ratio: number;
    readonly label: string;
    readonly name?: string;
}

const MILESTONES: number[] = [25, 50, 75, 100];
// A smaller part is still drawn, but it is too narrow for a number
const LABEL_MIN_PERCENT: number = 7;
const OTHERS_NAME_MIN_PERCENT: number = 15;
const OTHERS_TONE: string = 'debt-tone-others';

const props = defineProps<{
    f7router: Router.Router;
}>();

const { tt, formatNumberToLocalizedNumerals } = useI18n();
const { showToast } = useI18nUIComponents();
const { showAccountBalance, displayTotal, openDebtCount, openDebts, settledDebts, shares, segments, progress, loadHighestDebt } = useDebtListPageBase();
const {
    dueInstallments,
    includedDebts,
    monthlyAmount,
    defaultCurrency,
    payoff,
    lastMonth,
    shortageMonths,
    highestDue,
    updateToday,
    updateMonthlyAmount,
    getDisplayAmount,
    getDisplayMonth,
    getDisplayShortYearMonth,
    getPayUrl
} = usePayoffBase();

const accountsStore = useAccountsStore();

const loading = ref<boolean>(true);
const loadFailed = ref<boolean>(false);
const showMenu = ref<boolean>(false);
const selectedDebt = ref<DebtDisplayItem | null>(null);
const menuTarget = ref<string>('');

const nextInstallments = computed<DueInstallment[]>(() => getNextInstallments(dueInstallments.value));
const nextDue = computed<Record<string, DueInstallment>>(() => {
    const items: Record<string, DueInstallment> = {};

    for (const item of dueInstallments.value) {
        items[item.account.id] ??= item;
    }

    return items;
});

const plannedDebt = computed<number>(() => includedDebts.value.reduce((total, item) => total + item.owed, 0));
const hasOtherCurrency = computed<boolean>(() => openDebts.value.length > includedDebts.value.length);

const sharesById = computed<Record<string, DebtShare>>(() => Object.fromEntries(shares.value.map(share => [share.id, share])));

// The same tone is used in the bar at the top and in the list, so the list explains the bar
const tonesById = computed<Record<string, string>>(() => Object.fromEntries([
    ...segments.value.segments.map((segment, index) => [segment.ids[0], `debt-tone-${index + 1}`]),
    ...(segments.value.others?.ids ?? []).map(id => [id, OTHERS_TONE])
]));

const barParts = computed<DebtBarPart[]>(() => {
    const parts: DebtBarPart[] = segments.value.segments.map((segment, index) => ({ tone: `debt-tone-${index + 1}`, ratio: segment.ratio, label: getPercentText(segment.percent) }));
    const others = segments.value.others;

    if (others) {
        parts.push({ tone: OTHERS_TONE, ratio: others.ratio, label: others.percent >= LABEL_MIN_PERCENT ? getPercentText(others.percent) : '', name: others.percent >= OTHERS_NAME_MIN_PERCENT ? tt('Others').toLowerCase() : undefined });
    }

    return parts;
});

const barDescription = computed<string>(() => `${tt('Share of Each Debt')}: ${shares.value.map(share => `${accountsStore.allAccountsMap[share.id]?.name} ${getPercentText(share.percent)}`).join(', ')}`);

const menuActions = computed<{ title: string, url: string }[]>(() => {
    const id = selectedDebt.value?.account.id;
    const actions = [
        { title: 'Pay a Debt', url: `/debt/add?action=pay&accountId=${id}` },
        { title: 'Add a Debt', url: `/debt/add?accountId=${id}` },
        { title: 'Set due dates', url: `/debt/schedule?accountId=${id}` },
        { title: 'Transaction History', url: `/transaction/list?accountIds=${id}` }
    ];

    return selectedDebt.value?.settled ? [actions[1]!, actions[3]!] : actions;
});

function getPercentText(percent: number): string {
    return `${formatNumberToLocalizedNumerals(percent)}%`;
}

function openMenu(item: DebtDisplayItem): void {
    selectedDebt.value = item;
    menuTarget.value = '';
    showMenu.value = true;
}

// The page is changed after the menu is closed, otherwise the backdrop of the menu stays on the next page
function onMenuClosed(): void {
    showMenu.value = false;

    if (menuTarget.value) {
        props.f7router.navigate(menuTarget.value);
        menuTarget.value = '';
    }
}

function reload(done?: () => void): void {
    accountsStore.loadAllAccounts({ force: !!done }).then(() => {
        loadFailed.value = false;
    }).catch(error => {
        // Without any data it would look like everything has been paid
        loadFailed.value = !error.isUpToDate && !accountsStore.allAccounts.length;

        if (!error.processed && !error.isUpToDate) {
            showToast(error.message || error);
        }
    }).finally(() => {
        updateMonthlyAmount();
        loading.value = false;
        done?.();

        if (loadFailed.value) {
            return;
        }

        // The page is complete without it
        loadHighestDebt().catch(error => logger.warn('failed to load the balances of the past', error));
    });
}

function retry(): void {
    loading.value = true;
    reload();
}

function onPageAfterIn(): void {
    updateToday();

    if (loading.value) {
        return;
    }

    if (accountsStore.accountListStateInvalid) {
        reload();
    } else {
        updateMonthlyAmount();
    }
}

onMounted(() => markScrolledPage('.debt-page'));

reload();
</script>

<style>
.debt-page {
    --debt-tone-1: #2a6870;
    --debt-tone-2: #437983;
    --debt-tone-3: #7fadb3;
    --debt-tone-4: #a5c6ca;
    --debt-tone-5: #c0d8da;
    --debt-tone-others: #d3dcdd;
    --debt-tone-strong-text: #ffffff;
    --debt-tone-soft-text: #0f1a1c;
}

.dark .debt-page {
    --debt-tone-1: #a3c9c9;
    --debt-tone-2: #86a8aa;
    --debt-tone-3: #6c8c90;
    --debt-tone-4: #4c686d;
    --debt-tone-5: #3a5257;
    --debt-tone-others: #2a373b;
    --debt-tone-strong-text: #081314;
    --debt-tone-soft-text: #edf1f0;
}

.debt-page .page-content {
    padding-bottom: calc(96px + var(--f7-safe-area-bottom));
}

.debt-page .debt-tone-1 { background: var(--debt-tone-1); color: var(--debt-tone-strong-text); }
.debt-page .debt-tone-2 { background: var(--debt-tone-2); color: var(--debt-tone-strong-text); }
.debt-page .debt-tone-3 { background: var(--debt-tone-3); color: #081314; }
.debt-page .debt-tone-4 { background: var(--debt-tone-4); color: var(--debt-tone-soft-text); }
.debt-page .debt-tone-5 { background: var(--debt-tone-5); color: var(--debt-tone-soft-text); }
.debt-page .debt-tone-others { background: var(--debt-tone-others); color: var(--debt-tone-soft-text); }

.debt-page .debt-plan-link {
    display: flex;
    justify-content: flex-start;
    gap: 5px;
    height: auto;
    min-height: 28px;
    color: var(--ebk-muted-text-color);
    font-size: var(--f7-chip-font-size);
    line-height: 1.4;
    text-align: start;
    white-space: normal;
}

.debt-page .debt-plan-link > span {
    margin: 0;
}

.debt-page .debt-plan-link > .icon {
    flex: 0 0 auto;
}

.debt-page .debt-free-mascot {
    height: 180px;
    margin: 24px auto 0;
}

.debt-page .debt-shortage {
    padding-top: 4px;
    font-size: var(--f7-chip-font-size);
    line-height: 1.4;
}

.debt-bar {
    display: flex;
    gap: 3px;
    height: 46px;
    margin-top: 12px;
    border-radius: 14px;
    overflow: hidden;
}

.debt-bar-part {
    display: flex;
    flex: 1 1 0;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    min-width: 3px;
    overflow: hidden;
    font-size: 13px;
    font-weight: 700;
    letter-spacing: -0.02em;
    line-height: 1.2;
}

.debt-bar-part > small {
    font-size: 11px;
    font-weight: 500;
    letter-spacing: 0;
}

.debt-card {
    display: flex;
    flex-direction: column;
    gap: 14px;
    margin: 14px 16px 0;
    padding: 14px 16px;
    border-radius: 22px;
    background: var(--ebk-surface-color);
}

.debt-progress {
    display: grid;
    grid-template-columns: repeat(4, 1fr);
    gap: 4px;
}

.debt-progress > span {
    height: 8px;
    border-radius: 4px;
    background: var(--ebk-raised-surface-color);
    overflow: hidden;
}

.debt-progress > span > span {
    display: block;
    height: 100%;
    border-radius: inherit;
    background: var(--f7-theme-color);
}

.debt-progress-text {
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 2px 12px;
    margin-top: -4px;
    font-size: var(--f7-chip-font-size);
    line-height: 1.4;
}

.debt-progress-text > span {
    color: var(--ebk-muted-text-color);
}

.debt-list-title {
    margin: 26px 20px 4px;
    font-size: 18px;
    font-weight: 700;
}

.debt-rows {
    margin-inline: 20px;
}

.debt-row {
    display: flex;
    flex-direction: column;
    gap: 7px;
    width: 100%;
    margin: 0;
    padding: 14px 0;
    border: 0;
    border-bottom: 1px solid rgba(var(--f7-theme-color-rgb), 0.12);
    background: transparent;
    color: var(--f7-text-color);
    font: inherit;
    line-height: 1.35;
    text-align: start;
}

.debt-row:last-child {
    border-bottom: 0;
}

.debt-row:active {
    opacity: 0.6;
}

.debt-row-head,
.debt-row-info {
    display: flex;
    justify-content: space-between;
    align-items: baseline;
    gap: 2px 12px;
}

.debt-row-name {
    flex: 1 1 auto;
    min-width: 0;
    overflow-wrap: anywhere;
}

.debt-row-percent {
    margin-inline-start: 4px;
    color: var(--ebk-muted-text-color);
    font-size: var(--f7-chip-font-size);
    white-space: nowrap;
}

.debt-row-amount {
    flex: 0 0 auto;
    text-align: end;
}

.debt-row-bar {
    height: 8px;
    border-radius: 4px;
    background: var(--ebk-raised-surface-color);
    overflow: hidden;
}

.debt-row-bar > span {
    display: block;
    min-width: 4px;
    height: 100%;
    border-radius: inherit;
}

/** the tone of the small debts is nearly the same as the empty part of the bar **/
.dark .debt-page .debt-row-bar > .debt-tone-others {
    background: #5c7277;
}

.debt-page .debt-row-bar > .debt-tone-others {
    background: #8fa3a6;
}

.debt-row-info {
    flex-wrap: wrap;
    color: var(--ebk-muted-text-color);
    font-size: calc(var(--f7-list-item-footer-font-size) + 1px);
}

.debt-row-late {
    color: var(--ebk-over-color);
}

.debt-row-settled {
    color: var(--ebk-muted-text-color);
}

.debt-buttons {
    display: flex;
    position: absolute;
    inset-inline: 0;
    bottom: 0;
    z-index: 500;
    gap: 8px;
    padding: 20px 16px calc(12px + var(--f7-safe-area-bottom));
    background: linear-gradient(to top, var(--f7-page-bg-color) 75%, transparent);
}

.debt-buttons > .button {
    flex: 1 1 0;
    min-width: 0;
}
</style>
