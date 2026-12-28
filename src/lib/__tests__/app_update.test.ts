import { describe, expect, test } from 'vitest';

import { getEntryScript } from '../app_update.ts';

describe('new versions', () => {
    test('are recognized by the script of the page', () => {
        expect(getEntryScript('<head><script src="./server_settings.js"></script><script type="module" crossorigin src="./js/mobile-DajFU8aq.js"></script>')).toBe('js/mobile-DajFU8aq.js');
        expect(getEntryScript('<script type="module" crossorigin="" src="./js/desktop--eEdQz97.js"></script>')).toBe('js/desktop--eEdQz97.js');
        expect(getEntryScript('<html><body>Bad Gateway</body></html>')).toBeNull();
    });
});
