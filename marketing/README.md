# ValphaSignet Marketing

Standalone Astro marketing site for ValphaSignet. It is isolated from the main SvelteKit application and deploys as a static Vercel project.

## Local development

```bash
cd marketing
npm ci
npm run dev
```

Local URL: `http://localhost:4404`

## Environment

Copy `.env.example` to `.env` when destinations differ from the documented defaults. All variables are public URLs or contact details; never place secrets in `PUBLIC_*` variables.

## Verification

```bash
npm run format:check
npm run check
npm run build
```

## Vercel deployment

Create a second Vercel project from this repository with these settings:

| Setting          | Value           |
| ---------------- | --------------- |
| Root Directory   | `marketing`     |
| Framework Preset | Astro           |
| Install Command  | `npm ci`        |
| Build Command    | `npm run build` |
| Output Directory | `dist`          |

The checked-in `vercel.json` keeps the framework, build command, and output directory explicit. Connecting this directory as its own Vercel project gives every pull request a marketing preview while leaving the root SvelteKit project and Cloudflare gateway unchanged.
