// Charts on this page are client-only visualizations (LayerChart SVG). Disable
// SSR so the server doesn't render SVG that's immediately discarded on
// hydration — faster TTFB, no wasted server work.
export const ssr = false;
