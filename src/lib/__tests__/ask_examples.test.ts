import { expect, test } from 'vitest';

import { getSuggestions } from '../ask_examples.ts';

test('getSuggestions goes through all examples without what has been asked', () => {
    const examples = ['a', 'b', 'c', 'd', 'e'];
    expect(getSuggestions(examples, [], 2, 0)).toStrictEqual(['a', 'b']);
    expect(getSuggestions(examples, [], 2, 1)).toStrictEqual(['c', 'd']);
    expect(getSuggestions(examples, [], 2, 2)).toStrictEqual(['e', 'a']);
    expect(getSuggestions(examples, [' A ', 'c'], 2, 0)).toStrictEqual(['b', 'd']);
    expect(getSuggestions(examples, ['a', 'b', 'c', 'd'], 3, 4)).toStrictEqual(['e']);
    expect(getSuggestions(examples, examples, 3, 0)).toStrictEqual([]);
});
