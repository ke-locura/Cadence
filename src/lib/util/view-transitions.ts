interface ViewTransitionLike {
	updateCallbackDone: Promise<void>;
}

export interface ViewTransitionDocument {
	startViewTransition?: (update: () => void | Promise<void>) => ViewTransitionLike;
}

function motionReduced(): boolean {
	return (
		typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
	);
}

/** Run a state or route update with progressive enhancement and a safe fallback. */
export async function runViewTransition(
	update: () => void | Promise<void>,
	target: ViewTransitionDocument | undefined = typeof document === 'undefined'
		? undefined
		: (document as unknown as ViewTransitionDocument)
): Promise<void> {
	if (!target?.startViewTransition || motionReduced()) {
		await update();
		return;
	}

	let updateInvoked = false;
	const guardedUpdate = async () => {
		updateInvoked = true;
		await update();
	};
	try {
		const transition = target.startViewTransition(guardedUpdate);
		await transition.updateCallbackDone;
	} catch {
		if (!updateInvoked) await update();
	}
}

export function safeViewTransitionName(prefix: string, id: string): string {
	const safeId = id.replace(/[^a-zA-Z0-9_-]/gu, '-').replace(/-+/gu, '-');
	return `${prefix}-${safeId || 'item'}`;
}
