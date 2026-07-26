/**
 * Pure simulation for the ambient particle field and its click shockwaves.
 *
 * Everything here is deterministic and DOM-free so the physics can be tested
 * without a canvas. `LuminousParticles.svelte` owns the canvas, the animation
 * frame, and the pointer listener; this module owns the maths.
 *
 * Units are CSS pixels and seconds. Device pixel ratio is a rendering concern
 * handled by the canvas transform, never by the simulation.
 */

export interface Particle {
	id: number;
	x: number;
	y: number;
	vx: number;
	vy: number;
	/** Ambient drift the particle always eases back toward. Never zero. */
	baseVx: number;
	baseVy: number;
	radius: number;
	alpha: number;
}

export interface Shockwave {
	id: number;
	x: number;
	y: number;
	previousRadius: number;
	currentRadius: number;
	maxRadius: number;
	alpha: number;
	expansionSpeedPxPerSecond: number;
	force: number;
	/** Particles already pushed by this wave, so each is impulsed exactly once. */
	affectedParticleIds: Set<number>;
}

export const SHOCKWAVE_DEFAULTS = {
	maxRadius: 220,
	expansionSpeedPxPerSecond: 660,
	force: 130,
	thickness: 16
} as const;

export const MAX_ACTIVE_SHOCKWAVES = 8;

/**
 * A restored background tab reports one enormous delta. Clamping keeps the
 * first frame after a stall from teleporting every particle off screen.
 */
export const MAX_FRAME_SECONDS = 0.05;

/** Terminal speed, so an impulse can never fling a particle out of the field. */
export const MAX_PARTICLE_SPEED = 900;

/** Exponential decay constant pulling velocity back toward ambient drift. */
export const VELOCITY_RECOVERY_PER_SECOND = 2.4;

/** Distance below which a particle has no defined outward direction. */
const ZERO_DISTANCE_EPSILON = 1e-6;

export function clamp(value: number, min: number, max: number): number {
	if (value < min) return min;
	if (value > max) return max;
	return value;
}

/** Clamp a raw frame delta into a range the simulation can integrate safely. */
export function clampFrameSeconds(deltaSeconds: number): number {
	if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return 0;
	return Math.min(deltaSeconds, MAX_FRAME_SECONDS);
}

export function createShockwave(
	id: number,
	x: number,
	y: number,
	overrides: Partial<Pick<Shockwave, 'maxRadius' | 'expansionSpeedPxPerSecond' | 'force'>> = {}
): Shockwave {
	return {
		id,
		x,
		y,
		previousRadius: 0,
		currentRadius: 0,
		maxRadius: overrides.maxRadius ?? SHOCKWAVE_DEFAULTS.maxRadius,
		alpha: 1,
		expansionSpeedPxPerSecond:
			overrides.expansionSpeedPxPerSecond ?? SHOCKWAVE_DEFAULTS.expansionSpeedPxPerSecond,
		force: overrides.force ?? SHOCKWAVE_DEFAULTS.force,
		affectedParticleIds: new Set<number>()
	};
}

/**
 * Advance one wave. `previousRadius` and `currentRadius` bracket the annulus
 * the ring swept this frame, which is what makes "impulse exactly once" work
 * even when a fast wave jumps past a particle in a single step.
 */
export function updateShockwave(wave: Shockwave, deltaSeconds: number): void {
	wave.previousRadius = wave.currentRadius;
	wave.currentRadius += wave.expansionSpeedPxPerSecond * deltaSeconds;
	wave.alpha = clamp(1 - wave.currentRadius / wave.maxRadius, 0, 1);
}

export function isShockwaveComplete(wave: Shockwave): boolean {
	return wave.alpha <= 0 || wave.currentRadius >= wave.maxRadius;
}

/** Drop finished waves in place, preserving the order of the survivors. */
export function removeCompletedShockwaves(waves: Shockwave[]): Shockwave[] {
	return waves.filter((wave) => !isShockwaveComplete(wave));
}

/**
 * Append a wave, evicting the most expanded one when the budget is full. The
 * oldest wave is the faintest, so recycling it is the least visible choice.
 */
export function addShockwave(waves: Shockwave[], wave: Shockwave): Shockwave[] {
	const next = [...waves, wave];
	if (next.length <= MAX_ACTIVE_SHOCKWAVES) return next;

	let weakestIndex = 0;
	for (let index = 1; index < next.length; index += 1) {
		if (next[index].currentRadius > next[weakestIndex].currentRadius) weakestIndex = index;
	}
	next.splice(weakestIndex, 1);
	return next;
}

/**
 * Push a particle outward if this frame's ring swept across it. Direction comes
 * from the normalised offset rather than `atan2`/`cos`/`sin`, which produce the
 * same vector for three transcendental calls.
 *
 * Returns true when an impulse was applied.
 */
export function applyShockwaveImpulse(wave: Shockwave, particle: Particle): boolean {
	if (wave.affectedParticleIds.has(particle.id)) return false;

	const dx = particle.x - wave.x;
	const dy = particle.y - wave.y;
	const distance = Math.hypot(dx, dy);

	// The ring only acts on particles inside the annulus it crossed this frame.
	if (distance < wave.previousRadius || distance >= wave.currentRadius) return false;

	wave.affectedParticleIds.add(particle.id);

	// A particle sitting exactly on the epicentre has no outward direction, so
	// it is marked as handled and left alone rather than pushed arbitrarily.
	if (distance < ZERO_DISTANCE_EPSILON) return false;

	const falloff = clamp(1 - distance / wave.maxRadius, 0, 1);
	const impulse = falloff * wave.force;
	particle.vx += (dx / distance) * impulse;
	particle.vy += (dy / distance) * impulse;
	return true;
}

