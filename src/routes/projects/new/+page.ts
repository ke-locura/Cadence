import { redirect } from '@sveltejs/kit';
import { homeRoute } from '$lib/navigation/routes';
import type { PageLoad } from './$types';

export const load: PageLoad = ({ url }) => {
	const requestedType = url.searchParams.get('type');
	if (requestedType && requestedType !== 'screenplay') {
		redirect(307, homeRoute());
	}
	return {};
};
