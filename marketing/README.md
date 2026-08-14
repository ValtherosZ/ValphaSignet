# ValphaSignet Marketing

Standalone Astro marketing site for ValphaSignet. It is isolated from the main SvelteKit application and deploys as static assets.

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

## Cloudflare deployment

`wrangler.jsonc` publishes the generated `dist/` directory as static assets. It intentionally defines no custom domain or route.

```bash
npm run build
npx wrangler deploy
```