/** Scale velocity back to the terminal speed, preserving direction. */
export function limitParticleVelocity(particle: Particle): void {
	const speed = Math.hypot(particle.vx, particle.vy);
	if (speed <= MAX_PARTICLE_SPEED || speed === 0) return;
	const scale = MAX_PARTICLE_SPEED / speed;
	particle.vx *= scale;
	particle.vy *= scale;
}

/**
 * Ease velocity back toward ambient drift. The exponential factor makes the
 * decay frame-rate independent, so a 30fps and a 144fps client settle over the
 * same wall-clock time, and the particle converges on its baseline rather than
 * snapping to it or stopping dead.
 */
export function recoverParticleVelocity(particle: Particle, deltaSeconds: number): void {
	const retained = Math.exp(-VELOCITY_RECOVERY_PER_SECOND * deltaSeconds);
	particle.vx = particle.baseVx + (particle.vx - particle.baseVx) * retained;
	particle.vy = particle.baseVy + (particle.vy - particle.baseVy) * retained;
	limitParticleVelocity(particle);
}

/** Integrate position and wrap around the field so particles never escape. */
export function advanceParticle(
	particle: Particle,
	deltaSeconds: number,
	width: number,
	height: number
): void {
	particle.x += particle.vx * deltaSeconds;
	particle.y += particle.vy * deltaSeconds;

	const margin = particle.radius * 2;
	if (particle.x < -margin) particle.x = width + margin;
	else if (particle.x > width + margin) particle.x = -margin;
	if (particle.y < -margin) particle.y = height + margin;
	else if (particle.y > height + margin) particle.y = -margin;
}

/** How energised a particle is relative to its ambient drift, from 0 to 1. */
export function particleEnergy(particle: Particle): number {
	const baseSpeed = Math.hypot(particle.baseVx, particle.baseVy);
	const speed = Math.hypot(particle.vx, particle.vy);
	if (speed <= baseSpeed) return 0;
	return clamp((speed - baseSpeed) / MAX_PARTICLE_SPEED, 0, 1);
}

/**
 * Deterministic value noise. A seeded generator keeps the field identical
 * between server and client and makes the tests reproducible.
 */
function seededRandom(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state * 1664525 + 1013904223) >>> 0;
		return state / 0x100000000;
	};
}

export function createParticleField(
	count: number,
	width: number,
	height: number,
	seed = 0x9274e8
): Particle[] {
	const random = seededRandom(seed);
	const particles: Particle[] = [];
	for (let id = 0; id < count; id += 1) {
		// Ambient drift is small and never zero, so the field keeps breathing
		// once every shockwave has decayed.
		const baseVx = (random() - 0.5) * 12;
		const baseVy = (random() - 0.5) * 12;
		particles.push({
			id,
			x: random() * width,
			y: random() * height,
			vx: baseVx,
			vy: baseVy,
			baseVx,
			baseVy,
			radius: 0.7 + random() * 1.5,
			alpha: 0.25 + random() * 0.45
		});
	}
	return particles;
}

/** Particle count scaled to viewport area, bounded so large screens stay cheap. */
export function particleCountForArea(width: number, height: number): number {
	const area = Math.max(0, width) * Math.max(0, height);
	return clamp(Math.round(area / 14000), 24, 140);
}

export interface CanvasRect {
	left: number;
	top: number;
}

/**
 * Convert a pointer event's viewport coordinates into simulation coordinates.
 *
 * The result is in CSS pixels. It is deliberately not multiplied by the device
 * pixel ratio: the canvas context is already scaled by DPR, so scaling here as
 * well would place every shockwave at roughly twice its true offset on HiDPI
 * displays.
 */
export function mapPointerToCanvas(
	clientX: number,
	clientY: number,
	rect: CanvasRect
): { x: number; y: number } {
	return { x: clientX - rect.left, y: clientY - rect.top };
}

/** Elements whose clicks belong to the application, never to the background. */
export const INTERACTIVE_TARGET_SELECTOR =
	'a, button, input, textarea, select, label, summary, details, [contenteditable], [role="button"], [role="menuitem"], [role="menu"], [role="dialog"], [role="textbox"], .ProseMirror';

/** Structural subset of `Element`, so the guard is testable without a DOM. */
export interface ClosestTarget {
	closest(selector: string): unknown;
}

export function isInteractiveTarget(target: unknown): boolean {
	if (typeof target !== 'object' || target === null) return false;
	const candidate = target as Partial<ClosestTarget>;
	if (typeof candidate.closest !== 'function') return false;
	return candidate.closest(INTERACTIVE_TARGET_SELECTOR) !== null;
}

export interface PointerGate {
	reducedMotion: boolean;
	isPrimary: boolean;
	button: number;
	onInteractiveTarget: boolean;
	hasActiveSelection: boolean;
}

/**
 * Decide whether a pointer press should spawn a shockwave. Kept pure so every
 * rejection rule is covered by a test rather than by manual clicking.
 */
export function shouldSpawnShockwave(gate: PointerGate): boolean {
	if (gate.reducedMotion) return false;
	if (!gate.isPrimary) return false;
	if (gate.button !== 0) return false;
	if (gate.onInteractiveTarget) return false;
	if (gate.hasActiveSelection) return false;
	return true;
}
