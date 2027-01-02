package com.sewsiness.replica;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.webkit.CookieManager;
import android.webkit.GeolocationPermissions;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

/**
 * A separately installed window for the existing studio. The web app owns
 * authentication; no native code handles a password or adds a JS interface.
 */
public final class StudioActivity extends Activity {
    private static final int FILE_REQUEST = 701;
    private WebView studio;
    private LinearLayout fallback;
    private ValueCallback<Uri[]> picker;
    private String retryUrl = StudioOrigin.STUDIO_START;
    private boolean failed;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(255,249,250));
        // Keep the system bars off the sign-in form on edge-to-edge Android devices.
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                    insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            return insets;
        });

        studio = new WebView(this);
        studio.setBackgroundColor(Color.WHITE);
        WebView.setWebContentsDebuggingEnabled(false);
        configureWebView();
        root.addView(studio, new FrameLayout.LayoutParams(-1, -1));
        fallback = createFallback();
        root.addView(fallback, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        // Restore only the last first-party URL, not browser history or form values.
        if (state != null && StudioOrigin.isStudio(state.getString("studio-url"))) {
            retryUrl = state.getString("studio-url");
        }
        openStudio(retryUrl);
    }

    private LinearLayout createFallback() {
        LinearLayout content = new LinearLayout(this);
        content.setOrientation(LinearLayout.VERTICAL);
        content.setGravity(Gravity.CENTER);
        int spacing = (int) (24 * getResources().getDisplayMetrics().density);
        content.setPadding(spacing, spacing, spacing, spacing);
        content.setBackgroundColor(Color.rgb(255,249,250));
        TextView message = new TextView(this);
        message.setGravity(Gravity.CENTER);
        message.setTextColor(Color.rgb(53,18,29));
        message.setTextSize(18);
        message.setText(R.string.connection_error);
        message.setAccessibilityLiveRegion(View.ACCESSIBILITY_LIVE_REGION_POLITE);
        content.addView(message);
        Button retry = new Button(this);
        retry.setText(R.string.retry);
        retry.setOnClickListener(view -> openStudio(retryUrl));
        content.addView(retry);
        content.setVisibility(View.GONE);
        return content;
    }

    private void configureWebView() {
        WebSettings settings = studio.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        settings.setGeolocationEnabled(false);
        if (Build.VERSION.SDK_INT >= 26) settings.setSafeBrowsingEnabled(true);
        CookieManager cookies = CookieManager.getInstance();
        cookies.setAcceptCookie(true);
        cookies.setAcceptThirdPartyCookies(studio, false);
        studio.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!request.isForMainFrame()) return false;
                return handleNavigation(request.getUrl().toString(), request.hasGesture());
            }
            @Override public boolean shouldOverrideUrlLoading(WebView view, String url) {
                // The older callback doesn't expose whether a person tapped a link.
                return handleNavigation(url, false);
            }
            @Override public void onPageStarted(WebView view, String url, android.graphics.Bitmap favicon) {
                if (!StudioOrigin.isStudio(url)) {
                    view.stopLoading();
                    if (StudioOrigin.isPublicSiteUrl(url)) returnToStudio();
                    else showFailure();
                    return;
                }
                retryUrl = url;
            }
            @Override public void doUpdateVisitedHistory(WebView view, String url, boolean reload) {
                // The site can change routes without loading a new document.
                if (StudioOrigin.isPublicSiteUrl(url)) returnToStudio();
            }
            @Override public void onPageFinished(WebView view, String url) {
                if (!failed && StudioOrigin.isStudio(url)) {
                    studio.setVisibility(View.VISIBLE);
                    fallback.setVisibility(View.GONE);
                }
            }
            @Override public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) showFailure();
            }
            @Override public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse response) {
                if (request.isForMainFrame() && response.getStatusCode() >= 500) showFailure();
            }
        });
        studio.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest request) {
                request.deny();
            }
            @Override public void onGeolocationPermissionsShowPrompt(String origin, GeolocationPermissions.Callback callback) {
                callback.invoke(origin, false, false);
            }
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> result, FileChooserParams params) {
                if (!StudioOrigin.isStudio(view.getUrl())) return false;
                if (picker != null) picker.onReceiveValue(null);
                picker = result;
                try {
                    startActivityForResult(params.createIntent(), FILE_REQUEST);
                } catch (ActivityNotFoundException error) {
                    picker = null;
                    result.onReceiveValue(null);
                }
                return true;
            }
        });
    }

    private boolean handleNavigation(String url, boolean tapped) {
        if (StudioOrigin.isStudio(url)) return false;
        if (tapped && StudioOrigin.isExternalHttps(url)) {
            try {
                Intent external = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                external.addCategory(Intent.CATEGORY_BROWSABLE);
                startActivity(external);
            } catch (ActivityNotFoundException ignored) { /* No browser installed. */ }
        }
        return true;
    }

    private void returnToStudio() {
        studio.setVisibility(View.INVISIBLE);
        studio.post(() -> {
            if (!isFinishing() && !isDestroyed() && StudioOrigin.isPublicSiteUrl(studio.getUrl())) {
                openStudio(StudioOrigin.STUDIO_START);
            } else if (!failed && !isFinishing() && !isDestroyed()) {
                studio.setVisibility(View.VISIBLE);
            }
        });
    }

    private void openStudio(String url) {
        failed = false;
        studio.setVisibility(View.VISIBLE);
        fallback.setVisibility(View.GONE);
        studio.loadUrl(StudioOrigin.launchUrl(url));
    }

    private void showFailure() {
        failed = true;
        studio.setVisibility(View.INVISIBLE);
        fallback.setVisibility(View.VISIBLE);
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == FILE_REQUEST && picker != null) {
            ValueCallback<Uri[]> chosen = picker;
            picker = null;
            chosen.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
        }
    }

    @Override public void onBackPressed() {
        if (!failed && studio.canGoBack()) studio.goBack();
        else super.onBackPressed();
    }

    @Override protected void onPause() {
        CookieManager.getInstance().flush();
        super.onPause();
    }

    @Override protected void onSaveInstanceState(Bundle state) {
        if (StudioOrigin.isStudio(retryUrl)) state.putString("studio-url", retryUrl);
        super.onSaveInstanceState(state);
    }

    @Override protected void onDestroy() {
        if (picker != null) { picker.onReceiveValue(null); picker = null; }
        studio.stopLoading();
        studio.destroy();
        super.onDestroy();
    }
}
