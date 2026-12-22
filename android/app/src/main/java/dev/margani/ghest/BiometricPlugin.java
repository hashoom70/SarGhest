package dev.margani.ghest;

import android.content.Intent;
import android.os.Build;
import android.provider.Settings;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.biometric.BiometricManager;
import androidx.biometric.BiometricPrompt;
import androidx.core.content.ContextCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.concurrent.Executor;

/**
 * Fingerprint or face (or iris) check with AndroidX Biometric, Android 6 and up. "Weak" biometrics are
 * accepted on purpose: on most phones the face unlock is one. It only answers yes or no; the app's
 * PIN lock stays the way in when this is unavailable or cancelled.
 */
@CapacitorPlugin(name = "Biometric")
public class BiometricPlugin extends Plugin {

    private static final int ALLOWED = BiometricManager.Authenticators.BIOMETRIC_WEAK;

    /** {available, reason, code}: reason is ok, enroll (nothing registered yet), none, busy, update or unknown; code is Android's own number. */
    @PluginMethod
    public void isAvailable(PluginCall call) {
        int status = BiometricManager.from(getContext()).canAuthenticate(ALLOWED);
        JSObject result = new JSObject();
        result.put("available", status == BiometricManager.BIOMETRIC_SUCCESS);
        result.put("reason", reason(status));
        result.put("code", status);
        call.resolve(result);
    }

    private static String reason(int status) {
        switch (status) {
            case BiometricManager.BIOMETRIC_SUCCESS: return "ok";
            case BiometricManager.BIOMETRIC_ERROR_NONE_ENROLLED: return "enroll";
            case BiometricManager.BIOMETRIC_ERROR_NO_HARDWARE:
            case BiometricManager.BIOMETRIC_ERROR_UNSUPPORTED: return "none";
            case BiometricManager.BIOMETRIC_ERROR_HW_UNAVAILABLE: return "busy";
            case BiometricManager.BIOMETRIC_ERROR_SECURITY_UPDATE_REQUIRED: return "update";
            default: return "unknown";
        }
    }

    @PluginMethod
    public void authenticate(PluginCall call) {
        if (BiometricManager.from(getContext()).canAuthenticate(ALLOWED) != BiometricManager.BIOMETRIC_SUCCESS) {
            call.reject("unavailable");
            return;
        }
        final String title = call.getString("title", "");
        final String cancel = call.getString("cancel", "Cancel");
        final AppCompatActivity activity = getActivity();
        activity.runOnUiThread(() -> {
            Executor executor = ContextCompat.getMainExecutor(activity);
            BiometricPrompt prompt = new BiometricPrompt(activity, executor, new BiometricPrompt.AuthenticationCallback() {
                @Override
                public void onAuthenticationSucceeded(@NonNull BiometricPrompt.AuthenticationResult result) {
                    call.resolve();
                }

                @Override
                public void onAuthenticationError(int errorCode, @NonNull CharSequence errString) {
                    call.reject(String.valueOf(errString), String.valueOf(errorCode));
                }
            });
            BiometricPrompt.PromptInfo info = new BiometricPrompt.PromptInfo.Builder()
                .setTitle(title)
                .setNegativeButtonText(cancel)
                .setAllowedAuthenticators(ALLOWED)
                .setConfirmationRequired(false)
                .build();
            prompt.authenticate(info);
        });
    }

    /** Open the phone's own screen for registering a fingerprint or face. */
    @PluginMethod
    public void enroll(PluginCall call) {
        Intent intent;
        if (Build.VERSION.SDK_INT >= 30) {
            intent = new Intent(Settings.ACTION_BIOMETRIC_ENROLL)
                .putExtra(Settings.EXTRA_BIOMETRIC_AUTHENTICATORS_ALLOWED, ALLOWED);
        } else {
            intent = new Intent(Settings.ACTION_SECURITY_SETTINGS);
        }
        try {
            getActivity().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            try {
                getActivity().startActivity(new Intent(Settings.ACTION_SETTINGS));
                call.resolve();
            } catch (Exception again) {
                call.reject("no settings");
            }
        }
    }
}
