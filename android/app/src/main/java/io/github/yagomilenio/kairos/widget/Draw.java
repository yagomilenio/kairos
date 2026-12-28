package io.github.yagomilenio.kairos.widget;

import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RectF;
import android.graphics.Typeface;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Pinta un widget entero en una imagen; las medidas van en dp. */
final class Draw {
    private static final int UP = 0xff16a34a, DOWN = 0xffdc2626, ACCENT = 0xff2563eb;
    private static final float PAD = 10;

    private final Canvas canvas;
    private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Config cfg;
    private final int text, muted, line;

    private Draw(Canvas canvas, Config cfg, boolean dark) {
        this.canvas = canvas;
        this.cfg = cfg;
        text = dark ? 0xfff5f5f5 : 0xff111827;
        muted = dark ? 0xffa3a3a3 : 0xff6b7280;
        line = dark ? 0xff262626 : 0xffe5e7eb;
    }

    static Bitmap render(Kind kind, Config cfg, Store.Snapshot data, Fundamentals.Result values,
            float w, float h, float density, boolean dark) {
        Bitmap bitmap = Bitmap.createBitmap(Math.max(1, Math.round(w * density)),
                Math.max(1, Math.round(h * density)), Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);
        canvas.scale(density, density);
        Draw d = new Draw(canvas, cfg, dark);
        d.paint.setColor(dark ? 0xff000000 : 0xffffffff);
        canvas.drawRoundRect(new RectF(0, 0, w, h), 16, 16, d.paint);
        if (kind == Kind.VALUATION) {
            d.valuation(cfg.symbols.get(0), values, w, h);
            return bitmap;
        }
        if (data == null || data.assets.isEmpty()) {
            d.write(L.tr("Cargando…", "Loading…"), w / 2, h / 2 + 4, 13, d.muted, Paint.Align.CENTER, false);
            return bitmap;
        }
        Asset first = data.assets.get(0);
        long now = System.currentTimeMillis();
        long open = cfg.openTime ? Calc.lastOpen(cfg.symbols, now) : 0;
        if (open > 0) {
            d.write(Calc.openLabel(open, now, TimeZone.getDefault()), w / 2, h - 4, 9, d.muted, Paint.Align.CENTER, false);
            h -= 12;
        }
        switch (kind) {
            case PRICE:
                d.price(first, w, h);
                break;
            case SPARK:
                d.spark(first, kind.bars, w, h);
                break;
            case PERCENT:
                d.percent(first, w, h);
                break;
            case CHART:
                d.chart(first, kind.bars, w, h, data.updated);
                break;
            case LIST:
                d.list(data.assets, kind.bars, w, h, data.updated);
                break;
            case QUAD:
                d.quad(data.assets, kind.bars, w, h);
                break;
            default:
                d.strip(data.assets, w, h);
        }
        return bitmap;
    }

    private void write(String s, float x, float y, float size, int color, Paint.Align align, boolean bold) {
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(color);
        paint.setTextSize(size);
        paint.setTextAlign(align);
        paint.setTypeface(bold ? Typeface.DEFAULT_BOLD : Typeface.DEFAULT);
        canvas.drawText(s, x, y, paint);
    }

    private String period(Asset a) {
        boolean stock = Config.isStock(a.symbol);
        switch (cfg.period) {
            case TODAY:
                return L.tr("hoy", "today");
            case TODAY_UTC:
                return stock ? L.tr("hoy", "today") : L.tr("hoy UTC", "today UTC");
            case H24:
                return stock ? L.tr("hoy", "today") : "24h";
            case D7:
                return "7d";
            case D30:
                return "30d";
            default:
                return L.tr("gráfica", "chart");
        }
    }

    private static String priceOf(Asset a) {
        return a.hasData() ? Calc.price(a.price) : "—";
    }

    private static String changeOf(Asset a) {
        return a.hasData() ? Calc.pct(Calc.changePct(a.price, a.ref)) : "";
    }

    private int colorOf(Asset a) {
        int sign = a.hasData() ? Calc.sign(Calc.changePct(a.price, a.ref)) : 0;
        return sign == 0 ? muted : sign > 0 ? UP : DOWN;
    }

