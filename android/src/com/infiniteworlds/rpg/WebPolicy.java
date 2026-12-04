package com.infiniteworlds.rpg;

/** Bundled scripts only; HTTPS and loopback HTTP connections for configured model APIs. */
public final class WebPolicy {
    private WebPolicy() {}
    public static final String APP_HOST = "appassets.androidplatform.net";
    public static final String CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src https: http://localhost:* http://127.0.0.1:*; frame-src 'none'; child-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
    public static boolean asset(String scheme, String host, int port, String userInfo) {
        return "https".equals(scheme) && APP_HOST.equals(host) && port == -1 && userInfo == null;
    }
    public static boolean entry(String path, String query) {
        return query == null && (path == null || path.isEmpty() || "/".equals(path) || "/index.html".equals(path));
    }
    public static boolean connection(String scheme, String host, String userInfo) {
        // Reserved app origin must never fall back to a real network request.
        if (host == null || host.isEmpty() || APP_HOST.equalsIgnoreCase(host) || (APP_HOST + ".").equalsIgnoreCase(host)) return false;
        return userInfo == null && ("https".equals(scheme) || ("http".equals(scheme) && ("localhost".equals(host) || "127.0.0.1".equals(host))));
    }
}
