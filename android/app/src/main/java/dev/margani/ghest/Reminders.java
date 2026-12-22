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
import java.util.Locale;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/**
 * Reminders. The web app hands over the payments still to be answered, each with the days before the
 * due date it wants reminders on (several) and the time of day, plus what the home screen widget
 * shows; this class decides which are due, posts them, and sets one alarm for the next one.
 * The notification appears at the first of those times, is posted again with an alert at each later
 * one, and stays until answered. Everything is local.
 */
final class Reminders {

    static final String ACTION_WAKE = "sareghest.WAKE";
    static final String ACTION_ANSWER = "sareghest.ANSWER";
    static final String ACTION_DISMISSED = "sareghest.DISMISSED";
    static final String EXTRA_KEY = "key";
    static final String EXTRA_VALUE = "value";

    private static final String PREFS = "reminders";
    private static final String CHANNEL = "instalments";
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

    static synchronized void save(Context c, String items, String labels, String config, String widget) {
        put(c, "items", items);
        put(c, "labels", labels);
        put(c, "config", config);
        put(c, "widget", widget);
        refresh(c, null);
        WidgetProvider.update(c);
    }

    /** Erase all data: nothing left to remind about, no answers, no snoozes. */
    static synchronized void clear(Context c) {
        NotificationManagerCompat manager = NotificationManagerCompat.from(c);
        for (String key : prefs(c).getStringSet("posted", new HashSet<String>())) manager.cancel(key.hashCode());
        prefs(c).edit().clear().commit();
        refresh(c, null);
        WidgetProvider.update(c);
    }

    static JSONObject widget(Context c) {
        return object(c, "widget");
    }

    /** Days before the due date, hour and minute the user chose (default: the due day at 09:00). */
    private static int setting(Context c, String name, int fallback) {
        return object(c, "config").optInt(name, fallback);
    }

    private static String today() {
        Calendar now = Calendar.getInstance();
        return String.format(Locale.US, "%04d-%02d-%02d", now.get(Calendar.YEAR), now.get(Calendar.MONTH) + 1, now.get(Calendar.DAY_OF_MONTH));
    }

    /** "paid" or "unpaid" from a notification, and the day it was answered; kept until the app has stored it. */
    static synchronized void answer(Context c, String key, String value) {
        JSONObject answers = object(c, "answers");
        try {
            answers.put(key, new JSONObject().put("v", value).put("on", today()));
        } catch (JSONException e) {
            return;
        }
        put(c, "answers", answers.toString());
        refresh(c, null);
    }

