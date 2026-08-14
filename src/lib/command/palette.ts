/**
 * Everything the writer can reach by typing.
 *
 * Cadence has a great deal of depth already - eight workspace panels, runtime,
 * history, statistics, translation, snapshots, export - and until now all of it
 * was reachable only by finding the right control. This is the other way in:
 * type three letters, get the thing.
 *
 * Two rules keep it honest.
 *
 * Every command runs something real. There are no entries here that open a
 * placeholder, and a capability that does not exist yet does not get a command
 * so that the palette cannot advertise what Cadence cannot do.
 *
 * Entities come from the canonical derived data, so a scene found here is the
 * same scene the outline shows, and jumping to it uses the same navigation the
 * outline uses rather than a second implementation.
 */

import type { EditorSession } from '$lib/stores/editor-store.svelte';
import type { StoryState } from '$lib/stores/story-store.svelte';
import type { WorkspaceState } from '$lib/stores/workspace-store.svelte';
import { STORY_DECK_TITLES, STORY_DECK_VIEWS, type WorkspaceView } from '$lib/workspace/schema';
import type { StoryRef } from '$lib/story/types';
import { rank, type Ranked } from './fuzzy';

export type CommandGroup =
	| 'Go to'
	| 'Write'
	| 'Revise'
	| 'Analyze'
	| 'Output'
	| 'Scene'
	| 'Story';

export interface Command {
	id: string;
	title: string;
	group: CommandGroup;
	/** Shown on the right, when the action also has a chord. */
	hint?: string;
	/** False when the command cannot do anything useful right now. */
	enabled?: boolean;
	run: () => void;
}

export interface EntityResult {
	id: string;
	title: string;
	/** What kind of thing this is, shown as the row's group. */
	kind: 'Scene' | 'Character' | 'Location' | 'Prop' | 'Beat' | 'Thread';
	detail?: string;
	run: () => void;
}

export type PaletteRow =
	| { type: 'command'; command: Command; positions: readonly number[] }
	| { type: 'entity'; entity: EntityResult; positions: readonly number[] };

export interface PaletteContext {
	session: EditorSession;
	workspace: WorkspaceState;
	/** The story graph, when the palette is opened from the workspace. */
	story?: StoryState;
	/** Chord hints, read from the shortcut registry by the caller. */
	hints?: Partial<Record<string, string>>;
	/** Opens a named dialog the shell owns, e.g. export or snapshots. */
	openDialog?: (name: 'print' | 'translate' | 'settings') => void;
	/** Show an object in the inspector and sidecar. */
	openObject?: (ref: StoryRef) => void;
	/** Open the Find References dialog for an object. */
	findReferences?: (ref: StoryRef) => void;
}

const VIEW_TITLES: Record<Exclude<WorkspaceView, 'script'>, string> = {
	outline: 'Outline',
	characters: 'Characters',
	locations: 'Locations',
	notes: 'Notes & Comments',
	history: 'History',
	statistics: 'Statistics',
	runtime: 'Runtime',
	context: 'Object Inspector',
	props: 'Props',
	beats: 'Beats'
};

/**
 * The commands, built fresh against the current context.
 *
 * Rebuilt rather than cached because `enabled` depends on the screenplay: a
 * palette that offers "Go to next scene" in a document with no scenes is
 * offering something that does nothing.
 */
