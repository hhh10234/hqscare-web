import { describe, expect, it, vi } from 'vitest';
import { gradeSuggestions } from './grade-suggestions.util';

describe('gradeSuggestions', () => {
  it('loads the names of a variety once and keeps the list empty on failure', async () => {
    const fetch = vi
      .fn<(varietyId: string) => Promise<string[]>>()
      .mockResolvedValueOnce(['Loại 1', 'Loại 2'])
      .mockRejectedValueOnce(new Error('offline'));
    const grades = gradeSuggestions(fetch);
    await grades.load(null);
    expect(fetch).not.toHaveBeenCalled();
    await grades.load('v1');
    await grades.load('v1');
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(grades.namesFor('v1')).toEqual(['Loại 1', 'Loại 2']);
    await grades.load('v2');
    expect(grades.namesFor('v2')).toEqual([]);
    expect(grades.namesFor(null)).toEqual([]);
  });
});
