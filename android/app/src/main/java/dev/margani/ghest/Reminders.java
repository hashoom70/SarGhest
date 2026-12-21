package dev.margani.ghest;

import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import java.util.Calendar;
import java.util.HashSet;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Instalment reminders. The web app hands over the instalments still to be answered; this class
 * decides which are due, posts them, and sets one alarm for the next one. Everything is local.
 */
final class Reminders {

    static final String ACTION_WAKE = "sareghest.WAKE";
    static final String ACTION_ANSWER = "sareghest.ANSWER";
    static final String ACTION_DISMISSED = "sareghest.DISMISSED";
    static final String EXTRA_KEY = "key";
    static final String EXTRA_VALUE = "value";

    private static final String PREFS = "reminders";
    private static final String CHANNEL = "instalments";
    private static final int HOUR = 9;
    private static final long DAY = 24 * 60 * 60 * 1000L;
    private static final int FLAGS = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;

    private Reminders() {}

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private static JSONObject object(Context c, String name) {
        try {
            return new JSONObject(prefs(c).getString(name, "{}"));
        } catch (JSONException e) {
            return new JSONObject();
        }
    }

    private static JSONArray items(Context c) {
        try {
            return new JSONArray(prefs(c).getString("items", "[]"));
        } catch (JSONException e) {
            return new JSONArray();
        }
    }

    private static void put(Context c, String name, String value) {
        prefs(c).edit().putString(name, value).commit();
    }

    static JSONObject labels(Context c) {
        return object(c, "labels");
    }

    static synchronized void save(Context c, String items, String labels) {
        put(c, "items", items);
        put(c, "labels", labels);
        refresh(c, null);
    }

    /** "paid" or "unpaid" from a notification; kept until the app has stored it. */
    static synchronized void answer(Context c, String key, String value) {
        JSONObject answers = object(c, "answers");
        try {
            answers.put(key, value);
        } catch (JSONException e) {
            return;
        }
        put(c, "answers", answers.toString());
        refresh(c, null);
    }

    static synchronized void snooze(Context c, String key, int days) {
        Calendar at = Calendar.getInstance();
        at.add(Calendar.DAY_OF_MONTH, days);
        at.set(Calendar.HOUR_OF_DAY, HOUR);
        at.set(Calendar.MINUTE, 0);
        at.set(Calendar.SECOND, 0);
        at.set(Calendar.MILLISECOND, 0);
        JSONObject snooze = object(c, "snooze");
        try {
            snooze.put(key, at.getTimeInMillis());
        } catch (JSONException e) {
            return;
        }
        put(c, "snooze", snooze.toString());
        refresh(c, null);
    }

    static synchronized JSONObject answers(Context c) {
        return object(c, "answers");
    }

    static synchronized void ack(Context c, JSONArray keys) {
        JSONObject answers = object(c, "answers");
        for (int i = 0; i < keys.length(); i++) answers.remove(keys.optString(i));
        put(c, "answers", answers.toString());
    }

    static synchronized void refresh(Context c) {
        refresh(c, null);
    }

    /** @param swiped key of a notification the user swiped away: it comes straight back, silently. */
    static synchronized void refresh(Context c, String swiped) {
        NotificationManagerCompat manager = NotificationManagerCompat.from(c);
        JSONArray items = items(c);
        JSONObject labels = labels(c);
        JSONObject answers = object(c, "answers");
        JSONObject snooze = object(c, "snooze");
        Set<String> posted = new HashSet<>(prefs(c).getStringSet("posted", new HashSet<String>()));
        Set<String> showing = new HashSet<>();
        long now = System.currentTimeMillis();
        long next = now + DAY;

        for (int i = 0; i < items.length(); i++) {
            JSONObject item = items.optJSONObject(i);
            if (item == null) continue;
            String key = item.optString("key");
            if (answers.has(key)) continue;
            long at = snooze.has(key) ? snooze.optLong(key) : dueAt(item.optString("date"));
            if (at > now) {
                next = Math.min(next, at);
            } else if (manager.areNotificationsEnabled()) {
                post(c, manager, item, labels, key.equals(swiped));
                showing.add(key);
            }
        }

        for (String key : posted) {
            if (!showing.contains(key)) manager.cancel(key.hashCode());
        }
        prefs(c).edit().putStringSet("posted", showing).commit();

        AlarmManager alarms = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        PendingIntent wake = broadcast(c, ACTION_WAKE, "", null);
        if (items.length() == 0) alarms.cancel(wake);
        else alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, wake);
    }

    /** 09:00 local time on an ISO date. */
    private static long dueAt(String iso) {
        String[] p = iso.split("-");
        if (p.length != 3) return Long.MAX_VALUE;
        Calendar at = Calendar.getInstance();
        at.clear();
        at.set(Integer.parseInt(p[0]), Integer.parseInt(p[1]) - 1, Integer.parseInt(p[2]), HOUR, 0);
        return at.getTimeInMillis();
    }

    private static Uri uri(String action, String key, String value) {
        return Uri.parse("sareghest://" + action + "/" + Uri.encode(key) + "/" + value);
    }

    private static PendingIntent broadcast(Context c, String action, String key, String value) {
        Intent intent = new Intent(c, ReminderReceiver.class)
            .setAction(action)
            .setData(uri(action, key, value))
            .putExtra(EXTRA_KEY, key)
            .putExtra(EXTRA_VALUE, value);
        return PendingIntent.getBroadcast(c, 0, intent, FLAGS);
    }

    private static void post(Context c, NotificationManagerCompat manager, JSONObject item, JSONObject labels, boolean silent) {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL, labels.optString("channel", "Reminders"), NotificationManager.IMPORTANCE_HIGH);
            c.getSystemService(NotificationManager.class).createNotificationChannel(channel);
        }
        String key = item.optString("key");
        PendingIntent open = PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), FLAGS);
        Intent later = new Intent(c, SnoozeActivity.class)
            .setData(uri("snooze", key, null))
            .putExtra(EXTRA_KEY, key)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);

        NotificationCompat.Builder b = new NotificationCompat.Builder(c, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_reminder)
            .setContentTitle(item.optString("title"))
            .setContentText(item.optString("text"))
            .setStyle(new NotificationCompat.BigTextStyle().bigText(item.optString("text")))
            .setContentIntent(open)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setOngoing(true)
            .setAutoCancel(false)
            .setOnlyAlertOnce(true)
            .setSilent(silent)
            // Android 14+ lets ongoing notifications be swiped away; this brings it back.
            .setDeleteIntent(broadcast(c, ACTION_DISMISSED, key, null))
            .addAction(0, labels.optString("paid"), broadcast(c, ACTION_ANSWER, key, "paid"))
            .addAction(0, labels.optString("unpaid"), broadcast(c, ACTION_ANSWER, key, "unpaid"))
            .addAction(0, labels.optString("later"), PendingIntent.getActivity(c, 0, later, FLAGS));
        try {
            manager.notify(key.hashCode(), b.build());
        } catch (SecurityException ignored) {
            // Permission withdrawn between the check and here.
        }
    }
}
