export type QuickAction = 'text' | 'receipt' | 'pay';

const QUICK_ACTIONS: QuickAction[] = ['text', 'receipt', 'pay'];
const QUICK_ACTION_STORAGE_KEY: string = 'ebk_quick_action';

export function parseQuickAction(url: string): QuickAction | null {
    const action = /[?&]quick=([a-z]+)/.exec(url)?.[1];
    return QUICK_ACTIONS.find(item => item === action) ?? null;
}

// The app may have to be unlocked first, which would lose the address of the shortcut
export function saveQuickActionFromUrl(): void {
    const action = parseQuickAction(window.location.href);

    if (action) {
        sessionStorage.setItem(QUICK_ACTION_STORAGE_KEY, action);
        window.history.replaceState(null, '', window.location.pathname + window.location.hash);
    }
}

export function takeQuickAction(): QuickAction | null {
    const action = parseQuickAction(`?quick=${sessionStorage.getItem(QUICK_ACTION_STORAGE_KEY) ?? ''}`);
    sessionStorage.removeItem(QUICK_ACTION_STORAGE_KEY);
    return action;
}
