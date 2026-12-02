package com.infiniteworlds.rpg;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.util.Base64;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.Locale;

public final class MainActivity extends Activity {
    private static final String APP_HOST = "appassets.androidplatform.net";
    private static final int OPEN_SAVE = 101;
    private static final int WRITE_SAVE = 102;
    private static final int MAX_SAVE_BYTES = 32 * 1024 * 1024;

    private WebView web;
    private ValueCallback<Uri[]> pendingImport;
    private byte[] pendingExport;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(16, 20, 30));
        setContentView(web);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setSupportMultipleWindows(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        web.addJavascriptInterface(new SaveBridge(), "IWAndroid");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                return !request.isForMainFrame() || !isAppAsset(uri);
            }

            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (isAppAsset(uri)) return localAsset(uri);
                String scheme = uri.getScheme();
                if ("https".equals(scheme)) return null;
                if ("http".equals(scheme) && ("localhost".equals(uri.getHost()) || "127.0.0.1".equals(uri.getHost()))) return null;
                return missing();
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                                                        FileChooserParams params) {
                if (pendingImport != null) pendingImport.onReceiveValue(null);
                pendingImport = callback;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("*/*");
                try {
                    startActivityForResult(intent, OPEN_SAVE);
                } catch (ActivityNotFoundException error) {
                    pendingImport = null;
                    callback.onReceiveValue(null);
                    message("Системный выбор файла недоступен.");
                }
                return true;
            }
        });
        web.loadUrl("https://" + APP_HOST + "/");
    }

    private static boolean isAppAsset(Uri uri) {
        return "https".equals(uri.getScheme()) && APP_HOST.equals(uri.getHost()) && uri.getPort() == -1;
    }

    private WebResourceResponse localAsset(Uri uri) {
        String path = uri.getPath();
        if (path == null || path.equals("/")) path = "/index.html";
        if (!path.matches("/[a-zA-Z0-9._/-]+") || path.contains("..")) return missing();
        String type = mime(path);
        if (type == null) return missing();
        String encoding = type.startsWith("image/") ? null : "utf-8";
        try {
            return new WebResourceResponse(type, encoding, 200, "OK",
                Collections.singletonMap("X-Content-Type-Options", "nosniff"),
                getAssets().open("game" + path));
        } catch (IOException error) {
            return missing();
        }
    }

    private static String mime(String path) {
        String lower = path.toLowerCase(Locale.ROOT);
        if (lower.endsWith(".html")) return "text/html";
        if (lower.endsWith(".js")) return "text/javascript";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".webp")) return "image/webp";
        if (lower.endsWith(".webmanifest")) return "application/manifest+json";
        return null;
    }

    private static WebResourceResponse missing() {
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found",
            Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
    }

    private void message(String text) {
        Toast.makeText(this, text, Toast.LENGTH_SHORT).show();
    }

    private final class SaveBridge {
        @JavascriptInterface public void exportSave(String filename, String json) {
            if (json == null || json.length() > MAX_SAVE_BYTES) return;
            final byte[] data = json.getBytes(StandardCharsets.UTF_8);
            if (data.length > MAX_SAVE_BYTES) return;
            chooseDestination(filename, data, "application/json", "infinite-worlds.json");
        }

        @JavascriptInterface public boolean exportBinarySave(String filename, String encoded) {
            if (encoded == null || encoded.length() > ((MAX_SAVE_BYTES + 2L) / 3) * 4) return false;
            final byte[] data;
            try {
                data = Base64.decode(encoded, Base64.NO_WRAP);
            } catch (IllegalArgumentException error) {
                return false;
            }
            if (data.length < 2 || data.length > MAX_SAVE_BYTES || data[0] != 0x1f || (data[1] & 0xff) != 0x8b) return false;
            chooseDestination(filename, data, "application/gzip", "infinite-worlds.json.gz");
            return true;
        }

        private void chooseDestination(String filename, byte[] data, String mime, String fallback) {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    if (pendingExport != null) return;
                    pendingExport = data;
                    Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                    intent.addCategory(Intent.CATEGORY_OPENABLE);
                    intent.setType(mime);
                    intent.putExtra(Intent.EXTRA_TITLE, filename != null && filename.matches("[a-zA-Z0-9.-]+")
                        ? filename : fallback);
                    try {
                        startActivityForResult(intent, WRITE_SAVE);
                    } catch (ActivityNotFoundException error) {
                        pendingExport = null;
                        message("Системный выбор папки недоступен.");
                    }
                }
            });
        }
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent result) {
        super.onActivityResult(requestCode, resultCode, result);
        Uri uri = resultCode == RESULT_OK && result != null ? result.getData() : null;
        if (requestCode == OPEN_SAVE && pendingImport != null) {
            pendingImport.onReceiveValue(uri == null ? null : new Uri[] { uri });
            pendingImport = null;
        }
        if (requestCode == WRITE_SAVE) {
            byte[] data = pendingExport;
            pendingExport = null;
            if (uri == null || data == null) return;
            new Thread(new Runnable() {
                @Override public void run() {
                    try (OutputStream stream = getContentResolver().openOutputStream(uri, "wt")) {
                        if (stream == null) throw new IOException("Missing document");
                        stream.write(data);
                        showExportResult("Сохранение экспортировано.");
                    } catch (IOException | SecurityException error) {
                        showExportResult("Не удалось записать файл сохранения.");
                    }
                }
            }, "iw-save-export").start();
        }
    }

    private void showExportResult(final String text) {
        runOnUiThread(new Runnable() {
            @Override public void run() {
                message(text);
            }
        });
    }

    @Override protected void onDestroy() {
        if (pendingImport != null) pendingImport.onReceiveValue(null);
        pendingImport = null;
        if (web != null) {
            web.removeJavascriptInterface("IWAndroid");
            web.destroy();
        }
        super.onDestroy();
    }
}
