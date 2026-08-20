package xyz.valphasignet.app;

import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebView;
import com.getcapacitor.BridgeWebViewClient;

public class MainActivity extends com.getcapacitor.BridgeActivity {

    @Override
    protected void load() {
        super.load();

        // Offline fallback: when the MAIN FRAME of the remote site fails to
        // load (no network / captive portal), swap in the bundled offline
        // page instead of the WebView error screen. Sub-frame errors pass
        // through untouched. Extending BridgeWebViewClient preserves
        // Capacitor's allowNavigation / URL handling.
        bridge.getWebView().setWebViewClient(new BridgeWebViewClient(bridge) {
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
