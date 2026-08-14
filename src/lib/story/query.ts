import { sortElementsByPosition, type DerivedScene } from '$lib/screenplay';
import type { Beat } from '$lib/beats/types';
import type { StoryGraph } from './graph';

/**
 * Structured story queries.
 *
 * "Show every scene where John and Sarah are together but Kate is not" is a
 * filter, not a sentence to be parsed. Building a natural-language engine to
 * answer it would add a layer of guessing between the writer and an answer
 * that structured filtering gives exactly, so the query builder composes
 * clauses and the result is always literally correct.
 *
 * Every clause reads against canonical derived data. There is no separate
 * index that could fall out of step with the screenplay.
 */

export type QuerySubject = 'scene' | 'beat';

export type SceneClause =
	| { type: 'character_present'; value: string }
	| { type: 'character_absent'; value: string }
	| { type: 'character_alone'; value: string }
	| { type: 'location_is'; value: string }
	| { type: 'time_is'; value: string }
	| { type: 'prop_present'; value: string }
	| { type: 'thread_is'; value: string }
	| { type: 'act_is'; value: string }
	| { type: 'has_beats'; value: 'yes' | 'no' }
	| { type: 'has_synopsis'; value: 'yes' | 'no' }
	| { type: 'unresolved_notes'; value: 'yes' | 'no' }
	| { type: 'after_scene'; value: string }
	| { type: 'before_scene'; value: string }
	| { type: 'runtime_over'; value: string }
	| { type: 'runtime_under'; value: string };

export type BeatClause =
	| { type: 'beat_status'; value: string }
	| { type: 'beat_character'; value: string }
	| { type: 'beat_thread'; value: string }
	| { type: 'beat_link'; value: 'linked' | 'unlinked' | 'orphaned' };

export type QueryClause = SceneClause | BeatClause;

export interface StoryQuery {
	subject: QuerySubject;
	clauses: QueryClause[];
}

export const CLAUSE_LABELS: Record<QueryClause['type'], string> = {
	character_present: 'Character present',
	character_absent: 'Character absent',
	character_alone: 'Character alone',
	location_is: 'Location is',
	time_is: 'Time of day is',
	prop_present: 'Prop appears',
	thread_is: 'Story thread is',
	act_is: 'Act is',
	has_beats: 'Has beats',
	has_synopsis: 'Has a synopsis',
	unresolved_notes: 'Has unresolved notes',
	after_scene: 'Comes after',
	before_scene: 'Comes before',
	runtime_over: 'Runs longer than',
	runtime_under: 'Runs shorter than',
	beat_status: 'Beat status is',
	beat_character: 'Beat names character',
	beat_thread: 'Beat is on thread',
	beat_link: 'Beat scene link is'
};

/**
 * Which act a scene sits in.
 *
 * Derived from act-break elements in document order. A screenplay with no act
 * breaks has one unnamed act, which is the truthful answer rather than an
 * invented three-act division.
 */
export function deriveActs(graph: StoryGraph): Array<{ label: string; sceneIds: string[] }> {
	const ordered = sortElementsByPosition(graph.document.elements);
	const acts: Array<{ label: string; sceneIds: string[] }> = [];
	let current: { label: string; sceneIds: string[] } | null = null;

	for (const element of ordered) {
		if (element.type === 'act_break') {
			const label =
				element.metadata.label?.trim() ||
				(element.metadata.actNumber !== null ? `Act ${element.metadata.actNumber}` : null) ||
				element.text.trim() ||
				`Act ${acts.length + 1}`;
			current = { label, sceneIds: [] };
			acts.push(current);
			continue;
		}
		if (element.type !== 'scene_heading') continue;
		if (!current) {
			current = {
				label: acts.length === 0 ? 'Whole script' : `Act ${acts.length + 1}`,
				sceneIds: []
			};
			acts.push(current);
		}
		current.sceneIds.push(element.sceneId ?? element.id);
	}

	return acts;
}

function actOf(graph: StoryGraph, sceneId: string): string | null {
	for (const act of deriveActs(graph)) {
		if (act.sceneIds.includes(sceneId)) return act.label;
	}
	return null;
}

function sceneMatches(graph: StoryGraph, scene: DerivedScene, clause: SceneClause): boolean {
	const facts = graph.sceneFacts(scene.id);
	const value = clause.value.trim().toUpperCase();

	switch (clause.type) {
		case 'character_present':
			return scene.characters.includes(value);
		case 'character_absent':
			return !scene.characters.includes(value);
		case 'character_alone':
			return scene.characters.length === 1 && scene.characters[0] === value;
		case 'location_is':
			return (scene.location ?? '').toUpperCase() === value;
		case 'time_is':
			return (scene.timeOfDay ?? '').toUpperCase() === value;
		case 'prop_present':
			return (facts?.props ?? []).some((prop) => prop.id === clause.value);
		case 'thread_is':
			return (facts?.threads ?? []).some((thread) => thread.id === clause.value);
		case 'act_is':
			return actOf(graph, scene.id) === clause.value;
		case 'has_beats':
			return (facts?.beats.length ?? 0) > 0 === (clause.value === 'yes');
		case 'has_synopsis':
			return (scene.summary ?? '').trim().length > 0 === (clause.value === 'yes');
		case 'unresolved_notes':
			return (facts?.unresolvedNotes ?? 0) > 0 === (clause.value === 'yes');
		case 'after_scene': {
			const anchor = graph.scene(clause.value);
			return anchor ? scene.number > anchor.number : true;
		}
		case 'before_scene': {
			const anchor = graph.scene(clause.value);
			return anchor ? scene.number < anchor.number : true;
		}
		case 'runtime_over': {
			const threshold = Number.parseFloat(clause.value);
			if (!Number.isFinite(threshold)) return true;
			return (facts?.pacing?.seconds ?? 0) > threshold;
		}
		case 'runtime_under': {
			const threshold = Number.parseFloat(clause.value);
			if (!Number.isFinite(threshold)) return true;
			return (facts?.pacing?.seconds ?? 0) < threshold;
		}
		default:
			return true;
	}
}

