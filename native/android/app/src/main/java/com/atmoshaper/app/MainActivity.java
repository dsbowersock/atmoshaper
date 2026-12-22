package com.atmoshaper.app;

import android.annotation.SuppressLint;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.hardware.display.DisplayManager;
import android.net.Uri;
import android.net.ConnectivityManager;
import android.net.NetworkCapabilities;
import android.os.Build;
import android.os.Bundle;
import android.view.Display;
import android.view.WindowManager;
import android.view.View;
import android.webkit.WebChromeClient;
import android.print.PrintManager;
import android.util.Base64;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.CookieManager;
import android.widget.FrameLayout;
import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.lifecycle.Lifecycle;
import androidx.webkit.WebViewAssetLoader;
import androidx.webkit.WebResourceErrorCompat;
import androidx.webkit.WebViewClientCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;
import androidx.browser.trusted.TrustedWebActivityIntentBuilder;
import com.google.androidbrowserhelper.trusted.TwaLauncher;
import com.google.androidbrowserhelper.trusted.QualityEnforcer;
import java.io.ByteArrayInputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.HashMap;
import java.util.Map;
import java.util.Collections;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

/** The website runs in a browser-owned trusted app window. Packaged shared
 * tools remain on the isolated local origin, with no account-cookie bridge. */
public final class MainActivity extends ComponentActivity {
    private static final String ENTRY = "https://appassets.androidplatform.net/assets/core/index.html";
    private static final String OPEN_TIMER = "https://appassets.androidplatform.net/assets/core/open-native-timer";
    private static final String TIMER_HOST_MARKER = " AtmoShaperNativeTimer/1";
    private static final String S22_KALEIDOSCOPE_MARKER = " AtmoShaperS22Kaleidoscope/1";
    private static final String NOTE8_KALEIDOSCOPE_MARKER = " AtmoShaperNote8Kaleidoscope/1";
    private WebView webView;
    private ClockBackgroundAccessChanges.MutationOwner backgroundAccessOwner;
    private String pendingReceipt;
    private boolean retriedQueuedReceipt;
    private String pendingRoute;
    private boolean packagedPageLoaded;
    private boolean packagedPageFailed;
    private TwaLauncher websiteLauncher;
    private View fullscreenView;
    private boolean measuredS22PreviousTools;
    private boolean convergenceDisplayEligible;
    private DisplayManager convergenceDisplayManager;
    private final DisplayManager.DisplayListener convergenceDisplayListener = new DisplayManager.DisplayListener() {
        @Override public void onDisplayAdded(int displayId) { publishConvergenceDisplay(); }
        @Override public void onDisplayChanged(int displayId) { publishConvergenceDisplay(); }
        @Override public void onDisplayRemoved(int displayId) { publishConvergenceDisplay(); }
    };
    private WebChromeClient.CustomViewCallback fullscreenCallback;
    private byte[] pendingPdf;
    private int pendingDocumentId;
    private final ExecutorService documentWriter = Executors.newSingleThreadExecutor();
    private final ActivityResultLauncher<String> saveDocument = registerForActivityResult(
        new ActivityResultContracts.CreateDocument("application/pdf"), uri -> {
            byte[] bytes = pendingPdf;
            int id = pendingDocumentId;
            pendingPdf = null;
            pendingDocumentId = 0;
            if (bytes == null) {
                // Drafts remain in local planner storage. Do not silently leave
                // a selected destination empty after Android reclaims the app.
                if (id > 0 && uri != null) new AlertDialog.Builder(this)
                    .setTitle("Save the report again")
                    .setMessage("The app restarted before the PDF could be saved. No report was written to that destination. Your draft is unchanged; please save it again.")
                    .setPositiveButton("OK", null).show();
                return;
            }
            if (uri == null) { documentResult(id, "cancelled"); return; }
            // A user-selected document provider can be slow (including cloud
            // storage). Never block the app's UI thread while it writes bytes.
            documentWriter.execute(() -> {
                String result = "failed";
                try {
                    try (java.io.OutputStream output = getContentResolver().openOutputStream(uri)) {
                        if (output == null) throw new IOException("No document stream");
                        output.write(bytes);
                    }
                    // A provider can fail on close/flush after accepting writes.
                    result = "saved";
                } catch (IOException | SecurityException ignored) { /* Keep the draft; expose only a save result. */ }
                String status = result;
                runOnUiThread(() -> documentResult(id, status));
            });
        });

