package io.github.yagomilenio.kairos.widget;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.SystemClock;

/**
 * Intervalos cortos o personalizados. WorkManager no baja de 15 minutos, así que se usa una alarma
 * que se reprograma sola cada minuto y actualiza los widgets a los que les toca.
 * No despierta el móvil: con la pantalla apagada se entrega al volver a encenderlo.
 */
public final class Tick extends BroadcastReceiver {
    static void schedule(Context c) {
        AlarmManager alarms = c.getSystemService(AlarmManager.class);
        PendingIntent tick = PendingIntent.getBroadcast(c, 0, new Intent(c, Tick.class),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        boolean needed = false;
        for (int id : Widgets.allIds(c)) {
            Config cfg = Store.config(c, id);
            if (cfg != null && Calc.needsAlarm(cfg.refreshMin)) needed = true;
        }
        if (!needed) {
            alarms.cancel(tick);
            return;
        }
        long at = SystemClock.elapsedRealtime() + 60_000;
        if (Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()) {
            alarms.setExact(AlarmManager.ELAPSED_REALTIME, at, tick);
        } else {
            alarms.set(AlarmManager.ELAPSED_REALTIME, at, tick);
        }
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        Context c = context.getApplicationContext();
        schedule(c);
        PendingResult pending = goAsync();
        new Thread(() -> {
            try {
                UpdateWorker.updateEveryMinute(c);
            } finally {
                pending.finish();
            }
        }).start();
    }
}
