package com.infiniteworlds.portprobe;

// Pure-JVM proof that the QA three-request cap stays independent of the preview session.
final class SustainedSessionCheck {
  static int checks;
  static void check(boolean ok) {
    ++checks;
    if(!ok)throw new AssertionError("case "+checks);
  }
  public static void main(String[] args) {
    for(int invalid:new int[]{0,-1,13,Integer.MAX_VALUE}) {
      boolean rejected=false;
      try{new OfflineSession(invalid);}catch(IllegalArgumentException expected){rejected=true;}
      check(rejected);
    }
    OfflineSession s=new OfflineSession(12);
    check(!s.accept(1));
    s.open();
    for(int i=1;i<=12;i++){
      check(s.canContinue());
      check(!s.accept(i+1));
      check(s.accept(i));
      check(!s.accept(i));
    }
    check(!s.canContinue());check(!s.accept(13));
    s.close();check(!s.canContinue());check(!s.accept(1));
    s.open();check(!s.accept(13));check(s.accept(1));check(s.accept(2));
    s.close();check(!s.accept(3));s.open();check(s.accept(1));
    OfflineSession old=new OfflineSession();
    old.open();
    check(old.accept(1)&&old.accept(2)&&old.accept(3));check(!old.canContinue());check(!old.accept(4));
    System.out.println(checks+" sustained session checks passed");
  }
}
