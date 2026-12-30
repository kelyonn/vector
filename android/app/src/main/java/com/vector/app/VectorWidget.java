package com.vector.app;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.net.Uri;
import android.util.Base64;
import android.view.View;
import android.widget.RemoteViews;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Draws both widgets. The two subclasses exist so the launcher can offer them separately. */
abstract class VectorWidget extends AppWidgetProvider {

    private static final String TAP = "com.vector.app.TAP";
    private static final int[] ROWS = { R.id.row0, R.id.row1, R.id.row2 };
    private static final int[] NAMES = { R.id.name0, R.id.name1, R.id.name2 };
    private static final int[] DOTS = { R.id.dot0, R.id.dot1, R.id.dot2 };

    abstract boolean hasList();

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        RemoteViews views = build(context, hasList());
        for (int id : ids) manager.updateAppWidget(id, views);
    }

    @Override
    public void onReceive(Context context, Intent intent) {
        if (TAP.equals(intent.getAction()) && intent.getData() != null) {
            WidgetStore.tap(context, intent.getData().getSchemeSpecificPart());
            refreshAll(context);
            return;
        }
        super.onReceive(context, intent);
    }

    static void refreshAll(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        manager.updateAppWidget(new ComponentName(context, ListWidget.class), build(context, true));
        manager.updateAppWidget(new ComponentName(context, CountWidget.class), build(context, false));
    }

    private static RemoteViews build(Context context, boolean list) {
        RemoteViews views = new RemoteViews(context.getPackageName(), list ? R.layout.widget_list : R.layout.widget_count);
        Intent open = new Intent(context, MainActivity.class);
        views.setOnClickPendingIntent(
            R.id.widget,
            PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)
        );

        JSONObject state = WidgetStore.load(context);
        if (state == null) return views;
        try {
            String style = state.getString("style");
            int room = Color.parseColor(state.getString("room"));
            boolean clear = "clear".equals(style);
            boolean black = "black".equals(style);
            int background = black ? Color.rgb(12, 12, 13) : clear ? Color.WHITE : room;
            boolean bright = !black && !clear && Color.luminance(background) > 0.17;
            int ink = bright ? Color.rgb(26, 6, 2) : Color.WHITE;
            views.setInt(R.id.back, "setColorFilter", background);
            views.setInt(R.id.back, "setImageAlpha", clear ? 56 : 255);

            JSONArray habits = state.getJSONArray("habits");
            double done = 0;
            List<JSONObject> order = new ArrayList<>();
            List<JSONObject> finished = new ArrayList<>();
            for (int i = 0; i < habits.length(); i++) {
                JSONObject habit = habits.getJSONObject(i);
                done += habit.getDouble("p");
                (habit.getDouble("p") < 1 ? order : finished).add(habit);
            }
            int left = order.size();
            order.addAll(finished);

            JSONArray frames = state.getJSONArray("frames");
            if (frames.length() > 0 && habits.length() > 0) {
                int frame = (int) Math.round((done / habits.length()) * (frames.length() - 1));
                byte[] png = Base64.decode(frames.getString(frame), Base64.DEFAULT);
                views.setImageViewBitmap(R.id.metal, BitmapFactory.decodeByteArray(png, 0, png.length));
            }

            if (!list) {
                views.setTextViewText(R.id.count, left > 0 ? left + " left" : "All done");
                views.setTextColor(R.id.count, ink);
                return views;
            }

            for (int i = 0; i < ROWS.length; i++) {
                if (i >= order.size()) {
                    views.setViewVisibility(ROWS[i], View.INVISIBLE);
                    continue;
                }
                JSONObject habit = order.get(i);
                String id = habit.getString("id");
                views.setViewVisibility(ROWS[i], View.VISIBLE);
                views.setTextViewText(NAMES[i], habit.getString("name"));
                views.setTextColor(NAMES[i], ink);
                views.setImageViewBitmap(DOTS[i], dot((float) habit.getDouble("p"), ink, background));
                Intent tap = new Intent(context, ListWidget.class).setAction(TAP).setData(Uri.fromParts("habit", id, null));
                views.setOnClickPendingIntent(
                    ROWS[i],
                    PendingIntent.getBroadcast(context, 0, tap, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)
                );
            }
        } catch (JSONException | IllegalArgumentException e) {
            // Show the plain widget rather than crash the launcher.
        }
        return views;
    }

    /** A ring that fills as the habit does, and becomes a ticked disc when it is finished. */
    private static Bitmap dot(float p, int ink, int background) {
        int size = 96;
        Bitmap bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888);
        Canvas canvas = new Canvas(bitmap);
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        paint.setColor(ink);
        if (p >= 1) {
            canvas.drawCircle(48, 48, 44, paint);
            paint.setColor(background);
            paint.setStyle(Paint.Style.STROKE);
            paint.setStrokeWidth(9);
            Path tick = new Path();
            tick.moveTo(28, 50);
            tick.lineTo(42, 64);
            tick.lineTo(68, 34);
            canvas.drawPath(tick, paint);
            return bitmap;
        }
        paint.setStyle(Paint.Style.STROKE);
        paint.setStrokeWidth(8);
        paint.setAlpha(80);
        canvas.drawCircle(48, 48, 40, paint);
        paint.setAlpha(255);
        canvas.drawArc(8, 8, 88, 88, -90, 360 * p, false, paint);
        return bitmap;
    }
}
