export enum DebtAction {
    Add = 'add',
    Pay = 'pay'
}

export enum DebtSource {
    // Only the debt grows, for example something was promised or already used
    DebtOnly = 'debt',
    // The borrowed money came into one of the accounts of the user
    Money = 'money',
    // The other person paid for something, so it is also an expense of the user
    Purchase = 'purchase'
}
