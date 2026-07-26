/**
 * One entry in a project card's actions menu.
 *
 * Cards are given only the actions Cadence can actually carry out, so an empty
 * list is meaningful: it hides the menu rather than showing controls that do
 * nothing.
 */
export interface ProjectCardAction {
	id: string;
	label: string;
	run: () => void;
	/** Marks an action that destroys or removes work. */
	destructive?: boolean;
}
