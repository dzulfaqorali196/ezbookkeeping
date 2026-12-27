<template>
    <div class="quick-entry" :class="{ 'quick-entry-busy': disabled }">
        <div class="quick-entry-head">
            <div class="quick-entry-amount">
                <button type="button" class="quick-entry-number" :class="{ 'quick-entry-empty': !transaction.sourceAmount }"
                        :style="{ fontSize: amountFontSize }" @click="showAmountSheet = true">{{ displayAmount }}</button>
                <button type="button" class="quick-entry-calculator" :aria-label="tt('Calculator')" @click="showAmountSheet = true">
                    <f7-icon f7="plus_slash_minus" size="20px" aria-hidden="true"></f7-icon>
                </button>
            </div>
            <div class="quick-entry-info transaction-edit-debt-hint" v-if="debtHint">
                {{ debtHint }} <a class="link" href="#" @click.prevent="emit('add-debt')">{{ tt('Add a new debt instead') }}</a>
            </div>
            <div class="quick-entry-info" :class="{ 'quick-entry-over': budgetInfo?.over }" aria-live="polite" v-else>{{ budgetInfo?.text }}</div>
        </div>

        <div class="quick-entry-accounts" v-if="isTransfer">
            <button type="button" class="quick-entry-account" @click="showSourceAccountSheet = true">
                <small>{{ tt('Move from') }}</small>
                <span>{{ sourceAccountName }}</span>
            </button>
            <f7-icon class="icon-with-direction" f7="arrow_right" size="18px" aria-hidden="true"></f7-icon>
            <button type="button" class="quick-entry-account" @click="showDestinationAccountSheet = true">
                <small>{{ tt('Move to') }}</small>
                <span>{{ destinationAccountName }}</span>
            </button>
        </div>

        <div class="quick-entry-categories" role="group" :aria-label="tt('Category')">
            <button type="button" class="quick-entry-category" :key="category.id" :aria-pressed="category.id === categoryId"
                    :class="{ 'quick-entry-selected': category.id === categoryId }"
                    v-for="category in quickCategories.categories" @click="categoryId = category.id">
                <item-icon :icon-type="getCategoryIconType(category.iconType)" :icon-id="category.icon" size="22px"></item-icon>
                <span>{{ category.name }}</span>
            </button>
            <button type="button" class="quick-entry-category" :class="{ 'quick-entry-selected': !!otherCategory }" :aria-pressed="!!otherCategory"
                    v-if="quickCategories.hasMore || otherCategory" @click="showCategorySheet = true">
                <item-icon :icon-type="getCategoryIconType(otherCategory.iconType)" :icon-id="otherCategory.icon" size="22px" v-if="otherCategory"></item-icon>
                <f7-icon f7="ellipsis" size="22px" aria-hidden="true" v-else></f7-icon>
                <span>{{ otherCategory?.name ?? tt('More') }}</span>
            </button>
        </div>

        <div class="quick-entry-chips">
            <button type="button" class="quick-entry-chip" :aria-label="`${tt('Account')}: ${sourceAccountName}`" v-if="!isTransfer" @click="showSourceAccountSheet = true">
                <span>{{ sourceAccountName }}</span>
            </button>
            <button type="button" class="quick-entry-chip quick-entry-date" :aria-label="`${tt('Date')}: ${displayDate}`" @click="showDateTimeSheet = true">
                <span>{{ displayDate }}</span>
            </button>
            <button type="button" class="quick-entry-chip quick-entry-note" @click="openNoteSheet">
                <span>{{ transaction.comment.trim() || tt('Note') }}</span>
            </button>
            <button type="button" class="quick-entry-chip quick-entry-details" @click="emit('details')"><span>{{ tt('Details') }}</span></button>
        </div>

        <div class="quick-entry-bottom">
            <div class="quick-entry-keys">
                <button type="button" class="quick-entry-key" :key="key" v-for="key in KEYS"
                        @pointerup="press(key)" @click="pressWithKeyboard($event, key)">{{ getKeyText(key) }}</button>
                <button type="button" class="quick-entry-key" :aria-label="tt('Delete')"
                        @pointerup="removeDigit" @click="pressWithKeyboard($event, '')" @taphold="transaction.sourceAmount = 0">
                    <f7-icon class="icon-with-direction" f7="delete_left" size="26px" aria-hidden="true"></f7-icon>
                </button>
            </div>
            <f7-button large fill class="quick-entry-save" :class="{ 'disabled': disabled || !!problem }" :text="tt(problem || 'Save')" @click="emit('save')"></f7-button>
        </div>

        <number-pad-sheet :min-value="0" :max-value="TRANSACTION_MAX_AMOUNT" :currency="currency"
                          v-model:show="showAmountSheet" v-model="transaction.sourceAmount"></number-pad-sheet>
        <tree-view-selection-sheet primary-key-field="id" primary-title-field="name"
                                   primary-icon-field="icon" primary-icon-type-field="iconType" primary-icon-type="category" primary-color-field="color"
                                   primary-hidden-field="hidden" primary-sub-items-field="subCategories"
                                   secondary-key-field="id" secondary-value-field="id" secondary-title-field="name"
                                   secondary-icon-field="icon" secondary-icon-type-field="iconType" secondary-icon-type="category" secondary-color-field="color"
                                   secondary-hidden-field="hidden"
                                   :enable-filter="true" :filter-placeholder="tt('Find category')" :filter-no-items-text="tt('No available category')"
                                   :items="categories"
                                   v-model:show="showCategorySheet"
                                   v-model="categoryId">
        </tree-view-selection-sheet>
        <two-column-list-item-selection-sheet v-bind="ACCOUNT_SHEET_PROPS"
                                              :enable-filter="true" :filter-placeholder="tt('Find account')" :filter-no-items-text="tt('No available account')"
                                              :items="accounts"
                                              v-model:show="showSourceAccountSheet"
                                              v-model="transaction.sourceAccountId">
        </two-column-list-item-selection-sheet>
        <two-column-list-item-selection-sheet v-bind="ACCOUNT_SHEET_PROPS"
                                              :enable-filter="true" :filter-placeholder="tt('Find account')" :filter-no-items-text="tt('No available account')"
                                              :items="accounts"
                                              v-model:show="showDestinationAccountSheet"
                                              v-model="transaction.destinationAccountId">
        </two-column-list-item-selection-sheet>
        <date-time-selection-sheet init-mode="date" :timezone-utc-offset="transaction.utcOffset" :model-value="transaction.time"
                                   v-model:show="showDateTimeSheet" @update:model-value="emit('update:time', $event)">
        </date-time-selection-sheet>
        <f7-sheet swipe-to-close swipe-handler=".swipe-handler" class="quick-entry-note-sheet" style="height: auto"
                  :opened="showNoteSheet" @sheet:opened="onNoteSheetOpened" @sheet:closed="showNoteSheet = false">
            <div class="swipe-handler"></div>
            <f7-page-content class="no-padding-top">
                <f7-list strong inset class="margin-vertical">
                    <f7-list-input type="text" autocomplete="off" :maxlength="TRANSACTION_MAX_COMMENT_LENGTH"
                                   :label="tt('Note')" :placeholder="tt('Your transaction description (optional)')"
                                   v-model:value="transaction.comment" @keyup.enter="showNoteSheet = false"></f7-list-input>
                </f7-list>
                <div class="padding-horizontal padding-bottom">
                    <f7-button large fill round :text="tt('Done')" @click="showNoteSheet = false"></f7-button>
                </div>
            </f7-page-content>
        </f7-sheet>
    </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted, watch } from 'vue';

