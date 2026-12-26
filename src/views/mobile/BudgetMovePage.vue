<template>
    <f7-page class="budget-move-page page-with-preview-footer" @page:afterin="onPageAfterIn">
        <f7-navbar>
            <f7-nav-left :class="{ 'disabled': saving }" :back-link="tt('Back')"></f7-nav-left>
            <f7-nav-title :title="tt('Move Budget')"></f7-nav-title>
        </f7-navbar>

        <f7-list strong inset dividers class="budget-move-list" :class="{ 'disabled': loading || saving }">
            <f7-list-item class="budget-move-amount text-color-primary" link="#" no-chevron
                          :header="tt('Amount')" :title="getAmountText(amount)" @click="showAmountSheet = true">
                <number-pad-sheet :min-value="0" :max-value="TRANSACTION_MAX_AMOUNT" :currency="defaultCurrency"
                                  v-model:show="showAmountSheet" v-model="amount"></number-pad-sheet>
            </f7-list-item>
            <f7-list-item v-if="quickAmounts.length">
                <template #title>
                    <div class="budget-move-quick-amounts">
                        <f7-button small round :key="item.title" :text="item.title" :fill="item.amount === amount" :tonal="item.amount !== amount"
                                   v-for="item in quickAmounts" @click="amount = item.amount"></f7-button>
                    </div>
                </template>
            </f7-list-item>
        </f7-list>

        <f7-list strong inset dividers class="budget-move-list" :class="{ 'disabled': loading || saving }">
            <f7-list-item link="#" :header="tt(side === 'from' ? 'Take from' : 'Give to')"
                          :key="side" v-for="side in SIDES" @click="selectingSide = side">
                <template #media v-if="selected[side]">
                    <ItemIcon :icon-type="getCategoryIconType(selected[side]!.category.iconType)" :icon-id="selected[side]!.category.icon" :color="selected[side]!.category.color" />
                </template>
                <template #title>
                    <div>{{ selected[side]?.category.name ?? tt('Choose a category') }}</div>
                    <small :class="selected[side]!.remaining < 0 ? 'text-color-red' : 'budget-move-remaining'" v-if="selected[side]">{{ getRemainingText(selected[side]!.remaining) }}</small>
                </template>
            </f7-list-item>
        </f7-list>

        <f7-block class="text-align-center no-margin-vertical">
            <f7-link icon-f7="arrow_up_arrow_down" icon-size="18px" :class="{ 'disabled': loading || saving }" :text="tt('Swap the categories')" @click="swap"></f7-link>
        </f7-block>
        <f7-block class="budget-move-notice">{{ tt('Only the budget of this period changes. No money is moved.') }}</f7-block>

        <template #fixed>
            <div class="preview-footer">
                <template v-if="amount > 0">
                    <template :key="side" v-for="side in SIDES">
                        <div class="preview-footer-row" v-if="selected[side]">
                            <span>{{ selected[side]!.category.name }}</span>
                            <span class="preview-footer-amounts">
                                <span class="preview-footer-before">{{ getRemainingText(selected[side]!.remaining) }}</span>
                                <f7-icon class="icon-with-direction" f7="arrow_right" size="13px"></f7-icon>
                                <b>{{ getRemainingText(selected[side]!.remaining + (side === 'from' ? -amount : amount)) }}</b>
                            </span>
                        </div>
                    </template>
                    <div class="text-color-orange" v-if="tooMuch">{{ tt('This is more than what is left in the category.') }}</div>
                </template>
                <f7-button large fill round :class="{ 'disabled': loading || saving || tooMuch }" :text="tt('Move Budget')" @click="submit"></f7-button>
            </div>
        </template>

        <f7-sheet swipe-to-close swipe-handler=".swipe-handler" class="budget-move-sheet" style="height: auto"
                  :opened="!!selectingSide" @sheet:closed="selectingSide = null">
            <div class="swipe-handler"></div>
            <f7-page-content class="no-padding-top">
                <div class="padding-horizontal padding-top">
                    <div class="ebk-sheet-title"><b>{{ tt(displayedSide === 'from' ? 'Take from' : 'Give to') }}</b></div>
                </div>
                <f7-list strong inset dividers class="margin-vertical">
                    <f7-list-item link="#" no-chevron :key="item.category.id" v-for="item in selectableCategories" @click="select(item.category.id)">
                        <template #media>
                            <ItemIcon :icon-type="getCategoryIconType(item.category.iconType)" :icon-id="item.category.icon" :color="item.category.color" />
                        </template>
                        <template #title>
                            <div>{{ item.category.name }}</div>
                            <small :class="item.remaining < 0 ? 'text-color-red' : 'budget-move-remaining'">{{ getRemainingText(item.remaining) }}</small>
                        </template>
                        <template #after>
                            <f7-icon f7="checkmark_alt" color="primary" v-if="item.category.id === ids[displayedSide]"></f7-icon>
                        </template>
                    </f7-list-item>
                </f7-list>
            </f7-page-content>
        </f7-sheet>
    </f7-page>
