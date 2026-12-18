import { describe, expect, it } from 'vitest';
import type { SeasonBadgeRegistry } from '@core/monitoring/models/season-compare.model';
import { createSeasonBadgeRegistry, getSeasonBadge } from './season-badge.util';

describe('season-badge', () => {
  describe('createSeasonBadgeRegistry', () => {
    it('trims leading and trailing whitespace from string and object IDs', () => {
      const registry = createSeasonBadgeRegistry([
        '  season-alpha  ',
        { cropSeasonId: '  season-beta  ' },
        { id: '  season-gamma  ' },
      ]);

      expect(registry.size).toBe(3);
      expect(registry.get('season-alpha')).toBe('S1');
      expect(registry.get('season-beta')).toBe('S2');
      expect(registry.get('season-gamma')).toBe('S3');
    });

    it('ignores empty and whitespace-only IDs', () => {
      const registry = createSeasonBadgeRegistry([
        '',
        '   ',
        { cropSeasonId: '' },
        { id: '   ' },
        'season-valid',
      ]);

      expect(registry.size).toBe(1);
      expect(registry.get('season-valid')).toBe('S1');
    });

    it('deduplicates identical IDs without advancing alias counter', () => {
      const registry = createSeasonBadgeRegistry([
        'season-1',
        'season-1',
        { cropSeasonId: 'season-1' },
        { id: 'season-1' },
        'season-2',
      ]);

      expect(registry.size).toBe(2);
      expect(registry.get('season-1')).toBe('S1');
      expect(registry.get('season-2')).toBe('S2');
    });

    it('handles full long UUID identifiers distinctly', () => {
      const uuid1 = '00000001-0000-4000-8000-000000000001';
      const uuid2 = '00000009-0000-4000-8000-000000000001';
      const registry = createSeasonBadgeRegistry([uuid1, uuid2]);

      expect(registry.size).toBe(2);
      expect(registry.get(uuid1)).toBe('S1');
      expect(registry.get(uuid2)).toBe('S2');
    });

    it('preserves immutable existingRegistry and appends sequential non-recycling S aliases', () => {
      const existing: SeasonBadgeRegistry = new Map([
        ['season-1', 'S1'],
        ['season-2', 'S2'],
      ]);

      const updated = createSeasonBadgeRegistry(['season-3', 'season-4'], existing);

      // Verify existing map was not mutated
      expect(existing.size).toBe(2);
      expect(existing.has('season-3')).toBe(false);

      // Verify updated map has all entries with sequential continuation
      expect(updated.size).toBe(4);
      expect(updated.get('season-1')).toBe('S1');
      expect(updated.get('season-2')).toBe('S2');
      expect(updated.get('season-3')).toBe('S3');
      expect(updated.get('season-4')).toBe('S4');
    });

    it('preserves established badge assignments across reorder and subset filtering', () => {
      const fullRegistry = createSeasonBadgeRegistry(['s-1', 's-2', 's-3']);
      expect(fullRegistry.get('s-1')).toBe('S1');
      expect(fullRegistry.get('s-2')).toBe('S2');
      expect(fullRegistry.get('s-3')).toBe('S3');

      // Reordered input with existing registry preserved
      const reorderedRegistry = createSeasonBadgeRegistry(['s-3', 's-1'], fullRegistry);
      expect(reorderedRegistry.get('s-1')).toBe('S1');
      expect(reorderedRegistry.get('s-2')).toBe('S2');
      expect(reorderedRegistry.get('s-3')).toBe('S3');

      // Subset input with newly added season gets S4
      const subsetWithNew = createSeasonBadgeRegistry(['s-2', 's-new'], fullRegistry);
      expect(subsetWithNew.get('s-2')).toBe('S2');
      expect(subsetWithNew.get('s-new')).toBe('S4');
    });
  });

  describe('getSeasonBadge', () => {
    it('prioritizes lookup in registry when entity ID exists', () => {
      const registry = createSeasonBadgeRegistry(['season-alpha', 'season-beta']);
      expect(getSeasonBadge('season-alpha', registry)).toBe('S1');
      expect(getSeasonBadge('season-beta', registry)).toBe('S2');
    });

    it('falls back to S + (index + 1) for numeric indices', () => {
      expect(getSeasonBadge(0)).toBe('S1');
      expect(getSeasonBadge(1)).toBe('S2');
      expect(getSeasonBadge(7)).toBe('S8');
    });

    it('falls back to S for empty or whitespace-only string identifiers', () => {
      expect(getSeasonBadge('')).toBe('S');
      expect(getSeasonBadge('   ')).toBe('S');
    });

    it('falls back to S + 6 uppercase characters when ID is not in registry or registry is absent', () => {
      expect(getSeasonBadge('abcdefgh')).toBe('SABCDEF');
      expect(getSeasonBadge('uuid-1234-5678')).toBe('SUUID-1');
      expect(getSeasonBadge('short')).toBe('SSHORT');

      const registry = createSeasonBadgeRegistry(['season-registered']);
      expect(getSeasonBadge('season-unregistered', registry)).toBe('SSEASON');
    });
  });
});
