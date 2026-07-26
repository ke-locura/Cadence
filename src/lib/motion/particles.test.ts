import { describe, expect, it } from 'vitest';
import {
	MAX_ACTIVE_SHOCKWAVES,
	MAX_FRAME_SECONDS,
	MAX_PARTICLE_SPEED,
	SHOCKWAVE_DEFAULTS,
	addShockwave,
	advanceParticle,
	applyShockwaveImpulse,
	clampFrameSeconds,
	createParticleField,
	createShockwave,
	isInteractiveTarget,
	isShockwaveComplete,
	limitParticleVelocity,
	mapPointerToCanvas,
	particleCountForArea,
	particleEnergy,
	recoverParticleVelocity,
	removeCompletedShockwaves,
	shouldSpawnShockwave,
	updateShockwave,
	type Particle
} from './particles';

function particleAt(x: number, y: number, id = 1): Particle {
	return { id, x, y, vx: 0, vy: 0, baseVx: 0, baseVy: 0, radius: 1, alpha: 1 };
}

/** Expand a wave far enough that its ring has swept past `distance`. */
function sweepPast(wave: ReturnType<typeof createShockwave>, distance: number): void {
	const seconds = (distance + 1) / wave.expansionSpeedPxPerSecond;
	updateShockwave(wave, seconds);
}

describe('shockwave creation', () => {
	it('starts at the pointer with a zero radius and full alpha', () => {
		const wave = createShockwave(7, 120, 80);
		expect(wave).toMatchObject({
			id: 7,
			x: 120,
			y: 80,
			previousRadius: 0,
			currentRadius: 0,
			alpha: 1
		});
		expect(wave.affectedParticleIds.size).toBe(0);
	});

	it('uses the tuned defaults and accepts overrides', () => {
		expect(createShockwave(1, 0, 0).maxRadius).toBe(SHOCKWAVE_DEFAULTS.maxRadius);
		expect(createShockwave(1, 0, 0, { force: 5 }).force).toBe(5);
	});
});

describe('delta-time expansion', () => {
	it('expands by speed multiplied by elapsed seconds, not per frame', () => {
		const wave = createShockwave(1, 0, 0, { expansionSpeedPxPerSecond: 600 });
		updateShockwave(wave, 0.05);
		expect(wave.currentRadius).toBeCloseTo(30);
		updateShockwave(wave, 0.05);
		expect(wave.currentRadius).toBeCloseTo(60);
	});

	it('reaches the same radius regardless of frame pacing', () => {
		const steady = createShockwave(1, 0, 0);
		const stuttering = createShockwave(2, 0, 0);
		for (let i = 0; i < 4; i += 1) updateShockwave(steady, 0.025);
		for (let i = 0; i < 2; i += 1) updateShockwave(stuttering, 0.05);
		expect(steady.currentRadius).toBeCloseTo(stuttering.currentRadius);
	});

	it('records the annulus swept during the frame', () => {
		const wave = createShockwave(1, 0, 0, { expansionSpeedPxPerSecond: 600 });
		updateShockwave(wave, 0.05);
		updateShockwave(wave, 0.05);
		expect(wave.previousRadius).toBeCloseTo(30);
		expect(wave.currentRadius).toBeCloseTo(60);
	});

	it('clamps stalled frame deltas so a restored tab cannot teleport the field', () => {
		expect(clampFrameSeconds(4)).toBe(MAX_FRAME_SECONDS);
		expect(clampFrameSeconds(0.008)).toBeCloseTo(0.008);
		expect(clampFrameSeconds(0)).toBe(0);
		expect(clampFrameSeconds(-1)).toBe(0);
		expect(clampFrameSeconds(Number.NaN)).toBe(0);
	});
});

