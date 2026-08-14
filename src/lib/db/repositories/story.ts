import { getDb } from '../cadence-db';
import {
	createDependencyInputSchema,
	createLoreFactInputSchema,
	createPropInputSchema,
	createSceneStateInputSchema,
	loreFactSchema,
	propSchema,
	sceneStateFactSchema,
	storyDependencySchema,
	storyRefKey,
	type CreateDependencyInput,
	type CreateLoreFactInput,
	type CreatePropInput,
	type CreateSceneStateInput,
	type DependencyStatus,
	type LoreFact,
	type Prop,
	type PropAppearance,
	type SceneStateFact,
	type StoryDependency,
	type StoryRef
} from '$lib/story/types';
import { generateId } from '$lib/util/id';

/**
 * Storage for the story graph's own facts.
 *
 * Props, dependencies, lore and declared scene state. Everything else the graph
 * knows about is read from where it already lives, and nothing in this file
 * writes to a scene, a character, a beat or an annotation.
 *
 * One rule throughout: a reference is never followed on delete. Removing a
 * scene does not remove the dependency that pointed at it - the graph reports
 * that link as broken, which is the fact the writer needs, and deleting it
 * silently would throw away the only record that the connection was ever made.
 */

function nowIso(): string {
	return new Date().toISOString();
}

/* ---- props */

export async function createProp(input: CreatePropInput): Promise<Prop> {
	const validated = createPropInputSchema.parse(input);
	const timestamp = nowIso();
	const prop = propSchema.parse({
		...validated,
		id: generateId(),
		createdAt: timestamp,
		updatedAt: timestamp
	});
	await getDb().props.add(prop);
	return prop;
}

export async function getProp(id: string): Promise<Prop | undefined> {
	const stored = await getDb().props.get(id);
	return stored ? propSchema.parse(stored) : undefined;
}

export type PropPatch = Partial<
	Pick<Prop, 'name' | 'description' | 'owner' | 'significance' | 'appearances' | 'tags'>
>;

export async function updateProp(id: string, patch: PropPatch): Promise<Prop> {
	const db = getDb();
	return db.transaction('rw', db.props, async () => {
		const existing = await getProp(id);
		if (!existing) throw new Error('That prop could not be found.');
		const next = propSchema.parse({ ...existing, ...patch, updatedAt: nowIso() });
		await db.props.put(next);
		return next;
	});
}

export async function deleteProp(id: string): Promise<void> {
	await getDb().props.delete(id);
}

export async function listProps(projectId: string): Promise<Prop[]> {
	const stored = await getDb().props.where('projectId').equals(projectId).toArray();
	return stored.map((prop) => propSchema.parse(prop)).sort((a, b) => a.name.localeCompare(b.name));
}

/** Add or replace a prop's appearance in one scene. */
export async function setPropAppearance(propId: string, appearance: PropAppearance): Promise<Prop> {
	const existing = await getProp(propId);
	if (!existing) throw new Error('That prop could not be found.');
	const appearances = existing.appearances.filter((entry) => entry.sceneId !== appearance.sceneId);
	return updateProp(propId, { appearances: [...appearances, appearance] });
}

export async function removePropAppearance(propId: string, sceneId: string): Promise<Prop> {
	const existing = await getProp(propId);
	if (!existing) throw new Error('That prop could not be found.');
	return updateProp(propId, {
		appearances: existing.appearances.filter((entry) => entry.sceneId !== sceneId)
	});
}

/* ---- dependencies */

export async function createDependency(input: CreateDependencyInput): Promise<StoryDependency> {
	const validated = createDependencyInputSchema.parse(input);
	if (storyRefKey(validated.source) === storyRefKey(validated.target)) {
		throw new Error('A dependency needs two different ends.');
	}
	const timestamp = nowIso();
	const dependency = storyDependencySchema.parse({
		...validated,
		id: generateId(),
		status: 'active',
		createdAt: timestamp,
		updatedAt: timestamp
	});
	await getDb().dependencies.add(dependency);
	return dependency;
}

