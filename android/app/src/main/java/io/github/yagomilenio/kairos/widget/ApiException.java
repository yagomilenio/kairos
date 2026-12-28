package io.github.yagomilenio.kairos.widget;

/** Error con un mensaje corto que se puede enseñar en el widget. */
final class ApiException extends Exception {
    /** El fallo puede resolverse solo en unos minutos: sin cuota o error del servidor. */
    final boolean temporary;

    /** Estado HTTP, o 0 si el fallo no viene de él. */
    final int code;

    ApiException(String message) {
        super(message);
        code = 0;
        temporary = false;
    }

    ApiException(String message, int code) {
        super(message);
        this.code = code;
        temporary = code == 429 || code >= 500;
    }
}
