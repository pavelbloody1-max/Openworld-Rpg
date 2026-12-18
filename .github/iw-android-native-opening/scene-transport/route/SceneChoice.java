package com.infiniteworlds.portprobe;

import java.nio.charset.StandardCharsets;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

// Canonical engine-owned input only. Reject even equivalent noncanonical JSON.
final class SceneChoice {
    private static final String[] WEATHER={
        "Окрестности окутывает лёгкий туман.","Небо ясное.","Моросит дождь.",
        "Ветер дует порывами.","Небо затянуто облаками."
    };
    private static final String C=",\"C\":\"Открытое обещание нынешнему собеседнику.\"";
    private static final Pattern INPUT=makePattern();
    private static Pattern makePattern() {
        StringBuilder weather=new StringBuilder();
        for(String line:WEATHER) {
            if(weather.length()>0)weather.append('|');
            weather.append(Pattern.quote(line));
        }
        return Pattern.compile(Pattern.quote("{\"focus\":\"")+"(general|weather|time|promise)"
            +Pattern.quote("\",\"choices\":{\"A\":\"")+"(?:"+weather+")"
            +Pattern.quote("\",\"B\":\"")+"(Утро|День|Вечер|Ночь) · ([01][0-9]|2[0-3]):[0-5][0-9]"
            +Pattern.quote(".\"")+"("+Pattern.quote(C)+")?"+Pattern.quote("}}"));
    }
    static int input(String json) {
        if(json==null||json.length()>300||json.getBytes(StandardCharsets.UTF_8).length>300)return 0;
        Matcher m=INPUT.matcher(json);
        if(!m.matches())return 0;
        boolean promise="promise".equals(m.group(1));
        if(promise!=(m.group(4)!=null))return 0;
        int h=Integer.parseInt(m.group(3));
        String phase=h>=6&&h<11?"Утро":h>=11&&h<17?"День":h>=17&&h<22?"Вечер":"Ночь";
        return phase.equals(m.group(2))?(promise?3:2):0;
    }
    static String output(byte[] bytes,boolean promise) {
        if(bytes==null||bytes.length!=1)return null;
        byte b=bytes[0];
        return b=='A'||b=='B'||b=='C'&&promise?String.valueOf((char)b):null;
    }
}
