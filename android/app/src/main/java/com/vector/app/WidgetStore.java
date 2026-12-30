package com.vector.app;

import android.content.Context;
import android.content.SharedPreferences;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * What the widgets show, and the taps made on them that the app has not seen yet. The app owns the
 * history; a widget only changes its own copy and leaves a note for the app.
 */
final class WidgetStore {

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences("vector-widgets", Context.MODE_PRIVATE);
    }

    static String today() {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
    }

    static synchronized void save(Context context, String state) {
        prefs(context).edit().putString("state", state).apply();
    }

    /** The saved state, with everything open again if the day has turned. Null before first launch. */
    static synchronized JSONObject load(Context context) {
        String raw = prefs(context).getString("state", null);
        if (raw == null) return null;
        try {
            JSONObject state = new JSONObject(raw);
            String today = today();
            if (!today.equals(state.getString("date"))) {
                JSONArray habits = state.getJSONArray("habits");
                for (int i = 0; i < habits.length(); i++) habits.getJSONObject(i).put("p", 0);
                state.put("date", today);
            }
            return state;
        } catch (JSONException e) {
            return null;
        }
    }

    static synchronized void tap(Context context, String id) {
        JSONObject state = load(context);
        if (state == null) return;
        try {
            JSONArray habits = state.getJSONArray("habits");
            for (int i = 0; i < habits.length(); i++) {
                JSONObject habit = habits.getJSONObject(i);
                if (!habit.getString("id").equals(id)) continue;
                double p = habit.getDouble("p");
                double next = p >= 1 ? 0 : Math.min(1, p + habit.getDouble("step"));
                habit.put("p", next > 0.999 ? 1 : next);
                JSONArray taps = new JSONArray(prefs(context).getString("taps", "[]"));
                // Numbered, always rising, so the app can tell which taps it has already counted.
                long n = Math.max(System.currentTimeMillis(), prefs(context).getLong("lastTap", 0) + 1);
                taps.put(new JSONObject().put("n", n).put("date", state.getString("date")).put("id", id));
                prefs(context)
                    .edit()
                    .putString("state", state.toString())
                    .putString("taps", taps.toString())
                    .putLong("lastTap", n)
                    .apply();
                return;
            }
        } catch (JSONException e) {
            // A state the widget cannot read is replaced the next time the app opens.
        }
    }

    static synchronized JSONArray pendingTaps(Context context) throws JSONException {
        return new JSONArray(prefs(context).getString("taps", "[]"));
    }

    static synchronized void clearTaps(Context context, long upTo) throws JSONException {
        JSONArray taps = pendingTaps(context);
        JSONArray later = new JSONArray();
        for (int i = 0; i < taps.length(); i++) {
            if (taps.getJSONObject(i).getLong("n") > upTo) later.put(taps.getJSONObject(i));
        }
        prefs(context).edit().putString("taps", later.toString()).apply();
    }
}
