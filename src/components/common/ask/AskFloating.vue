<template>
    <div class="ask-floating" :class="{ 'opened': opened, 'expanded': expanded }" :style="{ '--ask-keyboard-height': `${keyboardHeight}px` }" v-if="isInsightsExplorerCodingAssistantEnabled()">
        <transition name="ask-panel">
            <section class="ask-panel" role="dialog" :aria-label="tt('Ask DIFI')" @keydown.esc="close" v-if="opened">
                <header>
                    <span class="ask-panel-face"><mascot-image pose="face" /></span>
                    <b>{{ tt('Ask DIFI') }}</b>
                    <button type="button" :aria-label="tt('Clear')" @click="askStore.resetMessages()" v-if="askStore.messages.length">
                        <svg viewBox="0 0 24 24"><path d="M5 7h14M10 7V5h4v2M7 7l1 12h8l1-12" /></svg>
                    </button>
                    <button type="button" :aria-label="tt(expanded ? 'Make Smaller' : 'Make Larger')" @click="expanded = !expanded">
                        <svg viewBox="0 0 24 24"><path :d="expanded ? 'M10 4v6H4M14 20v-6h6M10 10 4 4M14 14l6 6' : 'M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7'" /></svg>
                    </button>
                    <button type="button" :aria-label="tt('Close')" @click="close">
                        <svg viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18" /></svg>
                    </button>
                </header>
                <ask-chat :linkable="linkable" :messages="askStore.messages" :asking="askStore.asking" :examples="getAskExamples()" @send="ask" @open="openLink">
                    <template #welcome>
                        <div class="ask-panel-welcome">
                            <mascot-image pose="coin" />
                            <b>{{ tt('What do you want to know about your money?') }}</b>
                        </div>
                    </template>
                </ask-chat>
                <small class="ask-panel-notice">{{ tt('AI never sees your amounts') }}</small>
            </section>
        </transition>
        <button type="button" class="ask-floating-button" :aria-label="tt('Ask DIFI')" @click="open" v-show="!opened"><mascot-image pose="face" /></button>
    </div>
</template>

<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted } from 'vue';

import AskChat from './AskChat.vue';
import MascotImage from '../MascotImage.vue';

import { useI18n } from '@/locales/helpers.ts';
import { useAskPageBase } from '@/views/base/AskPageBase.ts';

import { useAskStore } from '@/stores/ask.ts';

import { getAskExamples } from '@/lib/ask_examples.ts';
import { isInsightsExplorerCodingAssistantEnabled } from '@/lib/server_settings.ts';

interface CloseWatcher {
    onclose: (() => void) | null;
    destroy(): void;
}

defineProps<{
    linkable?: boolean;
}>();

const emit = defineEmits<{
    (e: 'navigate', link: string): void;
}>();

const { tt } = useI18n();
const { ask } = useAskPageBase();
const askStore = useAskStore();

const opened = ref<boolean>(false);
const expanded = ref<boolean>(false);
const keyboardHeight = ref<number>(0);

let closeWatcher: CloseWatcher | null = null;

function open(): void {
    opened.value = true;
}

function close(): void {
    opened.value = false;
}

function openLink(link: string): void {
    close();
    emit('navigate', link);
}

// The keyboard of a phone covers the bottom of the page, and the box for the question is there
function updateKeyboardHeight(): void {
    const viewport = window.visualViewport;
    keyboardHeight.value = viewport ? Math.max(0, Math.round(window.innerHeight - viewport.height - viewport.offsetTop)) : 0;
}

// The back button of Android closes the chat instead of the app
watch(opened, value => {
    closeWatcher?.destroy();
    closeWatcher = null;

    const CloseWatcherClass = (window as { CloseWatcher?: new () => CloseWatcher }).CloseWatcher;

    if (value && CloseWatcherClass) {
        closeWatcher = new CloseWatcherClass();
        closeWatcher.onclose = () => {
            closeWatcher = null;
            close();
        };
    }
});

onMounted(() => {
    window.visualViewport?.addEventListener('resize', updateKeyboardHeight);
    window.visualViewport?.addEventListener('scroll', updateKeyboardHeight);
});

