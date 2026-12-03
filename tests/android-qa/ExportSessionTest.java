package com.infiniteworlds.rpg;
import java.io.*;
public final class ExportSessionTest {
    private static int checks;
    private static void check(boolean ok) { checks++; if (!ok) throw new AssertionError("check " + checks); }
    public static void main(String[] args) {
        ExportSession.Journal j = (id,status) -> true;
        ExportSession s = new ExportSession(j,0,"idle");
        int a=s.reserve(); check(a==1024); check(s.reserve()==-1); check(s.snapshot().endsWith(":accepted"));
        check(s.prepare(a,new byte[]{1,2})); check(s.reserve()==-1); check(s.waiting(a)); check(s.beginWrite(a+1)==null);
        byte[] data=s.beginWrite(a); check(data.length==2); check(s.reserve()==-1); check(s.snapshot().endsWith(":writing"));
        ByteArrayOutputStream out=new ByteArrayOutputStream(); check(ExportSession.write(()->out,data)); check(out.size()==2); check(s.finish(a,true)); check(s.snapshot().endsWith(":completed"));
        int b=s.reserve(); check(b!=a); check(s.prepare(b,new byte[]{3})); check(!s.cancel(a,false)); check(s.cancel(b,false)); check(s.snapshot().endsWith(":cancelled"));
        int c=s.reserve(); check(s.prepare(c,new byte[]{4})); check(s.cancel(c,true)); check(s.snapshot().endsWith(":failed"));
        check(!ExportSession.write(()->{throw new IOException();},data)); check(!ExportSession.write(()->null,data));
        check(!ExportSession.write(()->new OutputStream(){public void write(int v)throws IOException{throw new IOException("no space");}},data));
        check(!ExportSession.write(()->new ByteArrayOutputStream(){public void close()throws IOException{throw new IOException();}},data));
        check(!ExportSession.write(()->{throw new SecurityException();},data));
        check(!ExportSession.write(()->{throw new IllegalArgumentException();},data));
        ExportSession abandoned=new ExportSession(j,0,"idle"); int abandonedId=abandoned.reserve();check(abandoned.prepare(abandonedId,data));check(abandoned.abandon(abandonedId));check(abandoned.beginWrite(abandonedId)==null);check(abandoned.snapshot().endsWith(":unknown"));
        for(String status:new String[]{"accepted","waiting","writing"}) {
            ExportSession recovered=new ExportSession(j,c,status); check(recovered.snapshot().endsWith(":unknown")); check(recovered.reserve()==-1); check(recovered.beginWrite(c)==null); check(recovered.acknowledgeUnknown()); check(recovered.reserve()==c+1);
        }
        ExportSession bad=new ExportSession((id,status)->false,0,"idle"); check(bad.reserve()==-1); check(bad.snapshot().endsWith(":unknown"));
        ExportSession badClose=new ExportSession((id,status)->!status.equals("completed"),0,"idle"); int d=badClose.reserve();check(badClose.prepare(d,data));check(badClose.beginWrite(d)!=null);check(!badClose.finish(d,true));check(badClose.snapshot().endsWith(":unknown"));
        System.out.println("PASS ExportSession: "+checks+" checks (JVM, no Android)");
    }
}
