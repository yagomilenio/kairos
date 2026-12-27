package io.github.yagomilenio.kairos.widget;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.work.Constraints;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.io.IOException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Comprueba las alertas de precio con la app cerrada, haya widgets o no. */
public final class AlertWorker extends Worker {
    private static final String PERIODIC = "kairos-alerts";
    private static final String CHANNEL = "price-alerts";

    public AlertWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    /** Guarda las alertas activas de la web y devuelve las que se han disparado aquí, con su hora. */
    static synchronized JSONObject sync(Context c, String json) throws JSONException {
        JSONArray alerts = new JSONArray(json);
        JSONObject fired = fired(c);
        JSONObject known = new JSONObject();
        boolean pending = false;
        for (int i = 0; i < alerts.length(); i++) {
            String id = alerts.getJSONObject(i).getString("id");
            if (fired.has(id)) known.put(id, fired.getLong(id));
            else pending = true;
        }
        // lo que la web ya no envía como activo se olvida
        Store.prefs(c).edit().putString("alerts", json).putString("firedAlerts", known.toString()).apply();
        if (pending) {
            PeriodicWorkRequest work = new PeriodicWorkRequest.Builder(AlertWorker.class, 15, TimeUnit.MINUTES)
                    .setConstraints(new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                    .build();
            WorkManager.getInstance(c).enqueueUniquePeriodicWork(PERIODIC, ExistingPeriodicWorkPolicy.KEEP, work);
        } else {
            WorkManager.getInstance(c).cancelUniqueWork(PERIODIC);
        }
        return known;
    }

    private static JSONObject fired(Context c) throws JSONException {
        return new JSONObject(Store.prefs(c).getString("firedAlerts", "{}"));
    }

    @NonNull
    @Override
    public Result doWork() {
        Context c = getApplicationContext();
        // sin permiso no se marca nada: la alerta sigue pendiente
        if (!NotificationManagerCompat.from(c).areNotificationsEnabled()) return Result.success();
        SharedPreferences prefs = Store.prefs(c);
        Api api = new Api(c);
        long now = System.currentTimeMillis();
        boolean complete = true;
        int keyChanges = prefs.getInt("alertKeyChanges", 0);
        try {
            fireFromServer(c);
            JSONArray alerts = new JSONArray(prefs.getString("alerts", "[]"));
            List<String> ids = new ArrayList<>();
            List<String> symbols = new ArrayList<>();
            for (int i = 0; i < alerts.length(); i++) {
                JSONObject alert = alerts.getJSONObject(i);
                ids.add(alert.getString("id"));
                if (!fired(c).has(alert.getString("id"))) symbols.add(alert.getString("symbol"));
            }
            boolean stocks = Calc.alertStocksDue(prefs.getLong("alertStocksAt", 0), now, symbols);
            // con la hora de cada respuesta obtenida con la bolsa cerrada
            JSONObject answered = new JSONObject(prefs.getString("alertStocksAnswered", "{}"));
            // hasta dónde se han mirado las velas de cada alerta; se reescribe sin las borradas
            JSONObject barsAt = new JSONObject(prefs.getString("alertBarsAt", "{}"));
            JSONObject nextBarsAt = new JSONObject();
            int start = AlertRule.start(ids, prefs.getString("alertCursor", ""));
            for (int i = 0; i < alerts.length(); i++) {
                JSONObject alert = alerts.getJSONObject((start + i) % alerts.length());
                String id = alert.getString("id");
                String symbol = alert.getString("symbol");
                if (fired(c).has(id) || (Config.isStock(symbol) && !stocks)) continue;
                boolean open = Config.isStock(symbol) && Calc.marketOpen(symbol, now);
                if (Config.isStock(symbol) && AlertRule.answered(answered.optLong(id), now, open)) continue;
                try {
                    double level = level(alert, symbol, now);
                    // el trazo no llega hasta ahora: no se gasta una consulta
                    if (Double.isNaN(level)) continue;
                    double price = api.price(symbol);
                    // solo las acciones gastan cupo: la ronda siguiente sigue a partir de esta
                    if (Config.isStock(symbol)) {
                        prefs.edit().putString("alertCursor", id).apply();
                        if (api.closePending) complete = false;
                        else if (!open) answered.put(id, now);
                    }
                    String dir = alert.getString("dir");
                    boolean hit = AlertRule.reached(dir, level, price);
                    long createdAt = alert.optLong("createdAt");
                    // sin fecha de creación no se sabe qué velas cuentan
                    if (!alert.has("line") && !Config.isStock(symbol) && createdAt > 0) {
                        long since = Math.max(createdAt, Math.max(alert.optLong("barsAt"), barsAt.optLong(id)));
                        nextBarsAt.put(id, since);
                        long at = System.currentTimeMillis();
                        try {
                            List<Bar> bars = api.minutes(symbol, AlertRule.barsNeeded(since, at));
                            hit |= AlertRule.touched(dir, level, createdAt, bars);
                            nextBarsAt.put(id, at);
                        } catch (ApiException | IOException | JSONException e) {
                            // la marca no avanza: la ronda siguiente cubre el hueco
                        }
                    }
                    if (!hit) continue;
                } catch (ApiException | IOException | JSONException e) {
                    if (Config.isStock(symbol) && AlertRule.retrySoon(e)) complete = false;
                    continue;
                }
                fire(c, id, symbol, alert.getString("text"));
            }
            prefs.edit().putString("alertBarsAt", nextBarsAt.toString()).apply();
            // si la clave ha cambiado durante la ronda, lo respondido ya no vale
            if (prefs.getInt("alertKeyChanges", 0) != keyChanges) stocks = false;
            if (stocks && complete) prefs.edit().putLong("alertStocksAt", now).remove("alertStocksAnswered").apply();
            else if (stocks) prefs.edit().putString("alertStocksAnswered", answered.toString()).apply();
            stopIfAllFired(c);
        } catch (JSONException e) {
            return Result.failure();
        }
        return Result.success();
    }

    /** Sincroniza con el backend, si lo hay, y avisa de lo que él haya disparado. Usa la red. */
    static void fireFromServer(Context c) throws JSONException {
        for (JSONObject alert : AlertSyncDevice.run(c)) {
            fire(c, alert.getString("id"), alert.getString("symbol"), alert.getString("text"));
        }
    }

    /** Nivel fijo, o el de la línea dibujada en este momento. */
    private static double level(JSONObject alert, String symbol, long now) throws JSONException {
        JSONObject line = alert.optJSONObject("line");
        if (line == null) return alert.getDouble("price");
        JSONArray points = line.getJSONArray("points");
        JSONObject a = points.getJSONObject(0);
        JSONObject b = points.getJSONObject(points.length() - 1);
        long from = a.getLong("t");
        return AlertRule.lineLevel(line.getString("kind"), 0, a.getDouble("p"),
                Calc.tradingPosition(symbol, from, b.getLong("t")), b.getDouble("p"),
                Calc.tradingPosition(symbol, from, now));
    }

    /** Sin alertas pendientes no hay por qué despertar; «sync» vuelve a programar la tarea. */
    private static synchronized void stopIfAllFired(Context c) throws JSONException {
        // se releen: la web puede haber añadido alertas durante la ronda
        JSONArray alerts = new JSONArray(Store.prefs(c).getString("alerts", "[]"));
        List<String> ids = new ArrayList<>();
        for (int i = 0; i < alerts.length(); i++) ids.add(alerts.getJSONObject(i).getString("id"));
        Set<String> done = new HashSet<>();
        for (Iterator<String> it = fired(c).keys(); it.hasNext(); ) done.add(it.next());
        if (AlertRule.allFired(ids, done)) WorkManager.getInstance(c).cancelUniqueWork(PERIODIC);
    }

    private static synchronized void fire(Context c, String id, String symbol, String text) throws JSONException {
        // la web puede haber borrado la alerta mientras se pedía el precio
        if (!Store.prefs(c).getString("alerts", "[]").contains("\"" + id + "\"")) return;
        // otro hilo puede haberla avisado ya
        if (fired(c).has(id)) return;
        NotificationManager manager = c.getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT >= 26) {
            manager.createNotificationChannel(
                    new NotificationChannel(CHANNEL, L.tr("Alertas de precio", "Price alerts"), NotificationManager.IMPORTANCE_HIGH));
            // con el canal silenciado no se vería: la alerta sigue pendiente
            if (manager.getNotificationChannel(CHANNEL).getImportance() == NotificationManager.IMPORTANCE_NONE) return;
        }
        PendingIntent open = Open.app(c, symbol);
        manager.notify(id.hashCode(), new NotificationCompat.Builder(c, CHANNEL)
                .setSmallIcon(android.R.drawable.ic_dialog_info)
                .setContentTitle(Config.label(symbol))
                .setContentText(text)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setContentIntent(open)
                .setAutoCancel(true)
                .build());
        Store.prefs(c).edit().putString("firedAlerts", fired(c).put(id, System.currentTimeMillis()).toString()).apply();
    }
}
