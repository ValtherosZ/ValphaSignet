import { motion, stagger } from '@tanstack/charts/motion';
import type { ChartMotionTiming, ChartSvgRenderer } from '@tanstack/charts';

/**
 * Shared TanStack Charts motion config — Phase 1 entrance polish.
 *
 * Everything motion-related lives in this one file on purpose: @tanstack/charts
 * is exact-pinned pre-1.0 and the motion API is its least-stable surface. When
 * the API shifts, this file is the only place to fix. All presets respect
 * prefers-reduced-motion (the motion renderer defaults `respectReducedMotion`
 * to true — aligned with DESIGN.md's Motion rules).
 */

/**
 * Renderer attach: `<Chart renderSvg={CHART_MOTION_SVG} />`.
 * The factory returns the generic-erased UniversalChartRenderer; every chart
 * infers its own scene generics for `renderSvg`, so cast once here (runtime
 * handles all scenes).
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const CHART_MOTION_SVG = motion({
	initial: true,
	transition: { type: 'tween', duration: 450, easing: 'ease-out' },
	respectReducedMotion: true
}) as unknown as ChartSvgRenderer<any, any, any>;

/** Delay timing that composes into per-mark motion via object spread. */
export const ENTER_STAGGER = stagger({ each: 80, phase: 'enter' });

/** Mark presets (spread into a mark's `motion` option). */
export const LINE_DRAW: ChartMotionTiming = {
	transition: { type: 'tween', duration: 600, easing: 'ease-out' }
};

export const FADE_FAST: ChartMotionTiming = {
	transition: { type: 'tween', duration: 250, easing: 'ease-out' }
};

/** Delayed entrance — sequence later elements after earlier ones settle. */
export function delayed(ms: number, duration = 450): ChartMotionTiming {
	return {
		delay: ms,
		transition: { type: 'tween', duration, easing: 'ease-out' }
	};
}
