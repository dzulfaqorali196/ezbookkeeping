<template>
    <f7-page ptr @ptr:refresh="reload" @page:afterin="reloadSavedComments">
        <f7-navbar>
            <f7-nav-left :back-link="tt('Back')"></f7-nav-left>
            <f7-nav-title :title="tt('Budget')"></f7-nav-title>
            <f7-nav-right>
                <f7-link icon-f7="arrow_uturn_left" :class="{ 'disabled': !canUndo || saving }" :aria-label="tt('Undo Last Budget Change')" @click="undoLastChange"></f7-link>
            </f7-nav-right>
        </f7-navbar>

        <f7-list strong inset dividers class="margin-top budget-summary">
            <f7-list-item :title="tt('Total Budget')" :after="displayTotalBudget"></f7-list-item>
            <f7-list-item :title="tt('Spent')" :after="displayTotalSpent"></f7-list-item>
            <f7-list-item :title="tt('Remaining Budget')" :after="displayTotalRemaining"></f7-list-item>
            <f7-list-item :title="tt('Safe to Spend Today')" :after="displaySafeAmount"></f7-list-item>
        </f7-list>

        <div class="margin-horizontal" v-if="displayItems.length">
            <f7-button large tonal round icon-f7="arrow_right_arrow_left" :text="tt('Move Budget')" :href="getMovePageUrl({})"></f7-button>
        </div>

        <template v-if="isInsightsExplorerCodingAssistantEnabled()">
            <f7-block-title>{{ tt('Change the Plan with AI') }}</f7-block-title>
            <f7-list strong inset dividers class="budget-ai-input">
                <f7-list-input type="textarea" resizable autocomplete="off"
                               :disabled="requesting"
                               :placeholder="tt('For example: move 50,000 from snacks to transport')"
                               v-model:value="promptText"></f7-list-input>
                <f7-list-item>
                    <template #title>
                        <small class="budget-ai-notice">{{ tt('Budget amounts and category names are sent to AI. Nothing is changed before you confirm.') }}</small>
                    </template>
                    <template #after>
                        <f7-button round fill icon-f7="wand_stars" :class="{ 'disabled': !promptText.trim() || requesting || loading }"
                                   :text="tt('Ask AI')" @click="askAI"></f7-button>
                    </template>
                </f7-list-item>
            </f7-list>
        </template>

        <f7-block-title>{{ tt('Budget for Each Category') }}</f7-block-title>
        <f7-list strong inset dividers class="budget-list">
            <f7-list-item :title="tt('No budget has been set')" v-if="!loading && !displayItems.length"></f7-list-item>
            <f7-list-item class="item-title-full-line" link="#" no-chevron :key="item.id" v-for="item in displayItems" @click="selectedItem = item">
                <template #media>
                    <ItemIcon :icon-type="getCategoryIconType(item.category.iconType)" :icon-id="item.category.icon" :color="item.category.color" />
                </template>
                <template #title>
                    <div class="display-flex justify-content-space-between">
                        <span class="text-truncate">{{ item.category.name }}</span>
                        <small class="budget-list-amount" :class="{ 'text-color-red': item.overspent }">{{ item.amount }}</small>
                    </div>
                    <f7-progressbar class="margin-top-half" :progress="item.percent" :color="item.overspent ? 'red' : undefined" v-if="item.amount"></f7-progressbar>
                </template>
                <template #footer>
                    <div class="budget-list-footer" :class="{ 'text-color-red': item.overspent }" v-if="item.description">{{ item.description }}</div>
                    <div class="budget-list-footer text-color-orange" v-if="item.warning">{{ item.warning }}</div>
                </template>
            </f7-list-item>
        </f7-list>

        <f7-actions close-by-outside-click close-on-escape :opened="!!selectedItem" @actions:closed="onActionsClosed">
            <f7-actions-group>
                <f7-actions-label>{{ displayedItem?.category.name }}</f7-actions-label>
                <f7-actions-button @click="selectedAction = 'to'">{{ tt('Add from another category') }}</f7-actions-button>
                <f7-actions-button @click="selectedAction = 'from'">{{ tt('Move to another category') }}</f7-actions-button>
                <f7-actions-button @click="selectedAction = 'edit'">{{ tt('Change the amount') }}</f7-actions-button>
            </f7-actions-group>
            <f7-actions-group>
                <f7-actions-button bold close>{{ tt('Cancel') }}</f7-actions-button>
            </f7-actions-group>
        </f7-actions>

        <f7-sheet swipe-to-close swipe-handler=".swipe-handler" class="budget-plan-sheet" style="height: auto"
                  :opened="!!plan" @sheet:closed="setPlan(null)">
            <div class="swipe-handler"></div>
            <f7-page-content class="no-padding-top">
                <div class="padding-horizontal padding-top">
                    <div class="ebk-sheet-title"><b>{{ tt('Confirm Budget Changes') }}</b></div>
                    <p class="no-margin-bottom" v-if="plan?.summary">{{ plan.summary }}</p>
                </div>
                <f7-list strong inset dividers class="margin-vertical">
                    <f7-list-item :title="change.name" :key="change.id" v-for="change in displayChanges">
                        <template #after>
                            <span class="budget-plan-old">{{ change.oldAmount }}</span>
                            <f7-icon class="icon-with-direction" size="14px" f7="arrow_right"></f7-icon>
                            <b class="budget-plan-new">{{ change.newAmount }}</b>
                        </template>
                    </f7-list-item>
                    <f7-list-item :title="tt('Change of Total Budget')" :after="displayPlanDifference"></f7-list-item>
                </f7-list>
                <div class="padding-horizontal padding-bottom">
                    <f7-segmented strong round class="margin-bottom">
                        <f7-button round :text="tt('This Period Only')" :active="planScope === 'period'" @click="planScope = 'period'"></f7-button>
                        <f7-button round :text="tt('From Now On')" :active="planScope === 'always'" @click="planScope = 'always'"></f7-button>
                    </f7-segmented>
                    <f7-button large fill :class="{ 'disabled': saving }" :text="tt('Confirm')" @click="confirmPlan"></f7-button>
                    <div class="margin-top text-align-center">
                        <f7-link :class="{ 'disabled': saving }" :text="tt('Cancel')" @click="setPlan(null)"></f7-link>
                    </div>
                </div>
            </f7-page-content>
        </f7-sheet>
    </f7-page>
