package xyz.valphasignet.app;

import android.webkit.CookieManager;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import com.getcapacitor.BridgeWebViewClient;

public class MainActivity extends com.getcapacitor.BridgeActivity {

    @Override
    protected void load() {
        super.load();

        WebView webView = bridge.getWebView();

        // Clerk auth fix: Android WebView blocks THIRD-PARTY cookies by
        // default. clerk-js talks to the FAPI proxy on a different origin
        // (the Cloudflare Worker domain), and the OAuth session handshake
        // writes/reads cookies in that cross-origin context — without this
        // the sign-in session transfer silently fails and the user bounces
        // between /login and the (app) shell (the auth 307 loop).
        CookieManager cookieManager = CookieManager.getInstance();
        cookieManager.setAcceptThirdPartyCookies(webView, true);
        // Persist cookies to disk immediately after writes so a process
        // death mid-sign-in doesn't lose the fresh session.
        cookieManager.flush();

        // Offline fallback: when the MAIN FRAME of the remote site fails to
        // load (no network / captive portal), swap in the bundled offline
        // page instead of the WebView error screen. Sub-frame errors pass
        // through untouched. Extending BridgeWebViewClient preserves
        // Capacitor's allowNavigation / URL handling.
        webView.setWebViewClient(new BridgeWebViewClient(bridge) {
            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request != null && request.isForMainFrame()) {
                    view.loadUrl("file:///android_asset/public/offline.html");
                } else {
                    super.onReceivedError(view, request, error);
                }
            }
        });
    }
}
