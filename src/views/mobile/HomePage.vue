<template>
    <f7-page ptr class="home-page glow-page" @ptr:refresh="reload" @page:afterin="onPageAfterIn" @page:beforeout="pageShown = false">
        <f7-navbar class="home-navbar">
            <f7-nav-left class="home-title">
                <span @pointerdown="startHold(switchDebtVisibility, SWITCH_HOLD_DURATION)" @pointerup="cancelHold" @pointerleave="cancelHold" @pointercancel="cancelHold"
                      @contextmenu.prevent>{{ tt('global.app.title') }}</span>
            </f7-nav-left>
            <f7-nav-right>
                <f7-link icon-f7="gear_alt" href="/settings" :aria-label="tt('Settings')"></f7-link>
            </f7-nav-right>
        </f7-navbar>

        <pending-transactions />
        <overview-dashboard :layout="layout" :loading="loading" @navigate="onNavigate" />

        <f7-toolbar tabbar icons bottom class="main-tabbar">
            <f7-link class="link home-tab-current" aria-current="page" @click="scrollToTop">
                <f7-icon f7="house_fill" aria-hidden="true"></f7-icon>
                <span class="tabbar-label">{{ tt('Home') }}</span>
            </f7-link>
            <f7-link class="link" href="/transaction/list" :aria-label="tt('Transaction History')">
                <f7-icon f7="list_bullet" aria-hidden="true"></f7-icon>
                <span class="tabbar-label">{{ tt('History') }}</span>
            </f7-link>
            <!-- a tap opens what is used most, a longer press opens everything that can be added -->
            <f7-link id="homepage-add-button" class="link"
                     :aria-label="tt('Add Transaction')"
                     @pointerdown="startHold(openAddMenu, HOLD_DURATION)" @pointerup="cancelHold" @pointerleave="cancelHold" @pointercancel="cancelHold"
                     @contextmenu.prevent @click="onAddButtonClick">
                <span class="home-add-icon"><f7-icon :f7="isTransactionFromAITextRecognitionEnabled() ? 'wand_stars' : 'plus'" aria-hidden="true"></f7-icon></span>
            </f7-link>
            <f7-link class="link" href="/account/list" :aria-label="tt('My Accounts')" key="accounts" v-if="isDebtsHidden()">
                <f7-icon f7="creditcard_fill" aria-hidden="true"></f7-icon>
                <span class="tabbar-label">{{ tt('My Accounts') }}</span>
            </f7-link>
            <f7-link class="link" href="/debt" :aria-label="tt('Debts')" key="debts" v-else>
                <f7-icon f7="person_2_fill" aria-hidden="true"></f7-icon>
                <span class="tabbar-label">{{ tt('Debts') }}</span>
            </f7-link>
            <f7-link class="link" href="/statistic/transaction" :aria-label="tt('Statistics')">
                <f7-icon f7="chart_bar_fill" aria-hidden="true"></f7-icon>
                <span class="tabbar-label">{{ tt('Statistics') }}</span>
            </f7-link>
        </f7-toolbar>

        <template #fixed>
            <ask-floating ref="askFloating" linkable class="home-ask" @navigate="f7router.navigate($event)" />
        </template>

        <add-menu-sheet :templates="allNormalTransactionTemplates"
                        v-model:show="showAddMenuSheet"
                        @navigate="onNavigate"/>

        <a-i-image-recognition-sheet ref="aiImageRecognitionSheet"
                                     v-model:show="showAIReceiptImageRecognitionSheet"
                                     @recognition:change="onReceiptRecognitionChanged"/>
    </f7-page>
</template>

<script setup lang="ts">
import AIImageRecognitionSheet, { type AIImageRecognitionResult } from '@/components/mobile/AIImageRecognitionSheet.vue';
import AskFloating from '@/components/common/ask/AskFloating.vue';
import AddMenuSheet from '@/components/mobile/AddMenuSheet.vue';
import PendingTransactions from '@/components/mobile/PendingTransactions.vue';
import OverviewDashboard from './overview/OverviewDashboard.vue';