    static synchronized void snooze(Context c, String key, int days) {
        int hour = setting(c, "hour", 9), minute = setting(c, "minute", 0);
        JSONArray items = items(c);
        for (int i = 0; i < items.length(); i++) {
            JSONObject item = items.optJSONObject(i);
            if (item != null && key.equals(item.optString("key"))) {
                hour = item.optInt("hour", hour);
                minute = item.optInt("minute", minute);
            }
        }
        Calendar at = Calendar.getInstance();
        at.add(Calendar.DAY_OF_MONTH, days);
        at.set(Calendar.HOUR_OF_DAY, hour);
        at.set(Calendar.MINUTE, minute);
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

    /** The days before the due date this item wants reminders on; the app-wide one when it names none. */
    private static JSONArray daysOf(Context c, JSONObject item) {
        JSONArray days = item.optJSONArray("offsets");
        return days != null ? days : new JSONArray().put(setting(c, "days", 0));
    }

    /** @param swiped key of a notification the user swiped away: it comes straight back, silently. */
    static synchronized void refresh(Context c, String swiped) {
        NotificationManagerCompat manager = NotificationManagerCompat.from(c);
        JSONArray items = items(c);
        JSONObject labels = labels(c);
        JSONObject answers = object(c, "answers");
        JSONObject snooze = object(c, "snooze");
        JSONObject stages = object(c, "stage");
        Set<String> posted = new HashSet<>(prefs(c).getStringSet("posted", new HashSet<String>()));
        Set<String> showing = new HashSet<>();
        JSONObject stagesNow = new JSONObject();
        long now = System.currentTimeMillis();
        long next = now + DAY;
        String today = today();

        for (int i = 0; i < items.length(); i++) {
            JSONObject item = items.optJSONObject(i);
            if (item == null) continue;
            String key = item.optString("key");
            // Answered, or answered "not paid" earlier: no notification (the widget still lists it).
            if (answers.has(key) || item.optBoolean("quiet")) continue;
            String date = item.optString("date");
            boolean late = date.compareTo(today) < 0;
            long stage;    // the reminder time reached last; a new one means a fresh alert
            String when;   // which of the item's texts to show: days before the due date, or "over"
            if (snooze.has(key)) {
                long at = snooze.optLong(key);
                if (at > now) {
                    next = Math.min(next, at);
                    continue;
                }
                stage = at;
                when = late ? "over" : "0";
            } else {
                JSONArray days = daysOf(c, item);
                int hour = item.optInt("hour", setting(c, "hour", 9));
                int minute = item.optInt("minute", setting(c, "minute", 0));
                long last = -1;
                int lastDays = 0;
                for (int j = 0; j < days.length(); j++) {
                    int d = days.optInt(j);
                    long at = remindAt(date, d, hour, minute);
                    if (at <= now) {
                        if (at > last) {
                            last = at;
                            lastDays = d;
                        }
                    } else {
                        next = Math.min(next, at);
                    }
                }
                if (last < 0) continue; // none reached yet, or this one asks for no reminders
                stage = last;
                when = late ? "over" : String.valueOf(lastDays);
            }
            if (!manager.areNotificationsEnabled()) continue;
            boolean fresh = !posted.contains(key) || stages.optLong(key, -1) != stage;
            post(c, manager, item, labels, when, key.equals(swiped) || !fresh, fresh);
            showing.add(key);
            try {
                stagesNow.put(key, stage);
            } catch (JSONException ignored) {
                // A long and a string key cannot fail to fit.
            }
        }

        for (String key : posted) {
            if (!showing.contains(key)) manager.cancel(key.hashCode());
        }
        prefs(c).edit().putStringSet("posted", showing).putString("stage", stagesNow.toString()).commit();

        AlarmManager alarms = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        PendingIntent wake = broadcast(c, ACTION_WAKE, "", null);
        if (items.length() == 0) {
            alarms.cancel(wake);
        } else if (Build.VERSION.SDK_INT < 31 || alarms.canScheduleExactAlarms()) {
            try {
                alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, wake);
            } catch (SecurityException e) {
                alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, wake);
            }
        } else {
            alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, wake);
        }
    }

    /** The time a reminder appears: `before` days ahead of the due date, at hour:minute local time. */
    private static long remindAt(String iso, int before, int hour, int minute) {
        String[] p = iso.split("-");
        if (p.length != 3) return Long.MAX_VALUE;
        Calendar at = Calendar.getInstance();
        at.clear();
        at.set(Integer.parseInt(p[0]), Integer.parseInt(p[1]) - 1, Integer.parseInt(p[2]), hour, minute);
        at.add(Calendar.DAY_OF_MONTH, -before);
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

    private static void post(Context c, NotificationManagerCompat manager, JSONObject item, JSONObject labels,
                             String when, boolean silent, boolean alert) {
        if (Build.VERSION.SDK_INT >= 26) {
            NotificationChannel channel = new NotificationChannel(
                CHANNEL, labels.optString("channel", "Reminders"), NotificationManager.IMPORTANCE_HIGH);
            c.getSystemService(NotificationManager.class).createNotificationChannel(channel);
        }
        String key = item.optString("key");
        JSONObject texts = item.optJSONObject("texts");
        String text = texts != null && texts.has(when) ? texts.optString(when) : item.optString("text");
        PendingIntent open = PendingIntent.getActivity(c, 0, new Intent(c, MainActivity.class), FLAGS);
        Intent later = new Intent(c, SnoozeActivity.class)
            .setData(uri("snooze", key, null))
            .putExtra(EXTRA_KEY, key)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TASK);

        NotificationCompat.Builder b = new NotificationCompat.Builder(c, CHANNEL)
            .setSmallIcon(R.drawable.ic_stat_reminder)
            .setContentTitle(item.optString("title"))
            .setContentText(text)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
            .setContentIntent(open)
            .setCategory(NotificationCompat.CATEGORY_REMINDER)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setOngoing(true)
            .setAutoCancel(false)
            .setOnlyAlertOnce(!alert)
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
