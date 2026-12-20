package io.github.tomgatin.recolle;

import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import androidx.core.content.IntentCompat;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * Files given to Recolle by other apps: "Share → Recolle" (a photo, a gift PDF
 * from WhatsApp or Teams) and "Open with Recolle" from a file manager.
 *
 * The file is remembered when the intent arrives; the web app asks for it
 * with take(), which copies it into the app's cache and returns its path.
 * A "received" event tells an already open app that a new file is waiting.
 */
@CapacitorPlugin(name = "SharedFile")
public class SharedFilePlugin extends Plugin {

    private static final long MAX_BYTES = 200L * 1024 * 1024;

    private Uri pending;
    private String pendingType;

    @Override
    public void load() {
        remember(getActivity().getIntent());
    }

    @Override
    protected void handleOnNewIntent(Intent intent) {
        super.handleOnNewIntent(intent);
        if (remember(intent)) notifyListeners("received", new JSObject(), true);
    }

    private boolean remember(Intent intent) {
        if (intent == null) return false;
        Uri uri = null;
        if (Intent.ACTION_SEND.equals(intent.getAction())) {
            uri = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri.class);
        } else if (Intent.ACTION_VIEW.equals(intent.getAction())) {
            uri = intent.getData();
        }
        if (uri == null) return false;
        pending = uri;
        pendingType = intent.getType();
        // Handled once: coming back to the app must not open it again.
        getActivity().setIntent(new Intent(Intent.ACTION_MAIN));
        return true;
    }

    /** Resolves {path, name, type} for the waiting file, or {} when there is none. */
    @PluginMethod
    public void take(PluginCall call) {
        Uri uri = pending;
        String type = pendingType;
        pending = null;
        pendingType = null;
        if (uri == null) {
            call.resolve(new JSObject());
            return;
        }
        try {
            ContentResolver resolver = getContext().getContentResolver();
            String name = displayName(resolver, uri);
            String resolved = resolver.getType(uri);
            if (resolved != null) type = resolved;
            File dir = new File(getContext().getCacheDir(), "shared");
            if (!dir.exists() && !dir.mkdirs()) throw new Exception("no cache folder");
            File[] old = dir.listFiles();
            if (old != null) for (File f : old) f.delete();
            File out = new File(dir, "received" + extension(name));
            long total = 0;
            try (InputStream in = resolver.openInputStream(uri); OutputStream os = new FileOutputStream(out)) {
                if (in == null) throw new Exception("unreadable");
                byte[] buf = new byte[64 * 1024];
                for (int n; (n = in.read(buf)) > 0; ) {
                    total += n;
                    if (total > MAX_BYTES) throw new Exception("too large");
                    os.write(buf, 0, n);
                }
            }
            JSObject result = new JSObject();
            result.put("path", out.getAbsolutePath());
            result.put("name", name);
            result.put("type", type == null ? "" : type);
            call.resolve(result);
        } catch (Exception e) {
            call.reject("Could not read the shared file: " + e.getMessage());
        }
    }

    private static String displayName(ContentResolver resolver, Uri uri) {
        if ("content".equals(uri.getScheme())) {
            try (Cursor c = resolver.query(uri, new String[] { OpenableColumns.DISPLAY_NAME }, null, null, null)) {
                if (c != null && c.moveToFirst() && !c.isNull(0)) return c.getString(0);
            } catch (Exception ignored) {
                // Some apps do not answer: a generic name is enough.
            }
        }
        String last = uri.getLastPathSegment();
        return last == null ? "fichier" : last;
    }

    private static String extension(String name) {
        int dot = name.lastIndexOf('.');
        String ext = dot < 0 ? "" : name.substring(dot).toLowerCase();
        return ext.matches("\\.[a-z0-9]{1,5}") ? ext : "";
    }
}
