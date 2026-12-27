import type { TransactionCategory } from '@/models/transaction_category.ts';

import { AMOUNT_FACTOR } from '@/consts/numeral.ts';

import { isNewDebtCategory } from './debt.ts';

const CATEGORY_USAGE_STORAGE_KEY: string = 'ebk_category_usage';
const CATEGORY_USAGE_MAX_COUNT: number = 50;

// Only whole units are typed, the calculator is used for anything else
export function appendAmountDigits(amount: number, digits: string, maxAmount: number): number {
    const units = Math.trunc(Math.abs(amount) / AMOUNT_FACTOR);
    const newAmount = parseInt(`${units}${digits}`, 10) * AMOUNT_FACTOR;

    return newAmount <= maxAmount ? newAmount : amount;
}

export function removeLastAmountDigit(amount: number): number {
    const units = Math.abs(amount) / AMOUNT_FACTOR;

    // The decimals which came from somewhere else are removed first
    return (Number.isInteger(units) ? Math.trunc(units / 10) : Math.trunc(units)) * AMOUNT_FACTOR;
}

/**
 * The categories which are used most are chosen, but they are shown in the order of the user, so a category does not move
 * to another place every time it is used.
 */
export function getQuickCategories(primaryCategories: TransactionCategory[] | undefined, usage: Record<string, number>, maxCount: number): { categories: TransactionCategory[], hasMore: boolean } {
    const available = (primaryCategories ?? []).filter(category => !category.hidden)
        .flatMap(category => category.subCategories ?? []).filter(category => !category.hidden && !isNewDebtCategory(category));

    if (available.length <= maxCount) {
        return { categories: available, hasMore: false };
    }

    const chosen = available.map((category, index) => ({ id: category.id, index, count: usage[category.id] ?? 0 }))
        .sort((a, b) => b.count - a.count || a.index - b.index).slice(0, maxCount - 1).map(item => item.id);

    return { categories: available.filter(category => chosen.includes(category.id)), hasMore: true };
}

// Everything is halved now and then, so a category which is no longer used makes room for another one
export function addCategoryUsage(usage: Record<string, number>, categoryId: string): Record<string, number> {
    const newUsage = { ...usage, [categoryId]: (usage[categoryId] ?? 0) + 1 };

    if (newUsage[categoryId]! <= CATEGORY_USAGE_MAX_COUNT) {
        return newUsage;
    }

    return Object.fromEntries(Object.entries(newUsage).map(([id, count]) => [id, Math.floor(count / 2)]).filter(([, count]) => count));
}

export function parseCategoryUsage(value: string | null): Record<string, number> {
    try {
        const data: unknown = JSON.parse(value || '{}');

        if (!data || typeof data !== 'object' || Array.isArray(data)) {
            return {};
        }

        return Object.fromEntries(Object.entries(data).filter(([, count]) => Number.isSafeInteger(count) && count > 0));
    } catch {
        return {};
    }
}

// Kept on the device, it only decides which categories are shown first
export function getCategoryUsage(): Record<string, number> {
    return parseCategoryUsage(localStorage.getItem(CATEGORY_USAGE_STORAGE_KEY));
}

export function saveCategoryUsage(categoryId: string): void {
    if (categoryId) {
        localStorage.setItem(CATEGORY_USAGE_STORAGE_KEY, JSON.stringify(addCategoryUsage(getCategoryUsage(), categoryId)));
    }
}