import { useI18n } from '@/locales/helpers.ts';
import { usePeriodSummaryBase } from '@/views/base/PeriodSummaryBase.ts';
import { useSafeToSpendWidgetBase } from '@/views/base/overview/SafeToSpendWidgetBase.ts';

import { useSettingsStore } from '@/stores/setting.ts';
import { useUserStore } from '@/stores/user.ts';
import { useOverviewStore } from '@/stores/overview.ts';

import { TransactionType } from '@/core/transaction.ts';
import { TRANSACTION_MAX_AMOUNT, TRANSACTION_MAX_COMMENT_LENGTH } from '@/consts/transaction.ts';

import type { CategorizedAccountWithDisplayBalance } from '@/models/account.ts';
import type { Transaction } from '@/models/transaction.ts';
import type { TransactionCategory } from '@/models/transaction_category.ts';

import { getCategoryIconType } from '@/lib/icon.ts';
import { getCurrentUnixTime, getTimezoneOffsetMinutes, parseDateTimeFromUnixTimeWithTimezoneOffset } from '@/lib/datetime.ts';
import { appendAmountDigits, getCategoryUsage, getQuickCategories, removeLastAmountDigit } from '@/lib/quick_entry.ts';
import logger from '@/lib/logger.ts';

const KEYS: string[] = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '000', '0'];
// Three rows of categories only fit on a tall screen
const MAX_CATEGORY_COUNT: number = window.innerHeight >= 800 ? 12 : 8;
const ACCOUNT_SHEET_PROPS = {
    primaryKeyField: 'id',
    primaryValueField: 'category',
    primaryTitleField: 'name',
    primaryFooterField: 'displayBalance',
    primaryIconField: 'icon',
    primaryIconTypeField: 'iconType',
    primaryIconType: 'account',
    primarySubItemsField: 'accounts',
    primaryTitleI18n: true,
    secondaryKeyField: 'id',
    secondaryValueField: 'id',
    secondaryTitleField: 'name',
    secondaryFooterField: 'displayBalance',
    secondaryIconField: 'icon',
    secondaryIconTypeField: 'iconType',
    secondaryIconType: 'account',
    secondaryColorField: 'color'
} as const;

