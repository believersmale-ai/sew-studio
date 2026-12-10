package com.sewsiness.app;

import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import android.util.AtomicFile;

@CapacitorPlugin(name = "SecureSession")
public class SecureSessionPlugin extends Plugin {
    private static final String ALIAS = "sewsiness.native.refresh.v1";
    private AtomicFile storage() {
        return new AtomicFile(new File(getContext().getNoBackupFilesDir(), "native-refresh.v1"));
    }
    private SecretKey key(boolean create) throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(ALIAS)) return (SecretKey) store.getKey(ALIAS, null);
        if (!create) throw new IllegalStateException("Missing device key");
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setKeySize(256).setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setRandomizedEncryptionRequired(true).build());
        return generator.generateKey();
    }
    @PluginMethod
    public synchronized void write(PluginCall call) {
        String token = call.getString("token");
        if (token == null || !token.matches("snr_[A-Za-z0-9_-]{43}")) {
            call.reject("Invalid refresh credential"); return;
        }
        AtomicFile file = storage();
        FileOutputStream output = null;
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, key(true));
            String payload = Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP) + ":" +
                Base64.encodeToString(cipher.doFinal(token.getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP);
            output = file.startWrite();
            output.write(payload.getBytes(StandardCharsets.UTF_8));
            file.finishWrite(output);
            call.resolve();
        } catch (Exception e) {
            if (output != null) file.failWrite(output);
            call.reject("Secure storage write failed");
        }
    }
    @PluginMethod
    public synchronized void read(PluginCall call) {
        try {
            AtomicFile file = storage();
            JSObject result = new JSObject();
            if (!file.getBaseFile().exists()) { call.resolve(result); return; }
            String[] parts = new String(file.readFully(), StandardCharsets.UTF_8).split(":", -1);
            if (parts.length != 2) throw new IllegalStateException("Invalid ciphertext");
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, key(false), new GCMParameterSpec(128, Base64.decode(parts[0], Base64.NO_WRAP)));
            String token = new String(cipher.doFinal(Base64.decode(parts[1], Base64.NO_WRAP)), StandardCharsets.UTF_8);
            if (!token.matches("snr_[A-Za-z0-9_-]{43}")) throw new IllegalStateException("Invalid credential");
            result.put("token", token);
            call.resolve(result);
        } catch (Exception e) { call.reject("Secure storage read failed"); }
    }
    @PluginMethod
    public synchronized void clear(PluginCall call) {
        try {
            KeyStore store = KeyStore.getInstance("AndroidKeyStore");
            store.load(null);
            store.deleteEntry(ALIAS);
            storage().delete();
            call.resolve();
        } catch (Exception e) { call.reject("Secure storage clear failed"); }
    }
}