    private void documentResult(int id, String status) {
        if (isDestroyed() || !isEntry()) return;
        webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('atmoshaper:document-result',{detail:{id:"
            + id + ",status:" + JSONObject.quote(status) + "}}));", null);
    }

    /** No general JavaScript bridge: only main-frame packaged PDF bytes and a
     * user-visible Android save/print dialog. No path or network target is accepted. */
    private void installDocumentPort() {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
        WebViewCompat.addWebMessageListener(webView, "AtmoShaperDocuments",
            Collections.singleton("https://appassets.androidplatform.net"), (view, message, origin, mainFrame, reply) -> {
                if (!mainFrame || !isEntry()) return;
                int id = 0;
                try {
                    String raw = message.getData();
                    if (raw == null || raw.length() > 8 * 1024 * 1024 + 1024) return;
                    JSONObject request = new JSONObject(raw);
                    String type = request.optString("type");
                    if ("print".equals(type)) {
                        PrintManager manager = (PrintManager) getSystemService(PRINT_SERVICE);
                        if (manager != null) manager.print("AtmoShaper working draft", webView.createPrintDocumentAdapter("AtmoShaper working draft"), null);
                        return;
                    }
                    id = request.getInt("id");
                    if (!"save-pdf".equals(type) || id <= 0) return;
                    if (pendingPdf != null) { documentResult(id, "failed"); return; }
                    String filename = request.getString("filename");
                    if (!filename.matches("atmoshaper-[a-z-]+-working-draft-[0-9-]+\\.pdf")) { documentResult(id, "failed"); return; }
                    byte[] bytes = Base64.decode(request.getString("data"), Base64.NO_WRAP);
                    if (bytes.length < 5 || bytes.length > 6 * 1024 * 1024
                        || bytes[0] != '%' || bytes[1] != 'P' || bytes[2] != 'D' || bytes[3] != 'F' || bytes[4] != '-') { documentResult(id, "failed"); return; }
                    pendingDocumentId = id;
                    pendingPdf = bytes;
                    saveDocument.launch(filename);
                } catch (Exception ignored) { pendingPdf = null; if (id > 0) documentResult(id, "failed"); }
            });
    }

    private void closeFullscreen() {
        if (!isDestroyed() && isEntry()) webView.evaluateJavascript("if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});", null);
        if (fullscreenView == null) return;
        ((FrameLayout) webView.getParent()).removeView(fullscreenView);
        fullscreenView = null;
        webView.setVisibility(View.VISIBLE);
        stopWatchingConvergenceDisplay();
        new WindowInsetsControllerCompat(getWindow(), webView).show(WindowInsetsCompat.Type.systemBars());
        if (fullscreenCallback != null) fullscreenCallback.onCustomViewHidden();
        fullscreenCallback = null;
    }

    /** Observe the measured device's actual fullscreen display mode for this local renderer. */
    private void watchConvergenceDisplay() {
        if (!measuredS22PreviousTools || fullscreenView == null || !isEntry()
                || Build.VERSION.SDK_INT != Build.VERSION_CODES.BAKLAVA) return;
        if (convergenceDisplayManager == null) {
            DisplayManager manager = getSystemService(DisplayManager.class);
            if (manager == null) return;
            manager.registerDisplayListener(getMainExecutor(), DisplayManager.EVENT_TYPE_DISPLAY_CHANGED
                | DisplayManager.EVENT_TYPE_DISPLAY_REFRESH_RATE | DisplayManager.EVENT_TYPE_DISPLAY_REMOVED,
                convergenceDisplayListener);
            convergenceDisplayManager = manager;
        }
        publishConvergenceDisplay();
    }

    private void stopWatchingConvergenceDisplay() {
        DisplayManager manager = convergenceDisplayManager;
        if (manager == null) return;
        convergenceDisplayManager = null;
        manager.unregisterDisplayListener(convergenceDisplayListener);
        publishConvergenceDisplay();
    }

    private void publishConvergenceDisplay() {
        Display display = fullscreenView == null ? null : fullscreenView.getDisplay();
        boolean eligible = convergenceDisplayManager != null && display != null && display.isValid()
            && Math.abs(display.getMode().getRefreshRate() - 60f) < 0.01f
            && Math.abs(display.getRefreshRate() - 60f) < 0.01f;
        if (eligible == convergenceDisplayEligible) return;
        convergenceDisplayEligible = eligible;
        if (isDestroyed() || !isEntry()) return;
        String state = eligible ? "'60'" : "''";
        webView.evaluateJavascript("document.documentElement.dataset.atmoshaperConvergenceDisplay=" + state
            + ";window.dispatchEvent(new Event('atmoshaper-convergence-display-change'))", null);
    }

    /** Only the packaged origin/path can load; all other resources fail locally. */
    private static boolean isLocal(Uri uri) {
        return "https".equals(uri.getScheme())
            && "appassets.androidplatform.net".equals(uri.getHost())
            && uri.getPort() == -1 && uri.getUserInfo() == null
            && uri.getPath() != null && uri.getPath().startsWith("/assets/core/");
    }

    /** Hash navigation must not invalidate an otherwise exact packaged entry. */
    private boolean isEntry() {
        if (webView == null || webView.getUrl() == null) return false;
        return isEntryUrl(webView.getUrl());
    }

    private static boolean isEntryUrl(String url) {
        Uri uri = Uri.parse(url);
        return isLocal(uri) && "/assets/core/index.html".equals(uri.getPath()) && uri.getQuery() == null;
    }

    /** Only first-party page destinations can open the connected app window.
     * They remain subject to the website's ordinary session/authorization. */
    private static boolean isWebsitePage(Uri uri) {
        if (!"https".equals(uri.getScheme()) || !"www.atmoshaper.com".equals(uri.getHost())
            || uri.getPort() != -1 || uri.getUserInfo() != null || uri.getPath() == null) return false;
        String path = uri.getPath();
        if ("/".equals(path)) return true;
        for (String prefix : new String[]{"account", "calendar", "login", "register", "onboarding", "wellness", "notes", "education", "anatomime", "anatomy", "book", "browse", "help", "music", "settings", "admin", "tools", "about", "pricing", "support", "roadmap", "legal", "forgot-password", "reset-password", "verify-email"}) {
            if (path.equals("/" + prefix) || path.startsWith("/" + prefix + "/")) return true;
        }
        return false;
    }

    private boolean isOnline() {
        ConnectivityManager manager = (ConnectivityManager) getSystemService(CONNECTIVITY_SERVICE);
        NetworkCapabilities capabilities = manager == null ? null : manager.getNetworkCapabilities(manager.getActiveNetwork());
        return capabilities != null && capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
            && capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED);
    }

    /** Origin verification belongs to the browser/Digital Asset Links, never a
     * hidden WebView bypass. An unavailable browser fails with its own dialog. */
    private void openWebsite(Uri uri) {
        if (!isWebsitePage(uri)) return;
        // All entry points, including a first background-access handoff, retain
        // the public navigation marker without changing device/challenge data.
        Uri.Builder connected = uri.buildUpon().clearQuery();
        for (String name : uri.getQueryParameterNames()) {
            if (!"android_app".equals(name)) {
                for (String value : uri.getQueryParameters(name)) connected.appendQueryParameter(name, value);
            }
        }
        connected.appendQueryParameter("android_app", "1");
        if (websiteLauncher == null) websiteLauncher = new TwaLauncher(this);
        websiteLauncher.launch(new TrustedWebActivityIntentBuilder(connected.build()), new QualityEnforcer(), null, null,
            TwaLauncher.getBlockedDialogFallbackStrategy("a compatible browser"));
    }

    /** Public tool intent only: a fixed route set and bounded query, not an
     * incoming page URL, credential or executable script. */
    private void receiveRoute(Intent intent) {
        Uri uri = intent == null ? null : intent.getData();
        if (uri == null || !Intent.ACTION_VIEW.equals(intent.getAction()) || !"atmoshaper".equals(uri.getScheme())
            || !"tool".equals(uri.getHost()) || uri.getPort() != -1 || uri.getUserInfo() != null) return;
        String value = uri.getQueryParameter("path");
        if (value == null || value.length() > 1024 || !value.startsWith("/") || value.startsWith("//")
            || value.matches(".*[\\\\#\\p{Cntrl}].*")) return;
        Uri route = Uri.parse(value);
        String path = route.getPath();
        if ("/chimer/".equals(path)) path = "/chimer";
        for (String allowed : new String[]{"/", "/clock", "/chimer", "/music", "/downloads", "/wellness/breathing", "/account/offline-access", "/tools/business-planner", "/tools/business-planner/income", "/tools/business-planner/break-even", "/tools/business-planner/launch-checklist", "/tools/business-planner/service-menu", "/tools/business-planner/plan-outline", "/tools/business-planner/add-on-profit"}) {
            if (allowed.equals(path)) {
                Uri.Builder canonical = new Uri.Builder().path(path);
                if ("/clock".equals(path) || "/chimer".equals(path)) {
                    if ("background".equals(route.getQueryParameter("panel"))) canonical.appendQueryParameter("panel", "background");
                    if ("music".equals(route.getQueryParameter("source"))) canonical.appendQueryParameter("source", "music");
                    if ("/music".equals(route.getQueryParameter("returnTo"))) canonical.appendQueryParameter("returnTo", "/music");
                }
                pendingRoute = canonical.build().toString();
                return;
            }
        }
    }

    private void deliverRoute() {
        if (pendingRoute == null || !isEntry() || !getLifecycle().getCurrentState().isAtLeast(Lifecycle.State.RESUMED)) return;
        // The packaged script installs its navigation listener during load.
        // A resume callback can run earlier than the first completed load.
        if (!packagedPageLoaded) return;
        String path = JSONObject.quote(pendingRoute); pendingRoute = null;
        webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('atmoshaper:native-navigation',{detail:" + path + "}));", null);
    }

