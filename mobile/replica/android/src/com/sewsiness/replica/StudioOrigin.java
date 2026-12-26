package com.sewsiness.replica;

import java.net.URI;
import java.net.URISyntaxException;

final class StudioOrigin {
    static final String STUDIO_START = "https://www.sewsiness.com/studio";

    private StudioOrigin() {}

    private static URI checkedHttps(String raw) {
        if (raw == null) return null;
        try {
            URI uri = new URI(raw);
            if (!"https".equalsIgnoreCase(uri.getScheme()) || uri.getHost() == null
                    || uri.getRawUserInfo() != null) return null;
            return uri;
        } catch (URISyntaxException badLink) {
            return null;
        }
    }

    private static boolean isSewsiness(URI uri) {
        return uri != null && "www.sewsiness.com".equalsIgnoreCase(uri.getHost())
                && (uri.getPort() == -1 || uri.getPort() == 443);
    }

    private static boolean isPublicPage(URI uri) {
        String path = uri.normalize().getPath();
        if (path == null) return false;
        path = path.replaceAll("/+$", "");
        if (path.isEmpty() || "/academy".equals(path)) return true;
        for (String root : new String[]{"/our-story", "/ready-to-wear", "/training",
                "/privacy", "/terms", "/verify-certificate"}) {
            if (path.equals(root) || path.startsWith(root + "/")) return true;
        }
        return false;
    }

    static boolean isPublicSiteUrl(String raw) {
        URI uri = checkedHttps(raw);
        return isSewsiness(uri) && isPublicPage(uri);
    }

    static boolean isStudio(String raw) {
        URI uri = checkedHttps(raw);
        return isSewsiness(uri) && !isPublicPage(uri);
    }

    static boolean isExternalHttps(String raw) {
        return checkedHttps(raw) != null && !isStudio(raw);
    }

    static String launchUrl(String saved) {
        if (!isStudio(saved) || "https://www.sewsiness.com/app".equals(saved)) return STUDIO_START;
        return saved;
    }
}
