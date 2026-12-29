package com.sewsiness.app;

import android.app.Activity;
import android.hardware.biometrics.BiometricPrompt;
import android.hardware.biometrics.BiometricManager;
import android.os.Build;
import android.os.CancellationSignal;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

final class BiometricCipher {
    private static final String ALIAS = "sewsiness.native.biometric.v1";
    interface Completion {
        void success(Cipher cipher);
        void failure();
    }
    static boolean available(Activity activity) {
        if (Build.VERSION.SDK_INT < 30) return false;
        BiometricManager manager = activity.getSystemService(BiometricManager.class);
        return manager != null && manager.canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_STRONG)
            == BiometricManager.BIOMETRIC_SUCCESS;
    }
    static Cipher prepare(boolean encrypt, byte[] iv) throws Exception {
        if (Build.VERSION.SDK_INT < 30) throw new IllegalStateException("Biometric protection unavailable");
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (!store.containsAlias(ALIAS)) {
            if (!encrypt) throw new IllegalStateException("Missing biometric key");
            KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
            generator.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setKeySize(256).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setUserAuthenticationRequired(true)
                .setUserAuthenticationParameters(0, KeyProperties.AUTH_BIOMETRIC_STRONG)
                .setInvalidatedByBiometricEnrollment(true)
                .setRandomizedEncryptionRequired(true).build());
            generator.generateKey();
        }
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        SecretKey key = (SecretKey) store.getKey(ALIAS, null);
        if (encrypt) cipher.init(Cipher.ENCRYPT_MODE, key);
        else cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, iv));
        return cipher;
    }
    static CancellationSignal authenticate(Activity activity, Cipher cipher, Completion completion) {
        if (!available(activity)) { completion.failure(); return null; }
        CancellationSignal signal = new CancellationSignal();
        activity.runOnUiThread(() -> {
            try {
                new BiometricPrompt.Builder(activity)
                    .setTitle("Unlock Sewsiness")
                    .setSubtitle("Confirm your identity to protect your studio session")
                    .setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_STRONG)
                    .setNegativeButton("Use password", activity.getMainExecutor(), (dialog, which) -> {})
                    .build().authenticate(new BiometricPrompt.CryptoObject(cipher), signal,
                        activity.getMainExecutor(), new BiometricPrompt.AuthenticationCallback() {
                            @Override public void onAuthenticationSucceeded(BiometricPrompt.AuthenticationResult result) {
                                BiometricPrompt.CryptoObject crypto = result.getCryptoObject();
                                if (crypto == null || crypto.getCipher() == null) completion.failure();
                                else completion.success(crypto.getCipher());
                            }
                            @Override public void onAuthenticationError(int code, CharSequence message) {
                                completion.failure();
                            }
                        });
            } catch (Exception error) { completion.failure(); }
        });
        return signal;
    }
    static void clear() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        store.deleteEntry(ALIAS);
    }
}