describe('alpha decay and cleanup', () => {
	it('fades to zero as the wave reaches its maximum radius', () => {
		const wave = createShockwave(1, 0, 0, { maxRadius: 100, expansionSpeedPxPerSecond: 100 });
		updateShockwave(wave, 0.5);
		expect(wave.alpha).toBeCloseTo(0.5);
		updateShockwave(wave, 0.5);
		expect(wave.alpha).toBe(0);
	});

	it('never reports a negative alpha once past the maximum radius', () => {
		const wave = createShockwave(1, 0, 0, { maxRadius: 50, expansionSpeedPxPerSecond: 100 });
		updateShockwave(wave, 5);
		expect(wave.alpha).toBe(0);
	});

	it('marks a wave complete at full radius and removes it', () => {
		const live = createShockwave(1, 0, 0);
		const spent = createShockwave(2, 0, 0);
		updateShockwave(live, 0.01);
		updateShockwave(spent, 10);

		expect(isShockwaveComplete(live)).toBe(false);
		expect(isShockwaveComplete(spent)).toBe(true);
		expect(removeCompletedShockwaves([live, spent]).map((wave) => wave.id)).toEqual([1]);
	});

	it('keeps unrelated waves when clearing completed ones', () => {
		const waves = [createShockwave(1, 0, 0), createShockwave(2, 0, 0), createShockwave(3, 0, 0)];
		updateShockwave(waves[1], 10);
		expect(removeCompletedShockwaves(waves).map((wave) => wave.id)).toEqual([1, 3]);
	});
});

describe('maximum active wave enforcement', () => {
	it('holds at the cap and evicts the most expanded wave', () => {
		let waves = [] as ReturnType<typeof createShockwave>[];
		for (let id = 0; id < MAX_ACTIVE_SHOCKWAVES; id += 1) {
			waves = addShockwave(waves, createShockwave(id, 0, 0));
		}
		// Age the first wave so it is the furthest expanded and therefore faintest.
		updateShockwave(waves[0], 0.05);
		waves = addShockwave(waves, createShockwave(99, 0, 0));

		expect(waves).toHaveLength(MAX_ACTIVE_SHOCKWAVES);
		expect(waves.map((wave) => wave.id)).not.toContain(0);
		expect(waves.map((wave) => wave.id)).toContain(99);
	});

	it('does not evict while under the cap', () => {
		let waves = [] as ReturnType<typeof createShockwave>[];
		for (let id = 0; id < MAX_ACTIVE_SHOCKWAVES; id += 1) {
			waves = addShockwave(waves, createShockwave(id, 0, 0));
		}
		expect(waves).toHaveLength(MAX_ACTIVE_SHOCKWAVES);
	});

	it('stays bounded under a burst of rapid clicks', () => {
		let waves = [] as ReturnType<typeof createShockwave>[];
		for (let id = 0; id < 200; id += 1) waves = addShockwave(waves, createShockwave(id, id, id));
		expect(waves.length).toBeLessThanOrEqual(MAX_ACTIVE_SHOCKWAVES);
	});
});

describe('impulse direction and falloff', () => {
	it('pushes a particle directly away from the epicentre', () => {
		const wave = createShockwave(1, 0, 0);
		const particle = particleAt(30, 0);
		sweepPast(wave, 30);

		expect(applyShockwaveImpulse(wave, particle)).toBe(true);
		expect(particle.vx).toBeGreaterThan(0);
		expect(particle.vy).toBeCloseTo(0);
	});

	it('pushes along the diagonal for an offset particle', () => {
		const wave = createShockwave(1, 100, 100);
		const particle = particleAt(60, 60);
		sweepPast(wave, Math.hypot(40, 40));

		applyShockwaveImpulse(wave, particle);
		expect(particle.vx).toBeLessThan(0);
		expect(particle.vy).toBeLessThan(0);
		expect(particle.vx).toBeCloseTo(particle.vy);
	});

	it('applies a weaker impulse the further the particle sits from the centre', () => {
		const near = createShockwave(1, 0, 0);
		const far = createShockwave(2, 0, 0);
		const nearParticle = particleAt(20, 0);
		const farParticle = particleAt(200, 0, 2);

		sweepPast(near, 20);
		sweepPast(far, 200);
		applyShockwaveImpulse(near, nearParticle);
		applyShockwaveImpulse(far, farParticle);

		expect(nearParticle.vx).toBeGreaterThan(farParticle.vx);
	});

	it('leaves particles the ring has not yet reached untouched', () => {
		const wave = createShockwave(1, 0, 0);
		const particle = particleAt(200, 0);
		updateShockwave(wave, 0.01);

		expect(applyShockwaveImpulse(wave, particle)).toBe(false);
		expect(particle.vx).toBe(0);
	});

	it('survives a particle exactly on the epicentre without producing NaN', () => {
		const wave = createShockwave(1, 50, 50);
		const particle = particleAt(50, 50);
		updateShockwave(wave, 0.05);

		expect(applyShockwaveImpulse(wave, particle)).toBe(false);
		expect(Number.isFinite(particle.vx)).toBe(true);
		expect(Number.isFinite(particle.vy)).toBe(true);
		expect(particle.vx).toBe(0);
		expect(particle.vy).toBe(0);
	});
});

