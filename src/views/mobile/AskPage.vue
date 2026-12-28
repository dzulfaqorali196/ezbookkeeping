<template>
    <f7-page class="ask-page" :page-content="false">
        <f7-navbar>
            <f7-nav-left :back-link="tt('Back')"></f7-nav-left>
            <f7-nav-title :title="tt('Ask DIFI')"></f7-nav-title>
            <f7-nav-right>
                <f7-link icon-f7="trash" :class="{ 'disabled': !askStore.messages.length }" :aria-label="tt('Clear')" @click="askStore.resetMessages()"></f7-link>
            </f7-nav-right>
        </f7-navbar>
        <div class="ask-page-body">
            <small class="ask-notice">{{ tt('Only the conversation and the names of categories and accounts are sent to AI. The amounts are calculated by the app.') }}</small>
            <ask-chat linkable :messages="askStore.messages" :asking="askStore.asking" :examples="getAskExamples(6)" @send="ask" @open="f7router.navigate($event)" />
        </div>
    </f7-page>
</template>

<script setup lang="ts">
import type { Router } from 'framework7/types';

import AskChat from '@/components/common/ask/AskChat.vue';

import { useI18n } from '@/locales/helpers.ts';
import { useAskPageBase } from '@/views/base/AskPageBase.ts';

import { useAskStore } from '@/stores/ask.ts';

import { getAskExamples } from '@/lib/ask_examples.ts';

const props = defineProps<{
    f7route: Router.Route;
    f7router: Router.Router;
}>();

const { tt } = useI18n();
const { ask } = useAskPageBase();
const askStore = useAskStore();

if (props.f7route.query['text']) {
    ask(props.f7route.query['text']);
}
</script>

<style>
.ask-page .ask-page-body {
    display: flex;
    flex-direction: column;
    gap: 12px;
    box-sizing: border-box;
    height: 100%;
    padding: calc(var(--f7-navbar-height) + var(--f7-safe-area-top) + 10px) 16px calc(var(--f7-safe-area-bottom) + 14px);
}

.ask-page .ask-notice {
    color: var(--ebk-muted-text-color);
    line-height: 1.4;
}

.ask-page .ask-chat {
    flex: 1 1 auto;
}

.ask-page .ask-chat-examples {
    margin-top: auto;
}
</style>