const props = defineProps<{
    disabled: boolean;
    displayAmount: string;
    currency: string;
    categories: TransactionCategory[];
    accounts: CategorizedAccountWithDisplayBalance[];
    sourceAccountName: string;
    destinationAccountName: string;
    debtHint?: string;
}>();

const transaction = defineModel<Transaction>('transaction', { required: true });

const emit = defineEmits<{
    (e: 'update:time', value: number): void;
    (e: 'add-debt'): void;
    (e: 'details'): void;
    (e: 'save'): void;
}>();

const { tt, getAllLocalizedDigits, formatDateTimeToShortMonthDay, formatDateTimeToShortDate } = useI18n();
const { periodSettings } = usePeriodSummaryBase();
const { result, statistics, getDisplayAmount } = useSafeToSpendWidgetBase({ loading: false, ...periodSettings.value });

const settingsStore = useSettingsStore();
const userStore = useUserStore();
const overviewStore = useOverviewStore();

const usage = getCategoryUsage();

const now = ref<number>(getCurrentUnixTime());
const showAmountSheet = ref<boolean>(false);
const showCategorySheet = ref<boolean>(false);
const showSourceAccountSheet = ref<boolean>(false);
const showDestinationAccountSheet = ref<boolean>(false);
const showDateTimeSheet = ref<boolean>(false);
const showNoteSheet = ref<boolean>(false);

const isTransfer = computed<boolean>(() => transaction.value.type === TransactionType.Transfer);

const categoryId = computed<string>({
    get: () => transaction.value.categoryId,
    set: value => transaction.value.setCategoryId(value)
});

const quickCategories = computed(() => getQuickCategories(props.categories, usage, MAX_CATEGORY_COUNT));

// A category which was chosen from the whole list takes the place of the button which opens that list
const otherCategory = computed<TransactionCategory | undefined>(() => {
    if (!categoryId.value || quickCategories.value.categories.some(category => category.id === categoryId.value)) {
        return undefined;
    }

    return props.categories.flatMap(category => category.subCategories ?? []).find(category => category.id === categoryId.value);
});

const amountFontSize = computed<string>(() => {
    const length = props.displayAmount.length;
    return length > 18 ? '26px' : length > 14 ? '34px' : length > 11 ? '42px' : 'clamp(40px, 12.5vw, 52px)';
});

const displayDate = computed<string>(() => {
    const { time, utcOffset } = transaction.value;
    const dateTime = parseDateTimeFromUnixTimeWithTimezoneOffset(time, utcOffset);
    const date = dateTime.getGregorianCalendarYearDashMonthDashDay();
    const today = parseDateTimeFromUnixTimeWithTimezoneOffset(now.value, getTimezoneOffsetMinutes(now.value));

    if (date === today.getGregorianCalendarYearDashMonthDashDay()) {
        return tt('Today');
    } else if (date === parseDateTimeFromUnixTimeWithTimezoneOffset(now.value - 86400, getTimezoneOffsetMinutes(now.value)).getGregorianCalendarYearDashMonthDashDay()) {
        return tt('Yesterday');
    }

    return dateTime.getGregorianCalendarYear() === today.getGregorianCalendarYear() ? formatDateTimeToShortMonthDay(dateTime) : formatDateTimeToShortDate(dateTime);
});

