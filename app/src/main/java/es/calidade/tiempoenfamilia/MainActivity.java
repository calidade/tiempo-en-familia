package es.calidade.tiempoenfamilia;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Map;

public final class MainActivity extends Activity {
    private static final String HOST = "appassets.androidplatform.net";
    private static final String HOME = "https://" + HOST + "/index.html";
    private static final int IMPORT_PLAN = 1;
    private static final int EXPORT_PLAN = 2;
    private static final Map<String, String> ASSETS = Map.of(
            "/index.html", "text/html",
            "/app.js", "text/javascript",
            "/style.css", "text/css",
            "/privacidad.html", "text/html");
    private WebView webView;
    private ValueCallback<Uri[]> chooseFile;
    private String pendingExport;

    @SuppressLint("SetJavaScriptEnabled")
    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        if (saved != null) pendingExport = saved.getString("pendingExport");
        webView = new WebView(this);
        webView.setBackgroundColor(Color.rgb(244, 241, 231));
        webView.getSettings().setJavaScriptEnabled(true);
        webView.getSettings().setDomStorageEnabled(true);
        webView.getSettings().setAllowFileAccess(false);
        webView.getSettings().setAllowContentAccess(true);
        webView.getSettings().setJavaScriptCanOpenWindowsAutomatically(false);
        webView.addJavascriptInterface(new PlannerActions(), "AndroidPlanner");
        webView.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(
                    WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String mime = ASSETS.get(uri.getPath() == null ? "" : uri.getPath());
                if (isLocal(uri) && mime != null) {
                    try {
                        return new WebResourceResponse(mime, "UTF-8", 200, "OK",
                                Map.of("Content-Security-Policy",
                                     "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; "
                                     + "img-src 'self' data:; base-uri 'none'; form-action 'none'"),
                                getAssets().open(uri.getPath().substring(1)));
                    } catch (IOException ignored) {
                        // Return an empty response for unavailable resources.
                    }
                }
                return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                        Map.of(), new ByteArrayInputStream(new byte[0]));
            }

            @Override public boolean shouldOverrideUrlLoading(
                    WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (request.isForMainFrame() && isLocal(uri)
                        && ("/index.html".equals(uri.getPath()) || "/privacidad.html".equals(uri.getPath()))) {
                    return false;
                }
                if (request.isForMainFrame() && request.hasGesture() && "https".equals(uri.getScheme())) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, uri));
                    } catch (ActivityNotFoundException ignored) {
                        notifyUser("No hay un navegador disponible.");
                    }
                }
                return true;
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                    FileChooserParams params) {
                if (chooseFile != null) chooseFile.onReceiveValue(null);
                chooseFile = callback;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("*/*")
                        .putExtra(Intent.EXTRA_MIME_TYPES,
                                new String[]{"application/json", "text/plain", "application/octet-stream"});
                try {
                    startActivityForResult(intent, IMPORT_PLAN);
                } catch (ActivityNotFoundException ignored) {
                    chooseFile = null;
                    callback.onReceiveValue(null);
                    notifyUser("No se pudo abrir el selector de archivos.");
                }
                return true;
            }
        });

        webView.setOnApplyWindowInsetsListener((view, insets) -> {
            if (android.os.Build.VERSION.SDK_INT >= 30) {
                android.graphics.Insets bars = insets.getInsets(
                        WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout()
                        | WindowInsets.Type.ime());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            } else {
                view.setPadding(insets.getSystemWindowInsetLeft(), insets.getSystemWindowInsetTop(),
                        insets.getSystemWindowInsetRight(), insets.getSystemWindowInsetBottom());
            }
            return insets;
        });
        setContentView(webView);
        if (android.os.Build.VERSION.SDK_INT >= 33) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(
                    android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::goBack);
        }
        if (saved == null || webView.restoreState(saved) == null) webView.loadUrl(HOME);
    }

    private static boolean isLocal(Uri uri) {
        return "https".equals(uri.getScheme()) && HOST.equals(uri.getAuthority());
    }

    @Override public void onBackPressed() {
        goBack();
    }

    private void goBack() {
        if (webView.canGoBack()) {
            webView.goBack();
            return;
        }
        webView.evaluateJavascript(
                "typeof page === 'function' && !document.getElementById('guide').hidden"
                        + " ? (page('plan'), true) : false",
                showingGuide -> { if (!"true".equals(showingGuide)) finish(); });
    }

    @Override protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        out.putString("pendingExport", pendingExport);
        webView.saveState(out);
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
        if (request == IMPORT_PLAN && chooseFile != null) {
            ValueCallback<Uri[]> callback = chooseFile;
            chooseFile = null;
            callback.onReceiveValue(uri == null ? null : new Uri[]{uri});
        } else if (request == EXPORT_PLAN) {
            String json = pendingExport;
            pendingExport = null;
            if (uri == null || json == null) return;
            try (OutputStream stream = getContentResolver().openOutputStream(uri, "wt")) {
                if (stream == null) throw new IOException("No output stream");
                stream.write(json.getBytes(StandardCharsets.UTF_8));
                notifyUser("Copia guardada.");
            } catch (IOException | SecurityException error) {
                notifyUser("No se pudo guardar la copia.");
            }
        }
    }

    private void notifyUser(String message) {
        Toast.makeText(this, message, Toast.LENGTH_SHORT).show();
    }

    private final class PlannerActions {
        @JavascriptInterface public void exportPlan(String json) {
            runOnUiThread(() -> {
                if (pendingExport != null) return;
                pendingExport = json;
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                        .addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("application/json")
                        .putExtra(Intent.EXTRA_TITLE, "plan-familiar.json");
                try {
                    startActivityForResult(intent, EXPORT_PLAN);
                } catch (ActivityNotFoundException ignored) {
                    pendingExport = null;
                    notifyUser("No se pudo abrir el selector de archivos.");
                }
            });
        }

        @JavascriptInterface public void printPlan() {
            runOnUiThread(() -> {
                PrintManager manager = getSystemService(PrintManager.class);
                if (manager == null) {
                    notifyUser("La impresión no está disponible.");
                    return;
                }
                manager.print("Plan familiar", webView.createPrintDocumentAdapter("Plan familiar"),
                        new PrintAttributes.Builder().setMediaSize(PrintAttributes.MediaSize.ISO_A4).build());
            });
        }
    }
}
