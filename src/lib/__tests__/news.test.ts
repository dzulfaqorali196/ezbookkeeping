import { describe, expect, test } from 'vitest';

import { getNewsAge, parseNews } from '../news.ts';

describe('news', () => {
    test('reads valid items and skips everything else', () => {
        const item = { title: ' Suku bunga turun ', url: 'https://contoh.id/a?b=1', source: 'Contoh', time: 100, why: 'Cicilan bisa turun', paid: true };
        expect(parseNews({ finance: [item, null, 'x', { ...item, url: 'javascript:alert(1)' }, { ...item, url: 'http://contoh.id' }, { ...item, title: '' }, { ...item, title: 5 }], technology: 'x' }))
            .toEqual({ finance: [{ ...item, title: 'Suku bunga turun' }], technology: [] });
        expect(parseNews({ finance: [{ title: 'A', url: 'https://a.id' }] })?.finance).toEqual([{ title: 'A', url: 'https://a.id', source: '', time: 0, why: '', paid: false }]);
        expect(parseNews({ finance: Array.from({ length: 20 }, () => item) })?.finance).toHaveLength(8);
        expect(parseNews(null)).toBeNull();
        expect(parseNews('x')).toBeNull();
    });

    test('shows the age in the largest suitable unit', () => {
        expect(getNewsAge(1000, 1000)).toEqual({ unit: 'minutesAgo', value: 1 });
        expect(getNewsAge(1000, 900)).toEqual({ unit: 'minutesAgo', value: 1 });
        expect(getNewsAge(1000, 1000 + 3599)).toEqual({ unit: 'minutesAgo', value: 59 });
        expect(getNewsAge(1000, 1000 + 3600)).toEqual({ unit: 'hoursAgo', value: 1 });
        expect(getNewsAge(1000, 1000 + 86400 * 2)).toEqual({ unit: 'daysAgo', value: 2 });
        expect(getNewsAge(0, 1000)).toBeNull();
    });
});