const problem = computed<string>(() => {
    if (transaction.value.sourceAmount <= 0) {
        return 'Fill in the amount first';
    } else if (isTransfer.value && (!transaction.value.destinationAccountId || transaction.value.destinationAccountId === '0' || transaction.value.sourceAccountId === transaction.value.destinationAccountId)) {
        return 'Choose two different accounts';
    } else if (!categoryId.value) {
        return 'Choose a category';
    }

    return '';
});

// What is left of the budget after this transaction is saved
const budgetInfo = computed<{ text: string, over: boolean } | null>(() => {
    const { type, time, sourceAmount } = transaction.value;
    const period = statistics.value?.period;
    const item = result.value?.items.find(item => item.categoryId === categoryId.value);
    const name = props.categories.flatMap(category => category.subCategories ?? []).find(category => category.id === categoryId.value)?.name ?? '';

    if (type !== TransactionType.Expense || sourceAmount <= 0 || !period || !item || !item.included || !settingsStore.appSettings.showAmountInHomePage
        || props.currency !== userStore.currentUserDefaultCurrency || time < period.startTime || time > period.endTime) {
        return null;
    }

    const daily = !!item.dailyBudget && time >= period.todayStartTime && time <= period.todayEndTime;
    const left = (daily ? item.dailyBudget!.subtract(item.spentToday) : item.remaining).subtract(sourceAmount);
    const over = left.isNegative();
    const amount = getDisplayAmount(over ? left.negate() : left);

    if (daily) {
        return { text: tt(over ? 'format.misc.dailyBudgetOverAfter' : 'format.misc.dailyBudgetLeftAfter', { name, amount }), over };
    }

    return { text: tt(over ? 'format.misc.budgetOverAfter' : 'format.misc.budgetLeftAfter', { name, amount }), over };
});

function getKeyText(key: string): string {
    const digits = getAllLocalizedDigits();
    return [...key].map(digit => digits[parseInt(digit, 10)]).join('');
}

function press(digits: string): void {
    if (props.disabled) {
        return;
    }

    transaction.value.sourceAmount = appendAmountDigits(transaction.value.sourceAmount, digits, TRANSACTION_MAX_AMOUNT);
}

function removeDigit(): void {
    if (props.disabled) {
        return;
    }

    transaction.value.sourceAmount = removeLastAmountDigit(transaction.value.sourceAmount);
}

// Fingers use the pointer event, because a second finger which is down already prevents the click
function pressWithKeyboard(event: MouseEvent, digits: string): void {
    if (event.detail !== 0) {
        return;
    } else if (digits) {
        press(digits);
    } else {
        removeDigit();
    }
}

function openNoteSheet(): void {
    showNoteSheet.value = true;
}

function onNoteSheetOpened(): void {
    document.querySelector<HTMLInputElement>('.quick-entry-note-sheet.modal-in input')?.focus();
}

function loadBudget(): void {
    overviewStore.loadSafeToSpendStatistics({ force: false, startDay: periodSettings.value.startDay }).catch(error => logger.warn('failed to load the budget', error));
}

function onVisibilityChange(): void {
    if (document.visibilityState === 'visible') {
        now.value = getCurrentUnixTime();
        loadBudget();
    }
}

onMounted(() => document.addEventListener('visibilitychange', onVisibilityChange));
onUnmounted(() => document.removeEventListener('visibilitychange', onVisibilityChange));

// Another transaction is entered after one was saved
watch(transaction, () => {
    now.value = getCurrentUnixTime();
    loadBudget();
}, { immediate: true });
</script>

<style>
.page-content:has(> .quick-entry-active) {
    display: flex;
    flex-direction: column;
}

.page-content > .subnav-segmented-bar:has(+ .quick-entry-active) {
    flex: 0 0 auto;
}

.quick-entry {
    display: flex;
    flex: 1 0 auto;
    flex-direction: column;
    gap: 14px;
    padding: 0 16px 12px;
}

/** typed text would be replaced when the data arrives, or belong to a transaction which is already being saved **/
.quick-entry.quick-entry-busy {
    pointer-events: none;
}