export function buildCommands(context: PaletteContext): Command[] {
	const { session, workspace, hints = {}, openDialog } = context;
	const hasScenes = session.scenes.length > 0;

	const commands: Command[] = [];

	// Every workspace panel that exists, by name, so the depth is typeable.
	for (const [view, title] of Object.entries(VIEW_TITLES) as Array<
		[Exclude<WorkspaceView, 'script'>, string]
	>) {
		commands.push({
			id: `view:${view}`,
			title: `Open ${title}`,
			group: 'Go to',
			hint: view === 'outline' ? hints.outline : undefined,
			run: () => workspace.selectView(view)
		});
	}

	commands.push(
		{
			id: 'view:script',
			title: 'Back to the script',
			group: 'Go to',
			run: () => workspace.closeInspector()
		},
		{
			id: 'mode:focus',
			title: workspace.focusMode ? 'Exit focus mode' : 'Enter focus mode',
			group: 'Write',
			hint: hints.focusMode,
			run: () => workspace.toggleFocus()
		},
		{
			id: 'mode:typewriter',
			title: workspace.typewriter ? 'Turn off typewriter mode' : 'Turn on typewriter mode',
			group: 'Write',
			hint: hints.typewriter,
			run: () => workspace.toggleTypewriter()
		},
		{
			id: 'edit:find',
			title: 'Find and replace',
			group: 'Write',
			hint: hints.find,
			enabled: workspace.writingMode === 'bound',
			run: () => workspace.openFind()
		},
		{
			id: 'doc:save',
			title: 'Save now',
			group: 'Revise',
			hint: hints.save,
			run: () => void session.saveNow()
		},
		{
			id: 'doc:snapshot',
			title: 'Create a snapshot',
			group: 'Revise',
			// Named for when it was taken, which is what a writer looks for later.
			run: () =>
				void session.createManualSnapshot(
					`Snapshot ${new Date().toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}`
				)
		},
		{
			id: 'doc:undo',
			title: 'Undo',
			group: 'Revise',
			run: () => session.undo()
		},
		{
			id: 'doc:redo',
			title: 'Redo',
			group: 'Revise',
			run: () => session.redo()
		},
		{
			id: 'nav:nextScene',
			title: 'Go to next scene',
			group: 'Scene',
			enabled: hasScenes,
			run: () => stepScene(session, 1)
		},
		{
			id: 'nav:previousScene',
			title: 'Go to previous scene',
			group: 'Scene',
			enabled: hasScenes,
			run: () => stepScene(session, -1)
		}
	);

	/*
	 * The story surfaces, by name.
	 *
	 * Every deck view earns a command, because a surface reachable only by
	 * remembering which navigation group it lives in is a surface most writers
	 * will never find twice.
	 */
	for (const view of STORY_DECK_VIEWS) {
		commands.push({
			id: `deck:${view}`,
			title: `Open ${STORY_DECK_TITLES[view]}`,
			group: 'Story',
			hint: view === 'graph' ? hints.storyGraph : undefined,
			run: () => workspace.openDeck(view)
		});
	}

	commands.push({
		id: 'story:context',
		title: workspace.sidecarOpen ? 'Hide story context' : 'Show story context',
		group: 'Story',
		hint: hints.storyContext,
		run: () => workspace.toggleSidecar()
	});

	const story = context.story;
	if (story) {
		const selection = story.selection;
		const selectedNode = selection ? story.graph.resolve(selection) : null;

		commands.push(
			{
				id: 'story:findReferences',
				title: selectedNode
					? `Find references to ${selectedNode.title}`
					: 'Find references to the current scene',
				group: 'Story',
				enabled: Boolean(context.findReferences) && (selectedNode !== null || hasScenes),
				run: () => {
					const target: StoryRef | null =
						selection ??
						(session.activeSceneId ? { kind: 'scene', id: session.activeSceneId } : null);
					if (target) context.findReferences?.(target);
				}
			},
			{
				id: 'story:goToCharacter',
				title: 'Go to the character at the cursor',
				group: 'Story',
				enabled: Boolean(context.openObject) && story.graph.characters.length > 0,
				run: () => {
					// The cue that owns the caret, which is what "this character" means
					// while the writer is inside a speech.
					const elementId = session.selection.elementId;
					const element = story.graph.document.elements.find((entry) => entry.id === elementId);
					const name =
						element?.type === 'character' ? element.metadata.name.trim().toUpperCase() : null;
					const fallback = story.graph.scene(session.activeSceneId)?.characters[0] ?? null;
					const target = name ?? fallback;
					if (target) context.openObject?.({ kind: 'character', id: target });
				}
			},
			{
				id: 'story:goToLocation',
				title: 'Go to this scene’s location',
				group: 'Story',
				enabled: Boolean(context.openObject) && hasScenes,
				run: () => {
					const location = story.graph.scene(session.activeSceneId)?.location;
					if (location) context.openObject?.({ kind: 'location', id: location });
				}
			},
			{
				id: 'story:createBranch',
				title: 'Create a branch from here',
				group: 'Story',
				run: () => workspace.openDeck('branches')
			},
			{
				id: 'story:continuity',
				title: 'Run a continuity check',
				group: 'Story',
				run: () => workspace.openDeck('health')
			},
			{
				id: 'story:linkSetup',
				title: 'Link a setup to its payoff',
				group: 'Story',
				run: () => workspace.openDeck('dependencies')
			}
		);
	}

	if (openDialog) {
		commands.push(
			{
				id: 'out:print',
				title: 'Export or print the screenplay',
				group: 'Output',
				run: () => openDialog('print')
			},
			{
				id: 'out:translate',
				title: 'Translate the screenplay',
				group: 'Output',
				run: () => openDialog('translate')
			},
			{
				id: 'out:settings',
				title: 'Open project settings',
				group: 'Output',
				run: () => openDialog('settings')
			}
		);
	}

	return commands.filter((command) => command.enabled !== false);
}

/** Move the caret to the neighbouring scene, wrapping at neither end. */
function stepScene(session: EditorSession, offset: 1 | -1): void {
	const scenes = session.scenes;
	if (scenes.length === 0) return;
	const current = scenes.findIndex((scene) => scene.id === session.activeSceneId);
	const next = current === -1 ? (offset === 1 ? 0 : scenes.length - 1) : current + offset;
	const target = scenes[Math.max(0, Math.min(scenes.length - 1, next))];
	if (target) session.scrollToScene(target.headingElementId);
}