describe('one impulse per particle per wave', () => {
	it('does not push the same particle twice as the ring keeps expanding', () => {
		const wave = createShockwave(1, 0, 0);
		const particle = particleAt(30, 0);
		sweepPast(wave, 30);
		applyShockwaveImpulse(wave, particle);
		const afterFirst = particle.vx;

		for (let frame = 0; frame < 10; frame += 1) {
			updateShockwave(wave, 0.016);
			applyShockwaveImpulse(wave, particle);
		}
		expect(particle.vx).toBe(afterFirst);
	});

	it('lets a second wave push a particle the first already moved', () => {
		const first = createShockwave(1, 0, 0);
		const second = createShockwave(2, 0, 0);
		const particle = particleAt(30, 0);

		sweepPast(first, 30);
		applyShockwaveImpulse(first, particle);
		const afterFirst = particle.vx;

		sweepPast(second, 30);
		applyShockwaveImpulse(second, particle);
		expect(particle.vx).toBeGreaterThan(afterFirst);
	});
});

describe('velocity limiting and recovery', () => {
	it('caps speed while preserving direction', () => {
		const particle = particleAt(0, 0);
		particle.vx = 5000;
		particle.vy = 5000;
		limitParticleVelocity(particle);

		expect(Math.hypot(particle.vx, particle.vy)).toBeCloseTo(MAX_PARTICLE_SPEED);
		expect(particle.vx).toBeCloseTo(particle.vy);
	});

	it('leaves ordinary velocities untouched', () => {
		const particle = particleAt(0, 0);
		particle.vx = 10;
		limitParticleVelocity(particle);
		expect(particle.vx).toBe(10);
	});

	it('eases back toward baseline drift rather than snapping', () => {
		const particle = particleAt(0, 0);
		particle.baseVx = 5;
		particle.vx = 205;

		recoverParticleVelocity(particle, 0.05);
		expect(particle.vx).toBeLessThan(205);
		expect(particle.vx).toBeGreaterThan(150);
	});

	it('converges on the baseline without stopping the particle dead', () => {
		const particle = particleAt(0, 0);
		particle.baseVx = 5;
		particle.baseVy = -3;
		particle.vx = 400;
		particle.vy = 400;

		for (let frame = 0; frame < 400; frame += 1) recoverParticleVelocity(particle, 0.016);

		expect(particle.vx).toBeCloseTo(5, 1);
		expect(particle.vy).toBeCloseTo(-3, 1);
		expect(Math.hypot(particle.vx, particle.vy)).toBeGreaterThan(0);
	});

	it('recovers at the same wall-clock rate regardless of frame pacing', () => {
		const fast = particleAt(0, 0);
		const slow = particleAt(0, 0);
		for (const particle of [fast, slow]) {
			particle.baseVx = 4;
			particle.vx = 300;
		}
		for (let i = 0; i < 20; i += 1) recoverParticleVelocity(fast, 0.01);
		for (let i = 0; i < 4; i += 1) recoverParticleVelocity(slow, 0.05);

		expect(fast.vx).toBeCloseTo(slow.vx, 5);
	});

	it('reports energy above baseline and zero once settled', () => {
		const particle = particleAt(0, 0);
		particle.baseVx = 5;
		particle.vx = 5;
		expect(particleEnergy(particle)).toBe(0);

		particle.vx = 400;
		expect(particleEnergy(particle)).toBeGreaterThan(0);
	});
});

