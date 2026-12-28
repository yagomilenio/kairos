package io.github.yagomilenio.kairos.widget;

import android.app.Activity;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.text.Editable;
import android.text.InputType;
import android.text.TextWatcher;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.TextView;
import android.widget.Toast;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/** Símbolos elegidos y buscador, como en la app. */
final class SymbolPicker {
    private final Activity activity;
    private final List<String> chosen;
    private final int max;
    private final LinearLayout selected, results;
    private final EditText field;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final List<Search.Hit> markets = new ArrayList<>();
    private List<Search.Hit> remote = new ArrayList<>();
    private String remoteQuery = "";
    private boolean failed;
    private Runnable pending;

    SymbolPicker(Activity activity, LinearLayout form, List<String> initial, int max, int fieldId) {
        this.activity = activity;
        this.max = max;
        chosen = new ArrayList<>(initial);
        selected = column(form);
        field = new EditText(activity);
        field.setId(fieldId);
        field.setHint(L.tr("Buscar: bitcoin, ETH/EUR, Apple…", "Search: bitcoin, ETH/EUR, Apple…"));
        field.setSingleLine();
        field.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        form.addView(field);
        results = column(form);
        field.addTextChangedListener(new TextWatcher() {
            @Override public void beforeTextChanged(CharSequence s, int a, int b, int c) {}
            @Override public void onTextChanged(CharSequence s, int a, int b, int c) {}
            @Override public void afterTextChanged(Editable s) {
                showResults();
                searchStocks();
            }
        });
        showSelected();
        showResults();
        loadMarkets();
    }

    List<String> symbols() {
        return chosen;
    }

    private LinearLayout column(LinearLayout parent) {
        LinearLayout l = new LinearLayout(activity);
        l.setOrientation(LinearLayout.VERTICAL);
        parent.addView(l);
        return l;
    }

    private void row(LinearLayout parent, String text, Runnable action) {
        Button b = new Button(activity);
        b.setAllCaps(false);
        b.setText(text);
        b.setOnClickListener(v -> action.run());
        parent.addView(b);
    }

    private void showSelected() {
        selected.removeAllViews();
        for (String s : chosen) {
            row(selected, Config.label(s) + "   ✕", () -> {
                chosen.remove(s);
                showSelected();
            });
        }
    }

    private void pick(String symbol) {
        if (max == 1) chosen.clear();
        if (!chosen.contains(symbol)) {
            if (chosen.size() >= max) {
                Toast.makeText(activity, L.tr("Máximo ", "Maximum ") + max + L.tr(": quita uno antes", ": remove one first"), Toast.LENGTH_SHORT).show();
                return;
            }
            chosen.add(symbol);
        }
        showSelected();
        field.setText("");
    }

    private String query() {
        return field.getText().toString().trim();
    }

    private void showResults() {
        results.removeAllViews();
        String q = query();
        if (q.isEmpty()) return;
        String preferred = chosen.isEmpty() ? null : Search.quoteOf(chosen.get(0));
        List<Search.Hit> found = remoteQuery.equals(q) ? remote : new ArrayList<>();
        List<Search.Hit> hits = Search.merge(Search.markets(markets, q, preferred == null ? "USDT" : preferred),
                Search.stocks(q, found, !markets.isEmpty()), q);
        for (Search.Hit h : hits) {
            String text = Config.label(h.symbol) + "  " + h.name + (Double.isNaN(h.price)
                    ? "  · " + h.kind + (h.symbol.startsWith(Config.CA_STOCK_PREFIX) ? " · Toronto" : "")
                    : "  " + Calc.price(h.price) + "  " + Calc.pct(h.change));
            row(results, text, () -> pick(h.symbol));
        }
        if (markets.isEmpty()) {
            TextView t = new TextView(activity);
            t.setText(failed ? L.tr("No se pudo cargar la lista de criptos.", "Could not load the crypto list.") : L.tr("Cargando…", "Loading…"));
            results.addView(t);
            String typed = q.toUpperCase(Locale.ROOT);
            if (failed && typed.matches("[A-Z0-9]{5,20}")) row(results, L.tr("Añadir ", "Add ") + typed, () -> pick(typed));
        }
    }

    private void loadMarkets() {
        new Thread(() -> {
            List<Search.Hit> all = new ArrayList<>();
            try {
                JSONArray rows = new JSONArray(Api.download(
                        Api.relay(Store.apiUrl(activity), "binance") + "/api/v3/ticker/24hr?type=MINI", Store.apiToken(activity)));
                for (int i = 0; i < rows.length(); i++) {
                    JSONObject r = rows.getJSONObject(i);
                    String symbol = r.getString("symbol");
                    double volume = r.getDouble("quoteVolume");
                    if (Search.quoteOf(symbol) == null || !(volume > 0)) continue;
                    double price = r.getDouble("lastPrice");
                    double open = r.getDouble("openPrice");
                    all.add(new Search.Hit(symbol, Search.marketName(symbol), price,
                            open > 0 ? (price - open) / open * 100 : 0, volume));
                }
            } catch (Exception e) {
                all.clear();
            }
            handler.post(() -> {
                markets.addAll(all);
                failed = all.isEmpty();
                showResults();
            });
        }).start();
    }

    private void searchStocks() {
        handler.removeCallbacks(pending);
        String q = query();
        if (q.length() < 2) return;
        pending = () -> new Thread(() -> {
            List<Search.Hit> found = new ArrayList<>();
            try {
                String own = Store.twelveKey(activity);
                JSONArray rows = new JSONObject(Api.download(
                        Api.relay(Store.apiUrl(activity), "twelvedata") + "/symbol_search?outputsize=30&symbol=" + Uri.encode(q)
                                + (own.isEmpty() ? "" : "&apikey=" + Uri.encode(own)),
                        Store.apiToken(activity))).getJSONArray("data");
                List<String> seen = new ArrayList<>();
                for (int i = 0; i < rows.length(); i++) {
                    JSONObject r = rows.getJSONObject(i);
                    String ticker = r.getString("symbol");
                    boolean us = r.optString("country").equals("United States");
                    boolean toronto = r.optString("country").equals("Canada") && r.optString("exchange").equals("TSX");
                    if ((!us && !toronto) || !ticker.matches("[A-Z][A-Z0-9.]{0,9}")) continue;
                    String name = r.optString("instrument_name");
                    Search.Hit hit = us ? Search.Hit.stock(ticker, name) : Search.Hit.toronto(ticker, name);
                    hit.kind = Search.kindOf(r.optString("instrument_type"));
                    if (seen.contains(hit.symbol)) continue;
                    seen.add(hit.symbol);
                    found.add(hit);
                }
            } catch (Exception e) {
                return;
            }
            handler.post(() -> {
                // una respuesta antigua puede llegar después de la del texto actual
                if (!q.equals(query())) return;
                remote = found;
                remoteQuery = q;
                showResults();
            });
        }).start();
        handler.postDelayed(pending, 400);
    }
}