    /** Si hay un error se enseña aunque queden datos anteriores, para que no pasen por actuales. */
    private void header(Asset a, float x, float y, float right, String extra) {
        write(Config.label(a.symbol), x, y, 12, text, Paint.Align.LEFT, true);
        boolean failed = !a.error.isEmpty();
        write(failed ? a.error : extra, right, y, 10, failed ? DOWN : muted, Paint.Align.RIGHT, false);
    }

    private void valuation(String symbol, Fundamentals.Result r, float w, float h) {
        write(Config.label(symbol), PAD, PAD + 10, 12, text, Paint.Align.LEFT, true);
        if (!r.error.isEmpty()) write(r.error, w - PAD - 24, PAD + 10, 10, DOWN, Paint.Align.RIGHT, false);
        if (r.points.isEmpty()) {
            write(r.error.isEmpty() ? L.tr("Cargando…", "Loading…") : L.tr("Sin datos", "No data"), w / 2, h / 2 + 8, 13,
                    muted, Paint.Align.CENTER, false);
            return;
        }
        // los últimos diez años
        List<Valuation.Point> points = r.points.subList(Math.max(0, r.points.size() - 120), r.points.size());
        float top = PAD + 16, half = (h - PAD - top) / 2;
        ratio("PER", points, false, ACCENT, new RectF(PAD, top, w - PAD, top + half - 3));
        ratio("PEG", points, true, UP, new RectF(PAD, top + half + 3, w - PAD, h - PAD));
    }

    private void ratio(String name, List<Valuation.Point> points, boolean peg, int color, RectF box) {
        double[] values = new double[points.size()];
        for (int i = 0; i < values.length; i++) values[i] = peg ? points.get(i).peg : points.get(i).pe;
        int count = 0;
        double[] sorted = new double[values.length];
        for (double v : values) if (!Double.isNaN(v)) sorted[count++] = v;
        sorted = java.util.Arrays.copyOf(sorted, count);
        java.util.Arrays.sort(sorted);
        double last = values[values.length - 1];
        String label = name + " " + (Double.isNaN(last) ? "—" : String.format(Locale.getDefault(), "%.2f", last));
        write(label, box.left, box.top + 10, 11, text, Paint.Align.LEFT, true);
        if (sorted.length < 2) return;
        // un beneficio casi nulo dispara la razón: se recorta para que no aplaste el resto
        double min = sorted[0], max = Math.min(sorted[sorted.length - 1], sorted[sorted.length / 2] * 3);
        float top = box.top + 13, step = box.width() / (values.length - 1);
        Path path = new Path();
        boolean drawing = false;
        for (int i = 0; i < values.length; i++) {
            if (Double.isNaN(values[i])) {
                drawing = false;
                continue;
            }
            double part = max > min ? (Math.min(values[i], max) - min) / (max - min) : 0.5;
            float x = box.left + i * step, y = box.bottom - (float) part * (box.bottom - top);
            if (drawing) path.lineTo(x, y);
            else path.moveTo(x, y);
            drawing = true;
        }
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(1.4f);
        paint.setColor(color);
        canvas.drawPath(path, paint);
    }

    private void price(Asset a, float w, float h) {
        header(a, PAD, PAD + 10, w - PAD, period(a));
        write(priceOf(a), PAD, h - PAD - 14, 18, text, Paint.Align.LEFT, true);
        write(changeOf(a), PAD, h - PAD, 12, colorOf(a), Paint.Align.LEFT, true);
    }

    private void spark(Asset a, int count, float w, float h) {
        header(a, PAD, PAD + 10, w - PAD, cfg.interval);
        write(priceOf(a), PAD, PAD + 32, 18, text, Paint.Align.LEFT, true);
        write(changeOf(a) + " " + period(a), PAD, PAD + 47, 11, colorOf(a), Paint.Align.LEFT, false);
        plot(a, count, "area", new RectF(PAD, PAD + 54, w - PAD, h - PAD), false);
    }

    private void percent(Asset a, float w, float h) {
        header(a, PAD, PAD + 10, w - PAD, period(a));
        write(changeOf(a), w / 2, h / 2 + 8, Math.min(30, w / 5), colorOf(a), Paint.Align.CENTER, true);
        write(priceOf(a), w / 2, h - PAD, 13, muted, Paint.Align.CENTER, false);
    }

