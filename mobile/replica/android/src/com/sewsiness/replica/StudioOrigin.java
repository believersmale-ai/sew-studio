package com.sewsiness.replica;

import java.net.URI;
import java.net.URISyntaxException;

final class StudioOrigin {
    static final String STUDIO_START = "https://www.sewsiness.com/app";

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

    static boolean isStudio(String raw) {
        URI uri = checkedHttps(raw);
        return uri != null && "www.sewsiness.com".equalsIgnoreCase(uri.getHost())
                && (uri.getPort() == -1 || uri.getPort() == 443);
    }

    static boolean isExternalHttps(String raw) {
        return checkedHttps(raw) != null && !isStudio(raw);
    }
}