import { ref, computed, watch, nextTick, useTemplateRef, onMounted, onUnmounted } from 'vue';
import type { Router } from 'framework7/types';

import { useI18n } from '@/locales/helpers.ts';
import { useI18nUIComponents, isModalShowing, markScrolledPage } from '@/lib/ui/mobile.ts';

import { isOffline } from '@/lib/offline.ts';
import { useRootStore } from '@/stores/index.ts';
import { useSettingsStore } from '@/stores/setting.ts';
import { useAccountsStore } from '@/stores/account.ts';
import { useTransactionCategoriesStore } from '@/stores/transactionCategory.ts';
import { useTransactionTagsStore } from '@/stores/transactionTag.ts';
import { useTransactionTemplatesStore } from '@/stores/transactionTemplate.ts';
import { useOverviewStore } from '@/stores/overview.ts';

import type { PartialRecord } from '@/core/base.ts';
import {
    type MobileOverviewLayout,
    OverviewWidgetDataRequirement,
    MobileOverviewWidgetNavigationType
} from '@/core/overview_layout.ts';
import { MOBILE_OVERVIEW_WIDGET_DEFINITIONS, DEFAULT_MOBILE_OVERVIEW_LAYOUT } from '@/consts/overview_layout.ts';

import { TransactionTemplate } from '@/models/transaction_template.ts';

import {
    getOverviewDataRequirements,
    getOverviewTransactionOverviewMonths,
    getOverviewUnreconciledTransactionAccountIds,
    getOverviewRecentTransactionsQueries,
    getOverviewAssetTrendMonths,
    getOverviewCalendarHeatmapMonths,
    getOverviewTransactionCategoryStatisticDateTypes,
    getOverviewSafeToSpendStartDays,
    parseMobileOverviewLayout
} from '@/lib/overview_layout.ts';
import { isUserLogined, isUserUnlocked } from '@/lib/userstate.ts';
import { isTransactionFromAITextRecognitionEnabled } from '@/lib/server_settings.ts';
import { isDebtsHidden, setDebtsHidden, withRememberedResponses } from '@/lib/debt_privacy.ts';
import { isEnableAnimate } from '@/lib/settings.ts';
import { reloadWhenUpdated } from '@/lib/app_update.ts';
import { takeQuickAction } from '@/lib/quick_action.ts';
import { getShareCacheImageBlob } from '@/lib/cache.ts';
import logger from '@/lib/logger.ts';

type AIImageRecognitionSheetType = InstanceType<typeof AIImageRecognitionSheet>;

const HOLD_DURATION: number = 450;
const SWITCH_HOLD_DURATION: number = 700;
const SWITCH_MAX_WAIT: number = 400;

const props = defineProps<{
    f7router: Router.Router;
}>();

const { tt } = useI18n();
const { showToast, vibrate } = useI18nUIComponents();

const rootStore = useRootStore();
const settingsStore = useSettingsStore();
const accountsStore = useAccountsStore();
const transactionCategoriesStore = useTransactionCategoriesStore();
const transactionTagsStore = useTransactionTagsStore();
const transactionTemplatesStore = useTransactionTemplatesStore();
const overviewStore = useOverviewStore();

const aiImageRecognitionSheet = useTemplateRef<AIImageRecognitionSheetType>('aiImageRecognitionSheet');

const loading = ref<boolean>(true);
const pageShown = ref<boolean>(true);
const showAddMenuSheet = ref<boolean>(false);
const showAIReceiptImageRecognitionSheet = ref<boolean>(false);

let holdTimer: number | undefined = undefined;
let switching: boolean = false;
let switchCount: number = 0;

const allNormalTransactionTemplates = computed<TransactionTemplate[]>(() => transactionTemplatesStore.allVisibleNormalTemplates);