    /** Only these existing public audio paths may use the native HTTP client. */
    static boolean isMedia(Uri uri) {
        String path = uri.getEncodedPath();
        return "https".equals(uri.getScheme()) && "media.atmoshaper.com".equals(uri.getHost())
            && uri.getPort() == -1 && uri.getUserInfo() == null && uri.getQuery() == null && uri.getFragment() == null
            && path != null && !path.toLowerCase(java.util.Locale.ROOT).matches(".*(%2f|%5c|%2e|\\\\|\\.\\.).*")
            && (path.startsWith("/atmosphere/generative-fm/") || path.startsWith("/atmosphere/observable-streams-vsco-adaptation/") || path.startsWith("/atmosphere/atmoshaper/v1/audio/"))
            && (path.endsWith(".json") || path.endsWith(".ogg"));
    }

    /** No redirects/cookies/credentials. Foreign content never becomes a page
     * or script; the client additionally enforces media type, byte and hash limits. */
    interface MediaConnectionOwner {
        boolean register(HttpURLConnection connection);
        boolean isCurrent(HttpURLConnection connection);
        boolean opened(HttpURLConnection connection, InputStream stream);
        void released(HttpURLConnection connection);
    }

    static WebResourceResponse download(Uri uri) throws IOException {
        return download(uri, null);
    }

