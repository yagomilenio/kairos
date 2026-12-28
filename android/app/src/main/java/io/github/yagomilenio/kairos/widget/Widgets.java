package io.github.yagomilenio.kairos.widget;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import io.github.yagomilenio.kairos.R;

/** Un provider por formato; todos se comportan igual y solo cambia lo que dibuja Draw. */
public class Widgets extends AppWidgetProvider {
    public static final class Price extends Widgets {}
    public static final class Spark extends Widgets {}
    public static final class Percent extends Widgets {}
    public static final class Chart extends Widgets {}
    public static final class Watchlist extends Widgets {}
    public static final class Quad extends Widgets {}
    public static final class Strip extends Widgets {}
    public static final class Valuations extends Widgets {}

    private static final String REFRESH = "io.github.yagomilenio.kairos.REFRESH";

    @Override
    public void onReceive(Context c, Intent intent) {
        if (REFRESH.equals(intent.getAction())) {
            int id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, 0);
            UpdateWorker.now(c, id);
            return;
        }
        super.onReceive(c, intent);
    }

    @Override
    public void onUpdate(Context c, AppWidgetManager manager, int[] ids) {
        UpdateWorker.schedule(c);
        for (int id : ids) {
            render(c, id);
            // solo si nunca se ha consultado: WorkManager puede provocar onUpdate y se haría un bucle
            if (Store.config(c, id) != null && Store.snapshot(c, id) == null) UpdateWorker.now(c, id);
        }
    }

    @Override
    public void onAppWidgetOptionsChanged(Context c, AppWidgetManager manager, int id, Bundle options) {
        render(c, id);
    }

    @Override
    public void onDeleted(Context c, int[] ids) {
        for (int id : ids) Store.delete(c, id);
        Tick.schedule(c);
    }

    @Override
    public void onDisabled(Context c) {
        if (allIds(c).length == 0) UpdateWorker.cancel(c);
    }

    static int[] allIds(Context c) {
        AppWidgetManager manager = AppWidgetManager.getInstance(c);
        int[] out = new int[0];
        for (Kind k : Kind.values()) {
            int[] ids = manager.getAppWidgetIds(new ComponentName(c, k.provider));
            int[] joined = java.util.Arrays.copyOf(out, out.length + ids.length);
            System.arraycopy(ids, 0, joined, out.length, ids.length);
            out = joined;
        }
        return out;
    }

    static Kind kindOf(Context c, int id) {
        android.appwidget.AppWidgetProviderInfo info = AppWidgetManager.getInstance(c).getAppWidgetInfo(id);
        return info == null ? null : Kind.of(info.provider.getClassName());
    }

    static void render(Context c, int id) {
        Kind kind = kindOf(c, id);
        Config cfg = Store.config(c, id);
        if (kind == null || cfg == null) return;
        AppWidgetManager manager = AppWidgetManager.getInstance(c);
        Bundle o = manager.getAppWidgetOptions(id);
        boolean landscape = c.getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE;
        int w = o.getInt(landscape ? AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH : AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH);
        int h = o.getInt(landscape ? AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT : AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT);
        if (w <= 0) w = 250;
        if (h <= 0) h = 110;
        // con el tema del sistema van las dos imágenes y el lanzador elige según su modo (layout-night)
        boolean system = cfg.theme.equals("system");
        boolean dark = cfg.theme.equals("dark");
        float density = c.getResources().getDisplayMetrics().density;
        Store.Snapshot data = Store.snapshot(c, id);
        String marks = Store.prefs(c).getString("drawings", "{}");
        if (data != null) Marks.attach(cfg, marks);
        Fundamentals.Result values = kind == Kind.VALUATION ? FundamentalsCache.read(c, cfg.symbols.get(0)) : null;
        Bitmap bitmap = Draw.render(kind, cfg, data, values, w, h, density, dark);

        RemoteViews views = new RemoteViews(c.getPackageName(), system ? R.layout.widget_system : R.layout.widget);
        views.setImageViewBitmap(R.id.widget_image, bitmap);
        views.setViewVisibility(R.id.widget_hint, View.GONE);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        // los formatos con varios activos son una sola imagen: abren la app sin elegir ninguno
        PendingIntent open = Open.app(c, kind.maxSymbols == 1 && !cfg.symbols.isEmpty() ? cfg.symbols.get(0) : null);
        views.setOnClickPendingIntent(R.id.widget_image, open);
        if (system) {
            views.setImageViewBitmap(R.id.widget_image_night, Draw.render(kind, cfg, data, values, w, h, density, true));
            views.setOnClickPendingIntent(R.id.widget_image_night, open);
        }
        // en los formatos pequeños el botón taparía el texto
        boolean button = kind == Kind.CHART || kind == Kind.LIST || kind == Kind.QUAD
                || kind == Kind.VALUATION;
        views.setViewVisibility(R.id.widget_refresh, button ? View.VISIBLE : View.GONE);
        Intent refresh = new Intent(c, kind.provider)
                .setAction(REFRESH)
                .setData(Uri.parse("kairos://widget/" + id))
                .putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id);
        views.setOnClickPendingIntent(R.id.widget_refresh, PendingIntent.getBroadcast(c, id, refresh, flags));
        manager.updateAppWidget(id, views);
    }
}