</template>

<script setup lang="ts">
import { ref, reactive, computed, watch } from 'vue';
import type { Router } from 'framework7/types';

import { useI18n } from '@/locales/helpers.ts';
import { useI18nUIComponents, showLoading, hideLoading } from '@/lib/ui/mobile.ts';
import { type BudgetMoveCategory, useBudgetPageBase } from '@/views/base/BudgetPageBase.ts';

import { useSettingsStore } from '@/stores/setting.ts';
import { useUserStore } from '@/stores/user.ts';
import { useAccountsStore } from '@/stores/account.ts';
import { useTransactionCategoriesStore } from '@/stores/transactionCategory.ts';
import { useOverviewStore } from '@/stores/overview.ts';

import { AMOUNT_FACTOR, DISPLAY_HIDDEN_AMOUNT } from '@/consts/numeral.ts';
import { TRANSACTION_MAX_AMOUNT } from '@/consts/transaction.ts';
import { SAFE_TO_SPEND_WIDGET_START_DAYS, SAFE_TO_SPEND_WIDGET_DEFAULT_START_DAY } from '@/consts/overview_layout.ts';

import { parseBigDecimal } from '@/lib/numeral.ts';
import { getCategoryIconType } from '@/lib/icon.ts';

type BudgetMoveSide = 'from' | 'to';

const SIDES: BudgetMoveSide[] = ['from', 'to'];
const QUICK_AMOUNTS: number[] = [10000, 20000, 50000, 100000].map(amount => amount * AMOUNT_FACTOR);

const props = defineProps<{
    f7route: Router.Route;
    f7router: Router.Router;
}>();

const queryStartDay = parseInt(props.f7route.query['startDay'] || '', 10);
const startDay = SAFE_TO_SPEND_WIDGET_START_DAYS.includes(queryStartDay) ? queryStartDay : SAFE_TO_SPEND_WIDGET_DEFAULT_START_DAY;

const { tt, formatAmountToLocalizedNumeralsWithCurrency } = useI18n();
const { showToast, routeBackOnError } = useI18nUIComponents();
const { moveCategories, moveBudgetToCategory } = useBudgetPageBase(startDay, props.f7route.query['firstBalanceDate'] || '');

const settingsStore = useSettingsStore();
const userStore = useUserStore();
const accountsStore = useAccountsStore();
const transactionCategoriesStore = useTransactionCategoriesStore();
const overviewStore = useOverviewStore();

const loading = ref<boolean>(true);
const loadingError = ref<unknown | null>(null);
const saving = ref<boolean>(false);
const amount = ref<number>(0);
const ids = reactive<Record<BudgetMoveSide, string>>({ from: props.f7route.query['from'] || '', to: props.f7route.query['to'] || '' });
const showAmountSheet = ref<boolean>(false);
const selectingSide = ref<BudgetMoveSide | null>(null);
const displayedSide = ref<BudgetMoveSide>('from');

const defaultCurrency = computed<string>(() => userStore.currentUserDefaultCurrency);
const selected = computed<Record<BudgetMoveSide, BudgetMoveCategory | undefined>>(() => ({
    from: moveCategories.value.find(item => item.category.id === ids.from),
    to: moveCategories.value.find(item => item.category.id === ids.to)
}));

const tooMuch = computed<boolean>(() => !!selected.value.from && amount.value > Math.max(0, selected.value.from.remaining));

// Categories with the most left come first for the source, the ones which are over their budget come first for the target
const selectableCategories = computed<BudgetMoveCategory[]>(() => {
    if (displayedSide.value === 'from') {
        return moveCategories.value.filter(item => item.remaining > 0 && item.category.id !== ids.to).sort((a, b) => b.remaining - a.remaining);
    }

    return moveCategories.value.filter(item => item.category.id !== ids.from).sort((a, b) => Math.min(a.remaining, 0) - Math.min(b.remaining, 0));
});

