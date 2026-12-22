// Plugins that exist only inside the Android app (null in a browser).
import { Capacitor, registerPlugin } from './vendor/capacitor-core.js';

const native = Capacitor.isNativePlatform();
export const Biometric = native ? registerPlugin('Biometric') : null; // BiometricPlugin.java
export const Printer = native ? registerPlugin('Printer') : null;     // PrinterPlugin.java
