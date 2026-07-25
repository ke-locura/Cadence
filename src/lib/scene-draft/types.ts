import type { ScreenplayElement, ScriptDocument } from '$lib/screenplay';

export interface DraftCharacterContext {
	name: string;
	description?: string | null;
	storyContext?: string | null;
}

export interface DraftStyleSampleContext {
	id: string;
	label: string;
	fountain: string;
}

export interface DraftAdjacentSceneContext {
	sceneId: string;
	slugline: string;
	whatHappens: string | null;
	keyTakeaways: readonly string[];
	characters: readonly string[];
	screenplayExcerpt: string;
}

export interface DraftSceneContext {
	sceneId: string;
	slugline: string;
	whatHappens: string | null;
	keyTakeaways: readonly string[];
	notes: string | null;
	adjacentScenes: {
		previous: DraftAdjacentSceneContext | null;
		next: DraftAdjacentSceneContext | null;
	};
	characters: readonly DraftCharacterContext[];
	storyContext: string;
	styleSamples: readonly DraftStyleSampleContext[];
	targetPages: {
		minimum: number;
		maximum: number;
	};
}

export interface SceneDraftProviderRequest {
	context: DraftSceneContext;
	attempt: number;
}

export interface SceneDraftProviderOptions {
	signal?: AbortSignal;
}

export interface SceneDraftProviderResult {
	fountain: string;
	warnings?: readonly string[];
	continuityQuestions?: readonly string[];
}

export interface SceneDraftProvider {
	prepare(
		request: SceneDraftProviderRequest,
		options?: SceneDraftProviderOptions
	): Promise<unknown>;
}

export interface PrepareSceneDraftOptions {
	attempt?: number;
	signal?: AbortSignal;
	characterContext?: readonly DraftCharacterContext[];
}

export interface DraftScenePreview {
	sceneId: string;
	sourceRevision: number;
	sourceFingerprint: string;
	slugline: string;
	fountain: string;
	bodyElements: readonly ScreenplayElement[];
	warnings: readonly string[];
	continuityQuestions: readonly string[];
}

export interface SceneDraftService {
	prepare(
		document: ScriptDocument,
		sceneId: string,
		options?: PrepareSceneDraftOptions
	): Promise<DraftScenePreview>;
}

export const SCENE_DRAFT_ERROR_CODES = [
	'invalid_context',
	'scene_not_found',
	'scene_not_complete',
	'provider_failed',
	'invalid_provider_response',
	'slugline_mismatch',
	'not_one_scene',
	'unsupported_element',
	'unknown_character'
] as const;

export type SceneDraftErrorCode = (typeof SCENE_DRAFT_ERROR_CODES)[number];

export class SceneDraftError extends Error {
	readonly code: SceneDraftErrorCode;

	constructor(code: SceneDraftErrorCode, message: string, options?: ErrorOptions) {
		super(message, options);
		this.name = 'SceneDraftError';
		this.code = code;
	}
}
