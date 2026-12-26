const PAYOFF_MONTHLY_AMOUNT_STORAGE_KEY: string = 'ebk_payoff_monthly_amount';

// Kept on the device, it is only used to calculate the plan
export function getPayoffMonthlyAmount(): number {
    const amount = parseInt(localStorage.getItem(PAYOFF_MONTHLY_AMOUNT_STORAGE_KEY) || '', 10);
    return Number.isSafeInteger(amount) && amount > 0 ? amount : 0;
}

export function setPayoffMonthlyAmount(amount: number): void {
    localStorage.setItem(PAYOFF_MONTHLY_AMOUNT_STORAGE_KEY, amount.toString());
}
