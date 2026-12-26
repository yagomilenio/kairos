package io.github.yagomilenio.kairos;

/** Origen admitido para el APK de una actualización. */
final class UpdateUrl {

    private static final String RELEASES = "https://github.com/yagomilenio/kairos/releases/download/";

    private UpdateUrl() {}

    static boolean isAllowed(String url) {
        // Sin "..", "%" ni barras invertidas, la ruta no puede salirse de las releases del repositorio.
        return url != null && url.startsWith(RELEASES) && !url.contains("..") && !url.contains("%") && !url.contains("\\");
    }
}
