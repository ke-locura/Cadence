import type { StoryGraph } from './graph';
import type { StoryDependency, StoryRef } from './types';
import { storyRefKey } from './types';

/**
 * Story health.
 *
 * Deliberately not a score. A number between 0 and 100 attached to somebody's
 * screenplay would be a judgement dressed up as a measurement, and it would be
 * wrong in a way that is impossible to argue with. What this produces instead
 * is a list of specific, explainable observations, each of which names the
 * thing it is about and can be acted on or ignored.
 *
 * Every finding is derived from a fact: a dependency whose other end is gone, a
 * beat whose scene was cut, a note left open. None of them are opinions about
 * the writing.
 */

export type HealthSeverity = 'attention' | 'notice' | 'info';

export const HEALTH_CATEGORIES = [
	'dependencies',
	'continuity',
	'notes',
	'beats',
	'structure',
	'pacing'
] as const;

export type HealthCategory = (typeof HEALTH_CATEGORIES)[number];

export const HEALTH_CATEGORY_LABELS: Record<HealthCategory, string> = {
	dependencies: 'Dependencies',
	continuity: 'Continuity',
	notes: 'Notes',
	beats: 'Beats',
	structure: 'Structure',
	pacing: 'Pacing'
};

export interface HealthFinding {
	id: string;
	category: HealthCategory;
	severity: HealthSeverity;
	title: string;
	detail: string;
	/** What the finding is about, so the panel can open it. */
	subject: StoryRef | null;
	/** The dependency behind the finding, when there is one. */
	dependencyId?: string;
}

export interface HealthReport {
	findings: HealthFinding[];
	byCategory: Record<HealthCategory, HealthFinding[]>;
	counts: Record<HealthCategory, number>;
	total: number;
}

/**
 * Dependencies whose other end no longer exists.
 *
 * This is the butterfly-effect check: the writer cut Scene 15, and Scene 72
 * still needs the key that Scene 15 established. Cadence does not repair
 * anything - it says which scene is now unsupported and lets the writer decide.
 */
export function brokenDependencies(graph: StoryGraph): StoryDependency[] {
	return graph.dependencies.filter((dependency) => {
		if (dependency.status !== 'active') return false;
		return graph.resolve(dependency.source) === null || graph.resolve(dependency.target) === null;
	});
}

/**
 * Declared state that contradicts itself in document order.
 *
 * Only fires on explicit, writer-authored declarations: a subject marked `gone`
 * in an earlier scene and then declared present or used later. Without those
 * declarations Cadence says nothing, because inferring that a character is
 * still carrying something twenty pages on is exactly the kind of confident
 * guess that makes a continuity checker untrustworthy.
 */
export function continuityConflicts(graph: StoryGraph): HealthFinding[] {
	const numberOf = new Map(graph.scenes.map((scene) => [scene.id, scene.number]));
	const bySubject = new Map<
		string,
		Array<{ number: number; sceneId: string; state: string; availability: string }>
	>();

	for (const fact of graph.sceneStates) {
		const number = numberOf.get(fact.sceneId);
		if (number === undefined) continue;
		const key = storyRefKey(fact.subject);
		const list = bySubject.get(key) ?? [];
		list.push({
			number,
			sceneId: fact.sceneId,
			state: fact.state,
			availability: fact.availability
		});
		bySubject.set(key, list);
	}

	const findings: HealthFinding[] = [];
	for (const [key, entries] of bySubject) {
		entries.sort((a, b) => a.number - b.number);
		const goneAt = entries.find((entry) => entry.availability === 'gone');
		if (!goneAt) continue;
		const later = entries.find(
			(entry) => entry.number > goneAt.number && entry.availability === 'available'
		);
		if (!later) continue;
		const [kind, ...rest] = key.split(':');
		const subject: StoryRef = { kind: kind as StoryRef['kind'], id: rest.join(':') };
		const node = graph.resolve(subject);
		findings.push({
			id: `continuity:${key}:${later.sceneId}`,
			category: 'continuity',
			severity: 'attention',
			title: `${node?.title ?? subject.id} is marked gone, then present again`,
			detail: `Declared "${goneAt.state}" in Scene ${goneAt.number}, then "${later.state}" in Scene ${later.number}. If that is intentional, the declarations can say so.`,
			subject
		});
	}

	// Props tell the same story through their appearances, which are also
	// writer-authored, so the same check applies without inferring anything.
	for (const prop of graph.props) {
		const appearances = prop.appearances
			.map((appearance) => ({
				...appearance,
				number: numberOf.get(appearance.sceneId) ?? Number.NaN
			}))
			.filter((appearance) => Number.isFinite(appearance.number))
			.sort((a, b) => a.number - b.number);
		const removed = appearances.find(
			(appearance) => appearance.kind === 'lost' || appearance.kind === 'destroyed'
		);
		if (!removed) continue;
		const reused = appearances.find(
			(appearance) =>
				appearance.number > removed.number &&
				(appearance.kind === 'used' || appearance.kind === 'present')
		);
		if (!reused) continue;
		findings.push({
			id: `continuity:prop:${prop.id}:${reused.sceneId}`,
			category: 'continuity',
			severity: 'attention',
			title: `${prop.name} is ${removed.kind} in Scene ${removed.number}, then ${reused.kind} in Scene ${reused.number}`,
			detail:
				"Two of this prop's appearances disagree about whether it is still in play. This may be deliberate; nothing has been changed.",
			subject: { kind: 'prop', id: prop.id }
		});
	}

	return findings;
}

