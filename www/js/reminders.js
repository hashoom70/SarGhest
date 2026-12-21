// Bridge to ReminderPlugin.java. In a browser there are no background reminders.

import { Capacitor, registerPlugin } from './vendor/capacitor-core.js';

export const Reminder = Capacitor.isNativePlatform() ? registerPlugin('Reminder') : null;
