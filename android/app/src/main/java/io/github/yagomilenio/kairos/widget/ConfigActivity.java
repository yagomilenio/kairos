package io.github.yagomilenio.kairos.widget;

import android.app.Activity;
import android.app.AlertDialog;
import android.appwidget.AppWidgetManager;
import android.content.Intent;
import android.os.Bundle;
import android.text.InputType;
import android.view.View;
import android.widget.AdapterView;
import android.widget.ArrayAdapter;
import android.widget.Button;
import android.widget.CheckBox;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.Spinner;
import android.widget.TextView;
import android.widget.Toast;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/** Pantalla que sale al añadir un widget (y al reconfigurarlo). */
public final class ConfigActivity extends Activity {
    private static final String SYMBOL = "[A-Z0-9]{2,20}|(US|CA):[A-Z][A-Z0-9.]{0,9}";

    private LinearLayout form;
    private SymbolPicker picker;
    // IDs fijos y en orden de creación: Android restaura así cada control al recrear la pantalla.
    private int lastId;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        setResult(RESULT_CANCELED);
        int id = getIntent().getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, 0);
        Kind kind = Widgets.kindOf(this, id);
        if (kind == null) {
            finish();
            return;
        }
        Config saved = Store.config(this, id);
        Config cfg = saved != null ? saved : new Config();
        if (saved == null) {
            List<String> mine = Store.appSymbols(this);
            if (mine.isEmpty()) mine = Arrays.asList("BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT");
            if (kind == Kind.VALUATION) mine = Arrays.asList("US:IBM");
            cfg.symbols.addAll(mine.subList(0, Math.min(mine.size(), kind.maxSymbols)));
        }

        form = new LinearLayout(this);
        form.setOrientation(LinearLayout.VERTICAL);
        int pad = Math.round(16 * getResources().getDisplayMetrics().density);
        form.setPadding(pad, pad, pad, pad);

        label(kind.maxSymbols == 1 ? L.tr("Símbolo", "Symbol") : L.tr("Símbolos (máximo ", "Symbols (maximum ") + kind.maxSymbols + ")");
        ArrayList<String> kept = state == null ? null : state.getStringArrayList("symbols");
        picker = new SymbolPicker(this, form, kept != null ? kept : cfg.symbols, kind.maxSymbols, ++lastId);

        boolean hasChart = kind.bars > 0;
        Spinner interval = null, chart = null, mini = null;
        String[] intervals = {"15m", "1h", "4h", "1d", "1w"};
        String[] charts = {"candle", "heikin", "line", "area"};
        String[] minis = {"line", "candle", "none"};
        if (hasChart) {
            interval = spinner(L.tr("Temporalidad de la gráfica", "Chart timeframe"), intervals, Arrays.asList(intervals).indexOf(cfg.interval));
        }
        Calc.Period[] periods = Calc.Period.values();
        List<String> periodNames = new ArrayList<>(Arrays.asList(
                L.tr("Hoy (desde tu medianoche)", "Today (since your midnight)"), L.tr("Hoy (desde las 00:00 UTC)", "Today (since 00:00 UTC)"), L.tr("Últimas 24 h", "Last 24 h"), L.tr("7 días", "7 days"), L.tr("30 días", "30 days")));
        if (hasChart) periodNames.add(L.tr("Lo que abarca la gráfica", "The chart span"));
        Spinner period = kind == Kind.VALUATION ? null : spinner(L.tr("La variación se mide sobre", "Change is measured over"), periodNames.toArray(new String[0]), cfg.period.ordinal());
        if (kind == Kind.CHART || kind == Kind.QUAD) {
            chart = spinner(L.tr("Tipo de gráfica", "Chart type"), new String[] {L.tr("Velas", "Candles"), "Heikin Ashi", L.tr("Línea", "Line"), L.tr("Área", "Area")},
                    Arrays.asList(charts).indexOf(cfg.chart));
        }
        if (kind == Kind.LIST) {
            mini = spinner(L.tr("Gráfica en cada fila", "Chart in each row"), new String[] {L.tr("Línea", "Line"), L.tr("Velas", "Candles"), L.tr("Sin gráfica", "No chart")},
                    Arrays.asList(minis).indexOf(cfg.mini));
        }
        CheckBox[] indicators = null;
        if (kind == Kind.CHART) {
            indicators = new CheckBox[] {check("SMA 20", cfg.sma), check("EMA 50", cfg.ema),
                    check("Bollinger", cfg.bollinger), check(L.tr("Volumen", "Volume"), cfg.volume), check("RSI 14", cfg.rsi)};
        }
        CheckBox lines = kind == Kind.CHART ? check(L.tr("Líneas y marcas de la app", "Lines and marks from the app"), cfg.drawings) : null;
        CheckBox openTime = check(L.tr("Hora de apertura de la bolsa (acciones)", "Market opening time (stocks)"), cfg.openTime);
        String[] themes = {"light", "dark", "system"};
        Spinner theme = spinner(L.tr("Tema", "Theme"), new String[] {L.tr("Claro", "Light"), L.tr("Oscuro", "Dark"), L.tr("El del sistema", "System")},
                Arrays.asList(themes).indexOf(cfg.theme));
        int[] minutes = {2, 15, 30, 60, 0};
        int chosen = minutes.length;
        for (int i = 0; i < minutes.length; i++) {
            if (minutes[i] == cfg.refreshMin) chosen = i;
        }
        Spinner refresh = spinner(L.tr("Actualizar", "Refresh"),
                new String[] {L.tr("Cada 2 min", "Every 2 min"), L.tr("Cada 15 min", "Every 15 min"), L.tr("Cada 30 min", "Every 30 min"), L.tr("Cada hora", "Every hour"), L.tr("Solo a mano", "Manual only"), L.tr("Personalizado", "Custom")}, chosen);
        EditText custom = new EditText(this);
        custom.setId(++lastId);
        custom.setInputType(InputType.TYPE_CLASS_NUMBER);
        custom.setHint(L.tr("Minutos (de 1 a 1440)", "Minutes (1 to 1440)"));
        if (chosen == minutes.length) custom.setText(String.valueOf(cfg.refreshMin));
        form.addView(custom);
        refresh.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
            @Override
            public void onItemSelected(AdapterView<?> parent, View view, int position, long rowId) {
                custom.setVisibility(position == minutes.length ? View.VISIBLE : View.GONE);
            }

            @Override
            public void onNothingSelected(AdapterView<?> parent) {}
        });

        Button save = new Button(this);
        save.setText(L.tr("Guardar", "Save"));
        form.addView(save);
        final Spinner fInterval = interval, fChart = chart, fMini = mini;
        final CheckBox[] fIndicators = indicators;
        save.setOnClickListener(v -> {
            List<String> list = new ArrayList<>(picker.symbols());
            if (list.isEmpty() || list.size() > kind.maxSymbols) {
                toast(L.tr("Pon entre 1 y ", "Enter between 1 and ") + kind.maxSymbols + L.tr(" símbolos", " symbols"));
                return;
            }
            for (String s : list) {
                if (!s.matches(SYMBOL)) {
                    toast(L.tr("Símbolo no válido: ", "Invalid symbol: ") + s);
                    return;
                }
            }
            if (kind == Kind.VALUATION && !list.get(0).startsWith(Config.STOCK_PREFIX)) {
                toast(L.tr("Solo hay PER y PEG de acciones de EE. UU.", "P/E and PEG are only available for US stocks"));
                return;
            }
            int every;
            if (refresh.getSelectedItemPosition() < minutes.length) {
                every = minutes[refresh.getSelectedItemPosition()];
            } else {
                String typed = custom.getText().toString();
                every = typed.matches("[0-9]{1,4}") ? Integer.parseInt(typed) : 0;
                if (every < 1 || every > 1440) {
                    toast(L.tr("Pon entre 1 y 1440 minutos", "Enter between 1 and 1440 minutes"));
                    return;
                }
            }
            Config next = new Config();
            next.symbols.addAll(list);
            if (fInterval != null) next.interval = intervals[fInterval.getSelectedItemPosition()];
            if (period != null) next.period = periods[period.getSelectedItemPosition()];
            if (fChart != null) next.chart = charts[fChart.getSelectedItemPosition()];
            if (fMini != null) next.mini = minis[fMini.getSelectedItemPosition()];
            if (fIndicators != null) {
                next.sma = fIndicators[0].isChecked();
                next.ema = fIndicators[1].isChecked();
                next.bollinger = fIndicators[2].isChecked();
                next.volume = fIndicators[3].isChecked();
                next.rsi = fIndicators[4].isChecked();
            }
            if (lines != null) next.drawings = lines.isChecked();
            next.openTime = openTime.isChecked();
            next.theme = themes[theme.getSelectedItemPosition()];
            next.refreshMin = every;
            // no se guarda lo que dejaría a los widgets sin cupo; bajar el consumo siempre se puede
            Config previous = Store.config(this, id);
            int calls = Reserve.widget(this, kind, next);
            int total = calls + Reserve.alerts(this) + Reserve.appUsed(this);
            for (int other : Widgets.allIds(this)) {
                Kind otherKind = Widgets.kindOf(this, other);
                Config config = Store.config(this, other);
                if (other != id && otherKind != null && config != null) total += Reserve.widget(this, otherKind, config);
            }
            if (total > Calc.DAILY_QUOTA && calls > (previous == null ? 0 : Reserve.widget(this, kind, previous))) {
                new AlertDialog.Builder(this).setMessage(L.tr("No se puede: serían unas ", "Not possible: that would be about ") + total
                        + L.tr(" consultas al día y el cupo es de ", " requests a day and the quota is ") + Calc.DAILY_QUOTA
                        + L.tr(". Actualiza con menos frecuencia o quita acciones", ". Refresh less often or remove stocks"))
                        .setPositiveButton(android.R.string.ok, null).show();
                return;
            }
            Store.delete(this, id);
            Store.saveConfig(this, id, next);
            Widgets.render(this, id);
            UpdateWorker.schedule(this);
            UpdateWorker.now(this, id);
            setResult(RESULT_OK, new Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id));
            finish();
        });

        ScrollView scroll = new ScrollView(this);
        scroll.setFitsSystemWindows(true);
        scroll.addView(form);
        setContentView(scroll);
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        if (picker != null) out.putStringArrayList("symbols", new ArrayList<>(picker.symbols()));
    }

    private void label(String text) {
        TextView t = new TextView(this);
        t.setText(text);
        t.setPadding(0, 16, 0, 4);
        form.addView(t);
    }

    private Spinner spinner(String title, String[] options, int selected) {
        label(title);
        Spinner s = new Spinner(this);
        s.setId(++lastId);
        s.setAdapter(new ArrayAdapter<>(this, android.R.layout.simple_spinner_dropdown_item, options));
        s.setSelection(Math.max(0, selected));
        form.addView(s);
        return s;
    }

    private CheckBox check(String title, boolean checked) {
        CheckBox b = new CheckBox(this);
        b.setId(++lastId);
        b.setText(title);
        b.setChecked(checked);
        form.addView(b);
        return b;
    }

    private void toast(String text) {
        Toast.makeText(this, text, Toast.LENGTH_SHORT).show();
    }
}
