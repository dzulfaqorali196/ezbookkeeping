export enum CodingAssistantType {
    InsightsExplorerCustomChart = 'insights_explorer_custom_chart'
}

export enum BudgetPlanAssistantType {
    // The server only accepts its own types, the prompt template tells budget plans from chart scripts
    BudgetPlan = 'insights_explorer_custom_chart'
}

export interface RecognizedTransactionResponse {
    readonly type: number;
    readonly time?: number;
    readonly categoryId?: string;
    readonly sourceAccountId?: string;
    readonly destinationAccountId?: string;
    readonly sourceAmount?: number;
    readonly destinationAmount?: number;
    readonly tagIds?: string[];
    readonly comment?: string;
}

export interface CodingAssistantRequest {
    readonly type: CodingAssistantType | BudgetPlanAssistantType;
    readonly userPrompt: string;
    readonly code?: string;
}

export interface CodingAssistantResponse {
    readonly code: string;
    readonly failureReason?: string;
}
