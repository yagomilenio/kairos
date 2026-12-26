package io.github.yagomilenio.kairos;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Actualización de la app: la web comprueba la última release de GitHub y, si hay una
 * nueva, aquí se descarga el APK y se abre el instalador de Android. La confirmación
 * final siempre la da el usuario en la pantalla del sistema.
 */
@CapacitorPlugin(name = "Updater")
public class Updater extends Plugin {

    private volatile Download current;

    @PluginMethod
    public void cancel(PluginCall call) {
        Download download = current;
        if (download != null) download.cancel();
        call.resolve();
    }

    @PluginMethod
    public void version(PluginCall call) {
        try {
            PackageInfo info = getContext().getPackageManager().getPackageInfo(getContext().getPackageName(), 0);
            JSObject result = new JSObject();
            result.put("versionName", info.versionName);
            result.put("versionCode", Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? info.getLongVersionCode() : info.versionCode);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("No se pudo leer la versión instalada", e);
        }
    }

    @PluginMethod
    public void install(PluginCall call) {
        String url = call.getString("url");
        if (!UpdateUrl.isAllowed(url)) {
            call.reject("URL de descarga no válida");
            return;
        }
        // Desde Android 8 cada app necesita permiso para instalar otras. La primera vez
        // se abre el ajuste del sistema y el usuario vuelve a pulsar Actualizar.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && !getContext().getPackageManager().canRequestPackageInstalls()) {
            Intent settings = new Intent(
                Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + getContext().getPackageName())
            );
            settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(settings);
            call.reject("Falta el permiso para instalar actualizaciones", "PERMISSION");
            return;
        }
        Download job = new Download();
        current = job;
        new Thread(() -> {
            try {
                File apk = download(url, job);
                Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", apk);
                Intent intent = new Intent(Intent.ACTION_VIEW);
                intent.setDataAndType(uri, "application/vnd.android.package-archive");
                intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                if (job.unlessCancelled(() -> getContext().startActivity(intent))) call.resolve();
                else call.reject("Descarga cancelada", "CANCELLED");
            } catch (Exception e) {
                if (job.isCancelled()) call.reject("Descarga cancelada", "CANCELLED");
                else call.reject("No se pudo descargar la actualización", e);
            }
        }).start();
    }

    private File download(String url, Download job) throws Exception {
        File dir = new File(getContext().getCacheDir(), "updates");
        if (!dir.exists() && !dir.mkdirs()) throw new Exception("Sin carpeta de descarga");
        File apk = new File(dir, "kairos.apk");
        HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
        conn.setInstanceFollowRedirects(true);
        conn.setConnectTimeout(15000);
        conn.setReadTimeout(60000);
        job.onCancel(conn::disconnect);
        int expected;
        try {
            int status = conn.getResponseCode();
            if (status != HttpURLConnection.HTTP_OK) throw new Exception("Respuesta HTTP " + status);
            expected = conn.getContentLength(); // -1 si el servidor no lo indica
            try (InputStream in = conn.getInputStream(); FileOutputStream out = new FileOutputStream(apk)) {
                job.copy(in, out);
            }
        } finally {
            conn.disconnect();
        }
        if (apk.length() == 0) throw new Exception("Descarga vacía");
        if (expected >= 0 && apk.length() != expected) throw new Exception("Descarga incompleta");
        return apk;
    }
}
