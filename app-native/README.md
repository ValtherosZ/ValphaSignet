# ValphaSignet — Android Shell (Capacitor)

Native Android app that loads the live site (`https://www.valphasignet.xyz`)
in a Capacitor WebView. Because the WebView origin **is** the site origin,
Clerk sign-in (incl. LINE / Google OAuth), cookies, CSP, and Stripe checkout
all work with **zero backend changes** — see `capacitor.config.ts`
(`server.url` + `allowNavigation` keeps the auth/billing chain in-app).

The ReactLynx experiment lives on in `../mobile/` (parked). This is the
active mobile path.

## Build the APK (Windows / Android Studio)

1. Install [Android Studio](https://developer.android.com/studio) (with
   Android SDK + platform tools).
2. Open the `app-native/android` folder as a project.
3. Let Gradle sync, then **Build → Build Bundle(s) / APK(s) → Build APK(s)**.
   Output: `android/app/build/outputs/apk/debug/app-debug.apk`.
4. Enable USB debugging on your phone, plug in, **Run ▶** — or sideload the
   APK (`adb install app-debug.apk`).

## Day-to-day

```bash
npm run sync   # cap sync android — after config/webDir changes
npm run open   # cap open android — opens Android Studio
```

Notes:
- App content updates ship via the website — no app release needed.
  Rebuild/re-release only for native changes (icon, splash, push, perms).
- Icon/splash/status-bar/back-button land in M-C2; push (FCM) in M-C3.
- Release signing: generate an upload keystore via Android Studio before any
  Play Store upload, and NEVER commit it (keep `*.keystore` out of git).