/** Build the whole report. Pure, and cheap enough to derive on demand. */
export function buildHealthReport(graph: StoryGraph): HealthReport {
	const findings: HealthFinding[] = [];

	for (const dependency of brokenDependencies(graph)) {
		const sourceGone = graph.resolve(dependency.source) === null;
		const survivor = sourceGone ? dependency.target : dependency.source;
		const node = graph.resolve(survivor);
		findings.push({
			id: `dependency:${dependency.id}`,
			category: 'dependencies',
			severity: 'attention',
			title: `${node?.title ?? 'A linked scene'} has a broken ${dependency.kind === 'setup' ? 'setup' : 'dependency'}`,
			detail: dependency.label
				? `"${dependency.label}": the other end of this link no longer exists in the screenplay.`
				: 'The other end of this link no longer exists in the screenplay.',
			subject: node?.ref ?? null,
			dependencyId: dependency.id
		});
	}

	findings.push(...continuityConflicts(graph));

	const openNotes = graph.annotations.filter(
		(annotation) => annotation.kind === 'note' && annotation.status === 'open'
	);
	if (openNotes.length > 0) {
		findings.push({
			id: 'notes:open',
			category: 'notes',
			severity: 'notice',
			title: `${openNotes.length} unresolved ${openNotes.length === 1 ? 'note' : 'notes'}`,
			detail: 'Notes left open in the screenplay. Open the Notes panel to work through them.',
			subject: null
		});
	}

	const orphaned = graph.beats.filter(
		(beat) => beat.sceneId !== null && graph.scene(beat.sceneId) === null
	);
	if (orphaned.length > 0) {
		findings.push({
			id: 'beats:orphaned',
			category: 'beats',
			severity: 'notice',
			title: `${orphaned.length} ${orphaned.length === 1 ? 'beat has' : 'beats have'} lost their scene`,
			detail:
				'The scene each of these became has been cut. The idea is still here and can be relinked from the desk.',
			subject: null
		});
	}

	const unlinked = graph.beats.filter((beat) => beat.sceneId === null);
	if (unlinked.length > 0) {
		findings.push({
			id: 'beats:unlinked',
			category: 'beats',
			severity: 'info',
			title: `${unlinked.length} ${unlinked.length === 1 ? 'beat is' : 'beats are'} not yet written`,
			detail: 'Beats that have not become scenes. That is a plan, not a problem.',
			subject: null
		});
	}

	const emptyThreads = graph.threads.filter(
		(thread) => !graph.beats.some((beat) => beat.threadIds.includes(thread.id))
	);
	for (const thread of emptyThreads) {
		findings.push({
			id: `thread:${thread.id}`,
			category: 'structure',
			severity: 'info',
			title: `"${thread.title}" has no beats on it`,
			detail: 'A thread with nothing attached is not being followed anywhere yet.',
			subject: { kind: 'thread', id: thread.id }
		});
	}

	const withoutSynopsis = graph.scenes.filter((scene) => (scene.summary ?? '').trim().length === 0);
	if (withoutSynopsis.length > 0) {
		findings.push({
			id: 'structure:synopsis',
			category: 'structure',
			severity: 'info',
			title: `${withoutSynopsis.length} ${withoutSynopsis.length === 1 ? 'scene has' : 'scenes have'} no synopsis`,
			detail: 'A synopsis is what the outline, the cards and the sidecar all read from.',
			subject: null
		});
	}

	// Pacing observations are relative and descriptive: a scene that runs far
	// longer than its neighbours is a fact about the shape of the script, not a
	// fault in it.
	const outliers = graph.pacingScenes.filter((scene) => scene.relativeToMean >= 2.5);
	for (const scene of outliers.slice(0, 5)) {
		findings.push({
			id: `pacing:${scene.sceneId}`,
			category: 'pacing',
			severity: 'info',
			title: `Scene ${scene.number} runs ${scene.relativeToMean.toFixed(1)}× the average scene`,
			detail: `${Math.round(scene.seconds)}s against an average of ${Math.round(scene.seconds / scene.relativeToMean)}s. Long scenes are a choice; this is only where they are.`,
			subject: { kind: 'scene', id: scene.sceneId }
		});
	}

	const byCategory = Object.fromEntries(
		HEALTH_CATEGORIES.map((category) => [
			category,
			findings.filter((finding) => finding.category === category)
		])
	) as Record<HealthCategory, HealthFinding[]>;

	const counts = Object.fromEntries(
		HEALTH_CATEGORIES.map((category) => [category, byCategory[category].length])
	) as Record<HealthCategory, number>;

	return { findings, byCategory, counts, total: findings.length };
}
