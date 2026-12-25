package io.github.yagomilenio.kairos.widget;

/** Error con un mensaje corto que se puede enseñar en el widget. */
final class ApiException extends Exception {
    /** El fallo puede resolverse solo en unos minutos: sin cuota o error del servidor. */
    final boolean temporary;

    ApiException(String message) {
        super(message);
        temporary = false;
    }

    ApiException(String message, int code) {
        super(message);
        temporary = code == 429 || code >= 500;
    }
}