const layout = computed<MobileOverviewLayout>(() => {
    try {
        return parseMobileOverviewLayout(settingsStore.appSettings.mobileOverviewPageLayout);
    } catch (error) {
        logger.warn('failed to parse mobile overview page layout, fallback to default layout', error);
        return DEFAULT_MOBILE_OVERVIEW_LAYOUT;
    }
});

function init(): void {
    if (isUserLogined() && isUserUnlocked()) {
        loading.value = true;

        const currentSwitchCount = switchCount;
        const sharedImage = getShareCacheImageBlob();

        Promise.all([sharedImage, ...loadPageData()]).then(() => {
            loading.value = false;
            openSharedImageOrQuickAction(sharedImage);
        }).catch(error => {
            // The page is already loaded again when the view was changed in the meantime
            if (currentSwitchCount !== switchCount) {
                openSharedImageOrQuickAction(sharedImage);
                return;
            }

            loading.value = false;

            if (!error.processed) {
                showToast(error.message || error);
            }
        });
    }
}

function openSharedImageOrQuickAction(sharedImage: Promise<Blob | undefined>): void {
    sharedImage.then(image => {
        if (image) {
            aiImageRecognitionSheet.value?.loadImage(image);
            showAIReceiptImageRecognitionSheet.value = true;
        }

        runQuickAction();
    });
}

function loadPageData(): Promise<unknown>[] {
    return [
        accountsStore.loadAllAccounts({ force: false }),
        transactionCategoriesStore.loadAllCategories({ force: false }),
        // Debts can also be marked with tags, which have to be known before debts are hidden
        transactionTagsStore.loadAllTags({ force: false }),
        transactionTemplatesStore.loadAllNormalTemplates({ force: false }),
        ...reloadOverviewData(false)
    ];
}

function reload(done?: () => void): void {
    const force = !!done;
    const promises: Promise<unknown>[] = reloadOverviewData(force);

    if (promises.length < 1) {
        done?.();
        return;
    }

    Promise.all(promises).then(() => {
        done?.();

        if (force && !isOffline.value) {
            showToast('Data has been updated');
        }
    }).catch(error => {
        done?.();

        if (!error.processed) {
            showToast(error.message || error);
        }
    });
}

function reloadOverviewData(force: boolean): Promise<unknown>[] {
    const requirements: PartialRecord<OverviewWidgetDataRequirement, boolean> = getOverviewDataRequirements(layout.value, MOBILE_OVERVIEW_WIDGET_DEFINITIONS);
    const promises: Promise<unknown>[] = [];

    if (requirements[OverviewWidgetDataRequirement.TransactionOverview]) {
        promises.push(overviewStore.loadTransactionOverview({
            force: force,
            months: getOverviewTransactionOverviewMonths(layout.value)
        }));
    }

    if (requirements[OverviewWidgetDataRequirement.AccountUnreconciledTransactionCounts]) {
        promises.push(overviewStore.loadTransactionUnreconciledCounts({
            force: force,
            accountIds: getOverviewUnreconciledTransactionAccountIds(layout.value)
        }));
    }

    if (requirements[OverviewWidgetDataRequirement.TransactionCategoryStatistics]) {
        for (const dateType of getOverviewTransactionCategoryStatisticDateTypes(layout.value)) {
            promises.push(overviewStore.loadTransactionCategoryStatistics({
                force: force,
                dateType: dateType
            }));
        }
    }

    if (requirements[OverviewWidgetDataRequirement.AssetTrends]) {
        promises.push(overviewStore.loadTransactionAssetTrends({
            force: force,
            months: getOverviewAssetTrendMonths(layout.value)
        }));
    }

    if (requirements[OverviewWidgetDataRequirement.RecentTransactions]) {
        promises.push(overviewStore.loadRecentTransactions({
            force: force,
            queries: getOverviewRecentTransactionsQueries(layout.value)
        }));
    }

    if (requirements[OverviewWidgetDataRequirement.CurrentMonthTransactions]) {
        promises.push(overviewStore.loadCurrentMonthTransactions({
            force: force
        }));
    }

    if (requirements[OverviewWidgetDataRequirement.DailyTransactionAmounts]) {
        promises.push(overviewStore.loadTransactionDailyAmounts({
            force: force,
            months: getOverviewCalendarHeatmapMonths(layout.value)
        }));
    }

    if (requirements[OverviewWidgetDataRequirement.SafeToSpendStatistics]) {
        for (const startDay of getOverviewSafeToSpendStartDays(layout.value)) {
            promises.push(overviewStore.loadSafeToSpendStatistics({
                force: force,
                startDay: startDay
            }));
        }
    }

    return promises;
}

