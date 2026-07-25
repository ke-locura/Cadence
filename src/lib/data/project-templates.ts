import {
	createAction,
	createActBreak,
	createSceneHeading,
	createScriptDocument,
	createTitlePageField,
	createTransition
} from '$lib/screenplay';
import type { ScriptDocument } from '$lib/screenplay';
import type { ProjectFormat, ProjectStatus } from '$lib/project/types';

export interface ProjectTemplate {
	format: ProjectFormat;
	name: string;
	description: string;
	defaultStatus: ProjectStatus;
	/** Marked when the format is a placeholder without full formatting support. */
	placeholder: boolean;
	build: (input: { projectId: string; documentId: string; title: string }) => ScriptDocument;
}

function baseDocument(
	projectId: string,
	documentId: string,
	title: string,
	elements: ScriptDocument['elements']
): ScriptDocument {
	return createScriptDocument({ id: documentId, projectId, title, elements });
}

export const PROJECT_TEMPLATES: readonly ProjectTemplate[] = [
	{
		format: 'blank',
		name: 'Blank Screenplay',
		description: 'An empty page. Start writing immediately.',
		defaultStatus: 'draft',
		placeholder: false,
		build: ({ projectId, documentId, title }) =>
			baseDocument(projectId, documentId, title, [createAction({ position: 0, text: '' })])
	},
	{
		format: 'feature',
		name: 'Feature Film',
		description: 'Title page, opening transition and a first scene.',
		defaultStatus: 'draft',
		placeholder: false,
		build: ({ projectId, documentId, title }) =>
			baseDocument(projectId, documentId, title, [
				createTitlePageField({
					position: 0,
					text: title,
					metadata: { field: 'title' }
				}),
				createTitlePageField({ position: 1, text: 'Written by', metadata: { field: 'credit' } }),
				createTransition({ position: 2, text: 'FADE IN:' }),
				createSceneHeading({
					position: 3,
					text: 'INT. LOCATION - DAY',
					metadata: { interiorExterior: 'INT.', location: 'LOCATION', timeOfDay: 'DAY' }
				}),
				createAction({ position: 4, text: 'The story begins.' })
			])
	},
	{
		format: 'tv_episode',
		name: 'TV Episode',
		description: 'Act structure with a cold open scene.',
		defaultStatus: 'draft',
		placeholder: false,
		build: ({ projectId, documentId, title }) =>
			baseDocument(projectId, documentId, title, [
				createTitlePageField({
					position: 0,
					text: title,
					metadata: { field: 'title' }
				}),
				createActBreak({ position: 1, text: 'COLD OPEN', metadata: { label: 'COLD OPEN' } }),
				createSceneHeading({
					position: 2,
					text: 'INT. LOCATION - NIGHT',
					metadata: { interiorExterior: 'INT.', location: 'LOCATION', timeOfDay: 'NIGHT' }
				}),
				createAction({ position: 3, text: 'We open on the world of the show.' })
			])
	},
	{
		format: 'short_film',
		name: 'Short Film',
		description: 'A single opening scene for a short.',
		defaultStatus: 'draft',
		placeholder: false,
		build: ({ projectId, documentId, title }) =>
			baseDocument(projectId, documentId, title, [
				createSceneHeading({
					position: 0,
					text: 'EXT. LOCATION - DAY',
					metadata: { interiorExterior: 'EXT.', location: 'LOCATION', timeOfDay: 'DAY' }
				}),
				createAction({ position: 1, text: 'A short and complete moment.' })
			])
	}
] as const;

export function getTemplate(format: ProjectFormat): ProjectTemplate {
	return PROJECT_TEMPLATES.find((template) => template.format === format) ?? PROJECT_TEMPLATES[0];
}