</template>

<script setup lang="ts">
import { ref, watch } from 'vue';
import type { Router } from 'framework7/types';

import { useI18n } from '@/locales/helpers.ts';
import { useI18nUIComponents, showLoading, hideLoading } from '@/lib/ui/mobile.ts';
import { useBudgetPageBase } from '@/views/base/BudgetPageBase.ts';
import type { SafeToSpendDisplayItem } from '@/views/base/overview/SafeToSpendWidgetBase.ts';

import { useAccountsStore } from '@/stores/account.ts';
import { useTransactionCategoriesStore } from '@/stores/transactionCategory.ts';
import { useOverviewStore } from '@/stores/overview.ts';

import { SAFE_TO_SPEND_WIDGET_START_DAYS, SAFE_TO_SPEND_WIDGET_DEFAULT_START_DAY } from '@/consts/overview_layout.ts';

import { getCategoryIconType } from '@/lib/icon.ts';
import { isInsightsExplorerCodingAssistantEnabled } from '@/lib/server_settings.ts';

const props = defineProps<{
    f7route: Router.Route;
    f7router: Router.Router;
}>();

const queryStartDay = parseInt(props.f7route.query['startDay'] || '', 10);
const startDay = SAFE_TO_SPEND_WIDGET_START_DAYS.includes(queryStartDay) ? queryStartDay : SAFE_TO_SPEND_WIDGET_DEFAULT_START_DAY;

