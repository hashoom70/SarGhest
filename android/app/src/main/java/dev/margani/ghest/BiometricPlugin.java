package dev.margani.ghest;

import android.content.DialogInterface;
import android.hardware.biometrics.BiometricManager;
import android.hardware.biometrics.BiometricPrompt;
import android.os.Build;
import android.os.CancellationSignal;
import androidx.annotation.RequiresApi;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.concurrent.Executor;

/**
 * Fingerprint (or other enrolled biometric) check with the framework's own prompt, Android 10 and up.
 * It only answers yes or no: the app's PIN lock stays the way in when this is unavailable or cancelled.
 */
@CapacitorPlugin(name = "Biometric")
public class BiometricPlugin extends Plugin {

    @PluginMethod
    public void isAvailable(PluginCall call) {
        JSObject result = new JSObject();
        result.put("available", Build.VERSION.SDK_INT >= 29 && canAuthenticate());
        call.resolve(result);
    }

    @RequiresApi(29)
    private boolean canAuthenticate() {
        BiometricManager manager = getContext().getSystemService(BiometricManager.class);
        if (manager == null) return false;
        int status = Build.VERSION.SDK_INT >= 30
            ? manager.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_WEAK)
            : manager.canAuthenticate();
        return status == BiometricManager.BIOMETRIC_SUCCESS;
    }

    @PluginMethod
    public void authenticate(PluginCall call) {
        if (Build.VERSION.SDK_INT < 29 || !canAuthenticate()) {
            call.reject("unavailable");
            return;
        }
        String title = call.getString("title", "");
        String cancel = call.getString("cancel", "Cancel");
        getActivity().runOnUiThread(() -> prompt(call, title, cancel));
    }

    @RequiresApi(29)
    private void prompt(PluginCall call, String title, String cancel) {
        Executor executor = getContext().getMainExecutor();
        final boolean[] answered = { false };
        BiometricPrompt.Builder builder = new BiometricPrompt.Builder(getContext())
            .setTitle(title)
            .setNegativeButton(cancel, executor, (DialogInterface dialog, int which) -> {
                if (!answered[0]) { answered[0] = true; call.reject("cancelled"); }
            });
        if (Build.VERSION.SDK_INT >= 30) builder.setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_WEAK);
        builder.build().authenticate(new CancellationSignal(), executor, new BiometricPrompt.AuthenticationCallback() {
            @Override
            public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                if (!answered[0]) { answered[0] = true; call.resolve(); }
            }

            @Override
            public void onAuthenticationError(int errorCode, CharSequence errString) {
                if (!answered[0]) { answered[0] = true; call.reject(String.valueOf(errString)); }
            }
        });
    }
}
