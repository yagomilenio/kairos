package io.github.yagomilenio.kairos.widget;

/** Error con un mensaje corto que se puede enseñar en el widget. */
final class ApiException extends Exception {
    ApiException(String message) {
        super(message);
    }
}
