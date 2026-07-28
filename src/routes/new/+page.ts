import { redirect } from '@sveltejs/kit';
import { newScreenplayRoute } from '$lib/navigation/routes';

/** Keep the old public URL useful while creation moves to its canonical route. */
export function load(): never {
	redirect(308, newScreenplayRoute());
}
