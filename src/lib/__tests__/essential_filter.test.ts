import { describe, expect, test } from 'vitest';

import { DateRange, DateRangeScene } from '@/core/datetime.ts';
import { ChartDataType, StatisticsAnalysisType } from '@/core/statistics.ts';

import {
    STATISTICS_DATE_TYPES,
    TRANSACTION_LIST_DATE_TYPES,
    getEssentialChartDataTypes,
    getEssentialItems,
    isEssentialAccount
} from '../essential_filter.ts';

const names = (scene: DateRangeScene, types: number[], selected?: number) => getEssentialItems(DateRange.values().filter(item => item.isAvailableForScene(scene)), types, selected).map(item => item.name);

describe('essential choices of the filter menus', () => {
    test('every menu is short and ends with a custom date', () => {
        expect(names(DateRangeScene.Normal, TRANSACTION_LIST_DATE_TYPES)).toEqual(['All', 'Today', 'Recent 7 days', 'This month', 'Last month', 'Custom Date']);

        for (const scene of [DateRangeScene.Normal, DateRangeScene.TrendAnalysis, DateRangeScene.AssetTrends]) {
            const items = names(scene, STATISTICS_DATE_TYPES);
            expect(items.length).toBeLessThanOrEqual(7);
            expect(items[items.length - 1]).toBe('Custom Date');
        }
    });

    test('the selected item is never hidden', () => {
        expect(names(DateRangeScene.Normal, TRANSACTION_LIST_DATE_TYPES, DateRange.LastYear.type)).toContain('Last year');
        expect(getEssentialChartDataTypes(StatisticsAnalysisType.TrendAnalysis, ChartDataType.NetCashFlow.type)).toEqual([ChartDataType.TotalExpense, ChartDataType.NetCashFlow, ChartDataType.NetIncome]);
        expect(getEssentialChartDataTypes(StatisticsAnalysisType.CategoricalAnalysis, undefined)).toHaveLength(3);
    });

    test('accounts without money and debts are left out, except the default account', () => {
        const account = (id: string, balance: string, isAsset: boolean = true) => ({ id, balance, isAsset }) as never;
        expect([account('a', '500'), account('b', '0'), account('c', '0'), account('d', '-900', false)].map(item => isEssentialAccount(item, 'c'))).toEqual([true, false, true, false]);
    });
});
