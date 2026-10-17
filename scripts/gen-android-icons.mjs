/**
 * One-off: generate all Android launcher + splash assets for the Capacitor
 * shell from the brand source (public/logo-square.png).
 *
 *   node scripts/gen-android-icons.mjs
 *
 * Outputs (overwrites the Capacitor defaults in place):
 *   res/mipmap-{mdpi..xxxhdpi}/ic_launcher{,_round,_foreground,_background}.png
 *   res/drawable-{mdpi..xxxhdpi}/splash.png
 *
 * Icon design: logo-square is already composited on the dark brand bg
 * (#09090B) — solid legacy icons are opaque; the adaptive foreground is the
 * logo scaled to ~58% on TRANSPARENT (the adaptive bg supplies #09090B), so
 * circular/rounded launchers crop it cleanly.
 */
import sharp from 'sharp';
import { mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(root, 'public', 'logo-square.png');
const RES = path.join(root, 'app-native/android/app/src/main/res');
const BRAND_BG = { r: 9, g: 9, b: 11 }; // #09090B

// density → px scale
const DENSITIES = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
// Legacy launcher icons (48dp base)
const LAUNCHER_DP = 48;
// Adaptive foreground/background (108dp base, safe-zone logo ≈ 62dp)
const ADAPTIVE_DP = 108;
const LOGO_IN_ADAPTIVE_DP = 62;

async function main() {
	const meta = await sharp(SRC).metadata();
	console.log(`source: ${meta.width}x${meta.height} ${meta.format}`);

	// Transparent-background logo (for adaptive foreground): knock out the
	// near-#09090B background to transparency by remultiplying — logo-square
	// is a flat dark composite, so a luminance-keyed approach works: keep
	// pixels far from the bg color, fade those close to it.
	// Simpler + robust: composite the square logo scaled onto a transparent
	// canvas WITH the dark bg retained (launchers mask the shape anyway).
	for (const [density, scale] of Object.entries(DENSITIES)) {
		const dir = path.join(RES, `mipmap-${density}`);
		mkdirSync(dir, { recursive: true });

		// Legacy solid icons — opaque WHITE ground (the mark has a transparent
		// background; transparent legacy icons render black on many launchers).
		const launcherPx = Math.round(LAUNCHER_DP * scale);
		const whiteIcon = await sharp({
			create: { width: launcherPx, height: launcherPx, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } }
		})
			.composite([{ input: await sharp(SRC).resize(launcherPx, launcherPx, { fit: 'contain' }).png().toBuffer() }])
			.png()
			.toBuffer();
		await sharp(whiteIcon).toFile(path.join(dir, 'ic_launcher.png'));
		// Round variant: same white ground, logo zoomed 4% inward so the
		// circle crop never clips the mark.
		const roundInner = Math.round(launcherPx * 0.94);
		const whiteRound = await sharp({
			create: { width: launcherPx, height: launcherPx, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } }
		})
			.composite([{ input: await sharp(SRC).resize(roundInner, roundInner, { fit: 'contain' }).png().toBuffer(), left: Math.round((launcherPx - roundInner) / 2), top: Math.round((launcherPx - roundInner) / 2) }])
			.png()
			.toBuffer();
		await sharp(whiteRound).toFile(path.join(dir, 'ic_launcher_round.png'));

		// Adaptive layers.
		const adaptivePx = Math.round(ADAPTIVE_DP * scale);
		const logoPx = Math.round(LOGO_IN_ADAPTIVE_DP * scale);
		const pad = Math.round((adaptivePx - logoPx) / 2);
		// Foreground: transparent canvas, logo centered inside the safe zone.
		const logoPng = await sharp(SRC).resize(logoPx, logoPx, { fit: 'contain' }).png().toBuffer();
		await sharp({
			create: { width: adaptivePx, height: adaptivePx, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } }
		})
			.composite([{ input: logoPng, left: pad, top: pad }])
			.png()
			.toFile(path.join(dir, 'ic_launcher_foreground.png'));
		// Background: flat white (adaptive backgrounds must be opaque; the
		// lime-green mark reads bright and clean on white).
		await sharp({
			create: { width: adaptivePx, height: adaptivePx, channels: 4, background: { r: 255, g: 255, b: 255, alpha: 1 } }
		})
			.png()
			.toFile(path.join(dir, 'ic_launcher_background.png'));

		console.log(`mipmap-${density}: launcher ${launcherPx}px, adaptive ${adaptivePx}px`);
	}

	// Splash: Capacitor's splash plugin reads drawable-port-* / drawable-land-*
	// (portrait/landscape per density) + drawable/splash.png as the fallback.
	const SPLASH = {
		mdpi: { w: 480, h: 800 },
		hdpi: { w: 720, h: 1280 },
		xhdpi: { w: 960, h: 1600 },
		xxhdpi: { w: 1440, h: 2400 },
		xxxhdpi: { w: 1920, h: 3200 }
	};
	async function splash(w, h, file) {
		const logoW = Math.round(Math.min(w, h) * 0.42);
		const logoPng = await sharp(SRC).resize(logoW, logoW, { fit: 'contain' }).png().toBuffer();
		await sharp({
			create: { width: w, height: h, channels: 4, background: { r: BRAND_BG.r, g: BRAND_BG.g, b: BRAND_BG.b, alpha: 1 } }
		})
			.composite([{ input: logoPng, left: Math.round((w - logoW) / 2), top: Math.round((h - logoW) / 2) }])
			.png()
			.toFile(file);
	}
	for (const [density, { w, h }] of Object.entries(SPLASH)) {
		await splash(w, h, path.join(RES, `drawable-port-${density}`, 'splash.png'));
		await splash(h, w, path.join(RES, `drawable-land-${density}`, 'splash.png')); // landscape: swap
		console.log(`splash ${density}: ${w}x${h} (port + land)`);
	}
	await splash(960, 1600, path.join(RES, 'drawable', 'splash.png'));

	console.log('DONE — all Android brand assets generated');
}

main().catch((e) => {
	console.error(e);
	process.exit(1);
});
