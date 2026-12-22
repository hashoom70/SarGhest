package dev.margani.ghest;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.view.View;
import android.widget.RemoteViews;
import androidx.core.content.ContextCompat;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * The home screen widget: how many payments are overdue and the next few. The web app writes the
 * texts (see {@link Reminders#save}); nothing here reads the app's data, so a PIN lock can keep
 * the details off the home screen simply by sending a different text.
 */
public class WidgetProvider extends AppWidgetProvider {

    private static final int[] LINES = { R.id.widget_line1, R.id.widget_line2, R.id.widget_line3 };

    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        for (int id : ids) manager.updateAppWidget(id, views(context));
    }

    /** Redraw every widget on the home screen. */
    static void update(Context context) {
        AppWidgetManager manager = AppWidgetManager.getInstance(context);
        int[] ids = manager.getAppWidgetIds(new ComponentName(context, WidgetProvider.class));
        for (int id : ids) manager.updateAppWidget(id, views(context));
    }

    private static RemoteViews views(Context c) {
        JSONObject data = Reminders.widget(c);
        RemoteViews v = new RemoteViews(c.getPackageName(), R.layout.widget);
        v.setTextViewText(R.id.widget_title, data.optString("title", c.getString(R.string.app_name)));
        v.setTextViewText(R.id.widget_head, data.optString("head", ""));
        v.setTextColor(R.id.widget_head, ContextCompat.getColor(c, data.optBoolean("late") ? R.color.widget_late : R.color.widget_text));
        JSONArray lines = data.optJSONArray("lines");
        for (int i = 0; i < LINES.length; i++) {
            String line = lines == null ? "" : lines.optString(i, "");
            v.setTextViewText(LINES[i], line);
            v.setViewVisibility(LINES[i], line.isEmpty() ? View.GONE : View.VISIBLE);
        }
        PendingIntent open = PendingIntent.getActivity(c, 1, new Intent(c, MainActivity.class),
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        v.setOnClickPendingIntent(R.id.widget_root, open);
        return v;
    }
}
