<script lang="ts">
	/**
	 * Ambient particle field for non-writing surfaces, with a click shockwave.
	 *
	 * This component owns exactly three browser resources: one canvas, one
	 * animation frame loop, and one pointer listener. All physics lives in
	 * `$lib/motion/particles`, which is DOM-free and unit tested.
	 *
	 * The canvas is decorative and `pointer-events: none`, so it can never
	 * intercept a click meant for the application. Because of that the press
	 * listener is attached to the window and filters by target, rather than
	 * being attached to a surface that would sit over the interface.
	 *
	 * It is never rendered behind the manuscript or screenplay editors.
	 */
	import {
		addShockwave,
		advanceParticle,
		applyShockwaveImpulse,
		clampFrameSeconds,
		createParticleField,
		createShockwave,
		isInteractiveTarget,
		mapPointerToCanvas,
		particleCountForArea,
		particleEnergy,
		recoverParticleVelocity,
		removeCompletedShockwaves,
		shouldSpawnShockwave,
		updateShockwave,
		SHOCKWAVE_DEFAULTS,
		type Particle,
		type Shockwave
	} from '$lib/motion/particles';

	let host = $state<HTMLDivElement>();
	let canvas = $state<HTMLCanvasElement>();

	$effect(() => {
		const hostCandidate = host;
		const canvasCandidate = canvas;
		if (!hostCandidate || !canvasCandidate) return;

		const contextCandidate = canvasCandidate.getContext('2d');
		if (!contextCandidate) return;

		// Re-bound after the guards so the nested helpers below see non-nullable
		// types. Function declarations are hoisted, so TypeScript will not carry
		// the narrowing into them on its own.
		const hostElement = hostCandidate;
		const canvasElement = canvasCandidate;
		const context = contextCandidate;

		// Mutable simulation state is deliberately plain and non-reactive: the
		// loop runs at frame rate, and routing it through runes would schedule
		// a component update sixty times a second for a decorative surface.
		let particles: Particle[] = [];
		let waves: Shockwave[] = [];
		let nextWaveId = 0;
		let width = 0;
		let height = 0;
		let frame = 0;
		let lastTimestamp = 0;
		let running = false;

		const reducedMotionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
		let reducedMotion = reducedMotionQuery.matches;
		let dprQuery: MediaQueryList | null = null;

		function resize(): void {
			const rect = hostElement.getBoundingClientRect();
			const nextWidth = Math.max(1, Math.round(rect.width));
			const nextHeight = Math.max(1, Math.round(rect.height));
			const ratio = Math.min(window.devicePixelRatio || 1, 2);

			width = nextWidth;
			height = nextHeight;

			// The backing store is sized in device pixels while every drawing
			// call stays in CSS pixels, so the simulation never needs to know
			// the ratio exists.
			canvasElement.width = Math.round(nextWidth * ratio);
			canvasElement.height = Math.round(nextHeight * ratio);
			canvasElement.style.width = `${nextWidth}px`;
			canvasElement.style.height = `${nextHeight}px`;
			context.setTransform(ratio, 0, 0, ratio, 0, 0);

			const desired = particleCountForArea(width, height);
			if (particles.length !== desired) {
				particles = createParticleField(desired, width, height);
			}

			watchDevicePixelRatio(ratio);
			if (reducedMotion) renderStaticField();
		}

		/** Re-arm a ratio-specific query so moving between displays rescales. */
		function watchDevicePixelRatio(ratio: number): void {
			dprQuery?.removeEventListener('change', onDevicePixelRatioChange);
			dprQuery = window.matchMedia(`(resolution: ${ratio}dppx)`);
			dprQuery.addEventListener('change', onDevicePixelRatioChange);
		}

		function onDevicePixelRatioChange(): void {
			resize();
		}

		function drawParticles(): void {
			context.globalCompositeOperation = 'lighter';
			for (const particle of particles) {
				const energy = particleEnergy(particle);
				const radius = particle.radius * (1 + energy * 1.6);
				const alpha = Math.min(1, particle.alpha * (1 + energy * 1.8));

				context.beginPath();
				context.arc(particle.x, particle.y, radius, 0, Math.PI * 2);
				context.fillStyle = `rgba(146, 116, 232, ${alpha.toFixed(3)})`;
				context.fill();

				// Energised particles get a second, wider, fainter pass instead of
				// shadowBlur, which would cost a full-field blur every frame.
				if (energy > 0.02) {
					context.beginPath();
					context.arc(particle.x, particle.y, radius * 2.6, 0, Math.PI * 2);
					context.fillStyle = `rgba(180, 156, 255, ${(energy * 0.16).toFixed(3)})`;
					context.fill();
				}
			}
			context.globalCompositeOperation = 'source-over';
		}

		/**
		 * Three concentric low-alpha strokes read as a soft luminous ring while
		 * costing far less than allocating a radial gradient per wave per frame.
		 */
		function renderShockwave(wave: Shockwave): void {
			if (wave.currentRadius <= 0) return;
			context.globalCompositeOperation = 'lighter';
			const thickness = SHOCKWAVE_DEFAULTS.thickness;

			for (let ring = 0; ring < 3; ring += 1) {
				const spread = (ring / 2) * thickness;
				const radius = wave.currentRadius - spread * 0.5;
				if (radius <= 0) continue;
				const alpha = wave.alpha * 0.16 * (1 - ring * 0.28);
				context.beginPath();
				context.arc(wave.x, wave.y, radius, 0, Math.PI * 2);
				context.lineWidth = thickness * 0.25 + spread * 0.4;
				context.strokeStyle = `rgba(180, 156, 255, ${alpha.toFixed(4)})`;
				context.stroke();
			}
			context.globalCompositeOperation = 'source-over';
		}

		function step(timestamp: number): void {
			if (!running) return;
			const deltaSeconds = clampFrameSeconds((timestamp - lastTimestamp) / 1000);
			lastTimestamp = timestamp;

			for (const wave of waves) {
				updateShockwave(wave, deltaSeconds);
				for (const particle of particles) applyShockwaveImpulse(wave, particle);
			}
			waves = removeCompletedShockwaves(waves);

			for (const particle of particles) {
				recoverParticleVelocity(particle, deltaSeconds);
				advanceParticle(particle, deltaSeconds, width, height);
			}

			context.clearRect(0, 0, width, height);
			drawParticles();
			for (const wave of waves) renderShockwave(wave);

			frame = requestAnimationFrame(step);
		}

		/** Reduced motion still shows the field, simply without any movement. */
		function renderStaticField(): void {
			context.clearRect(0, 0, width, height);
			drawParticles();
		}

		function start(): void {
			if (running || reducedMotion) return;
			running = true;
			// Reset the clock so a resumed tab does not integrate its idle time.
			lastTimestamp = performance.now();
			frame = requestAnimationFrame(step);
		}

		function stop(): void {
			running = false;
			if (frame) cancelAnimationFrame(frame);
			frame = 0;
		}

		function onVisibilityChange(): void {
			if (document.hidden) stop();
			else start();
		}

		function onReducedMotionChange(): void {
			reducedMotion = reducedMotionQuery.matches;
			if (reducedMotion) {
				stop();
				waves = [];
				for (const particle of particles) {
					particle.vx = particle.baseVx;
					particle.vy = particle.baseVy;
				}
				renderStaticField();
				return;
			}
			start();
		}

		function onPointerDown(event: PointerEvent): void {
			const selection = window.getSelection();
			const allowed = shouldSpawnShockwave({
				reducedMotion,
				isPrimary: event.isPrimary,
				button: event.button,
				onInteractiveTarget: isInteractiveTarget(event.target),
				hasActiveSelection: selection !== null && !selection.isCollapsed
			});
			if (!allowed) return;

			const rect = canvasElement.getBoundingClientRect();
			const point = mapPointerToCanvas(event.clientX, event.clientY, rect);
			if (point.x < 0 || point.y < 0 || point.x > width || point.y > height) return;

			nextWaveId += 1;
			waves = addShockwave(waves, createShockwave(nextWaveId, point.x, point.y));
		}

		const observer = new ResizeObserver(() => resize());
		observer.observe(hostElement);
		resize();

		// Passive so touch scrolling is never delayed or cancelled.
		window.addEventListener('pointerdown', onPointerDown, { passive: true });
		document.addEventListener('visibilitychange', onVisibilityChange);
		reducedMotionQuery.addEventListener('change', onReducedMotionChange);

		if (reducedMotion) renderStaticField();
		else start();

		return () => {
			stop();
			observer.disconnect();
			window.removeEventListener('pointerdown', onPointerDown);
			document.removeEventListener('visibilitychange', onVisibilityChange);
			reducedMotionQuery.removeEventListener('change', onReducedMotionChange);
			dprQuery?.removeEventListener('change', onDevicePixelRatioChange);
			dprQuery = null;
			particles = [];
			waves = [];
		};
	});
</script>

<div class="luminous" bind:this={host} aria-hidden="true">
	<canvas bind:this={canvas}></canvas>
</div>

<style>
	.luminous {
		position: absolute;
		inset: 0;
		overflow: hidden;
		pointer-events: none;
		z-index: 0;
	}

	canvas {
		display: block;
	}
</style>