    private void chart(Asset a, int count, float w, float h, long updated) {
        header(a, PAD, PAD + 10, w - PAD - 24, cfg.interval + " · " + time(updated));
        write(priceOf(a), PAD, PAD + 30, 17, text, Paint.Align.LEFT, true);
        float after = PAD + paint.measureText(priceOf(a)) + 8;
        write(changeOf(a) + " " + period(a), after, PAD + 30, 12, colorOf(a), Paint.Align.LEFT, false);
        float top = PAD + 38, bottom = h - PAD;
        boolean rsi = cfg.rsi && bottom - top > 90;
        float main = rsi ? top + (bottom - top) * 0.72f : bottom;
        plot(a, count, cfg.chart, new RectF(PAD, top, w - PAD, main), true);
        if (rsi) rsi(a, count, new RectF(PAD, main + 6, w - PAD, bottom));
    }

    private void list(List<Asset> assets, int count, float w, float h, long updated) {
        write(L.tr("Mi lista", "My list"), PAD, PAD + 10, 12, text, Paint.Align.LEFT, true);
        write(time(updated), w - PAD - 24, PAD + 10, 10, muted, Paint.Align.RIGHT, false);
        boolean mini = !cfg.mini.equals("none");
        float top = PAD + 18, rowMin = cfg.mini.equals("candle") ? 34 : 28;
        int rows = Math.max(1, Math.min(assets.size(), (int) ((h - top - 4) / rowMin)));
        float row = Math.min(48, (h - top - 4) / rows);
        for (int i = 0; i < rows; i++) {
            Asset a = assets.get(i);
            float y = top + i * row, mid = y + row / 2;
            paint.setColor(line);
            canvas.drawRect(PAD, y, w - PAD, y + 0.7f, paint);
            write(Config.label(a.symbol), PAD, mid + 4, 12, text, Paint.Align.LEFT, true);
            if (!a.error.isEmpty() && !a.hasData()) {
                write(a.error, w - PAD, mid + 4, 10, DOWN, Paint.Align.RIGHT, false);
                continue;
            }
            if (mini) plot(a, count, cfg.mini, new RectF(w * 0.32f, y + 4, w * 0.62f, y + row - 3), false);
            write(priceOf(a), w - PAD, mid - 1, 12, text, Paint.Align.RIGHT, false);
            // el asterisco marca un dato que no se ha podido actualizar
            write(changeOf(a) + (a.error.isEmpty() ? "" : " *"), w - PAD, mid + 12, 11, colorOf(a),
                    Paint.Align.RIGHT, false);
        }
    }

    private void quad(List<Asset> assets, int count, float w, float h) {
        float cw = w / 2, ch = h / 2;
        for (int i = 0; i < Math.min(4, assets.size()); i++) {
            Asset a = assets.get(i);
            float x = (i % 2) * cw, y = (i / 2) * ch;
            // la esquina superior derecha queda libre para el botón de refrescar
            float right = x + cw - PAD - (i == 1 ? 24 : 0);
            header(a, x + PAD, y + PAD + 10, right, period(a));
            write(priceOf(a), x + PAD, y + PAD + 26, 13, text, Paint.Align.LEFT, false);
            write(changeOf(a), x + cw - PAD, y + PAD + 26, 11, colorOf(a), Paint.Align.RIGHT, true);
            plot(a, count, cfg.chart, new RectF(x + PAD, y + PAD + 32, x + cw - PAD, y + ch - 6), false);
        }
        paint.setColor(line);
        canvas.drawRect(cw, PAD, cw + 0.7f, h - PAD, paint);
        canvas.drawRect(PAD, ch, w - PAD, ch + 0.7f, paint);
    }

    private void strip(List<Asset> assets, float w, float h) {
        int n = Math.min(4, assets.size());
        float cell = (w - 24) / n;
        for (int i = 0; i < n; i++) {
            Asset a = assets.get(i);
            float x = cell * i + cell / 2;
            write(Config.label(a.symbol), x, h / 2 - 12, 10, muted, Paint.Align.CENTER, false);
            write(priceOf(a), x, h / 2 + 3, 13, text, Paint.Align.CENTER, true);
            String change = a.error.isEmpty() ? changeOf(a) : changeOf(a) + " *";
            write(change, x, h / 2 + 17, 11, colorOf(a), Paint.Align.CENTER, false);
        }
    }