onUnmounted(() => {
    window.visualViewport?.removeEventListener('resize', updateKeyboardHeight);
    window.visualViewport?.removeEventListener('scroll', updateKeyboardHeight);
    closeWatcher?.destroy();
});

defineExpose({ close });
</script>

<style>
.ask-floating {
    --ask-bottom: 24px;
    --ask-side: 24px;
}

.ask-floating .ask-floating-button {
    position: fixed;
    z-index: 600;
    inset-block-end: var(--ask-bottom);
    inset-inline-end: var(--ask-side);
    display: flex;
    align-items: center;
    justify-content: center;
    width: 58px;
    height: 58px;
    padding: 0;
    border: 1px solid var(--sp-track);
    border-radius: 50%;
    background: var(--sp-raised);
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.32);
    cursor: pointer;
    transition: transform 160ms ease;
}

.ask-floating .ask-floating-button:active {
    transform: scale(0.94);
}

.ask-floating .ask-floating-button .mascot {
    width: 46px;
    height: 46px;
}

.ask-floating .ask-panel {
    position: fixed;
    z-index: 1200;
    inset-block-end: calc(var(--ask-bottom) + var(--ask-keyboard-height));
    inset-inline-end: var(--ask-side);
    display: flex;
    flex-direction: column;
    gap: 12px;
    box-sizing: border-box;
    width: 390px;
    max-width: calc(100vw - 2 * var(--ask-side));
    height: 540px;
    max-height: calc(100dvh - var(--ask-bottom) - var(--ask-keyboard-height) - 24px);
    padding: 12px 14px 12px;
    border: 1px solid var(--sp-track);
    border-radius: 24px;
    background: var(--sp-surface);
    box-shadow: 0 18px 50px rgba(0, 0, 0, 0.45);
    color: var(--sp-text);
    transition: width 200ms ease, height 200ms ease;
}

.ask-floating.expanded .ask-panel {
    width: 760px;
    height: calc(100dvh - var(--ask-bottom) - 48px);
}

.ask-floating .ask-panel > header {
    display: flex;
    flex: 0 0 auto;
    align-items: center;
    gap: 4px;
}

.ask-floating .ask-panel > header > b {
    flex: 1 1 auto;
    padding-inline-start: 6px;
    font-size: 16px;
}

.ask-floating .ask-panel-face > .mascot {
    width: 36px;
    height: 36px;
}

.ask-floating .ask-panel > header > button {
    display: flex;
    flex: 0 0 40px;
    align-items: center;
    justify-content: center;
    width: 40px;
    height: 40px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--sp-muted);
    cursor: pointer;
}

.ask-floating .ask-panel > header > button svg {
    width: 21px;
    height: 21px;
    fill: none;
    stroke: currentColor;
    stroke-linecap: round;
    stroke-linejoin: round;
    stroke-width: 1.9;
}

.ask-floating .ask-panel > .ask-chat {
    flex: 1 1 auto;
}

.ask-floating .ask-panel .ask-chat-examples,
.ask-floating .ask-panel .ask-chat-form {
    margin-top: auto;
}

.ask-floating .ask-panel .ask-chat-examples + .ask-chat-form {
    margin-top: 0;
}

.ask-floating .ask-panel-welcome {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    min-height: 0;
    overflow: hidden;
    text-align: center;
}

.ask-floating .ask-panel-welcome > .mascot {
    flex: 0 1 136px;
    width: 136px;
    min-height: 0;
}

.ask-floating .ask-panel-welcome > b {
    max-width: 240px;
    font-size: 17px;
    line-height: 1.35;
}

.ask-floating .ask-panel-notice {
    color: var(--sp-muted);
    font-size: 12px;
    text-align: center;
}

.ask-panel-enter-active,
.ask-panel-leave-active {
    transform-origin: 100% 100%;
    transition: opacity 160ms ease, transform 160ms ease;
}

.ask-panel-enter-from,
.ask-panel-leave-to {
    opacity: 0;
    transform: scale(0.92) translateY(12px);
}

@media (prefers-reduced-motion: reduce) {
    .ask-floating .ask-panel,
    .ask-floating .ask-floating-button,
    .ask-panel-enter-active,
    .ask-panel-leave-active {
        transition: none;
    }
}
</style>