describe('particle field', () => {
	it('is deterministic for a given seed', () => {
		const first = createParticleField(20, 800, 600, 42);
		const second = createParticleField(20, 800, 600, 42);
		expect(first).toEqual(second);
	});

	it('gives every particle a non-zero ambient drift and a stable id', () => {
		const field = createParticleField(30, 800, 600);
		expect(field.map((particle) => particle.id)).toEqual(field.map((_, index) => index));
		for (const particle of field) {
			expect(Math.hypot(particle.baseVx, particle.baseVy)).toBeGreaterThan(0);
		}
	});

	it('scales count with viewport area within bounds', () => {
		expect(particleCountForArea(320, 480)).toBeGreaterThanOrEqual(24);
		expect(particleCountForArea(5000, 5000)).toBeLessThanOrEqual(140);
		expect(particleCountForArea(0, 0)).toBe(24);
	});

	it('wraps a particle that drifts past the edge instead of losing it', () => {
		const particle = particleAt(799, 10);
		particle.vx = 400;
		advanceParticle(particle, 0.05, 800, 600);
		expect(particle.x).toBeLessThan(0);
	});
});

describe('pointer to canvas mapping', () => {
	it('subtracts the canvas origin to produce CSS pixel coordinates', () => {
		expect(mapPointerToCanvas(150, 220, { left: 50, top: 20 })).toEqual({ x: 100, y: 200 });
	});

	it('handles a canvas at the viewport origin', () => {
		expect(mapPointerToCanvas(10, 12, { left: 0, top: 0 })).toEqual({ x: 10, y: 12 });
	});

	it('handles a scrolled or negatively offset canvas', () => {
		expect(mapPointerToCanvas(10, 10, { left: -40, top: -60 })).toEqual({ x: 50, y: 70 });
	});

	it('does not rescale for device pixel ratio', () => {
		// The context is already scaled by DPR, so mapping must stay in CSS
		// pixels. Multiplying here would double every offset on a 2x display.
		const rect = { left: 100, top: 100 };
		expect(mapPointerToCanvas(300, 300, rect)).toEqual({ x: 200, y: 200 });
	});

	it('places a shockwave under the pointer on a HiDPI canvas', () => {
		const rect = { left: 0, top: 0 };
		const point = mapPointerToCanvas(400, 300, rect);
		const wave = createShockwave(1, point.x, point.y);
		// Backing store would be 1600x1200 at DPR 2; the wave stays in CSS space.
		expect(wave.x).toBe(400);
		expect(wave.y).toBe(300);
	});
});

describe('pointer gating', () => {
	const allowed = {
		reducedMotion: false,
		isPrimary: true,
		button: 0,
		onInteractiveTarget: false,
		hasActiveSelection: false
	};

	it('allows an ordinary primary press on background', () => {
		expect(shouldSpawnShockwave(allowed)).toBe(true);
	});

	it('is disabled entirely under reduced motion', () => {
		expect(shouldSpawnShockwave({ ...allowed, reducedMotion: true })).toBe(false);
	});

	it('ignores secondary buttons and non-primary pointers', () => {
		expect(shouldSpawnShockwave({ ...allowed, button: 2 })).toBe(false);
		expect(shouldSpawnShockwave({ ...allowed, isPrimary: false })).toBe(false);
	});

	it('ignores presses on application controls', () => {
		expect(shouldSpawnShockwave({ ...allowed, onInteractiveTarget: true })).toBe(false);
	});

	it('ignores presses made while text is selected', () => {
		expect(shouldSpawnShockwave({ ...allowed, hasActiveSelection: true })).toBe(false);
	});
});

describe('interactive target detection', () => {
	function target(match: string | null) {
		return { closest: (selector: string) => (match !== null && selector.length > 0 ? {} : null) };
	}

	it('treats an element inside a control as interactive', () => {
		expect(isInteractiveTarget(target('button'))).toBe(true);
	});

	it('treats background elements as non-interactive', () => {
		expect(isInteractiveTarget(target(null))).toBe(false);
	});

	it('is safe for null and non-element targets', () => {
		expect(isInteractiveTarget(null)).toBe(false);
		expect(isInteractiveTarget(undefined)).toBe(false);
		expect(isInteractiveTarget({})).toBe(false);
		expect(isInteractiveTarget('div')).toBe(false);
	});
});
