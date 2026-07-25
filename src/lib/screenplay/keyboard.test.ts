import { describe, expect, it } from 'vitest';
import {
	cycleElementType,
	emptyBlockFallbackType,
	nextElementTypeOnEnter,
	TAB_CYCLE
} from './keyboard';
import type { ElementType } from './constants';

describe('Smart Enter', () => {
	const cases: Array<[ElementType, ElementType]> = [
		['scene_heading', 'action'],
		['action', 'action'],
		['character', 'dialogue'],
		['parenthetical', 'dialogue'],
		['dialogue', 'dialogue'],
		['transition', 'scene_heading'],
		['shot', 'action'],
		['act_break', 'scene_heading']
	];

	it.each(cases)('%s -> %s on Enter', (from, expected) => {
		expect(nextElementTypeOnEnter(from)).toBe(expected);
	});

	it('leaves empty blocks for the contextual element menu', () => {
		expect(emptyBlockFallbackType('dialogue')).toBeNull();
		expect(emptyBlockFallbackType('character')).toBeNull();
	});

	it('does not fall back from action or scene heading', () => {
		expect(emptyBlockFallbackType('action')).toBeNull();
		expect(emptyBlockFallbackType('scene_heading')).toBeNull();
	});
});

describe('Smart Tab', () => {
	it('cycles forward through the logical ring', () => {
		expect(cycleElementType('scene_heading', 'forward')).toBe('action');
		expect(cycleElementType('action', 'forward')).toBe('character');
		expect(cycleElementType('character', 'forward')).toBe('dialogue');
	});

	it('cycles backward and wraps around', () => {
		expect(cycleElementType('scene_heading', 'backward')).toBe(TAB_CYCLE[TAB_CYCLE.length - 1]);
		expect(cycleElementType('action', 'backward')).toBe('scene_heading');
	});

	it('returns into the ring from a type outside it', () => {
		expect(cycleElementType('note', 'forward')).toBe(TAB_CYCLE[0]);
		expect(cycleElementType('note', 'backward')).toBe(TAB_CYCLE[TAB_CYCLE.length - 1]);
	});

	it('never inserts a literal tab; every result is a known element type', () => {
		for (const type of TAB_CYCLE) {
			expect(TAB_CYCLE).toContain(cycleElementType(type, 'forward'));
		}
	});
});
