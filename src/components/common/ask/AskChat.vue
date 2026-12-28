<template>
    <div class="ask-chat">
        <div class="ask-chat-messages" ref="messageList" role="log" aria-live="polite" v-if="messages.length || asking">
            <div class="ask-chat-message" :class="{ 'from-user': message.fromUser, 'failed': message.failed }" :key="message.id" v-for="message in messages">
                <div class="ask-chat-bubble" v-if="message.text">{{ keepAmountTogether(message.text) }}</div>
                <div class="ask-chat-answer" :key="index" v-for="(answer, index) in message.answers">
                    <small>{{ answer.title }}</small>
                    <b :class="answer.tone">{{ answer.value }}</b>
                    <div class="ask-chat-detail" :key="detail.name" v-for="detail in answer.details"><span>{{ detail.name }}</span><span>{{ detail.value }}</span></div>
                    <button type="button" class="ask-chat-link" @click="emit('open', answer.link)" v-if="linkable && answer.link">{{ tt('See the details') }}</button>
                </div>
            </div>
            <div class="ask-chat-message" v-if="asking"><div class="ask-chat-bubble ask-chat-typing" :aria-label="tt('Loading...')"><i></i><i></i><i></i></div></div>
        </div>
        <slot name="welcome" v-if="!messages.length && !asking" />
        <div class="ask-chat-examples" v-if="suggestions.length && !asking">
            <div class="ask-chat-examples-title">
                <span>{{ tt('Examples you can use') }}</span>
                <button type="button" @click="page++">{{ tt('Others') }}</button>
            </div>
            <button type="button" class="ask-chat-example" :class="{ 'chosen': text === suggestion }" :key="suggestion" v-for="suggestion in suggestions" @click="choose(suggestion)">{{ suggestion }}</button>
        </div>
        <form class="ask-chat-form" @submit.prevent="send">
            <input ref="input" type="text" enterkeyhint="send" autocomplete="off" maxlength="300" :placeholder="tt('Ask about your money')" :aria-label="tt('Ask about your money')" v-model="text" />
            <button type="submit" :disabled="!text.trim() || asking" :aria-label="tt('Ask')">
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M12 19V6M6 11.5 12 5.5l6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"></path></svg>
            </button>
        </form>
    </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, nextTick, onMounted, useTemplateRef } from 'vue';

import { useI18n } from '@/locales/helpers.ts';
import type { AskMessage } from '@/stores/ask.ts';

import { getSuggestions } from '@/lib/ask_examples.ts';

const EXAMPLES_COUNT: number = 5;
const EXAMPLES_COUNT_IN_CONVERSATION: number = 2;

const props = defineProps<{
    messages: AskMessage[];
    asking: boolean;
    examples: string[];
    // The pages of the answers only exist in the mobile app
    linkable?: boolean;
}>();

const emit = defineEmits<{
    (e: 'send', text: string): void;
    (e: 'open', link: string): void;
}>();

const { tt } = useI18n();

const messageList = useTemplateRef<HTMLElement>('messageList');
const input = useTemplateRef<HTMLInputElement>('input');
const text = ref<string>('');
const page = ref<number>(0);

const suggestions = computed<string[]>(() => getSuggestions(props.examples.map(example => tt(example)), props.messages.filter(message => message.fromUser).map(message => message.text),
    props.messages.length ? EXAMPLES_COUNT_IN_CONVERSATION : EXAMPLES_COUNT, page.value));

// It can still be changed before it is sent. On a phone the keyboard would cover the conversation, so it is only opened by a tap on the box.
function choose(suggestion: string): void {
    text.value = suggestion;

    if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
        input.value?.focus();
    }
}

// "Rp" does not stay alone at the end of a line
function keepAmountTogether(value: string): string {
    return value.replace(/Rp (?=-?\d)/g, 'Rp\u00a0');
}

function send(): void {
    if (text.value.trim() && !props.asking) {
        emit('send', text.value);
        text.value = '';
        page.value = 0;
    }
}

function scrollToLast(): void {
    nextTick(() => {
        const list = messageList.value;

        // A long answer is read from its beginning, so the last question stays visible
        const questions = list?.querySelectorAll('.from-user');
        const lastQuestion = questions?.[questions.length - 1];

        if (list && lastQuestion) {
            list.scrollTop += lastQuestion.getBoundingClientRect().top - list.getBoundingClientRect().top;
        }
    });
}

watch(() => [props.messages.length, props.asking], scrollToLast);
onMounted(scrollToLast);
</script>

<style>
/** The pages which use the chat define the same colours as for the spending charts **/
.ask-chat {
    display: flex;
    flex-direction: column;
    gap: 12px;
    min-height: 0;
    color: var(--sp-text);
    font-size: 15px;
    line-height: 1.45;
    font-variant-numeric: tabular-nums;
}

