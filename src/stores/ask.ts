import { ref } from 'vue';
import { defineStore } from 'pinia';

export interface AskAnswer {
    readonly title: string;
    readonly value: string;
    // How the value is written within a sentence, when that is different
    readonly sentenceValue?: string;
    readonly tone?: 'good' | 'bad';
    readonly details: { readonly name: string, readonly value: string }[];
    readonly link?: string;
}

export interface AskMessage {
    readonly id: number;
    readonly fromUser: boolean;
    readonly text: string;
    readonly answers: AskAnswer[];
    // What AI wrote before the amounts were filled in, so amounts are never sent back to it
    readonly template?: string;
    readonly failed?: boolean;
}

// The conversation is shared by the home page and the page for questions, and it is forgotten when the app is closed
export const useAskStore = defineStore('ask', () => {
    const messages = ref<AskMessage[]>([]);
    const asking = ref<boolean>(false);
    let lastId: number = 0;

    function addMessage(message: Omit<AskMessage, 'id'>): void {
        messages.value = [...messages.value, { ...message, id: ++lastId }];
    }

    function resetMessages(): void {
        messages.value = [];
        asking.value = false;
    }

    return {
        // states
        messages,
        asking,
        // functions
        addMessage,
        resetMessages
    };
});
