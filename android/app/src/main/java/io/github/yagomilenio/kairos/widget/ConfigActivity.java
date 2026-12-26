package io.github.yagomilenio.kairos.widget;

import android.app.Activity;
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
            cfg.symbols.addAll(mine.subList(0, Math.min(mine.size(), kind.maxSymbols)));
        }

        form = new LinearLayout(this);
        form.setOrientation(LinearLayout.VERTICAL);
        int pad = Math.round(16 * getResources().getDisplayMetrics().density);
        form.setPadding(pad, pad, pad, pad);

        label(kind.maxSymbols == 1 ? "Símbolo" : "Símbolos (máximo " + kind.maxSymbols + ")");
        ArrayList<String> kept = state == null ? null : state.getStringArrayList("symbols");
        picker = new SymbolPicker(this, form, kept != null ? kept : cfg.symbols, kind.maxSymbols, ++lastId);

        boolean hasChart = kind.bars > 0;
        Spinner interval = null, chart = null, mini = null;
        String[] intervals = {"15m", "1h", "4h", "1d", "1w"};
        String[] charts = {"candle", "heikin", "line", "area"};
        String[] minis = {"line", "candle", "none"};
        if (hasChart) {
            interval = spinner("Temporalidad de la gráfica", intervals, Arrays.asList(intervals).indexOf(cfg.interval));
        }
        Calc.Period[] periods = Calc.Period.values();
        List<String> periodNames = new ArrayList<>(Arrays.asList(
                "Hoy (desde tu medianoche)", "Hoy (desde las 00:00 UTC)", "Últimas 24 h", "7 días", "30 días"));
        if (hasChart) periodNames.add("Lo que abarca la gráfica");
        Spinner period = spinner("La variación se mide sobre", periodNames.toArray(new String[0]), cfg.period.ordinal());
        if (kind == Kind.CHART || kind == Kind.QUAD) {
            chart = spinner("Tipo de gráfica", new String[] {"Velas", "Heikin Ashi", "Línea", "Área"},
                    Arrays.asList(charts).indexOf(cfg.chart));
        }
        if (kind == Kind.LIST) {
            mini = spinner("Gráfica en cada fila", new String[] {"Línea", "Velas", "Sin gráfica"},
                    Arrays.asList(minis).indexOf(cfg.mini));
        }
        CheckBox[] indicators = null;
        if (kind == Kind.CHART) {
            indicators = new CheckBox[] {check("SMA 20", cfg.sma), check("EMA 50", cfg.ema),
                    check("Bollinger", cfg.bollinger), check("Volumen", cfg.volume), check("RSI 14", cfg.rsi)};
        }
        String[] themes = {"light", "dark", "system"};
        Spinner theme = spinner("Tema", new String[] {"Claro", "Oscuro", "El del sistema"},
                Arrays.asList(themes).indexOf(cfg.theme));
        int[] minutes = {2, 15, 30, 60, 0};
        int chosen = minutes.length;
        for (int i = 0; i < minutes.length; i++) {
            if (minutes[i] == cfg.refreshMin) chosen = i;
        }
        Spinner refresh = spinner("Actualizar",
                new String[] {"Cada 2 min", "Cada 15 min", "Cada 30 min", "Cada hora", "Solo a mano", "Personalizado"}, chosen);
        EditText custom = new EditText(this);
        custom.setId(++lastId);
        custom.setInputType(InputType.TYPE_CLASS_NUMBER);
        custom.setHint("Minutos (de 1 a 1440)");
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
        save.setText("Guardar");
        form.addView(save);
        final Spinner fInterval = interval, fChart = chart, fMini = mini;
        final CheckBox[] fIndicators = indicators;
        save.setOnClickListener(v -> {
            List<String> list = new ArrayList<>(picker.symbols());
            if (list.isEmpty() || list.size() > kind.maxSymbols) {
                toast("Pon entre 1 y " + kind.maxSymbols + " símbolos");
                return;
            }
            for (String s : list) {
                if (!s.matches(SYMBOL)) {
                    toast("Símbolo no válido: " + s);
                    return;
                }
            }
            int every;
            if (refresh.getSelectedItemPosition() < minutes.length) {
                every = minutes[refresh.getSelectedItemPosition()];
            } else {
                String typed = custom.getText().toString();
                every = typed.matches("[0-9]{1,4}") ? Integer.parseInt(typed) : 0;
                if (every < 1 || every > 1440) {
                    toast("Pon entre 1 y 1440 minutos");
                    return;
                }
            }
            Config next = new Config();
            next.symbols.addAll(list);
            if (fInterval != null) next.interval = intervals[fInterval.getSelectedItemPosition()];
            next.period = periods[period.getSelectedItemPosition()];
            if (fChart != null) next.chart = charts[fChart.getSelectedItemPosition()];
            if (fMini != null) next.mini = minis[fMini.getSelectedItemPosition()];
            if (fIndicators != null) {
                next.sma = fIndicators[0].isChecked();
                next.ema = fIndicators[1].isChecked();
                next.bollinger = fIndicators[2].isChecked();
                next.volume = fIndicators[3].isChecked();
                next.rsi = fIndicators[4].isChecked();
            }
            next.theme = themes[theme.getSelectedItemPosition()];
            next.refreshMin = every;
            int stocks = 0;
            for (String s : list) {
                if (Config.isStock(s)) stocks++;
            }
            int calls = Calc.quickStockCalls(stocks, every);
            // 800 al día es el cupo gratuito; no impide guardar, porque la clave puede ser de pago
            if (calls > 800) {
                Toast.makeText(this, "Unas " + calls + " consultas por sesión: el plan gratuito de Twelve Data da 800 al día",
                        Toast.LENGTH_LONG).show();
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