    private static String time(long millis) {
        if (millis == 0) return "—";
        return new SimpleDateFormat("HH:mm", Locale.ROOT).format(new Date(millis));
    }

    private void plot(Asset a, int count, String type, RectF r, boolean overlays) {
        List<Bar> all = type.equals("heikin") ? Calc.heikinAshi(a.bars) : a.bars;
        if (all.isEmpty() || r.height() < 8) return;
        int from = Math.max(0, all.size() - count), n = all.size() - from;
        double min = Double.MAX_VALUE, max = -Double.MAX_VALUE, maxVolume = 0;
        for (int i = from; i < all.size(); i++) {
            Bar b = all.get(i);
            min = Math.min(min, b.l);
            max = Math.max(max, b.h);
            maxVolume = Math.max(maxVolume, b.v);
        }
        if (max <= min) max = min + 1;
        boolean volume = overlays && cfg.volume && maxVolume > 0;
        float bottom = volume ? r.bottom - r.height() * 0.18f : r.bottom;
        float step = r.width() / n;
        double scale = (bottom - r.top) / (max - min);

        if (volume) {
            paint.setStyle(Paint.Style.FILL);
            for (int i = 0; i < n; i++) {
                Bar b = all.get(from + i);
                paint.setColor((b.c >= b.o ? UP : DOWN) & 0x66ffffff);
                float top = r.bottom - (float) (b.v / maxVolume) * (r.bottom - bottom);
                canvas.drawRect(r.left + i * step + step * 0.2f, top, r.left + (i + 1) * step - step * 0.2f, r.bottom, paint);
            }
        }

        if (type.equals("candle") || type.equals("heikin")) {
            paint.setStyle(Paint.Style.FILL);
            for (int i = 0; i < n; i++) {
                Bar b = all.get(from + i);
                float x = r.left + (i + 0.5f) * step;
                paint.setColor(b.c >= b.o ? UP : DOWN);
                canvas.drawRect(x - 0.5f, y(b.h, max, scale, r), x + 0.5f, y(b.l, max, scale, r), paint);
                float top = y(Math.max(b.o, b.c), max, scale, r);
                float base = Math.max(top + 1, y(Math.min(b.o, b.c), max, scale, r));
                canvas.drawRect(x - step * 0.33f, top, x + step * 0.33f, base, paint);
            }
        } else {
            double[] closes = Calc.closes(all);
            int color = closes[closes.length - 1] >= closes[from] ? UP : DOWN;
            Path path = curve(closes, from, step, max, scale, r);
            if (type.equals("area")) {
                Path area = new Path(path);
                area.lineTo(r.left + (n - 0.5f) * step, bottom);
                area.lineTo(r.left + 0.5f * step, bottom);
                area.close();
                paint.setStyle(Paint.Style.FILL);
                paint.setColor(color & 0x33ffffff);
                canvas.drawPath(area, paint);
            }
            stroke(path, color, 1.5f);
        }

        if (!overlays) return;
        double[] closes = Calc.closes(a.bars);
        canvas.save();
        canvas.clipRect(r.left, r.top, r.right, bottom);
        if (cfg.sma) stroke(curve(Calc.sma(closes, 20), from, step, max, scale, r), ACCENT, 1);
        if (cfg.ema) stroke(curve(Calc.ema(closes, 50), from, step, max, scale, r), 0xfff59e0b, 1);
        if (cfg.bollinger) {
            for (double[] band : Calc.bollinger(closes, 20, 2)) {
                stroke(curve(band, from, step, max, scale, r), 0xff8b5cf6, 1);
            }
        }
        canvas.restore();
        if (cfg.marks != null) marks(a.bars, from, step, max, scale, r, bottom);
    }

