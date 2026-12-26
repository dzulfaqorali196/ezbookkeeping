<template>
    <div class="quick-add-widget" v-if="isTransactionFromAITextRecognitionEnabled()">
        <button type="button" class="quick-add-text" @click="emit('navigate', MobileOverviewWidgetNavigationType.AIClipboardTextRecognition)">
            <f7-icon f7="wand_stars" size="22px" aria-hidden="true"></f7-icon>
            <span>{{ tt('Type here, for example: coffee 18k') }}</span>
        </button>
        <button type="button" class="quick-add-camera" :aria-label="tt('Receipt')"
                @click="emit('navigate', MobileOverviewWidgetNavigationType.AIImageRecognition)"
                v-if="isTransactionFromAIImageRecognitionEnabled()">
            <f7-icon f7="camera_fill" size="20px" aria-hidden="true"></f7-icon>
        </button>
    </div>
    <div class="margin-horizontal" v-else>
        <f7-button large fill round icon-f7="plus" :text="tt('Add Transaction')"
                   @click="emit('navigate', MobileOverviewWidgetNavigationType.Url, '/transaction/add')"></f7-button>
    </div>
</template>

<script setup lang="ts">
import { useI18n } from '@/locales/helpers.ts';

import { MobileOverviewWidgetNavigationType } from '@/core/overview_layout.ts';

import {
    isTransactionFromAITextRecognitionEnabled,
    isTransactionFromAIImageRecognitionEnabled
} from '@/lib/server_settings.ts';

const emit = defineEmits<{
    (e: 'navigate', type: MobileOverviewWidgetNavigationType, path?: string): void;
}>();

const { tt } = useI18n();
</script>

<style>
.quick-add-widget {
    display: flex;
    align-items: center;
    height: 58px;
    margin-inline: 16px;
    padding-inline-end: 7px;
    border: 1px solid rgba(var(--f7-theme-color-rgb), 0.14);
    border-radius: 20px;
    background: var(--ebk-surface-color);
}

.quick-add-widget > button {
    display: flex;
    align-items: center;
    margin: 0;
    border: 0;
    background: transparent;
    color: var(--f7-text-color);
    font: inherit;
}

.quick-add-widget > .quick-add-text {
    flex: 1 1 auto;
    gap: 10px;
    min-width: 0;
    height: 100%;
    padding-inline: 18px 8px;
    color: var(--ebk-muted-text-color);
    font-size: 15px;
    text-align: start;
}

.quick-add-widget .quick-add-text > .icon {
    color: var(--f7-theme-color);
}

.quick-add-widget > .quick-add-camera {
    flex: 0 0 44px;
    justify-content: center;
    height: 44px;
    border-radius: 15px;
    background: var(--ebk-raised-surface-color);
}
</style>