    static WebResourceResponse download(Uri uri, MediaConnectionOwner owner) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(uri.toString()).openConnection();
        boolean handedOff = false;
        try {
        if (owner != null && !owner.register(connection)) throw new IOException("Playback request canceled");
        connection.setInstanceFollowRedirects(false);
        connection.setConnectTimeout(15000);
        connection.setReadTimeout(15000);
        if (owner != null && !owner.isCurrent(connection)) throw new IOException("Playback request canceled");
        if (connection.getResponseCode() != 200) { connection.disconnect(); throw new IOException("Media unavailable"); }
        if (owner != null && !owner.isCurrent(connection)) throw new IOException("Playback request canceled");
        String type = connection.getContentType();
        boolean json = uri.getPath().endsWith(".json");
        if (type == null || (json ? !type.startsWith("application/json") : !(type.startsWith("audio/") || type.startsWith("application/ogg") || type.startsWith("application/octet-stream")))) {
            connection.disconnect(); throw new IOException("Unexpected media type");
        }
        Map<String, String> headers = new HashMap<>();
        headers.put("Access-Control-Allow-Origin", "https://appassets.androidplatform.net");
        headers.put("Cache-Control", "no-store");
        if (connection.getContentLengthLong() > 0) headers.put("Content-Length", Long.toString(connection.getContentLengthLong()));
        if (owner != null && !owner.isCurrent(connection)) throw new IOException("Playback request canceled");
        InputStream stream = new FilterInputStream(connection.getInputStream()) {
            private final AtomicBoolean closing = new AtomicBoolean();
            @Override public void close() throws IOException {
                if (!closing.compareAndSet(false, true)) return;
                try { super.close(); }
                finally {
                    try { connection.disconnect(); }
                    finally { if (owner != null) owner.released(connection); }
                }
            }
        };
        if (owner != null && !owner.opened(connection, stream)) {
            stream.close();
            throw new IOException("Playback request canceled");
        }
        WebResourceResponse response = new WebResourceResponse(json ? "application/json" : "audio/ogg", json ? "utf-8" : null, 200, "OK", headers, stream);
        handedOff = true;
        return response;
        } finally {
            // Until a response owns the stream, setup failures belong here.
            if (!handedOff) {
                try { connection.disconnect(); }
                finally { if (owner != null) owner.released(connection); }
            }
        }
    }

    /** Untrusted custom-scheme input is data only. Signature, install nonce and
     * current challenge are verified in the bundled app before durable acceptance. */
    private void receiveReceipt(Intent intent) {
        Uri uri = intent == null ? null : intent.getData();
        if (uri == null || !Intent.ACTION_VIEW.equals(intent.getAction()) || !"atmoshaper".equals(uri.getScheme())
            || !"offline-access".equals(uri.getHost()) || uri.getPort() != -1 || uri.getUserInfo() != null) return;
        String receipt = uri.getQueryParameter("receipt");
        if (receipt != null && receipt.length() <= 24000 && receipt.matches("[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]+")) {
            if (!receipt.equals(pendingReceipt)) retriedQueuedReceipt = false;
            pendingReceipt = receipt;
        }
    }

    private void deliverReceipt() {
        if (pendingReceipt == null || !packagedPageLoaded || !isEntry()) return;
        String value = JSONObject.quote(pendingReceipt);
        pendingReceipt = null;
        webView.evaluateJavascript("window.atmoOfflineReceipt=" + value + ";window.dispatchEvent(new CustomEvent('atmoshaper:offline-access',{detail:" + value + "}));", null);
    }

    @Override protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        receiveReceipt(intent);
        receiveRoute(intent);
        // Do not replay a consumed return URI if Android recreates the Activity.
        intent.setData(null);
        setIntent(intent);
        deliverReceipt();
        deliverRoute();
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        if (pendingReceipt != null) {
            state.putString("offline.pendingReceipt", pendingReceipt);
            state.putBoolean("offline.retriedQueuedReceipt", retriedQueuedReceipt);
        }
        if (pendingRoute != null) state.putString("offline.pendingRoute", pendingRoute);
        // Preserve the recovery warning across repeated picker recreations,
        // including when an earlier recreation already discarded the PDF bytes.
        if (pendingDocumentId > 0) state.putInt("document.pendingId", pendingDocumentId);
        super.onSaveInstanceState(state);
    }

    @Override protected void onPostResume() {
        super.onPostResume();
        if (webView != null) webView.post(this::deliverRoute);
    }

    /** Gate the packaged profile with the native model and actual WebView package. */
    private String measuredKaleidoscopeMarker() {
        if (!"samsung".equalsIgnoreCase(Build.MANUFACTURER)) return "";
        boolean s22 = "SM-S908U1".equals(Build.MODEL) && Build.VERSION.SDK_INT == Build.VERSION_CODES.BAKLAVA;
        boolean note8 = "SM-N950U1".equals(Build.MODEL) && Build.VERSION.SDK_INT == Build.VERSION_CODES.P;
        if (!s22 && !note8) return "";
        try {
            PackageInfo webViewPackage = WebViewCompat.getCurrentWebViewPackage(this);
            if (webViewPackage == null) return "";
            if (s22 && "158.0.8127.92".equals(webViewPackage.versionName)) return S22_KALEIDOSCOPE_MARKER;
            if (note8 && "119.0.6045.67".equals(webViewPackage.versionName)) return NOTE8_KALEIDOSCOPE_MARKER;
            return "";
        } catch (RuntimeException unavailable) {
            return "";
        }
    }

    @SuppressLint("SetJavaScriptEnabled") // Executes the bundled React tools only.
    @Override
    public void onCreate(Bundle state) {
        super.onCreate(state);
        if (state != null) {
            pendingReceipt = state.getString("offline.pendingReceipt");
            retriedQueuedReceipt = state.getBoolean("offline.retriedQueuedReceipt");
        }
        if (state != null) pendingRoute = state.getString("offline.pendingRoute");
        if (state != null) pendingDocumentId = state.getInt("document.pendingId", 0);
        boolean connectedStart = state == null && Intent.ACTION_MAIN.equals(getIntent().getAction()) && isOnline();
        receiveReceipt(getIntent());
        receiveRoute(getIntent());
        getIntent().setData(null);
        // Match Clock's existing keep-awake default while these focused tools
        // are visible. Android releases this with the Activity's window.
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(0xff171616);
        webView = new WebView(this);
        root.addView(webView, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        ViewCompat.setOnApplyWindowInsetsListener(root, (view, insets) -> {
            Insets bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout());
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            return insets;
        });
        WindowInsetsControllerCompat controller = new WindowInsetsControllerCompat(getWindow(), root);
        controller.setAppearanceLightStatusBars(false);
        controller.setAppearanceLightNavigationBars(false);

        WebSettings settings = webView.getSettings();
        // Timer ownership follows the installed host, even when its WebView
        // cannot run the message listener used for legacy storage transfer.
        String kaleidoscopeMarker = measuredKaleidoscopeMarker();
        measuredS22PreviousTools = S22_KALEIDOSCOPE_MARKER.equals(kaleidoscopeMarker);
        settings.setUserAgentString(settings.getUserAgentString() + kaleidoscopeMarker + TIMER_HOST_MARKER);
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setGeolocationEnabled(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setMediaPlaybackRequiresUserGesture(true);
        settings.setBlockNetworkLoads(true);
        CookieManager.getInstance().setAcceptCookie(false);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        webView.setBackgroundColor(0xff171616);
        installDocumentPort();
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
            WebViewCompat.addWebMessageListener(webView, "AtmoShaperBackgroundAccessChanged",
                Collections.singleton("https://appassets.androidplatform.net"), (view, message, source, mainFrame, reply) -> {
                    if (!mainFrame || view != webView || !packagedPageLoaded || !isEntry()
                        || !Uri.parse("https://appassets.androidplatform.net").equals(source)
                        || backgroundAccessOwner == null) return;
                    String data = message.getData();
                    if (data != null) backgroundAccessOwner.receive(data);
                });
        }
        webView.setWebChromeClient(new WebChromeClient() {
            @Override public void onShowCustomView(View view, CustomViewCallback callback) {
                if (fullscreenView != null) { callback.onCustomViewHidden(); return; }
                fullscreenView = view;
                fullscreenCallback = callback;
                webView.setVisibility(View.GONE);
                root.addView(view, new FrameLayout.LayoutParams(-1, -1));
                new WindowInsetsControllerCompat(getWindow(), root).hide(WindowInsetsCompat.Type.systemBars());
                if (measuredS22PreviousTools) view.post(MainActivity.this::watchConvergenceDisplay);
            }
            @Override public void onHideCustomView() { closeFullscreen(); }
        });
        WebViewAssetLoader assets = new WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this)).build();
        webView.setWebViewClient(new WebViewClientCompat() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                if ("GET".equals(request.getMethod()) && isLocal(request.getUrl())) {
                    WebResourceResponse response = assets.shouldInterceptRequest(request.getUrl());
                    if (response != null) return response;
                }
                if (!request.isForMainFrame() && "GET".equals(request.getMethod()) && isMedia(request.getUrl())) {
                    try { return download(request.getUrl()); } catch (IOException ignored) { /* Explicit download retry is the UI boundary. */ }
                }
                // Never fall through to networking for a missing/untrusted asset.
                return new WebResourceResponse("text/plain", "utf-8", 404, "Not found", null, new ByteArrayInputStream(new byte[0]));
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                // Accept only this local main-frame command from the packaged entry.
                // It carries no arguments and leaves the current document intact.
                if (OPEN_TIMER.equals(uri.toString())) {
                    if (request.isForMainFrame() && "GET".equals(request.getMethod()) && isEntry()
                        && getLifecycle().getCurrentState().isAtLeast(Lifecycle.State.RESUMED)) {
                        startActivity(new Intent(MainActivity.this, NativeTimerActivity.class));
                    }
                    return true;
                }
                if (request.isForMainFrame() && isEntry() && isWebsitePage(uri)) {
                    openWebsite(uri);
                    return true;
                }
                // Explicit links to credits/help may open the system browser.
                // Foreign content never loads inside the packaged WebView.
                if (request.isForMainFrame() && request.hasGesture() && isEntry()
                    && "https".equals(uri.getScheme()) && uri.getHost() != null && uri.getUserInfo() == null) {
                    try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); }
                    catch (android.content.ActivityNotFoundException ignored) { /* No external browser installed. */ }
                    return true;
                }
                return !isLocal(request.getUrl());
            }

            @Override
            public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                packagedPageLoaded = false;
                packagedPageFailed = false;
            }

            @Override
            public void onPageCommitVisible(WebView view, String url) {
                if (view == webView && !packagedPageLoaded) retireBackgroundAccessOwner();
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceErrorCompat error) {
                if (view == webView && request.isForMainFrame()) markPackagedPageFailed();
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                if (view == webView && request.isForMainFrame()) markPackagedPageFailed();
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (view != webView) return;
                boolean newDocument = !packagedPageLoaded;
                packagedPageLoaded = !packagedPageFailed && isEntryUrl(url) && isEntry();
                if (newDocument || !packagedPageLoaded) retireBackgroundAccessOwner();
                if (!packagedPageLoaded) return;
                if (newDocument) {
                    backgroundAccessOwner = new ClockBackgroundAccessChanges.MutationOwner();
                    // A queued message from a replaced document cannot match
                    // the replacement's owner, even if its operation number repeats.
                    view.evaluateJavascript("window.atmoNativeAccessDocument="
                        + JSONObject.quote(backgroundAccessOwner.getDocumentId()), null);
                }
                deliverReceipt();
                deliverRoute();
            }

            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                if (view != webView) return true;
                destroyPackagedView();
                // Preserve an undelivered receipt through one private lifecycle retry.
                // A recurring renderer crash still exits the broken tools screen.
                if (pendingReceipt != null && !retriedQueuedReceipt) {
                    retriedQueuedReceipt = true;
                    recreate();
                } else {
                    finish();
                }
                return true;
            }
        });
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (webView == null) { finish(); return; }
                // A custom fullscreen View hides the WebView. Restore it before
                // awaiting JS callbacks, which some providers defer while hidden.
                if (fullscreenView != null) { closeFullscreen(); return; }
                // HTML fullscreen need not provide a separate custom View on
                // every WebView version. Exit the document before app history.
                webView.evaluateJavascript("(()=>{if(document.fullscreenElement){document.exitFullscreen().catch(()=>{});return true}return false})()", fullscreen -> {
                    if (isDestroyed() || webView == null) return;
                    if ("true".equals(fullscreen)) closeFullscreen();
                    else if (fullscreenView != null) closeFullscreen();
                    else if (webView.canGoBack()) webView.goBack();
                    else finish();
                });
            }
        });
        // Incoming intents/extras never choose the WebView URL or executable code.
        webView.loadUrl(ENTRY);
        if (connectedStart) webView.post(() -> openWebsite(Uri.parse("https://www.atmoshaper.com/?android_app=1")));
    }

    @Override
    protected void onDestroy() {
        if (websiteLauncher != null) websiteLauncher.destroy();
        documentWriter.shutdown();
        destroyPackagedView();
        super.onDestroy();
    }

    private void destroyPackagedView() {
        WebView previous = webView;
        webView = null;
        packagedPageLoaded = false;
        stopWatchingConvergenceDisplay();
        try {
            if (previous != null) {
                View previousFullscreen = fullscreenView;
                fullscreenView = null;
                fullscreenCallback = null;
                if (previous.getParent() instanceof FrameLayout) {
                    FrameLayout root = (FrameLayout) previous.getParent();
                    if (previousFullscreen != null) root.removeView(previousFullscreen);
                    root.removeView(previous);
                }
                previous.destroy();
            }
        } finally {
            retireBackgroundAccessOwner();
        }
    }

    private void retireBackgroundAccessOwner() {
        ClockBackgroundAccessChanges.MutationOwner owner = backgroundAccessOwner;
        backgroundAccessOwner = null;
        if (owner != null) owner.close();
    }

    private void markPackagedPageFailed() {
        packagedPageLoaded = false;
        packagedPageFailed = true;
        retireBackgroundAccessOwner();
    }
}
