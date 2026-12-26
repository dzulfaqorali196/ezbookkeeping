<template>
    <div class="quick-add-widget margin-horizontal">
        <f7-button large fill round class="quick-add-main" icon-f7="wand_stars" :text="tt('Write a Transaction')"
                   @click="emit('navigate', MobileOverviewWidgetNavigationType.AIClipboardTextRecognition)"
                   v-if="isTransactionFromAITextRecognitionEnabled()"></f7-button>
        <f7-button large tonal round class="quick-add-item" icon-f7="camera" :text="tt('Receipt')"
                   @click="emit('navigate', MobileOverviewWidgetNavigationType.AIImageRecognition)"
                   v-if="isTransactionFromAIImageRecognitionEnabled()"></f7-button>
        <f7-button large tonal round class="quick-add-item" icon-f7="square_pencil" :text="tt('Manual')"
                   @click="emit('navigate', MobileOverviewWidgetNavigationType.Url, '/transaction/add')"></f7-button>
        <f7-button large tonal round class="quick-add-item" icon-f7="person_2" :text="tt('Debts')"
                   @click="emit('navigate', MobileOverviewWidgetNavigationType.Url, '/debt')"></f7-button>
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
    flex-wrap: wrap;
    gap: 8px;
}

.quick-add-widget > .button {
    flex: 1 1 0;
    min-width: 0;
    padding-inline: 8px;
}

.quick-add-widget > .quick-add-main {
    flex: 1 0 100%;
}

.quick-add-widget > .quick-add-item {
    padding-inline: 4px;
    font-size: 15px;
    --f7-button-large-text-color: inherit;
}
</style>
