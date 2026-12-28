import { isDebtsHidden } from './debt_privacy.ts';

const EXAMPLES: string[] = [
    'Can I spend 50,000 on snacks today?',
    'What do I spend the most on?',
    'How much of the food budget is left?',
    'When will I be debt-free?',
    'How much did I spend this week?',
    'When is my next installment?'
];
const DEBT_EXAMPLES: string[] = ['When is my next installment?', 'When will I be debt-free?'];

export function getAskExamples(count: number): string[] {
    return EXAMPLES.filter(example => !isDebtsHidden() || !DEBT_EXAMPLES.includes(example)).slice(0, count);
}
