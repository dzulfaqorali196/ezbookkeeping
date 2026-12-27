import { DateRange } from '@/core/datetime.ts';
import { ChartDataType, ChartDateAggregationType, StatisticsAnalysisType } from '@/core/statistics.ts';
import type { Account } from '@/models/account.ts';
import { isDebtsHidden } from './debt_privacy.ts';

// The menus only offer what is used often, everything else can be reached with the custom choice of the menu

export const TRANSACTION_LIST_DATE_TYPES: number[] = [
    DateRange.All, DateRange.Today, DateRange.LastSevenDays, DateRange.ThisMonth, DateRange.LastMonth, DateRange.Custom
].map(dateRange => dateRange.type);

export const STATISTICS_DATE_TYPES: number[] = [
    DateRange.All, DateRange.LastSevenDays, DateRange.ThisMonth, DateRange.LastMonth, DateRange.ThisYear, DateRange.RecentTwelveMonths, DateRange.Custom
].map(dateRange => dateRange.type);

export const STATISTICS_AGGREGATION_TYPES: number[] = [
    ChartDateAggregationType.Day, ChartDateAggregationType.Month, ChartDateAggregationType.Year
].map(aggregationType => aggregationType.type);

const CHART_DATA_TYPES: Record<number, ChartDataType[]> = {
    [StatisticsAnalysisType.CategoricalAnalysis]: [ChartDataType.ExpenseByPrimaryCategory, ChartDataType.ExpenseBySecondaryCategory, ChartDataType.IncomeBySecondaryCategory],
    [StatisticsAnalysisType.TrendAnalysis]: [ChartDataType.TotalExpense, ChartDataType.NetIncome],
    [StatisticsAnalysisType.AssetTrends]: [ChartDataType.NetWorth, ChartDataType.AccountTotalLiabilities]
};

// The selected item always stays visible, it may have been chosen in the settings or by a link
export function getEssentialItems<T extends { readonly type: number }>(items: T[], essentialTypes: number[], selectedType: number | null | undefined): T[] {
    return items.filter(item => essentialTypes.includes(item.type) || item.type === selectedType);
}

export function getVisibleChartDataTypes(dataTypes: ChartDataType[]): ChartDataType[] {
    return isDebtsHidden() ? dataTypes.filter(dataType => dataType !== ChartDataType.AccountTotalLiabilities && dataType !== ChartDataType.TotalLiabilitiesByCurrency) : dataTypes;
}

export function getEssentialChartDataTypes(analysisType: StatisticsAnalysisType, selectedType: number | null | undefined): ChartDataType[] {
    return getEssentialItems(getVisibleChartDataTypes(ChartDataType.values(analysisType)), (CHART_DATA_TYPES[analysisType] ?? []).map(dataType => dataType.type), selectedType);
}

// Debts have a page of their own, and accounts without money are rarely looked for
export function isEssentialAccount(account: Account, defaultAccountId: string): boolean {
    return account.isAsset && (account.id === defaultAccountId || parseFloat(account.balance) !== 0);
}
