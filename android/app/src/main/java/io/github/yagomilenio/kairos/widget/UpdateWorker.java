package io.github.yagomilenio.kairos.widget;

import android.content.Context;
import androidx.annotation.NonNull;
import androidx.work.Constraints;
import androidx.work.Data;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;
import androidx.work.Worker;
import androidx.work.WorkerParameters;
import java.util.concurrent.TimeUnit;

/** Descarga los datos y redibuja; cada 15 min para todos, o al momento para uno. */
public final class UpdateWorker extends Worker {
    private static final String PERIODIC = "kairos-widgets";
    private static final String ID = "id";

    public UpdateWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    static void schedule(Context c) {
        Tick.schedule(c);
        PeriodicWorkRequest work = new PeriodicWorkRequest.Builder(UpdateWorker.class, 15, TimeUnit.MINUTES)
                .setConstraints(new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .build();
        WorkManager.getInstance(c).enqueueUniquePeriodicWork(PERIODIC, ExistingPeriodicWorkPolicy.KEEP, work);
    }

    static void cancel(Context c) {
        WorkManager.getInstance(c).cancelUniqueWork(PERIODIC);
    }

    static void now(Context c, int id) {
        WorkManager.getInstance(c).enqueue(new OneTimeWorkRequest.Builder(UpdateWorker.class)
                .setInputData(new Data.Builder().putInt(ID, id).build())
                .build());
    }

    @NonNull
    @Override
    public Result doWork() {
        Context c = getApplicationContext();
        int only = getInputData().getInt(ID, 0);
        // si el sistema ha borrado la alarma, se recupera en el ciclo de 15 min
        if (only == 0) Tick.schedule(c);
        Api api = new Api(c);
        for (int id : only != 0 ? new int[] {only} : Widgets.allIds(c)) {
            update(c, api, id, only != 0);
        }
        return Result.success();
    }

    static void updateEveryMinute(Context c) {
        Api api = new Api(c);
        for (int id : Widgets.allIds(c)) {
            Config cfg = Store.config(c, id);
            if (cfg != null && Calc.needsAlarm(cfg.refreshMin)) update(c, api, id, false);
        }
    }

    private static void update(Context c, Api api, int id, boolean forced) {
        Kind kind = Widgets.kindOf(c, id);
        Config cfg = Store.config(c, id);
        if (kind == null || cfg == null) return;
        long now = System.currentTimeMillis();
        Store.Snapshot old = Store.snapshot(c, id);
        // cuenta desde el último intento, para que un error no provoque reintentos cada minuto
        boolean due = cfg.refreshMin > 0 && (old == null || Calc.due(cfg.refreshMin, old.checked, now));
        if (kind == Kind.VALUATION) {
            // tiene su propia caché de un día; la instantánea solo anota que ya se ha consultado
            if (forced || due) {
                FundamentalsCache.refresh(c, cfg.symbols.get(0), now);
                Store.Snapshot mark = new Store.Snapshot();
                mark.checked = now;
                Store.saveSnapshot(c, id, mark);
            }
        } else if (forced || due) {
            Store.Snapshot next = new Store.Snapshot();
            next.updated = old == null ? 0 : old.updated;
            next.checked = now;
            // acciones: todo cada 15 min; entre medias, solo el precio y con la bolsa abierta
            boolean complete = old != null;
            for (int i = 0; complete && i < Math.min(kind.maxSymbols, cfg.symbols.size()); i++) {
                String symbol = cfg.symbols.get(i);
                if (!Config.isStock(symbol)) continue;
                Asset previous = old.find(symbol);
                complete = previous != null && previous.settled();
            }
            boolean stocksDue = forced || old == null || Calc.stocksDue(complete, old.stocksAt, now, cfg.symbols);
            next.stocksAt = stocksDue ? now : old.stocksAt;
                        for (int i = 0; i < Math.min(kind.maxSymbols, cfg.symbols.size()); i++) {
                String symbol = cfg.symbols.get(i);
                Asset last = old == null ? null : old.find(symbol);
                boolean priceDue = Calc.priceDue(stocksDue, last != null && last.pending, cfg.refreshMin, symbol, now);
                if (!priceDue && Config.isStock(symbol) && old.find(symbol) != null) {
                    next.assets.add(old.find(symbol));
                    continue;
                }
                Asset known = stocksDue || old == null ? null : old.find(symbol);
                Asset a = api.fetch(kind, cfg, symbol, now, known == null ? null : known.bars);
                if (a.error.isEmpty()) {
                    next.updated = now;
                } else {
                    Asset previous = old == null ? null : old.find(symbol);
                    if (!a.dated && previous != null && previous.hasData()) {
                        previous.error = a.error;
                        previous.retry = a.retry;
                        previous.pending |= a.pending;
                        a = previous;
                    }
                }
                next.assets.add(a);
            }
            // si mientras tanto se ha reconfigurado el widget, estos datos ya no valen
            Config current = Store.config(c, id);
            if (current == null || !current.toJson().equals(cfg.toJson())) return;
            Store.saveSnapshot(c, id, next);
        }
        Widgets.render(c, id);
    }
}