const quickAmounts = computed<{ title: string, amount: number }[]>(() => {
    const { from, to } = selected.value;
    const available = from ? Math.max(0, getWholeAmount(from.remaining, Math.floor)) : Number.MAX_SAFE_INTEGER;
    const items: { title: string, amount: number }[] = [];

    if (to && to.remaining < 0) {
        const overspent = getWholeAmount(-to.remaining, Math.ceil);

        if (overspent <= available) {
            items.push({ title: tt('format.misc.coverOverspent', { amount: getAmountText(overspent) }), amount: overspent });
        }
    }

    items.push(...QUICK_AMOUNTS.filter(item => item <= available).map(item => ({ title: getAmountText(item), amount: item })));

    if (from && available > 0) {
        items.push({ title: tt('All of it'), amount: available });
    }

    return items;
});

// A budget is saved without a fraction
function getWholeAmount(value: number, round: (value: number) => number): number {
    return round(value / AMOUNT_FACTOR) * AMOUNT_FACTOR;
}

function getAmountText(value: number): string {
    return formatAmountToLocalizedNumeralsWithCurrency(parseBigDecimal(value), defaultCurrency.value);
}

function getRemainingText(value: number): string {
    const displayAmount = settingsStore.appSettings.showAmountInHomePage ? getAmountText(Math.abs(value)) : formatAmountToLocalizedNumeralsWithCurrency(DISPLAY_HIDDEN_AMOUNT, defaultCurrency.value);
    return tt(value < 0 && settingsStore.appSettings.showAmountInHomePage ? 'format.misc.categoryOver' : 'format.misc.categoryLeft', { amount: displayAmount });
}

function showError(error: { message?: string, processed?: boolean }): void {
    if (!error.processed) {
        showToast(error.message || (error as string));
    }
}

function init(): void {
    const promises: Promise<unknown>[] = [
        accountsStore.loadAllAccounts({ force: false }),
        transactionCategoriesStore.loadAllCategories({ force: false }),
        overviewStore.loadSafeToSpendStatistics({ force: false, startDay })
    ];

    Promise.all(promises.map(promise => promise.catch(error => {
        if (!error.isUpToDate) {
            throw error;
        }
    }))).then(() => {
        const target = selected.value.to;

        // The most common reason for moving a budget is a category which is over its budget
        if (target && target.remaining < 0) {
            amount.value = getWholeAmount(-target.remaining, Math.ceil);
        }

        loading.value = false;
    }).catch(error => {
        loadingError.value = error;
        showError(error);
    });
}

function select(categoryId: string): void {
    ids[displayedSide.value] = categoryId;
    selectingSide.value = null;
}

function swap(): void {
    [ids.from, ids.to] = [ids.to, ids.from];
}

function submit(): void {
    if (saving.value || tooMuch.value) {
        return;
    }

    for (const side of SIDES) {
        if (!selected.value[side]) {
            selectingSide.value = side;
            return;
        }
    }

    if (ids.from === ids.to) {
        showToast('Please choose two different categories');
        return;
    } else if (amount.value <= 0) {
        showAmountSheet.value = true;
        return;
    }

    saving.value = true;
    showLoading();

    moveBudgetToCategory(ids.from, ids.to, getWholeAmount(amount.value, Math.floor)).then(() => {
        showToast('The budget has been moved');
        props.f7router.back();
    }).catch(showError).finally(() => {
        saving.value = false;
        hideLoading();
    });
}

function onPageAfterIn(): void {
    routeBackOnError(props.f7router, loadingError);
}

watch(selectingSide, side => {
    if (side) {
        displayedSide.value = side;
    }
});

init();
</script>

<style>
.budget-move-amount .item-title {
    font-size: 36px;
    font-weight: 600;
    line-height: 1.3;
}

.budget-move-amount .item-header {
    font-weight: 400;
}

.budget-move-quick-amounts {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
}

.budget-move-quick-amounts > .button {
    width: auto;
    height: 36px;
    padding-inline: 14px;
}

.budget-move-list .item-title,
.budget-move-sheet .item-title {
    white-space: normal;
}

.budget-move-remaining,
.budget-move-notice {
    opacity: 0.6;
}

.budget-move-notice {
    font-size: 13px;
    text-align: center;
}
</style>
