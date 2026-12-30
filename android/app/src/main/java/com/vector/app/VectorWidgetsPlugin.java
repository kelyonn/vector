package com.vector.app;

import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.os.Build;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONException;

/** The app's side of the home screen widgets. */
@CapacitorPlugin(name = "VectorWidgets")
public class VectorWidgetsPlugin extends Plugin {

    /** The web view does not reliably hear that it is back, so say so: there may be taps waiting. */
    @Override
    protected void handleOnResume() {
        super.handleOnResume();
        notifyListeners("resume", new JSObject());
    }

    @PluginMethod
    public void update(PluginCall call) {
        String state = call.getString("state");
        if (state == null) {
            call.reject("state is missing");
            return;
        }
        WidgetStore.save(getContext(), state);
        VectorWidget.refreshAll(getContext());
        call.resolve();
    }

    @PluginMethod
    public void takeTaps(PluginCall call) {
        try {
            JSObject result = new JSObject();
            result.put("taps", new JSArray(WidgetStore.takeTaps(getContext()).toString()));
            call.resolve(result);
        } catch (JSONException e) {
            call.reject("Could not read widget taps", e);
        }
    }

    @PluginMethod
    public void pin(PluginCall call) {
        Context context = getContext();
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        boolean asked = false;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && manager.isRequestPinAppWidgetSupported()) {
            Class<?> kind = "count".equals(call.getString("kind")) ? CountWidget.class : ListWidget.class;
            asked = manager.requestPinAppWidget(new ComponentName(context, kind), null, null);
        }
        JSObject result = new JSObject();
        result.put("asked", asked);
        call.resolve(result);
    }
}
