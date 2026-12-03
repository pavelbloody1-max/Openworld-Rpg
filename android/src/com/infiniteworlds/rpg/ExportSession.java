package com.infiniteworlds.rpg;

import java.io.IOException;
import java.io.OutputStream;

/** One process-wide export. Journal stores only request code and technical status, never payload. */
public final class ExportSession {
    public interface Journal { boolean save(int code, String status); }
    public interface Destination { OutputStream open() throws IOException; }
    private final Journal journal;
    private int code;
    private String status;
    private byte[] payload;

    public ExportSession(Journal journal, int lastCode, String lastStatus) {
        this.journal = journal;
        code = lastCode >= 1024 && lastCode <= 65534 ? lastCode : 1023;
        status = "idle";
        if ("completed".equals(lastStatus) || "failed".equals(lastStatus) || "cancelled".equals(lastStatus) || "acknowledged".equals(lastStatus)) status = lastStatus;
        else if (!"idle".equals(lastStatus)) { status = "unknown"; journal.save(code, status); }
    }
    public synchronized String snapshot() { return code + ":" + status; }
    private boolean busy() { return "accepted".equals(status) || "waiting".equals(status) || "writing".equals(status); }
    public synchronized int reserve() {
        if (busy() || "unknown".equals(status) || code == 65534) return -1;
        code++;
        if (!journal.save(code, "accepted")) { status = "unknown"; return -1; }
        status = "accepted"; return code;
    }
    private boolean transition(int id, String expected, String next) {
        if (code != id || !expected.equals(status)) return false;
        if (!journal.save(code, next)) { status = "unknown"; payload = null; return false; }
        status = next; return true;
    }
    public synchronized boolean prepare(int id, byte[] bytes) {
        if (bytes == null || !transition(id,"accepted","waiting")) return false;
        payload = bytes; return true;
    }
    public synchronized boolean waiting(int id) { return code == id && "waiting".equals(status); }
    public synchronized boolean reject(int id) { return transition(id,"accepted","failed"); }
    public synchronized boolean cancel(int id, boolean failed) {
        if (code != id || !"waiting".equals(status)) return false;
        payload = null; return transition(id,"waiting",failed ? "failed" : "cancelled");
    }
    public synchronized byte[] beginWrite(int id) {
        if (!transition(id,"waiting","writing")) return null;
        byte[] bytes = payload; payload = null; return bytes;
    }
    public synchronized boolean finish(int id, boolean success) { return transition(id,"writing",success ? "completed" : "failed"); }
    public synchronized boolean acknowledgeUnknown() { return transition(code,"unknown","acknowledged"); }
    public synchronized boolean abandon(int id) {
        if (code != id || !("accepted".equals(status) || "waiting".equals(status))) return false;
        payload = null; return transition(id,status,"unknown");
    }
    // Return only after close succeeds. SAF may still leave a partial external document on failure.
    public static boolean write(Destination destination, byte[] bytes) {
        try (OutputStream stream = destination.open()) {
            if (stream == null) throw new IOException("Missing document");
            stream.write(bytes);
        } catch (IOException | RuntimeException error) { return false; }
        return true;
    }
}