    private void marks(List<Bar> bars, int from, float step, double max, double scale, RectF r, float bottom) {
        long[] times = new long[bars.size()];
        for (int i = 0; i < times.length; i++) times[i] = bars.get(i).t;
        long iv = Marks.intervalMs(cfg.interval);
        canvas.save();
        canvas.clipRect(r.left, r.top, r.right, bottom);
        for (int k = 0; k < cfg.marks.length(); k++) {
            try {
                JSONObject d = cfg.marks.getJSONObject(k);
                String kind = d.getString("kind");
                JSONArray points = d.getJSONArray("points");
                float[] x = new float[points.length()], at = new float[points.length()];
                for (int i = 0; i < x.length; i++) {
                    JSONObject point = points.getJSONObject(i);
                    x[i] = r.left + (float) (Marks.index(times, iv, point.getLong("t")) - from + 0.5) * step;
                    at[i] = y(point.getDouble("p"), max, scale, r);
                }
                int color = ACCENT;
                try {
                    color = Color.parseColor(d.getJSONObject("style").getString("color"));
                } catch (IllegalArgumentException e) {
                    // formato de color que Android no entiende
                }
                Path path = new Path();
                if (kind.equals("hline")) {
                    path.moveTo(r.left, at[0]);
                    path.lineTo(r.right, at[0]);
                } else if (kind.equals("vline")) {
                    path.moveTo(x[0], r.top);
                    path.lineTo(x[0], bottom);
                } else if (kind.equals("text")) {
                    write(d.optString("text"), x[0], at[0], 10, color, Paint.Align.LEFT, false);
                } else if (kind.equals("rect")) {
                    path.addRect(Math.min(x[0], x[1]), Math.min(at[0], at[1]), Math.max(x[0], x[1]),
                            Math.max(at[0], at[1]), Path.Direction.CW);
                } else if (kind.equals("fib")) {
                    for (double level : new double[] {0, 0.236, 0.382, 0.5, 0.618, 0.786, 1}) {
                        float h = at[0] + (float) (level * (at[1] - at[0]));
                        path.moveTo(Math.min(x[0], x[1]), h);
                        path.lineTo(r.right, h);
                    }
                } else {
                    // tendencia, flecha y medida son el segmento; rayo y extendida lo prolongan
                    float dx = x[1] - x[0], dy = at[1] - at[0];
                    float back = kind.equals("extended") ? 1000 : 0;
                    float ahead = kind.equals("extended") || kind.equals("ray") ? 1000 : 1;
                    path.moveTo(x[0] - dx * back, at[0] - dy * back);
                    path.lineTo(x[0] + dx * ahead, at[0] + dy * ahead);
                }
                stroke(path, color, 1.2f);
            } catch (JSONException e) {
                // un dibujo que no se entiende no impide pintar los demás
            }
        }
        canvas.restore();
    }

    private void rsi(Asset a, int count, RectF r) {
        if (a.bars.isEmpty()) return;
        int from = Math.max(0, a.bars.size() - count);
        float step = r.width() / (a.bars.size() - from);
        double[] values = Calc.rsi(Calc.closes(a.bars), 14);
        double scale = r.height() / 100;
        paint.setStyle(Paint.Style.FILL);
        paint.setColor(line);
        for (double level : new double[] {30, 70}) {
            float at = y(level, 100, scale, r);
            canvas.drawRect(r.left, at, r.right, at + 0.7f, paint);
        }
        stroke(curve(values, from, step, 100, scale, r), 0xff8b5cf6, 1);
        write("RSI 14", r.left, r.top + 9, 9, muted, Paint.Align.LEFT, false);
    }

    private static float y(double value, double max, double scale, RectF r) {
        return r.top + (float) ((max - value) * scale);
    }

    private static Path curve(double[] values, int from, float step, double max, double scale, RectF r) {
        Path path = new Path();
        boolean started = false;
        for (int i = from; i < values.length; i++) {
            if (Double.isNaN(values[i])) continue;
            float x = r.left + (i - from + 0.5f) * step, at = y(values[i], max, scale, r);
            if (started) path.lineTo(x, at);
            else path.moveTo(x, at);
            started = true;
        }
        return path;
    }

    private void stroke(Path path, int color, float width) {
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(width);
        paint.setColor(color);
        canvas.drawPath(path, paint);
        paint.setStyle(Paint.Style.FILL);
    }
}
