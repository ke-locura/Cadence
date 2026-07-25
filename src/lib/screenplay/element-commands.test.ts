import { describe, expect, it } from 'vitest';
import { filterElementCommands, resolveEnterAction } from './element-commands';

describe('resolveEnterAction', () => {
	it('flows from obvious non-empty screenplay elements', () => {
		expect(resolveEnterAction('scene_heading', false)).toEqual({
			kind: 'insert',
			type: 'action',
			openElements: false
		});
		expect(resolveEnterAction('character', false)).toEqual({
			kind: 'insert',
			type: 'dialogue',
			openElements: false
		});
		expect(resolveEnterAction('parenthetical', false)).toEqual({
			kind: 'insert',
			type: 'dialogue',
			openElements: false
		});
		expect(resolveEnterAction('transition', false)).toEqual({
			kind: 'insert',
			type: 'scene_heading',
			openElements: false
		});
	});

	it('keeps dialogue in dialogue and offers choices after action', () => {
		expect(resolveEnterAction('dialogue', false)).toEqual({
			kind: 'insert',
			type: 'dialogue',
			openElements: false
		});
		expect(resolveEnterAction('action', false)).toEqual({
			kind: 'insert',
			type: 'action',
			openElements: true
		});
	});

	it('does not create another node for ambiguous empty blocks', () => {
		expect(resolveEnterAction('action', true)).toEqual({
			kind: 'open-elements',
			initialType: 'action'
		});
		expect(resolveEnterAction('dialogue', true)).toEqual({
			kind: 'open-elements',
			initialType: 'character'
		});
		expect(resolveEnterAction('character', true)).toEqual({ kind: 'open-characters' });
	});
});

describe('filterElementCommands', () => {
	it('filters user-facing labels without losing semantic types', () => {
		expect(filterElementCommands('loc').map((item) => item.type)).toEqual(['scene_heading']);
		expect(filterElementCommands('continue').map((item) => item.type)).toEqual(['action']);
	});
});
