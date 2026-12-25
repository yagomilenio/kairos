package io.github.yagomilenio.kairos;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertThrows;
import static org.junit.Assert.assertTrue;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import org.junit.Test;

public class DownloadTest {

    @Test
    public void sinCancelarCopiaTodoYAbre() throws IOException {
        Download download = new Download();
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] data = {1, 2, 3};
        download.copy(new ByteArrayInputStream(data), out);
        assertArrayEquals(data, out.toByteArray());
        assertTrue(download.unlessCancelled(() -> {}));
    }

    @Test
    public void canceladaNoCopiaNiAbre() {
        Download download = new Download();
        download.cancel();
        assertThrows(IOException.class, () -> download.copy(new ByteArrayInputStream(new byte[] {1}), new ByteArrayOutputStream()));
        boolean[] opened = {false};
        assertFalse(download.unlessCancelled(() -> opened[0] = true));
        assertFalse(opened[0]);
    }
}
