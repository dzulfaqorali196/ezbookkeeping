import { isDebtsHidden } from './debt_privacy.ts';

interface AskExample {
    readonly text: string;
    readonly aboutDebts?: boolean;
}

// The first ones are shown first, so they are about different things
const EXAMPLES: AskExample[] = [
    { text: 'Can I spend 50,000 on snacks today?' },
    { text: 'What do I spend the most on?' },
    { text: 'How much of the food budget is left?' },
    { text: 'When is my next installment?', aboutDebts: true },
    { text: 'Compare my expenses of this month with last month' },
    { text: 'How much money do I have?' },
    { text: 'How much did I spend this week?' },
    { text: 'How can I save money this month?' },
    { text: 'When will I be debt-free?', aboutDebts: true },
    { text: 'How much of my budget is left in total?' },
    { text: 'How much did I spend yesterday?' },
    { text: 'How much do I owe in total?', aboutDebts: true },
    { text: 'If I pay 1 million a month, when will I be debt-free?', aboutDebts: true },
    { text: 'How much money came in this month?' }
];

export function getAskExamples(): string[] {
    return EXAMPLES.filter(example => !example.aboutDebts || !isDebtsHidden()).map(example => example.text);
}

// What has been asked already is not suggested again, and after the last ones the first ones come back
export function getSuggestions(examples: string[], asked: string[], count: number, page: number): string[] {
    const askedTexts = new Set(asked.map(text => text.trim().toLowerCase()));
    const left = examples.filter(example => !askedTexts.has(example.trim().toLowerCase()));

    if (left.length <= count) {
        return left;
    }

    return Array.from({ length: count }, (_, index) => left[(page * count + index) % left.length] as string);
}
