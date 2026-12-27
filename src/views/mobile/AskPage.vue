<template>
    <f7-page>
        <f7-navbar>
            <f7-nav-left :back-link="tt('Back')"></f7-nav-left>
            <f7-nav-title :title="tt('Ask')"></f7-nav-title>
        </f7-navbar>

        <f7-list strong inset dividers class="ask-input">
            <f7-list-input type="textarea" resizable autocomplete="off" :disabled="asking"
                           :placeholder="tt('For example: how much did I spend on food this month?')"
                           v-model:value="question"></f7-list-input>
            <f7-list-item>
                <template #title><small class="ask-notice">{{ tt('Only the question and the names of categories and accounts are sent to AI. The numbers are calculated by the app.') }}</small></template>
                <template #after><f7-button round fill :class="{ 'disabled': !question.trim() || asking }" :text="tt('Ask')" @click="submit"></f7-button></template>
            </f7-list-item>
        </f7-list>

        <f7-list strong inset dividers class="ask-answer" v-if="answer">
            <f7-list-item>
                <template #title>
                    <div class="ask-answer-title">{{ answer.title }}</div>
                    <div class="ask-answer-value" :class="{ 'text-color-red': answer.tone === 'bad', 'text-color-teal': answer.tone === 'good' }">{{ answer.value }}</div>
                </template>
            </f7-list-item>
            <f7-list-item :title="item.name" :after="item.value" :key="item.name" v-for="item in answer.details"></f7-list-item>
            <f7-list-item :title="tt('See the details')" :link="answer.link" v-if="answer.link"></f7-list-item>
        </f7-list>

        <f7-block-title>{{ tt('You can ask') }}</f7-block-title>
        <div class="ask-examples padding-horizontal">
            <f7-button small tonal round :class="{ 'disabled': asking }" :key="example" :text="tt(example)" v-for="example in examples" @click="askExample(example)"></f7-button>
        </div>
    </f7-page>
</template>

<script setup lang="ts">
import { ref, computed } from 'vue';
import type { Router } from 'framework7/types';

import { useI18n } from '@/locales/helpers.ts';
import { useI18nUIComponents, showLoading, hideLoading } from '@/lib/ui/mobile.ts';
import { useAskPageBase } from '@/views/base/AskPageBase.ts';

import { isDebtsHidden } from '@/lib/debt_privacy.ts';

const EXAMPLES: string[] = [
    'How much did I spend this week?',
    'Can I spend 50,000 on snacks today?',
    'How much of the food budget is left?',
    'When is my next installment?',
    'When will I be debt-free?',
    'What do I spend the most on?'
];
const DEBT_EXAMPLES: string[] = ['When is my next installment?', 'When will I be debt-free?'];

const props = defineProps<{
    f7route: Router.Route;
}>();

const { tt } = useI18n();
const { showToast } = useI18nUIComponents();
const { answer, ask } = useAskPageBase();

const question = ref<string>(props.f7route.query['text'] || '');
const asking = ref<boolean>(false);

const examples = computed<string[]>(() => isDebtsHidden() ? EXAMPLES.filter(example => !DEBT_EXAMPLES.includes(example)) : EXAMPLES);

function submit(): void {
    const text = question.value.trim();

    if (!text || asking.value) {
        return;
    }

    asking.value = true;
    showLoading();

    ask(text).catch(error => {
        if (!error.processed) {
            showToast(error.message || error, 4000);
        }
    }).finally(() => {
        asking.value = false;
        hideLoading();
    });
}

function askExample(example: string): void {
    question.value = tt(example);
    submit();
}

submit();
</script>

<style>
.ask-input textarea {
    min-height: 56px;
}

.ask-input .item-title,
.ask-answer .item-title {
    white-space: normal;
}

.ask-notice {
    display: block;
    line-height: 1.4;
    opacity: 0.6;
}

.ask-answer .ask-answer-title {
    font-size: 14px;
    opacity: 0.7;
}

.ask-answer .ask-answer-value {
    font-size: 24px;
    font-weight: 600;
    line-height: 1.35;
}

.ask-examples {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
}

.ask-examples > .button {
    width: auto;
    max-width: 100%;
    height: auto;
    min-height: 38px;
    padding: 8px 14px;
    line-height: 1.3;
    white-space: normal;
}
</style>
