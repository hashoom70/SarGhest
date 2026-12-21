package dev.margani.ghest;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Alarm, notification buttons, swipe, reboot, update and clock changes. */
public class ReminderReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        String action = intent.getAction();
        String key = intent.getStringExtra(Reminders.EXTRA_KEY);
        if (Reminders.ACTION_ANSWER.equals(action) && key != null) {
            Reminders.answer(context, key, intent.getStringExtra(Reminders.EXTRA_VALUE));
            ReminderPlugin.answered();
        } else if (Reminders.ACTION_DISMISSED.equals(action) && key != null) {
            Reminders.refresh(context, key);
        } else {
            Reminders.refresh(context);
        }
    }
}
