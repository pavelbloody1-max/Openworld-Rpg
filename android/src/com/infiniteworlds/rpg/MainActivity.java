package com.infiniteworlds.rpg;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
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
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.HashMap;
import java.util.Map;
import java.util.Locale;

public final class MainActivity extends Activity {
    private static final String APP_HOST = WebPolicy.APP_HOST;
    private static final int OPEN_SAVE = 101;
    private static final int MAX_SAVE_BYTES = 32 * 1024 * 1024;

    private WebView web;
    private ValueCallback<Uri[]> pendingImport;
    private static ExportSession processExports;
    private ExportSession exports;
    private int ownedExport = -1;

    private synchronized static ExportSession exportSession(SharedPreferences prefs) {
        if (processExports == null) {
            processExports = new ExportSession((code, status) -> prefs.edit().putInt("code", code).putString("status", status).commit(),
                prefs.getInt("code", 0), prefs.getString("status", "idle"));
        }
        return processExports;
    }

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        exports = exportSession(getApplicationContext().getSharedPreferences("iw-export-status", MODE_PRIVATE));
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(16, 20, 30));
        setContentView(web);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowFileAccessFromFileURLs(false);
        settings.setAllowUniversalAccessFromFileURLs(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        settings.setSupportMultipleWindows(false);
        // Legacy loopback model connections remain supported; CSP restricts HTTP and executable sources.
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_COMPATIBILITY_MODE);
        web.addJavascriptInterface(new SaveBridge(), "IWAndroid");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                return !request.isForMainFrame() || !isEntry(uri);
            }

            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (request.isForMainFrame() && !isEntry(uri)) return missing();
                if (isAppAsset(uri)) return localAsset(uri);
                if (WebPolicy.connection(uri.getScheme(), uri.getHost(), uri.getUserInfo())) return null;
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
        if (exports.snapshot().endsWith(":unknown")) message("Результат предыдущего экспорта неизвестен. Проверьте файл перед повтором.");
    }

    private static boolean isAppAsset(Uri uri) {
        return WebPolicy.asset(uri.getScheme(), uri.getHost(), uri.getPort(), uri.getUserInfo());
    }

    private static boolean isEntry(Uri uri) {
        return isAppAsset(uri) && WebPolicy.entry(uri.getPath(), uri.getQuery());
    }

    private WebResourceResponse localAsset(Uri uri) {
        String path = uri.getPath();
        if (path == null || path.equals("/")) path = "/index.html";
        if (!path.matches("/[a-zA-Z0-9._/-]+") || path.contains("..")) return missing();
        String type = mime(path);
        if (type == null) return missing();
        String encoding = type.startsWith("image/") ? null : "utf-8";
        try {
            Map<String,String> headers = new HashMap<>();
            headers.put("X-Content-Type-Options", "nosniff");
            headers.put("Content-Security-Policy", WebPolicy.CSP);
            return new WebResourceResponse(type, encoding, 200, "OK", headers,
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
        // true means accepted, never that a document was successfully written.
        @JavascriptInterface public boolean exportSave(String filename, String json) {
            final int id = reserveExport();
            if (id < 0) return false;
            if (json == null || json.length() > MAX_SAVE_BYTES) return invalidExport(id);
            final byte[] data = json.getBytes(StandardCharsets.UTF_8);
            if (data.length > MAX_SAVE_BYTES) return invalidExport(id);
            return chooseDestination(id, filename, data, "application/json", "infinite-worlds.json");
        }

        @JavascriptInterface public boolean exportBinarySave(String filename, String encoded) {
            final int id = reserveExport();
            if (id < 0) return false;
            if (encoded == null || encoded.length() > ((MAX_SAVE_BYTES + 2L) / 3) * 4) return invalidExport(id);
            final byte[] data;
            try {
                data = Base64.decode(encoded, Base64.NO_WRAP);
            } catch (IllegalArgumentException error) {
                return invalidExport(id);
            }
            if (data.length < 2 || data.length > MAX_SAVE_BYTES || data[0] != 0x1f || (data[1] & 0xff) != 0x8b) return invalidExport(id);
            return chooseDestination(id, filename, data, "application/gzip", "infinite-worlds.json.gz");
        }

        @JavascriptInterface public String getExportStatus() { return exports.snapshot(); }
        // UI must require explicit user acknowledgement of the uncertainty before calling.
        @JavascriptInterface public boolean acknowledgeExportUnknown() { return exports.acknowledgeUnknown(); }

        private int reserveExport() {
            int id = exports.reserve();
            if (id < 0) showExportResult("Экспорт не принят: операция занята, результат неизвестен или журнал недоступен.");
            return id;
        }

        private boolean invalidExport(int id) {
            exports.reject(id);
            showExportResult("Не удалось принять файл сохранения.");
            return false;
        }

        private boolean chooseDestination(int id, String filename, byte[] data, String mime, String fallback) {
            if (!exports.prepare(id, data)) {
                showExportResult("Не удалось зарегистрировать экспорт. Проверьте статус операции.");
                return false;
            }
            runOnUiThread(() -> {
                if (!exports.waiting(id)) return;
                if (isDestroyed() || isFinishing()) {
                    exports.abandon(id);
                    return;
                }
                ownedExport = id;
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType(mime);
                intent.putExtra(Intent.EXTRA_TITLE, filename != null && filename.length() <= 160 && filename.matches("[a-zA-Z0-9.-]+")
                    ? filename : fallback);
                try {
                    startActivityForResult(intent, id);
                } catch (ActivityNotFoundException | SecurityException error) {
                    exports.cancel(id, true);
                    message("Системный выбор папки недоступен.");
                }
            });
            return true;
        }
    }

    @Override protected void onActivityResult(int requestCode, int resultCode, Intent result) {
        super.onActivityResult(requestCode, resultCode, result);
        Uri uri = resultCode == RESULT_OK && result != null ? result.getData() : null;
        if (requestCode == OPEN_SAVE && pendingImport != null) {
            pendingImport.onReceiveValue(uri == null || !"content".equals(uri.getScheme()) ? null : new Uri[] { uri });
            pendingImport = null;
        }
        if (!exports.waiting(requestCode)) return;
        if (uri == null) {
            exports.cancel(requestCode, resultCode == RESULT_OK);
            message(resultCode == RESULT_OK ? "Не получен файл назначения." : "Экспорт отменён.");
            return;
        }
        if (!"content".equals(uri.getScheme())) {
            exports.cancel(requestCode, true);
            message("Недопустимый адрес файла назначения.");
            return;
        }
        byte[] data = exports.beginWrite(requestCode);
        if (data == null) {
            message("Не удалось начать запись файла. Проверьте статус операции.");
            return;
        }
        new Thread(() -> {
            boolean ok = ExportSession.write(() -> getContentResolver().openOutputStream(uri, "wt"), data);
            boolean recorded = exports.finish(requestCode, ok);
            showExportResult(!recorded ? "Результат экспорта неизвестен. Проверьте файл."
                : ok ? "Сохранение экспортировано." : "Не удалось записать файл сохранения. Файл может быть неполным.");
        }, "iw-save-export").start();
    }

    private void showExportResult(final String text) {
        runOnUiThread(new Runnable() {
            @Override public void run() {
                if (!isDestroyed()) message(text);
            }
        });
    }

    @Override protected void onDestroy() {
        if (isFinishing() && exports != null) exports.abandon(ownedExport);
        if (pendingImport != null) pendingImport.onReceiveValue(null);
        pendingImport = null;
        if (web != null) {
            web.removeJavascriptInterface("IWAndroid");
            web.destroy();
        }
        super.onDestroy();
    }
}
