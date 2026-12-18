package com.infiniteworlds.portprobe;
import java.nio.charset.StandardCharsets;
final class SceneChoiceCheck {
  static int checks;
  static void check(boolean value) {
    ++checks;
    if(!value)throw new AssertionError("case "+checks);
  }
  static String input(String focus,String time,String tail) {
    return "{\"focus\":\""+focus+"\",\"choices\":{\"A\":\"Моросит дождь.\",\"B\":\""+time+"\""+tail+"}}";
  }
  static String choice(String value,boolean promise) {
    return SceneChoice.output(value.getBytes(StandardCharsets.UTF_8),promise);
  }
  public static void main(String[] argv) {
    String t="Ночь · 22:00.";
    String c=",\"C\":\"Открытое обещание нынешнему собеседнику.\"";
    for(String f:new String[]{"general","weather","time"})check(SceneChoice.input(input(f,t,""))==2);
    for(String p:new String[]{"05:59","22:00","23:59","00:00"})check(SceneChoice.input(input("time","Ночь · "+p+".",""))==2);
    check(SceneChoice.input(input("time","Утро · 06:00.",""))==2);
    check(SceneChoice.input(input("time","День · 11:00.",""))==2);
    check(SceneChoice.input(input("time","Вечер · 17:00.",""))==2);
    check(SceneChoice.input(input("promise",t,c))==3);
    check(SceneChoice.input(input("promise",t,""))==0);
    check(SceneChoice.input(input("time",t,c))==0);
    check(SceneChoice.input(input("general",t,"")+"'")==0);
    check(SceneChoice.input(input("general",t,"").replace("дождь","Дневник Иды"))==0);
    check(SceneChoice.input(input("general",t,"").replace("\"A\":","\"A\":\"Моросит дождь.\",\"A\":"))==0);
    check(SceneChoice.input(input("general","Вечер · 22:00.",""))==0);
    check(SceneChoice.input(input("general","Ночь · 24:00.",""))==0);
    check(SceneChoice.input(input("general","Ночь · 00:60.",""))==0);
    check(SceneChoice.input(input("general",t,"") + "\n")==0);
    check(SceneChoice.input(input("target",t,""))==0);
    check("A".equals(choice("A",false)));
    check("B".equals(choice("B",false)));
    check("C".equals(choice("C",true)));
    for(String bad:new String[]{"C"," A","B\n","Ａ","произвольный текст",""})check(choice(bad,false)==null);
    check(SceneChoice.output(new byte[]{(byte)0xff},true)==null);
    System.out.println(checks+" scene contract checks passed");
  }
}
