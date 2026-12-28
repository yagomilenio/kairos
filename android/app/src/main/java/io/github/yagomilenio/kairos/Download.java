package io.github.yagomilenio.kairos;

import io.github.yagomilenio.kairos.widget.L;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;

/** Descarga cancelable: una vez cancelada no se copia más ni se abre el instalador. */
final class Download {

    private volatile boolean cancelled;

    private Runnable abort;

    synchronized void cancel() {
        cancelled = true;
        if (abort != null) abort.run();
    }

    /** Cómo cortar la conexión en curso, para no esperar a que venza una lectura parada. */
    synchronized void onCancel(Runnable action) {
        abort = action;
        if (cancelled) action.run();
    }

    boolean isCancelled() {
        return cancelled;
    }

    void copy(InputStream in, OutputStream out) throws IOException {
        byte[] buffer = new byte[64 * 1024];
        int read;
        while (!cancelled && (read = in.read(buffer)) != -1) out.write(buffer, 0, read);
        if (cancelled) throw new IOException(L.tr("Descarga cancelada", "Download cancelled"));
    }

    /** Ejecuta la acción solo si no se ha cancelado; cancel() no puede colarse en medio. */
    synchronized boolean unlessCancelled(Runnable action) {
        if (cancelled) return false;
        action.run();
        return true;
    }
}