// Opened with one of the shortcuts of the app icon
function runQuickAction(): void {
    const action = takeQuickAction();

    if (action === 'text') {
        addTransaction();
    } else if (action === 'receipt') {
        showAIReceiptImageRecognitionSheet.value = true;
    } else if (action === 'pay') {
        props.f7router.navigate(isDebtsHidden() ? '/transaction/add' : '/debt/add?action=pay');
    }
}

function addTransaction(): void {
    if (isTransactionFromAITextRecognitionEnabled()) {
        addByRecognizingClipboardText();
    } else {
        props.f7router.navigate('/transaction/add');
    }
}

function startHold(action: () => void, duration: number): void {
    window.clearTimeout(holdTimer);
    holdTimer = window.setTimeout(() => {
        ignoreClickOfRelease();
        vibrate();
        action();
    }, duration);
}

function openAddMenu(): void {
    showAddMenuSheet.value = true;
}

async function changeDebtVisibility(): Promise<void> {
    loading.value = true;
    switchCount++;
    setDebtsHidden(!isDebtsHidden());
    rootStore.resetFinancialData();

    const loaded = withRememberedResponses(() => Promise.allSettled(loadPageData())).then(() => {
        loading.value = false;
        // The last responses may be old, for example when the app was just opened again
        return Promise.allSettled([
            accountsStore.loadAllAccounts({ force: true }),
            transactionCategoriesStore.loadAllCategories({ force: true }),
            ...reloadOverviewData(true)
        ]);
    });
    const shown = new Promise<void>(resolve => {
        const stopWatching = watch(loading, () => {
            stopWatching();
            resolve();
        });
    });

    loaded.catch(error => logger.warn('failed to reload the page after the view was changed', error));
    await Promise.race([shown, new Promise(resolve => window.setTimeout(resolve, SWITCH_MAX_WAIT))]);
    await nextTick();
}

// The screen fades from one view to the other, nothing tells that there are two of them
function switchDebtVisibility(): void {
    if (switching) {
        return;
    }

    switching = true;

    if (!document.startViewTransition || !isEnableAnimate() || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        changeDebtVisibility().finally(() => switching = false);
        return;
    }

    const transition = document.startViewTransition(changeDebtVisibility);
    transition.ready.catch(error => logger.debug('the view is changed without a transition', error));
    transition.updateCallbackDone.catch(error => logger.error('failed to change the view', error)).finally(() => switching = false);
}

function cancelHold(): void {
    window.clearTimeout(holdTimer);
}

// The menu opens below the finger, so lifting the finger would choose whatever is at that place
function ignoreClickOfRelease(): void {
    const ignoreClick = (event: Event) => {
        event.preventDefault();
        event.stopImmediatePropagation();
    };
    const stopIgnoring = () => {
        window.removeEventListener('pointerup', stopIgnoring);
        window.removeEventListener('pointercancel', stopIgnoring);
        // The click comes right after the finger is lifted
        window.setTimeout(() => window.removeEventListener('click', ignoreClick, true), 100);
    };

    window.addEventListener('click', ignoreClick, true);
    window.addEventListener('pointerup', stopIgnoring);
    window.addEventListener('pointercancel', stopIgnoring);
}