.quick-entry button {
    width: auto;
    margin: 0;
    padding: 0;
    border: 0;
    background: transparent;
    color: var(--f7-text-color);
    font: inherit;
    touch-action: manipulation;
    -webkit-tap-highlight-color: transparent;
    user-select: none;
}

.quick-entry-head {
    text-align: center;
}

.quick-entry-amount {
    position: relative;
    padding-inline: 44px;
}

.quick-entry .quick-entry-number {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    min-height: 64px;
    font-weight: 800;
    letter-spacing: -0.04em;
    line-height: 1.15;
    overflow-wrap: anywhere;
}

.quick-entry .quick-entry-number.quick-entry-empty {
    color: var(--ebk-muted-text-color);
}

.quick-entry .quick-entry-calculator {
    display: flex;
    position: absolute;
    top: 10px;
    inset-inline-end: 0;
    align-items: center;
    justify-content: center;
    width: 44px;
    height: 44px;
    color: var(--ebk-muted-text-color);
}

.quick-entry-info {
    min-height: 20px;
    color: var(--ebk-muted-text-color);
    font-size: min(var(--f7-chip-font-size), 18px);
    line-height: 1.45;
}

.quick-entry-info .link {
    display: inline;
    color: var(--f7-theme-color);
    font-weight: 600;
}

.quick-entry-info.quick-entry-over {
    color: var(--ebk-over-color);
}

.quick-entry-accounts {
    display: flex;
    align-items: center;
    gap: 8px;
}

.quick-entry-accounts > .icon {
    flex: 0 0 auto;
    color: var(--ebk-muted-text-color);
}

.quick-entry .quick-entry-account {
    display: flex;
    flex: 1 1 0;
    flex-direction: column;
    justify-content: center;
    min-width: 0;
    min-height: 58px;
    padding: 8px 16px;
    border-radius: 18px;
    background: var(--ebk-surface-color);
    line-height: 1.3;
    text-align: start;
    overflow-wrap: anywhere;
}

.quick-entry-account > small {
    color: var(--ebk-muted-text-color);
    font-size: 13px;
}

.quick-entry-account > span {
    font-weight: 600;
}

.quick-entry-categories {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 8px;
}

.quick-entry .quick-entry-category {
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 5px;
    min-height: 66px;
    padding: 7px 5px;
    border-radius: 18px;
    background: var(--ebk-surface-color);
    font-size: min(var(--f7-label-font-size), 3.35vw, 15px);
    font-weight: 600;
    line-height: 1.2;
    text-align: center;
    transition: background-color 120ms ease-out;
}

.quick-entry-category > .icon {
    flex: 0 0 auto;
    color: inherit !important;
}

.quick-entry-category > span {
    max-width: 100%;
    overflow-wrap: anywhere;
}

.quick-entry .quick-entry-category.quick-entry-selected {
    background: var(--f7-theme-color);
    color: var(--ebk-on-theme-color);
}

.quick-entry-chips {
    display: flex;
    gap: 8px;
    margin-top: auto;
}

.quick-entry .quick-entry-chip {
    display: flex;
    flex: 0 1 auto;
    align-items: center;
    min-width: 0;
    min-height: 40px;
    padding-inline: 13px;
    border-radius: 14px;
    background: var(--ebk-surface-color);
    font-size: min(var(--f7-chip-font-size), 18px);
    font-weight: 500;
}

.quick-entry-chip > span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
}

/** a long note makes room for the account and the date **/
.quick-entry .quick-entry-note {
    flex-shrink: 100;
    min-width: 72px;
}

.quick-entry .quick-entry-date {
    flex-shrink: 0;
}

.quick-entry .quick-entry-details {
    flex-shrink: 0;
    margin-inline-start: auto;
}

.quick-entry-keys {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    margin-bottom: 8px;
}

.quick-entry .quick-entry-key {
    display: flex;
    align-items: center;
    justify-content: center;
    height: 50px;
    border-radius: 18px;
    font-size: min(var(--ebk-numpad-normal-button-font-size), 28px);
    font-weight: 600;
}

.quick-entry .quick-entry-key:active,
.quick-entry .quick-entry-category:not(.quick-entry-selected):active,
.quick-entry .quick-entry-chip:active {
    background: var(--ebk-raised-surface-color);
}

.quick-entry button:focus-visible {
    outline: 2px solid var(--f7-theme-color);
    outline-offset: -2px;
}
</style>
