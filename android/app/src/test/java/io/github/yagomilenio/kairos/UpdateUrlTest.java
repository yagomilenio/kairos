package io.github.yagomilenio.kairos;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class UpdateUrlTest {

    private static final String BASE = "https://github.com/yagomilenio/kairos/releases/download/";

    @Test
    public void admiteElApkDeUnaRelease() {
        assertTrue(UpdateUrl.isAllowed(BASE + "v1.4/kairos-1.4.apk"));
    }

    @Test
    public void rechazaOtrosOrigenes() {
        String[] urls = {
            null,
            "",
            "http://github.com/yagomilenio/kairos/releases/download/v1.4/kairos-1.4.apk",
            "https://example.com/kairos.apk",
            "https://github.com.example.com/yagomilenio/kairos/releases/download/v1/a.apk",
            "https://github.com@example.com/yagomilenio/kairos/releases/download/v1/a.apk",
            "https://github.com/otro/repo/releases/download/v1/a.apk",
            BASE + "../../../../otro/repo/releases/download/v1/a.apk",
            BASE + "%2e%2e/%2e%2e/a.apk",
            BASE + "v1\\..\\a.apk",
        };
        for (String url : urls) assertFalse(String.valueOf(url), UpdateUrl.isAllowed(url));
    }
}