function onAddButtonClick(): void {
    cancelHold();
    addTransaction();
}

function getPageContent(): Element | null {
    return document.querySelector('.home-page .page-content');
}

function scrollToTop(): void {
    getPageContent()?.scrollTo({ top: 0, behavior: 'smooth' });
}

function addByRecognizingClipboardText(): void {
    // The text is usually typed by the user, so the clipboard is only read when the user pastes it in the sheet
    props.f7router.navigate('/transaction/add', {
        props: {
            autoRecognizeClipboardText: '',
        }
    });
}

function onReceiptRecognitionChanged(result: AIImageRecognitionResult): void {
    const recognizedResponse = result.response;
    const autoUploadRecognizedImage = settingsStore.appSettings.autoUploadTransactionPictureForAIRecognition;
    const params: string[] = [];

    if (recognizedResponse.type) {
        params.push(`type=${recognizedResponse.type}`);
    }

    if (recognizedResponse.time) {
        params.push(`time=${recognizedResponse.time}`);
    }

    if (recognizedResponse.categoryId) {
        params.push(`categoryId=${recognizedResponse.categoryId}`);
    }

    if (recognizedResponse.sourceAccountId) {
        params.push(`accountId=${recognizedResponse.sourceAccountId}`);
    }

    if (recognizedResponse.destinationAccountId) {
        params.push(`destinationAccountId=${recognizedResponse.destinationAccountId}`);
    }

    if (recognizedResponse.sourceAmount) {
        params.push(`amount=${recognizedResponse.sourceAmount}`);
    }

    if (recognizedResponse.destinationAmount) {
        params.push(`destinationAmount=${recognizedResponse.destinationAmount}`);
    }

    if (recognizedResponse.tagIds) {
        params.push(`tagIds=${recognizedResponse.tagIds.join(',')}`);
    }

    if (recognizedResponse.comment) {
        params.push(`comment=${encodeURIComponent(recognizedResponse.comment)}`);
    }

    params.push(`noTransactionDraft=true`);

    props.f7router.navigate(`/transaction/add?${params.join('&')}`, {
        props: {
            autoUploadPicture: autoUploadRecognizedImage ? result.imageFile : undefined,
        }
    });
}

function onNavigate(type: MobileOverviewWidgetNavigationType, path?: string): void {
    if (type === MobileOverviewWidgetNavigationType.Url && path) {
        props.f7router.navigate(path);
    } else if (type === MobileOverviewWidgetNavigationType.AIClipboardTextRecognition) {
        addByRecognizingClipboardText();
    } else if (type === MobileOverviewWidgetNavigationType.AIImageRecognition) {
        showAIReceiptImageRecognitionSheet.value = true;
    }
}

// Nothing can be lost here, so this is the only page which is replaced by a new version
function checkForUpdate(): void {
    reloadWhenUpdated('mobile', () => pageShown.value && !isModalShowing() && !switching);
}

function reloadOutdatedData(): void {
    accountsStore.loadAllAccounts({ force: false }).catch(error => logger.warn('failed to reload the accounts', error));
    reload();
}

function onPageAfterIn(): void {
    pageShown.value = true;
    checkForUpdate();

    if (!loading.value) {
        reloadOutdatedData();
    }
}

// An installed app stays open in the background, the data may be from another day or changed on another device when it is shown again
function onVisibilityChange(): void {
    if (document.visibilityState === 'visible') {
        checkForUpdate();
    }

    if (document.visibilityState === 'visible' && !loading.value && isUserLogined() && isUserUnlocked()) {
        overviewStore.updateTransactionOverviewInvalidState(true);

        if (accountsStore.accountListStateInvalid) {
            reloadOutdatedData();
        } else {
            // The page is reloaded because of this
            accountsStore.updateAccountListInvalidState(true);
        }
    }
}

