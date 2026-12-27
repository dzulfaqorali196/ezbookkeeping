<template>
    <f7-sheet swipe-to-close swipe-handler=".swipe-handler" class="add-menu-sheet" style="height: auto"
              :opened="show" @sheet:closed="onSheetClosed">
        <div class="swipe-handler"></div>
        <f7-page-content class="no-padding-top">
            <div class="add-menu-side padding-top">
                <div class="ebk-sheet-title"><b>{{ tt('What do you want to record?') }}</b></div>
            </div>
            <div class="add-menu-items margin-vertical" :class="{ 'add-menu-items-wide': items.length <= 6 }">
                <f7-link class="add-menu-item" :key="item.title" v-for="item in items" @click="select(item)">
                    <span class="add-menu-item-icon"><f7-icon :f7="item.icon" size="24px"></f7-icon></span>
                    <span class="add-menu-item-title">{{ tt(item.title) }}</span>
                </f7-link>
            </div>
            <template v-if="templates.length">
                <div class="add-menu-subtitle add-menu-side">{{ tt('Shortcuts') }}</div>
                <div class="add-menu-templates add-menu-side padding-bottom">
                    <f7-button small tonal round :key="template.id" :text="template.name"
                               v-for="template in templates" @click="select({ url: '/transaction/add?templateId=' + template.id })"></f7-button>
                </div>
            </template>
        </f7-page-content>
    </f7-sheet>
</template>

<script setup lang="ts">
import { computed } from 'vue';

import { useI18n } from '@/locales/helpers.ts';

import { TransactionType } from '@/core/transaction.ts';
import { MobileOverviewWidgetNavigationType } from '@/core/overview_layout.ts';

import type { TransactionTemplate } from '@/models/transaction_template.ts';

import {
    isTransactionFromAITextRecognitionEnabled,
    isTransactionFromAIImageRecognitionEnabled,
    isInsightsExplorerCodingAssistantEnabled
} from '@/lib/server_settings.ts';
import { isDebtsHidden } from '@/lib/debt_privacy.ts';

interface AddMenuTarget {
    readonly type?: MobileOverviewWidgetNavigationType;
    readonly url?: string;
}

interface AddMenuItem extends AddMenuTarget {
    readonly title: string;
    readonly icon: string;
}

defineProps<{
    show: boolean;
    templates: TransactionTemplate[];
}>();

const emit = defineEmits<{
    (e: 'update:show', value: boolean): void;
    (e: 'navigate', type: MobileOverviewWidgetNavigationType, path?: string): void;
}>();

const { tt } = useI18n();

let selectedTarget: AddMenuTarget | null = null;

const items = computed<AddMenuItem[]>(() => {
    const allItems: AddMenuItem[] = [];

    if (isTransactionFromAITextRecognitionEnabled()) {
        allItems.push({ title: 'Write a Note', icon: 'wand_stars', type: MobileOverviewWidgetNavigationType.AIClipboardTextRecognition });
    }

    if (isTransactionFromAIImageRecognitionEnabled()) {
        allItems.push({ title: 'Receipt', icon: 'camera', type: MobileOverviewWidgetNavigationType.AIImageRecognition });
    }

    allItems.push(
        { title: 'Expense', icon: 'arrow_up_circle', url: `/transaction/add?type=${TransactionType.Expense}` },
        { title: 'Income', icon: 'arrow_down_circle', url: `/transaction/add?type=${TransactionType.Income}` },
        { title: 'Move Money', icon: 'arrow_right_arrow_left', url: `/transaction/add?type=${TransactionType.Transfer}` }
    );

    if (!isDebtsHidden()) {
        allItems.push(
            { title: 'Add a Debt', icon: 'person_badge_plus', url: '/debt/add' },
            { title: 'Pay a Debt', icon: 'checkmark_seal', url: '/debt/add?action=pay' }
        );
    }

    if (isInsightsExplorerCodingAssistantEnabled()) {
        allItems.push({ title: 'Ask', icon: 'question_circle', url: '/ask' });
    }

    return allItems;
});

// The page is changed after the sheet is closed, otherwise the backdrop of the sheet stays on the next page
function select(target: AddMenuTarget): void {
    selectedTarget = target;
    emit('update:show', false);
}

function onSheetClosed(): void {
    const target = selectedTarget;

    selectedTarget = null;
    emit('update:show', false);

    if (target) {
        emit('navigate', target.type ?? MobileOverviewWidgetNavigationType.Url, target.url);
    }
}
</script>

<style>
.add-menu-side {
    padding-inline: 24px;
}

.add-menu-items {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 16px 4px;
    padding-inline: 14px;
}

.add-menu-items.add-menu-items-wide {
    grid-template-columns: repeat(3, minmax(0, 1fr));
}

.add-menu-item.link {
    flex-direction: column;
    justify-content: flex-start;
    gap: 6px;
    height: auto;
    color: var(--f7-text-color);
}

.add-menu-item .add-menu-item-icon {
    display: flex;
    align-items: center;
    justify-content: center;
    width: 52px;
    height: 52px;
    border-radius: 18px;
    background-color: rgba(var(--f7-theme-color-rgb), 0.15);
    color: var(--f7-theme-color);
}

.add-menu-item .add-menu-item-title {
    font-size: 13px;
    line-height: 1.25;
    text-align: center;
}

.add-menu-subtitle {
    font-size: 14px;
    opacity: 0.6;
}

.add-menu-templates {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    max-height: 200px;
    margin-top: 8px;
    overflow-y: auto;
}

.add-menu-templates > .button {
    width: auto;
    max-width: 100%;
    height: 36px;
    padding-inline: 14px;
}
</style>