/**
 * Scenes, characters and locations as palette rows.
 *
 * All three come from the session's derived data, so they are the same objects
 * the outline, the character panel and the location panel show. Jumping uses
 * `scrollToScene`, which is the navigation the outline already uses.
 */
export function buildEntities(context: PaletteContext): EntityResult[] {
	const { session, workspace, story, openObject } = context;
	const entities: EntityResult[] = [];

	for (const scene of session.scenes) {
		entities.push({
			id: `scene:${scene.id}`,
			title: scene.heading,
			kind: 'Scene',
			detail: `Scene ${scene.number} · p.${scene.page}`,
			run: () => {
				openObject?.({ kind: 'scene', id: scene.id });
				session.scrollToScene(scene.headingElementId);
			}
		});
	}

	/*
	 * Go to Definition, for a character.
	 *
	 * Choosing a character used to open the character panel; now it opens *that
	 * character*, in the inspector, with their scenes, beats and relationships.
	 * The panel is still there for browsing the whole cast.
	 */
	for (const character of session.characters) {
		entities.push({
			id: `character:${character.name}`,
			title: character.name,
			kind: 'Character',
			detail: `${character.dialogueCount} ${character.dialogueCount === 1 ? 'line' : 'lines'}`,
			run: () => {
				if (openObject) openObject({ kind: 'character', id: character.name });
				else workspace.selectView('characters');
			}
		});
	}

	for (const location of session.locations) {
		entities.push({
			id: `location:${location.name}`,
			title: location.name,
			kind: 'Location',
			detail: `${location.sceneCount} ${location.sceneCount === 1 ? 'scene' : 'scenes'}`,
			run: () => {
				if (openObject) openObject({ kind: 'location', id: location.name });
				else workspace.selectView('locations');
			}
		});
	}

	// Props, beats and threads exist only once the story graph is loaded, which
	// is why they are behind the optional context rather than always present.
	if (story) {
		for (const prop of story.props) {
			entities.push({
				id: `prop:${prop.id}`,
				title: prop.name,
				kind: 'Prop',
				detail: `${prop.appearances.length} ${prop.appearances.length === 1 ? 'scene' : 'scenes'}`,
				run: () => openObject?.({ kind: 'prop', id: prop.id })
			});
		}

		for (const beat of story.beats) {
			entities.push({
				id: `beat:${beat.id}`,
				title: beat.title,
				kind: 'Beat',
				detail: beat.sceneId
					? (story.graph.scene(beat.sceneId)?.heading ?? 'Scene removed')
					: 'Not yet written',
				run: () => openObject?.({ kind: 'beat', id: beat.id })
			});
		}

		for (const thread of story.threads) {
			entities.push({
				id: `thread:${thread.id}`,
				title: thread.title,
				kind: 'Thread',
				detail: 'Story thread',
				run: () => openObject?.({ kind: 'thread', id: thread.id })
			});
		}
	}

	return entities;
}

export interface PaletteOptions {
	/** Quick open searches only entities; the palette searches both. */
	entitiesOnly?: boolean;
	limit?: number;
}

/**
 * The rows for a query.
 *
 * Commands rank above entities at equal score, because a writer who types
 * "runtime" into a palette almost always wants to open the panel rather than
 * find a scene whose heading happens to contain the word.
 */
export function paletteRows(
	query: string,
	context: PaletteContext,
	options: PaletteOptions = {}
): PaletteRow[] {
	const limit = options.limit ?? 40;
	const entities = rank(query, buildEntities(context), (entity) => [
		entity.title,
		entity.detail ?? ''
	]);

	if (options.entitiesOnly) {
		return entities.slice(0, limit).map(toEntityRow);
	}

	const commands = rank(query, buildCommands(context), (command) => [command.title, command.group]);

	const merged: Array<Ranked<Command> | Ranked<EntityResult>> = [...commands, ...entities];
	merged.sort((a, b) => {
		if (b.match.score !== a.match.score) return b.match.score - a.match.score;
		const aIsCommand = 'run' in a.item && 'group' in a.item;
		const bIsCommand = 'run' in b.item && 'group' in b.item;
		return Number(bIsCommand) - Number(aIsCommand);
	});

	return merged.slice(0, limit).map((entry) => {
		const item = entry.item as Command | EntityResult;
		return 'group' in item
			? { type: 'command' as const, command: item, positions: entry.match.positions }
			: { type: 'entity' as const, entity: item as EntityResult, positions: entry.match.positions };
	});
}

function toEntityRow(entry: Ranked<EntityResult>): PaletteRow {
	return { type: 'entity', entity: entry.item, positions: entry.match.positions };
}
