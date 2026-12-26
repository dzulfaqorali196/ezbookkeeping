import { describe, expect, test } from 'vitest';

import { parseQuickAction } from '@/lib/quick_action.ts';

describe('parseQuickAction', () => {
    test('reads the action of a shortcut of the app icon', () => {
        expect(parseQuickAction('https://example.com/mobile?quick=text#/')).toBe('text');
        expect(parseQuickAction('https://example.com/mobile?a=1&quick=pay#/')).toBe('pay');
    });

    test('ignores everything else', () => {
        for (const url of ['https://example.com/mobile#/', 'https://example.com/mobile?quick=#/', 'https://example.com/mobile?quick=delete#/', 'https://example.com/mobile?quick=constructor']) {
            expect(parseQuickAction(url)).toBeNull();
        }
    });
});
