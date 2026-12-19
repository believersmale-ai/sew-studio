package com.sewsiness.replica;

public final class StudioOriginTest {
    private static void expected(boolean condition, String name) {
        if (!condition) throw new AssertionError(name);
    }
    public static void main(String[] args) {
        for (String url : new String[]{
            "https://www.sewsiness.com/app", "https://www.sewsiness.com/app?mode=register",
            "https://WWW.Sewsiness.com:443/forgot-password", "https://www.sewsiness.com/reset-password?token=fixture"
        }) expected(StudioOrigin.isStudio(url), url);
        for (String url : new String[]{
            "http://www.sewsiness.com/app","https://www.sewsiness.com.evil.example/app",
            "https://www.sewsiness.com@evil.example/app","https://user@www.sewsiness.com/app",
            "https://www.sewsiness.com:444/app","javascript:alert(1)","file:///app",
            "content://www.sewsiness.com/app","//www.sewsiness.com/app","https://www.sewsiness.com\\@other.example/app"
        }) expected(!StudioOrigin.isStudio(url), url);
        expected(!StudioOrigin.isStudio(null), "null");
        expected(StudioOrigin.isExternalHttps("https://example.org/help"), "allow ordinary HTTPS outside the app");
        expected(!StudioOrigin.isExternalHttps("intent://example.org"), "never execute an intent link");
        expected(!StudioOrigin.isExternalHttps("https://a:b@example.org"), "reject URLs with credentials");
        System.out.println("Studio entry, exact HTTPS host and external link policy passed.");
    }
}