function beatMatches(graph: StoryGraph, beat: Beat, clause: BeatClause): boolean {
	switch (clause.type) {
		case 'beat_status':
			return beat.status === clause.value;
		case 'beat_character':
			return beat.characterIds.includes(clause.value.trim().toUpperCase());
		case 'beat_thread':
			return beat.threadIds.includes(clause.value);
		case 'beat_link': {
			if (beat.sceneId === null) return clause.value === 'unlinked';
			const exists = graph.scene(beat.sceneId) !== null;
			return clause.value === (exists ? 'linked' : 'orphaned');
		}
		default:
			return true;
	}
}

export interface QueryResult {
	subject: QuerySubject;
	scenes: DerivedScene[];
	beats: Beat[];
	/** A plain-language reading of the query, shown above the results. */
	description: string;
	count: number;
}

function describe(graph: StoryGraph, query: StoryQuery): string {
	if (query.clauses.length === 0) {
		return query.subject === 'scene' ? 'Every scene' : 'Every beat';
	}
	const parts = query.clauses.map((clause) => {
		const label = CLAUSE_LABELS[clause.type];
		if (clause.type === 'prop_present') return `${label} ${graph.prop(clause.value)?.name ?? '-'}`;
		if (clause.type === 'thread_is' || clause.type === 'beat_thread') {
			return `${label} ${graph.thread(clause.value)?.title ?? '-'}`;
		}
		if (clause.type === 'after_scene' || clause.type === 'before_scene') {
			const anchor = graph.scene(clause.value);
			return `${label} ${anchor ? `Scene ${anchor.number}` : '-'}`;
		}
		if (clause.type === 'runtime_over' || clause.type === 'runtime_under') {
			return `${label} ${clause.value}s`;
		}
		return `${label} ${clause.value}`;
	});
	return parts.join(' · ');
}

/** Run a query against the graph. Every clause must hold: clauses are ANDed. */
export function runQuery(graph: StoryGraph, query: StoryQuery): QueryResult {
	if (query.subject === 'beat') {
		const clauses = query.clauses.filter((clause): clause is BeatClause =>
			clause.type.startsWith('beat_')
		);
		const beats = graph.beats.filter((beat) =>
			clauses.every((clause) => beatMatches(graph, beat, clause))
		);
		return {
			subject: 'beat',
			scenes: [],
			beats: [...beats],
			description: describe(graph, query),
			count: beats.length
		};
	}

	const clauses = query.clauses.filter(
		(clause): clause is SceneClause => !clause.type.startsWith('beat_')
	);
	const scenes = graph.scenes.filter((scene) =>
		clauses.every((clause) => sceneMatches(graph, scene, clause))
	);
	return {
		subject: 'scene',
		scenes,
		beats: [],
		description: describe(graph, query),
		count: scenes.length
	};
}

export interface QueryPreset {
	id: string;
	title: string;
	query: StoryQuery;
}

/**
 * Questions worth one click.
 *
 * These are the ones a writer asks often enough that composing the clauses each
 * time is friction. Everything else is built in the query builder.
 */
export function queryPresets(graph: StoryGraph): QueryPreset[] {
	const lead = graph.characters.slice().sort((a, b) => b.dialogueCount - a.dialogueCount)[0]?.name;

	const presets: QueryPreset[] = [
		{
			id: 'no-synopsis',
			title: 'Scenes with no synopsis',
			query: { subject: 'scene', clauses: [{ type: 'has_synopsis', value: 'no' }] }
		},
		{
			id: 'no-beats',
			title: 'Scenes with no beats',
			query: { subject: 'scene', clauses: [{ type: 'has_beats', value: 'no' }] }
		},
		{
			id: 'unresolved',
			title: 'Scenes with unresolved notes',
			query: { subject: 'scene', clauses: [{ type: 'unresolved_notes', value: 'yes' }] }
		},
		{
			id: 'orphaned-beats',
			title: 'Orphaned beats',
			query: { subject: 'beat', clauses: [{ type: 'beat_link', value: 'orphaned' }] }
		},
		{
			id: 'unwritten-beats',
			title: 'Beats not yet written',
			query: { subject: 'beat', clauses: [{ type: 'beat_link', value: 'unlinked' }] }
		}
	];

	if (lead) {
		presets.unshift(
			{
				id: 'lead-scenes',
				title: `Scenes with ${lead}`,
				query: { subject: 'scene', clauses: [{ type: 'character_present', value: lead }] }
			},
			{
				id: 'lead-alone',
				title: `Scenes where ${lead} is alone`,
				query: { subject: 'scene', clauses: [{ type: 'character_alone', value: lead }] }
			}
		);
	}

	return presets;
}