export async function getDependency(id: string): Promise<StoryDependency | undefined> {
	const stored = await getDb().dependencies.get(id);
	return stored ? storyDependencySchema.parse(stored) : undefined;
}

export type DependencyPatch = Partial<
	Pick<StoryDependency, 'kind' | 'label' | 'description' | 'status' | 'source' | 'target'>
>;

export async function updateDependency(
	id: string,
	patch: DependencyPatch
): Promise<StoryDependency> {
	const db = getDb();
	return db.transaction('rw', db.dependencies, async () => {
		const existing = await getDependency(id);
		if (!existing) throw new Error('That dependency could not be found.');
		const next = storyDependencySchema.parse({ ...existing, ...patch, updatedAt: nowIso() });
		await db.dependencies.put(next);
		return next;
	});
}

/**
 * Mark a warning as understood without losing the link.
 *
 * `intentional` and `dismissed` both stop the warning; neither deletes the
 * dependency, because a writer silencing a warning has not said the
 * relationship never existed.
 */
export async function setDependencyStatus(
	id: string,
	status: DependencyStatus
): Promise<StoryDependency> {
	return updateDependency(id, { status });
}

export async function deleteDependency(id: string): Promise<void> {
	await getDb().dependencies.delete(id);
}

export async function listDependencies(projectId: string): Promise<StoryDependency[]> {
	const stored = await getDb().dependencies.where('projectId').equals(projectId).toArray();
	return stored
		.map((dependency) => storyDependencySchema.parse(dependency))
		.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/* ---- lore */

export async function createLoreFact(input: CreateLoreFactInput): Promise<LoreFact> {
	const validated = createLoreFactInputSchema.parse(input);
	const timestamp = nowIso();
	const fact = loreFactSchema.parse({
		...validated,
		id: generateId(),
		createdAt: timestamp,
		updatedAt: timestamp
	});
	await getDb().lore.add(fact);
	return fact;
}

export async function updateLoreFact(
	id: string,
	patch: Partial<Pick<LoreFact, 'title' | 'body' | 'subject'>>
): Promise<LoreFact> {
	const db = getDb();
	return db.transaction('rw', db.lore, async () => {
		const stored = await db.lore.get(id);
		if (!stored) throw new Error('That fact could not be found.');
		const next = loreFactSchema.parse({
			...loreFactSchema.parse(stored),
			...patch,
			updatedAt: nowIso()
		});
		await db.lore.put(next);
		return next;
	});
}

export async function deleteLoreFact(id: string): Promise<void> {
	await getDb().lore.delete(id);
}

export async function listLore(projectId: string): Promise<LoreFact[]> {
	const stored = await getDb().lore.where('projectId').equals(projectId).toArray();
	return stored
		.map((fact) => loreFactSchema.parse(fact))
		.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/* ---- scene state */

export async function createSceneState(input: CreateSceneStateInput): Promise<SceneStateFact> {
	const validated = createSceneStateInputSchema.parse(input);
	const timestamp = nowIso();
	const fact = sceneStateFactSchema.parse({
		...validated,
		id: generateId(),
		createdAt: timestamp,
		updatedAt: timestamp
	});
	await getDb().sceneStates.add(fact);
	return fact;
}

export async function updateSceneState(
	id: string,
	patch: Partial<Pick<SceneStateFact, 'state' | 'availability'>>
): Promise<SceneStateFact> {
	const db = getDb();
	return db.transaction('rw', db.sceneStates, async () => {
		const stored = await db.sceneStates.get(id);
		if (!stored) throw new Error('That scene state could not be found.');
		const next = sceneStateFactSchema.parse({
			...sceneStateFactSchema.parse(stored),
			...patch,
			updatedAt: nowIso()
		});
		await db.sceneStates.put(next);
		return next;
	});
}

export async function deleteSceneState(id: string): Promise<void> {
	await getDb().sceneStates.delete(id);
}

export async function listSceneStates(projectId: string): Promise<SceneStateFact[]> {
	const stored = await getDb().sceneStates.where('projectId').equals(projectId).toArray();
	return stored
		.map((fact) => sceneStateFactSchema.parse(fact))
		.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

/* ---- renaming */

export interface RenamePreview {
	dependencies: StoryDependency[];
	lore: LoreFact[];
	sceneStates: SceneStateFact[];
	props: Prop[];
	total: number;
}

/**
 * What a semantic rename would touch, before it touches anything.
 *
 * Only canonical references move. A rename never rewrites prose: changing
 * "John" to "Jonathan" must not edit an action line that happens to contain the
 * word John, because the software cannot tell which of those means the
 * character. The screenplay's own character cues are handled by the editor
 * session, which knows how to rewrite an element; this covers the graph.
 */
export async function previewRename(
	projectId: string,
	subject: StoryRef,
	nextId: string
): Promise<RenamePreview> {
	const [dependencies, lore, sceneStates, props] = await Promise.all([
		listDependencies(projectId),
		listLore(projectId),
		listSceneStates(projectId),
		listProps(projectId)
	]);
	const key = storyRefKey(subject);
	const matchingDependencies = dependencies.filter(
		(dependency) => storyRefKey(dependency.source) === key || storyRefKey(dependency.target) === key
	);
	const matchingLore = lore.filter((fact) => storyRefKey(fact.subject) === key);
	const matchingStates = sceneStates.filter((fact) => storyRefKey(fact.subject) === key);
	const matchingProps =
		subject.kind === 'character' ? props.filter((prop) => prop.owner === subject.id) : [];

	return {
		dependencies: matchingDependencies,
		lore: matchingLore,
		sceneStates: matchingStates,
		props: matchingProps,
		total:
			matchingDependencies.length +
			matchingLore.length +
			matchingStates.length +
			matchingProps.length +
			(nextId ? 0 : 0)
	};
}

/**
 * Move every canonical reference from one identity to another, in one
 * transaction. Either all four tables move together or none of them do, so a
 * failed rename cannot leave half the graph pointing at a name that is gone.
 */
export async function applyRename(
	projectId: string,
	subject: StoryRef,
	nextId: string
): Promise<number> {
	const db = getDb();
	const preview = await previewRename(projectId, subject, nextId);
	const timestamp = nowIso();
	const key = storyRefKey(subject);
	const replacement: StoryRef = { kind: subject.kind, id: nextId };

	return db.transaction('rw', db.dependencies, db.lore, db.sceneStates, db.props, async () => {
		for (const dependency of preview.dependencies) {
			await db.dependencies.put(
				storyDependencySchema.parse({
					...dependency,
					source: storyRefKey(dependency.source) === key ? replacement : dependency.source,
					target: storyRefKey(dependency.target) === key ? replacement : dependency.target,
					updatedAt: timestamp
				})
			);
		}
		for (const fact of preview.lore) {
			await db.lore.put(
				loreFactSchema.parse({ ...fact, subject: replacement, updatedAt: timestamp })
			);
		}
		for (const fact of preview.sceneStates) {
			await db.sceneStates.put(
				sceneStateFactSchema.parse({ ...fact, subject: replacement, updatedAt: timestamp })
			);
		}
		for (const prop of preview.props) {
			await db.props.put(propSchema.parse({ ...prop, owner: nextId, updatedAt: timestamp }));
		}
		return preview.total;
	});
}

/** Everything the story graph holds for a project, in one read. */
export async function loadStoryData(projectId: string): Promise<{
	props: Prop[];
	dependencies: StoryDependency[];
	lore: LoreFact[];
	sceneStates: SceneStateFact[];
}> {
	const [props, dependencies, lore, sceneStates] = await Promise.all([
		listProps(projectId),
		listDependencies(projectId),
		listLore(projectId),
		listSceneStates(projectId)
	]);
	return { props, dependencies, lore, sceneStates };
}