const { tt } = useI18n();
const { showToast, showPrompt } = useI18nUIComponents();
const {
    plan,
    planScope,
    canUndo,
    displayTotalBudget,
    displayTotalSpent,
    displayTotalRemaining,
    displaySafeAmount,
    displayItems,
    displayChanges,
    displayPlanDifference,
    setPlan,
    requestPlan,
    getEditableAmount,
    planSingleChange,
    applyPlan,
    reloadSavedComments,
    undo
} = useBudgetPageBase(startDay, props.f7route.query['firstBalanceDate'] || '');

const accountsStore = useAccountsStore();
const transactionCategoriesStore = useTransactionCategoriesStore();
const overviewStore = useOverviewStore();

const loading = ref<boolean>(true);
const requesting = ref<boolean>(false);
const saving = ref<boolean>(false);
const promptText = ref<string>('');
const selectedItem = ref<SafeToSpendDisplayItem | null>(null);
const displayedItem = ref<SafeToSpendDisplayItem | null>(null);
const selectedAction = ref<'to' | 'from' | 'edit' | null>(null);

function showError(error: { message?: string, processed?: boolean, isUpToDate?: boolean }): void {
    if (!error.processed && !error.isUpToDate) {
        showToast(error.message || (error as string));
    }
}

function reload(done?: () => void): void {
    loading.value = true;

    Promise.all([
        accountsStore.loadAllAccounts({ force: false }),
        transactionCategoriesStore.loadAllCategories({ force: false }),
        overviewStore.loadSafeToSpendStatistics({ force: !!done, startDay })
    ]).catch(showError).finally(() => {
        loading.value = false;
        done?.();
    });
}

function askAI(): void {
    requesting.value = true;
    showLoading();

    requestPlan(promptText.value.trim()).catch(showError).finally(() => {
        requesting.value = false;
        hideLoading();
    });
}

function getMovePageUrl(params: { from?: string, to?: string }): string {
    const query = new URLSearchParams({ startDay: startDay.toString(), firstBalanceDate: props.f7route.query['firstBalanceDate'] || '', ...params });
    return `/budget/move?${query.toString()}`;
}

function onActionsClosed(): void {
    const item = displayedItem.value;
    const action = selectedAction.value;

    selectedItem.value = null;
    selectedAction.value = null;

    if (!item || !action) {
        return;
    } else if (action === 'edit') {
        editBudget(item);
    } else {
        props.f7router.navigate(getMovePageUrl({ [action]: item.id }));
    }
}

function editBudget(item: SafeToSpendDisplayItem): void {
    const { amount, daily } = getEditableAmount(item.id);

    showPrompt(daily ? 'Budget for Each Day' : 'Budget for This Period', amount, value => {
        if (!planSingleChange(item.id, value)) {
            showToast('The amount is invalid');
        }
    });
}

function confirmPlan(): void {
    saving.value = true;
    showLoading();

    applyPlan().then(() => {
        promptText.value = '';
        showToast('Budgets have been changed');
    }).catch(showError).finally(() => {
        saving.value = false;
        hideLoading();
    });
}

function undoLastChange(): void {
    saving.value = true;
    showLoading();

    undo().then(() => showToast('The last budget change has been undone')).catch(showError).finally(() => {
        saving.value = false;
        hideLoading();
    });
}

// The name stays visible while the menu is closing
watch(selectedItem, item => {
    if (item) {
        displayedItem.value = item;
    }
});

reload();
</script>

<style>
.budget-list .budget-list-amount {
    flex: 0 0 auto;
    margin-inline-start: 8px;
}

.budget-list .budget-list-footer {
    padding-top: 4px;
    line-height: 1.4;
    white-space: normal;
}

.budget-ai-input .item-title,
.budget-ai-notice {
    white-space: normal;
}

.budget-ai-notice {
    display: block;
    line-height: 1.4;
    opacity: 0.6;
}

.budget-plan-sheet .item-after {
    align-items: center;
    gap: 6px;
}

.budget-plan-sheet .budget-plan-old {
    opacity: 0.6;
}

.budget-plan-sheet .budget-plan-new {
    color: var(--f7-text-color);
}
</style>
