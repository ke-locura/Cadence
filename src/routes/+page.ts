import { redirect } from '@sveltejs/kit';
import { projectsRoute } from '$lib/navigation/routes';

/**
 * `/` is where the Cadence home screen will live. Until it exists, the root
 * sends writers to the library rather than showing a second copy of it, so
 * there is exactly one projects list and no placeholder screen in production.
 */
export function load(): never {
	redirect(307, projectsRoute());
}
