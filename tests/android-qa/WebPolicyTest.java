package com.infiniteworlds.rpg;
public final class WebPolicyTest {
    private static int checks;
    private static void check(boolean ok) { checks++; if (!ok) throw new AssertionError("check " + checks); }
    public static void main(String[] args) {
        check(WebPolicy.asset("https",WebPolicy.APP_HOST,-1,null));
        check(!WebPolicy.asset("https",WebPolicy.APP_HOST,443,null));
        check(!WebPolicy.asset("https",WebPolicy.APP_HOST,-1,"user"));
        check(!WebPolicy.asset("http",WebPolicy.APP_HOST,-1,null));
        check(!WebPolicy.asset("https",WebPolicy.APP_HOST+".example",-1,null));
        check(WebPolicy.entry("/",null)); check(WebPolicy.entry("/index.html",null));
        check(!WebPolicy.entry("/game/ai.js",null)); check(!WebPolicy.entry("/","q"));
        for (String scheme:new String[]{"file","javascript","data","content","blob","ftp"}) check(!WebPolicy.connection(scheme,"localhost",null));
        check(WebPolicy.connection("https","model.example",null)); check(WebPolicy.connection("http","localhost",null));
        check(!WebPolicy.connection("https",WebPolicy.APP_HOST,null));
        check(!WebPolicy.connection("https","APPASSETS.ANDROIDPLATFORM.NET",null));
        check(!WebPolicy.connection("https",WebPolicy.APP_HOST+".",null));
        check(!WebPolicy.connection("https","",null));
        check(WebPolicy.connection("http","127.0.0.1",null)); check(!WebPolicy.connection("http","127.0.0.1.example",null));
        check(!WebPolicy.connection("http","192.168.1.1",null)); check(!WebPolicy.connection("https","model.example","user"));
        check(WebPolicy.CSP.contains("script-src 'self';")); check(WebPolicy.CSP.contains("frame-src 'none';"));
        check(!WebPolicy.CSP.contains("unsafe-eval"));
        System.out.println("PASS WebPolicy: "+checks+" checks (JVM, no Android)");
    }
}