onMounted(() => {
    document.addEventListener('visibilitychange', onVisibilityChange);
    markScrolledPage('.home-page');
});

onUnmounted(() => {
    document.removeEventListener('visibilitychange', onVisibilityChange);
    cancelHold();
});

// The last transaction can be undone while this page is already shown
watch(() => accountsStore.accountListStateInvalid, invalid => {
    if (invalid && pageShown.value && !loading.value && document.visibilityState === 'visible') {
        reloadOutdatedData();
    }
});

init();
</script>

<style>
.home-summary-card {
    background-color: var(--f7-color-yellow);
}

.home-summary-card .home-summary-month {
    font-size: 1.3em;
}

.home-summary-card .month-expense {
    font-size: 1.5em;
}

.home-summary-card .home-summary-misc {
    opacity: 0.6;
}

.home-summary-misc > span {
    margin-inline-end: 4px;
}

.home-summary-misc > span:last-child {
    margin-inline-end: 0;
}

.dark .home-summary-card {
    background-color: var(--f7-theme-color);
}

.dark .home-summary-card a {
    color: var(--f7-text-color);
    opacity: 0.6;
}

.overview-transaction-list .item-title > div {
    overflow: hidden;
    text-overflow: ellipsis;
}

.overview-transaction-list .item-after {
    max-width: 100%;
}

.overview-transaction-list .overview-transaction-footer {
    padding-top: 6px;
    font-size: var(--ebk-large-footer-font-size);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

.overview-transaction-list .overview-transaction-footer > span {
    margin-inline-end: 4px;
}

.overview-transaction-list .overview-transaction-amount {
    max-width: 100%;
}

.overview-transaction-list .overview-transaction-amount > div {
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
}

.home-navbar .left.home-title {
    padding-inline-start: 4px;
    background: transparent;
    box-shadow: none;
    backdrop-filter: none;
    font-size: 19px;
    font-weight: 800;
    letter-spacing: -0.02em;
}

.home-ask {
    --ask-bottom: calc(var(--f7-tabbar-icons-height, 60px) + var(--f7-safe-area-bottom) + 22px);
    --ask-side: 16px;
}

/** the last card can be scrolled out from under the button **/
.home-page .page-content:has(+ .home-ask),
.home-page:has(.home-ask) > .page-content {
    padding-bottom: calc(var(--f7-page-toolbar-bottom-offset, 0px) + var(--f7-safe-area-bottom) + 84px);
}

.home-ask .ask-panel {
    inset-block-end: calc(max(var(--f7-safe-area-bottom) + 12px, var(--ask-keyboard-height) + 8px));
    inset-inline-end: 12px;
    max-width: calc(100vw - 24px);
    height: min(560px, 72dvh);
    max-height: calc(100dvh - var(--ask-keyboard-height) - 24px);
}

.home-ask.expanded .ask-panel {
    height: calc(100dvh - 24px);
}

.home-navbar .home-title > span {
    padding: 8px 12px 8px 0;
    touch-action: manipulation;
    user-select: none;
    -webkit-touch-callout: none;
}

::view-transition-old(root),
::view-transition-new(root) {
    animation-duration: 260ms;
}

.tabbar.main-tabbar .link {
    color: var(--ebk-muted-text-color);
}

.tabbar.main-tabbar .link.home-tab-current {
    color: var(--f7-text-color);
}

.tabbar.main-tabbar .link i + span.tabbar-label {
    margin-top: var(--ebk-icon-text-margin);
}

.tabbar.main-tabbar #homepage-add-button {
    touch-action: manipulation;
    user-select: none;
    -webkit-touch-callout: none;
}

.tabbar.main-tabbar .home-add-icon {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 50px;
    height: 50px;
    margin: 0;
    border-radius: 18px;
    background: var(--f7-theme-color);
    color: var(--ebk-on-theme-color);
}
</style>
