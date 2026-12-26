<template>
    <f7-page ptr class="home-page" :class="{ 'home-page-scrolled': scrolled }" @ptr:refresh="reload" @page:afterin="onPageAfterIn" @page:beforeout="pageShown = false">
        <f7-navbar class="home-navbar">
            <f7-nav-left class="home-title">{{ tt('global.app.title') }}</f7-nav-left>
            <f7-nav-right>
                <f7-link icon-f7="gear_alt" href="/settings" :aria-label="tt('Settings')"></f7-link>
            </f7-nav-right>
        </f7-navbar>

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
                     @pointerdown="startHold" @pointerup="cancelHold" @pointerleave="cancelHold" @pointercancel="cancelHold"
                     @contextmenu.prevent @click="onAddButtonClick">
                <span class="home-add-icon"><f7-icon :f7="isTransactionFromAITextRecognitionEnabled() ? 'wand_stars' : 'plus'" aria-hidden="true"></f7-icon></span>
            </f7-link>
            <f7-link class="link" href="/debt" :aria-label="tt('Debts')">
                <f7-icon f7="person_2_fill" aria-hidden="true"></f7-icon>
                <span class="tabbar-label">{{ tt('Debts') }}</span>
            </f7-link>
            <f7-link class="link" href="/statistic/transaction" :aria-label="tt('Statistics')">
                <f7-icon f7="chart_bar_fill" aria-hidden="true"></f7-icon>
                <span class="tabbar-label">{{ tt('Statistics') }}</span>
            </f7-link>
        </f7-toolbar>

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
import AddMenuSheet from '@/components/mobile/AddMenuSheet.vue';
import OverviewDashboard from './overview/OverviewDashboard.vue';

import { ref, computed, watch, useTemplateRef, onMounted, onUnmounted } from 'vue';
import type { Router } from 'framework7/types';

import { useI18n } from '@/locales/helpers.ts';
import { useI18nUIComponents } from '@/lib/ui/mobile.ts';

import { useSettingsStore } from '@/stores/setting.ts';
import { useAccountsStore } from '@/stores/account.ts';
import { useTransactionCategoriesStore } from '@/stores/transactionCategory.ts';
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
import { takeQuickAction } from '@/lib/quick_action.ts';
import { getShareCacheImageBlob } from '@/lib/cache.ts';
import logger from '@/lib/logger.ts';

type AIImageRecognitionSheetType = InstanceType<typeof AIImageRecognitionSheet>;

const HOLD_DURATION: number = 450;

const props = defineProps<{
    f7router: Router.Router;
}>();

const { tt } = useI18n();
const { showToast, vibrate } = useI18nUIComponents();

const settingsStore = useSettingsStore();
const accountsStore = useAccountsStore();
const transactionCategoriesStore = useTransactionCategoriesStore();
const transactionTemplatesStore = useTransactionTemplatesStore();
const overviewStore = useOverviewStore();

const aiImageRecognitionSheet = useTemplateRef<AIImageRecognitionSheetType>('aiImageRecognitionSheet');

const loading = ref<boolean>(true);
const pageShown = ref<boolean>(true);
const scrolled = ref<boolean>(false);
const showAddMenuSheet = ref<boolean>(false);
const showAIReceiptImageRecognitionSheet = ref<boolean>(false);

let holdTimer: number | undefined = undefined;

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

        const promises: Promise<unknown>[] = [
            getShareCacheImageBlob(),
            accountsStore.loadAllAccounts({ force: false }),
            transactionCategoriesStore.loadAllCategories({ force: false }),
            transactionTemplatesStore.loadAllNormalTemplates({ force: false }),
            ...reloadOverviewData(false)
        ];

        Promise.all(promises).then(responses => {
            if (responses[0] && responses[0] instanceof Blob) {
                aiImageRecognitionSheet.value?.loadImage(responses[0]);
                showAIReceiptImageRecognitionSheet.value = true;
            }

            loading.value = false;
            runQuickAction();
        }).catch(error => {
            loading.value = false;

            if (!error.processed) {
                showToast(error.message || error);
            }
        });
    }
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

        if (force) {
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
        props.f7router.navigate('/debt/add?action=pay');
    }
}

function addTransaction(): void {
    if (isTransactionFromAITextRecognitionEnabled()) {
        addByRecognizingClipboardText();
    } else {
        props.f7router.navigate('/transaction/add');
    }
}

function startHold(): void {
    window.clearTimeout(holdTimer);
    holdTimer = window.setTimeout(() => {
        ignoreClickOfRelease();
        vibrate();
        showAddMenuSheet.value = true;
    }, HOLD_DURATION);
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

function onScroll(): void {
    scrolled.value = (getPageContent()?.scrollTop ?? 0) > 8;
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

function reloadOutdatedData(): void {
    accountsStore.loadAllAccounts({ force: false }).catch(error => logger.warn('failed to reload the accounts', error));
    reload();
}

function onPageAfterIn(): void {
    pageShown.value = true;

    if (!loading.value) {
        reloadOutdatedData();
    }
}

// An installed app stays open in the background, the data may be from another day or changed on another device when it is shown again
function onVisibilityChange(): void {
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
    getPageContent()?.addEventListener('scroll', onScroll, { passive: true });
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

/** the light in the corner continues behind the title until something is scrolled below it **/
.home-navbar .navbar-bg {
    opacity: 0;
    transition: opacity 200ms;
}

.home-page-scrolled .home-navbar .navbar-bg {
    opacity: 1;
}

/** one dim light of a single colour in the corner, the grain keeps it from showing bands on a dark screen **/
.home-page::before {
    content: '';
    position: absolute;
    inset: 0 0 auto 0;
    height: 420px;
    background:
        url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2'/%3E%3CfeColorMatrix values='0 0 0 0 .5 0 0 0 0 .5 0 0 0 0 .5 0 0 0 .09 0'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)'/%3E%3C/svg%3E"),
        radial-gradient(120% 90% at 100% 0, var(--ebk-glow-color), transparent 70%);
    mask-image: linear-gradient(to bottom, #000 30%, transparent);
    pointer-events: none;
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