.ask-chat .ask-chat-messages {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    gap: 10px;
    min-height: 0;
    overflow-y: auto;
    overscroll-behavior: contain;
    scrollbar-width: none;
}

.ask-chat .ask-chat-message {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
}

.ask-chat .ask-chat-message.from-user {
    align-items: flex-end;
}

.ask-chat .ask-chat-bubble,
.ask-chat .ask-chat-answer {
    max-width: 88%;
    padding: 9px 14px;
    border-radius: 18px 18px 18px 6px;
    background: var(--sp-raised);
    overflow-wrap: anywhere;
    white-space: pre-wrap;
}

.ask-chat .from-user .ask-chat-bubble {
    border-radius: 18px 18px 6px 18px;
    background: var(--sp-accent);
    color: var(--sp-on-accent);
}

.ask-chat .failed .ask-chat-bubble {
    color: var(--sp-muted);
}

.ask-chat .ask-chat-answer {
    display: flex;
    flex-direction: column;
    min-width: min(230px, 88%);
}

.ask-chat .ask-chat-answer > small {
    color: var(--sp-muted);
    font-size: 13px;
}

.ask-chat .ask-chat-answer > b {
    font-size: 19px;
    letter-spacing: -0.02em;
}

.ask-chat .ask-chat-answer > .bad {
    color: var(--sp-over);
}

.ask-chat .ask-chat-answer > .good {
    color: var(--sp-accent);
}

.ask-chat .ask-chat-detail {
    display: flex;
    justify-content: space-between;
    gap: 14px;
    padding-top: 4px;
    color: var(--sp-muted);
    font-size: 14px;
}

.ask-chat .ask-chat-detail > :last-child {
    color: var(--sp-text);
    white-space: nowrap;
}

.ask-chat .ask-chat-link {
    align-self: flex-start;
    width: auto;
    margin-top: 6px;
    padding: 4px 0;
    border: 0;
    background: none;
    color: var(--sp-accent);
    font: inherit;
    font-size: 14px;
    font-weight: 600;
    cursor: pointer;
}

.ask-chat .ask-chat-examples-title {
    display: flex;
    flex: 1 0 100%;
    align-items: center;
    justify-content: space-between;
    color: var(--sp-muted);
    font-size: 13px;
}

.ask-chat .ask-chat-examples-title > button {
    width: auto;
    padding: 4px 0 4px 16px;
    border: 0;
    background: none;
    color: var(--sp-accent);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
}

.ask-chat .ask-chat-examples {
    display: flex;
    flex: 0 0 auto;
    flex-wrap: wrap;
    gap: 8px;
}

.ask-chat .ask-chat-example {
    width: auto;
    padding: 8px 13px;
    border: 1px solid transparent;
    border-radius: 999px;
    background: var(--sp-raised);
    color: var(--sp-text);
    font: inherit;
    font-size: 14px;
    text-align: start;
    cursor: pointer;
}

.ask-chat .ask-chat-example.chosen {
    border-color: var(--sp-accent);
}

.ask-chat .ask-chat-form {
    display: flex;
    flex: 0 0 auto;
    align-items: center;
    gap: 6px;
    padding: 5px;
    border-radius: 24px;
    background: var(--sp-raised);
}

.ask-chat .ask-chat-form > input {
    flex: 1 1 auto;
    min-width: 0;
    height: 38px;
    padding: 0 12px;
    border: 0;
    outline: 0;
    background: none;
    color: inherit;
    font: inherit;
    font-size: 16px;
}

.ask-chat .ask-chat-form > input::placeholder {
    color: var(--sp-muted);
    opacity: 1;
}

.ask-chat .ask-chat-form > button {
    display: flex;
    flex: 0 0 38px;
    align-items: center;
    justify-content: center;
    height: 38px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: var(--sp-accent);
    color: var(--sp-on-accent);
    cursor: pointer;
}

.ask-chat .ask-chat-form > button:disabled {
    opacity: 0.4;
}

.ask-chat .ask-chat-typing {
    display: flex;
    gap: 5px;
    padding: 14px;
}

.ask-chat .ask-chat-typing > i {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--sp-muted);
    animation: ask-chat-typing 1.1s ease-in-out infinite;
}

.ask-chat .ask-chat-typing > i:nth-child(2) { animation-delay: 0.15s; }
.ask-chat .ask-chat-typing > i:nth-child(3) { animation-delay: 0.3s; }

@keyframes ask-chat-typing {
    0%, 60%, 100% { opacity: 0.35; transform: none; }
    30% { opacity: 1; transform: translateY(-3px); }
}

@media (prefers-reduced-motion: reduce) {
    .ask-chat .ask-chat-typing > i { animation: none; }
}
</style>
