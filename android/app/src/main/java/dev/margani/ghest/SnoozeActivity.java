package dev.margani.ghest;

import android.app.Activity;
import android.app.AlertDialog;
import android.os.Bundle;
import org.json.JSONArray;
import org.json.JSONObject;

/** A small dialog over whatever is on screen: snooze 1 day, 7 days, 2 weeks or 3 weeks. */
public class SnoozeActivity extends Activity {

    private static final int[] DAYS = { 1, 7, 14, 21 };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        final String key = getIntent().getStringExtra(Reminders.EXTRA_KEY);
        JSONObject labels = Reminders.labels(this);
        JSONArray options = labels.optJSONArray("options");
        if (key == null || options == null) {
            finish();
            return;
        }
        String[] names = new String[DAYS.length];
        for (int i = 0; i < DAYS.length; i++) names[i] = options.optString(i);
        new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert)
            .setTitle(labels.optString("snoozeTitle"))
            .setItems(names, (dialog, i) -> Reminders.snooze(this, key, DAYS[i]))
            .setOnDismissListener(dialog -> finish())
            .show();
    }
}
