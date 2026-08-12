import { redirect } from '@sveltejs/kit';
import { homeRoute } from '$lib/navigation/routes';
import { PROJECT_FORMATS, type ProjectFormat } from '$lib/project/types';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ url }) => {
	const requestedType = url.searchParams.get('type');
	if (requestedType && requestedType !== 'screenplay') {
		redirect(307, homeRoute());
	}

	/*
	 * Home offers the templates by name, so the choice travels here in the URL.
	 * An unrecognised value falls back to a blank screenplay rather than failing:
	 * a malformed link should still let the writer start writing.
	 */
	const requestedFormat = url.searchParams.get('format');
	const format: ProjectFormat =
		PROJECT_FORMATS.find((candidate) => candidate === requestedFormat) ?? 'blank';

	return { format };
};
