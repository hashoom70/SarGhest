package dev.margani.ghest;

import android.Manifest;
import android.content.pm.PackageManager;
import android.os.Build;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** The web app's side of {@link Reminders}. */
@CapacitorPlugin(name = "Reminder")
public class ReminderPlugin extends Plugin {

    private static ReminderPlugin live;
    private boolean asked;

    @Override
    public void load() {
        live = this;
    }

    @Override
    protected void handleOnDestroy() {
        if (live == this) live = null;
    }

    /** A notification button was pressed while the app is running. */
    static void answered() {
        if (live != null) live.notifyListeners("answer", new JSObject());
    }

    @PluginMethod
    public void sync(PluginCall call) {
        JSArray items = call.getArray("items");
        JSObject labels = call.getObject("labels");
        if (items == null || labels == null) {
            call.reject("items and labels are required");
            return;
        }
        JSObject config = call.getObject("config");
        JSObject widget = call.getObject("widget");
        if (items.length() > 0) askPermission();
        Reminders.save(getContext(), items.toString(), labels.toString(),
            config == null ? "{}" : config.toString(), widget == null ? "{}" : widget.toString());
        call.resolve();
    }

    @PluginMethod
    public void clear(PluginCall call) {
        Reminders.clear(getContext());
        call.resolve();
    }

    @PluginMethod
    public void getAnswers(PluginCall call) {
        JSObject result = new JSObject();
        result.put("answers", Reminders.answers(getContext()));
        call.resolve(result);
    }

    @PluginMethod
    public void ack(PluginCall call) {
        JSArray keys = call.getArray("keys");
        if (keys != null) Reminders.ack(getContext(), keys);
        call.resolve();
    }

    private void askPermission() {
        if (asked || Build.VERSION.SDK_INT < 33) return;
        if (ContextCompat.checkSelfPermission(getContext(), Manifest.permission.POST_NOTIFICATIONS)
            == PackageManager.PERMISSION_GRANTED) return;
        asked = true;
        ActivityCompat.requestPermissions(getActivity(), new String[] { Manifest.permission.POST_NOTIFICATIONS }, 4001);
    }
}
