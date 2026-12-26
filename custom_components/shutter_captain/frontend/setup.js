import { roomName, coverRoom, choices as roomChoices, assignRoom, assignDeviceRoom, needsDevice } from "./rooms.js?v=4.13.0";
import { setupGuide } from "./captain-guide.js?v=4.13.0";
import { solarMode } from "./solar.js?v=4.6.3";

const AZIMUTH_MODES=["azimuth","out_temp_azimuth","all"];
const TIMES=["up_week_min","down_week","up_weekend_min","down_weekend"];
const CONTACT_CLASSES=["door","window","opening","garage_door"];
const CONTACT_STATES=["open","closed","tilted"];
const SHUTTER_CLASSES=["shutter","blind","shade","curtain"];
const PARTNERS={heating_captain:"Heating Captain",light_captain:"Light Captain",captain_3d:"3D Captain",fab3d:"3D Captain"};
const gone=state=>!state||["unknown","unavailable"].includes(state.state);
// Key order does not matter: Home Assistant may return a stored object sorted differently.
const same=(a,b)=>{
  if(a===b||(a??"")===(b??""))return true;
  if(!a||!b||typeof a!=="object"||typeof b!=="object")return false;
  const keys=new Set([...Object.keys(a),...Object.keys(b)]);
  return [...keys].every(k=>same(a[k],b[k]));
};

/** What this drive reports and accepts. `full` = partial positions with feedback, needed for solar protection 2.0. */
export function driveOf(state) {
  const features=Number(state?.attributes?.supported_features||0), position=state?.attributes?.current_position;
  const canSet=!!(features&4), reports=typeof position==="number";
  return {features,canSet,reports,offline:!state||state.state==="unavailable",full:canSet&&reports,
    // Without any feedback the state is only a guess (e.g. Somfy RTS).
    guess:!reports&&(state?.attributes?.assumed_state===true||state?.state==="unknown")};
}

export function shutterSetup(panel) {
  const t=(de,en)=>panel.lang==="de"?de:en;
  const cfg=()=>panel._config, states=()=>panel._hass.states;
  const free=()=>{
    const used=new Set(cfg().shutters.map(x=>x.data.cover_entity));
    return Object.keys(states()).filter(id=>id.startsWith("cover.")&&!used.has(id)&&panel._coverCategory(id)!=="groups");
  };
  const byRoom=(a,b)=>a.label.localeCompare(b.label,panel.locale,{numeric:true});
  const devices=()=>{
    const chosen=cfg().shutters.filter(x=>(x.data.device_type||"shutter")==="shutter");
    return [...free().filter(id=>panel._coverCategory(id)==="shutters")
      .map(id=>({id,label:roomName(panel,id)+" · "+panel._friendly(id)+" · "+id})).sort(byRoom),
      ...chosen.map(x=>({id:x.data.cover_entity,label:x.title+" · "+t("eingerichtet, ändern","configured, change")+" · "+x.data.cover_entity}))];
  };
  const views={awnings:["awnings",t("Markise","Awning")],garage:["garages",t("Garagentor oder Tor","Garage door or gate")],roofs:["roofs",t("Dachfenster","Roof window")]};
  function editor(category,id,name){
    return {leave:true,label:views[category][1]+" · "+name,run:()=>{
      panel._setView(views[category][0]);
      panel._openEditor("new",[],{cover_entity:id,name});
    }};
  }
  const others=()=>free().filter(id=>views[panel._coverCategory(id)]).map(id=>editor(panel._coverCategory(id),id,panel._friendly(id)));

  function create(id){
    const original=cfg(), old=original.shutters.find(x=>x.data.cover_entity===id), opts=original.options;
    const base=old?.data||original.shutter_defaults, drive=driveOf(states()[id]);
    const originalRoom=panel._hass.entities?.[id]?.area_id||"", room=()=>d.haRoom||coverRoom(panel._hass,id);
    const groups=[["living",t("Wohnbereich","Living area")],["sleep",t("Schlafbereich","Sleeping area")],["children",t("Kinderbereich","Children's area")]];
    const groupName=g=>groups.find(([v])=>v===g)?.[1]||"";
    const words=(roomName(panel,id)+" "+panel._friendly(id)).toLowerCase();
    const suggested=/schlaf|bedroom|sleep/.test(words)&&!/kind|child|kid/.test(words)?"sleep":/kinder|child|kid|nursery|baby/.test(words)?"children":"living";
    const directions=(panel.lang==="de"?["Norden","Nordosten","Osten","Südosten","Süden","Südwesten","Westen","Nordwesten"]:
      ["North","Northeast","East","Southeast","South","Southwest","West","Northwest"]).map((name,i)=>[String(i*45),name]);
    const facingOf=angle=>directions.find(([key])=>key===String(angle))?.[0]||"own";

    const d={...base,cover_entity:id,name:base.name||panel._friendly(id),haRoom:originalRoom,customTime:false,allContacts:false,type:"shutter"};
    if(!old){
      d.up_mode=d.down_mode=suggested;
      if(drive.guess)d.no_position=true;
    }
    d.plan=d.up_mode===d.down_mode?d.up_mode:"split";
    d.contact=base.window_entity||base.tilt_entity?base.window_profile||"custom":"";
    const known=old&&AZIMUTH_MODES.includes(base.sun_mode);
    d.facing=known?facingOf(base.azimuth):"";
    d.angle=base.azimuth;d.width=known?Math.min(360,base.azimuth_range*2):100;
    const rules=original.solar_schema?.defaults||{heat:{},glare:{}};
    d.heat=rules.heat.target??20;d.glare=rules.glare.target??60;d.outside=rules.heat.outside??30;

    const thermometers=()=>Object.values(states()).filter(s=>s.entity_id?.startsWith("weather.")&&Number.isFinite(s.attributes.temperature)||
        s.entity_id?.startsWith("sensor.")&&s.attributes.device_class==="temperature").map(s=>s.entity_id)
      .sort((a,b)=>rank(a)-rank(b)||panel._friendly(a).localeCompare(panel._friendly(b),panel.locale,{numeric:true}));
    const rank=x=>x===opts.weather_entity?0:x.startsWith("weather.")?1:/au(ß|ss)en|outdoor|outside|exterior/i.test(x+" "+panel._friendly(x))?2:3;
    d.outdoor=thermometers().find(x=>rank(x)<3)||"";

    const data=()=>({...base,up_mode:d.up_mode,down_mode:d.down_mode,area:d.area});
    const inherits=()=>solarMode(data(),opts)==="v2";
    function shades(){
      const list=[], legacy=old&&base.sun_mode!=="off"&&!inherits();
      if(old&&inherits())return [["keep",t("Eingestellten Schutz 2.0 behalten","Keep the configured protection 2.0")]];
      if(legacy)list.push(["keep",t("Bisherigen Sonnenschutz behalten","Keep the current sun protection")]);
      else if(inherits()&&drive.full)list.push(["keep",t("Vorgabe aus den Einstellungen übernehmen","Use the default from the settings")]);
      list.push(["none",t("Nein, nicht beschatten","No shading")]);
      if(drive.full&&original.solar_schema?.defaults){
        list.push(["glare",t("Ja, sie blendet","Yes, it dazzles")]);
        if(thermometers().length)list.push(["heat",t("Ja, es wird zu heiß","Yes, it gets too hot")],["both",t("Ja, Hitze und Blendung","Yes, heat and glare")]);
      }else list.push(["simple",drive.canSet?t("Ja, beschatten, sobald die Sonne vor dem Fenster steht","Yes, shade while the sun is in front of the window")
        :t("Ja, ganz schließen, sobald die Sonne vor dem Fenster steht","Yes, close fully while the sun is in front of the window")]);
      return list;
    }
    d.shade=shades()[0][0];
    const syncShade=()=>{const list=shades();if(!list.some(([v])=>v===d.shade))d.shade=list[0][0]};

    function isContact(x){
      const s=states()[x], options=s?.attributes?.options;
      if(!s||s.attributes.shutter_captain)return false;
      if(x.startsWith("binary_sensor."))return CONTACT_CLASSES.includes(s.attributes.device_class);
      return x.startsWith("sensor.")&&(CONTACT_STATES.includes(String(s.state).toLowerCase())||Array.isArray(options)&&options.some(o=>o==="open"||o==="tilted"));
    }
    const contactIds=all=>Object.keys(states()).filter(x=>all?/^(binary_sensor|input_boolean|sensor)\./.test(x)&&!states()[x].attributes.shutter_captain:isContact(x));
    function contacts(key){
      const near=x=>room()&&coverRoom(panel._hass,x)===room();
      const list=contactIds(d.allContacts).sort((a,b)=>Number(near(b))-Number(near(a))||panel._friendly(a).localeCompare(panel._friendly(b),panel.locale,{numeric:true}));
      if(d[key]&&!list.includes(d[key]))list.unshift(d[key]);
      return [["",t("Kein Kontakt","No contact")],...list.map(x=>[x,panel._friendly(x)+(near(x)?" · "+t("gleicher Raum","same room"):"")+" · "+x])];
    }
    const profiles=()=>[
      ...(old&&(base.window_entity||base.tilt_entity)&&(base.window_profile||"custom")==="custom"?[["custom",t("Bisheriges Verhalten behalten","Keep the current behaviour")]]:[]),
      ["protect_only",t("Fenster: nicht herunterfahren, solange es offen ist","Window: never close the shutter while it is open")],
      ["terrace_door",t("Terrassentür: beim Öffnen hochfahren und oben bleiben","Patio door: open the shutter with the door and stay open")],
      ...(drive.canSet||d.contact==="vent_window"?[["vent_window",t("Lüften: auf eine Zwischenhöhe fahren","Ventilate: move to a partial height")]]:[])];

    const clock=value=>String(value||"").slice(0,5);
    function planText(g,custom=false){
      const v=k=>custom?d[k]:clock(opts[g+"_"+k]), mode=custom?"time":opts[g+"_mode"];
      const line=(kind)=>{
        const min=v("up_"+kind+"_min"), max=clock(opts[g+"_up_"+kind+"_max"]), down=v("down_"+kind);
        if(mode==="time")return t(`auf um ${min}, zu um ${down}`,`opens at ${min}, closes at ${down}`);
        return mode==="golden_hour"?t(`auf zur Goldenen Stunde zwischen ${min} und ${max}, zu zur Goldenen Stunde am Abend, spätestens ${down}`,`opens at golden hour between ${min} and ${max}, closes at evening golden hour, no later than ${down}`)
          :t(`auf mit der Sonne zwischen ${min} und ${max}, zu bei Sonnenuntergang, spätestens ${down}`,`opens with the sun between ${min} and ${max}, closes at sunset, no later than ${down}`);
      };
      return t("Arbeitstage: ","Workdays: ")+line("week")+"\n"+t("Freie Tage: ","Days off: ")+line("weekend");
    }
    const isGroup=()=>groups.some(([v])=>v===d.plan);
    function resetTimes(){
      d.customTime=false;
      for(const k of TIMES)d[k]=isGroup()?clock(opts[d.plan+"_"+k]):"";
    }
    resetTimes();
    const members=g=>original.shutters.filter(x=>x!==old&&[x.data.up_mode,x.data.down_mode].some(m=>String(m).replace("_auto","")===g)).length;
    function planHelp(){
      if(isGroup())return planText(d.plan,d.customTime);
      return {sun:t("Öffnet genau bei Sonnenaufgang und schließt genau bei Sonnenuntergang, im Sommer also sehr früh und spät.","Opens exactly at sunrise and closes exactly at sunset, so very early and late in summer."),
        golden_hour:t("Öffnet kurz nach Sonnenaufgang und schließt kurz vor Sonnenuntergang, solange das Licht warm und weich ist.","Opens shortly after sunrise and closes shortly before sunset, while the light is warm and soft."),
        off:t("Fährt nicht nach Uhrzeit. „Alle öffnen“ und „Alle schließen“ bewegen ihn weiterhin.","No timed movement. Open all and close all still move it."),
        manual:t("Fährt nur, wenn du ihn selbst bedienst. Auch Gruppenbefehle lassen ihn stehen.","Only moves when you operate it. Group commands skip it, too.")}[d.plan]||
        t("Öffnen und Schließen folgen verschiedenen Zeiten. Du siehst sie unter „Mehr Möglichkeiten“.","Opening and closing follow different schedules. See More options.");
    }
    const modes=k=>{
      const list=[...groups,["sun",t("Sonnenaufgang / Sonnenuntergang","Sunrise / sunset")],["golden_hour",t("Goldene Stunde","Golden hour")],["off",t("Keine festen Fahrten","No timed movement")],["manual",t("Nur von Hand","By hand only")]];
      return list.some(([v])=>v===d[k])||!d[k]?list:[...list,[d[k],panel._optionLabel(k,d[k])||d[k]]];
    };
    const plans=()=>{
      const list=modes("up_mode").map(([v,label])=>[v,!old&&v===suggested?label+" · "+t("empfohlen","recommended"):label]);
      return d.plan==="split"?[["split",t("Auf und zu getrennt eingestellt","Opening and closing set separately")],...list]:list;
    };
    const pct=(k,label,help)=>[k,label+" (%)","number",[0,100],false,help];
    const call=service=>()=>{
      if(service==="close_cover"&&!panel._okToClose(id))return;
      return panel._hass.callService("cover",service,{entity_id:id});
    };
    function status(){
      const s=states()[id], now=driveOf(s);
      if(now.offline)return t("Gerade nicht erreichbar. Prüfe Strom, Funk und das Gerät in Home Assistant.","Not reachable right now. Check power, radio and the device in Home Assistant.");
      const label={open:t("offen","open"),closed:t("geschlossen","closed"),opening:t("fährt hoch","opening"),closing:t("fährt herunter","closing")}[s.state]||t("unbekannt","unknown");
      return t("Meldet gerade: ","Reports: ")+label+(now.reports?" · "+s.attributes.current_position+" % "+t("offen","open"):"");
    }
    const category={awning:"awnings",garage:"garage",roof_window:"roofs"};
    const partners=partnerNames();

    const steps=[
      ()=>({title:t("Fährt er richtig?","Does it move correctly?"),
        body:(drive.offline?"":drive.canSet?t("Dieser Antrieb kann auch auf halber Höhe stehen bleiben. ","This drive can stop at partial heights. ")
          :t("Dieser Antrieb kann nur ganz auf und ganz zu. Der Assistent zeigt deshalb nur, was dazu passt. ","This drive only opens and closes fully, so the guide only offers what fits. "))+
          t("Probiere ihn kurz aus: Fährt er bei „Öffnen“ nach oben?","Try it: does it go up when you press Open?"),
        live:status,
        actions:d.type!=="shutter"?[editor(category[d.type],id,d.name)]:drive.offline?[]:[[1,"open_cover",t("Öffnen","Open")],[8,"stop_cover","Stopp"],[2,"close_cover",t("Schließen","Close")]]
          .filter(([bit])=>drive.features&bit).map(([,service,label])=>({label:service==="stop_cover"?t("Stopp","Stop"):label,run:call(service)})),
        tip:t("Achte darauf, dass nichts im Weg ist. Fährt er verkehrt herum, vertausche die Richtung in der App oder Integration deines Antriebs. 100 % bedeutet überall ganz offen, 0 % ganz geschlossen.",
          "Make sure nothing is in the way. If it moves the wrong way, reverse the direction in the app or integration of your drive. 100% always means fully open, 0% fully closed.")+
          (old?t(" Eine Testfahrt zählt hier als Handbetrieb."," A test movement counts as manual operation here."):""),
        fields:[["name",t("Wie soll er heißen?","What should it be called?"),"text",null,true],
          ...(panel._hass.entities?.[id]?[["haRoom",t("In welchem Raum ist er?","Which room is it in?"),"select",roomChoices(panel,id),true,
            partners.length?t("Den Raum brauchst du auch, um den Rollladen über Captain Connect zu teilen.","You also need the room to share this shutter through Captain Connect."):
              t("So findest du ihn auf der Seite „Räume“ wieder. Der Raum gilt für ganz Home Assistant.","This is how you find it on the Rooms page. The room applies to all of Home Assistant.")]]:[]),
          ...(!old&&!SHUTTER_CLASSES.includes(states()[id]?.attributes?.device_class)?[["type",t("Was ist das für ein Gerät?","What kind of device is this?"),"select",
            [["shutter",t("Rollladen oder Jalousie","Shutter or blind")],["awning",views.awnings[1]],["garage",views.garage[1]],["roof_window",views.roofs[1]]],true,
            t("Home Assistant kennt den Typ nicht, deshalb die Frage.","Home Assistant does not know the type, so please choose.")]]:[])],
        more:d.type!=="shutter"?[]:[...(drive.canSet?[pct("open_level",t("Höhe, wenn er offen ist","Height when open")),pct("close_level",t("Höhe, wenn er geschlossen ist","Height when closed"),
            t("Zum Beispiel 5 %, damit kleine Schlitze offen bleiben.","For example 5% to keep small gaps open."))]:[]),
          ...(drive.reports&&!d.no_position?[]:[["no_position",t("Antrieb meldet seine Position nicht","Drive does not report its position"),"bool",null,true,
            t("Zum Beispiel Somfy RTS. Shutter Captain merkt sich dann die letzte Fahrt.","For example Somfy RTS. Shutter Captain then remembers the last movement.")]])],
        validate:()=>d.type!=="shutter"?t("Für dieses Gerät gibt es eigene Einstellungen. Nutze den Knopf oben.","This device has its own settings. Use the button above."):
          !d.name.trim()?t("Bitte einen Namen eingeben.","Please enter a name."):
          d.open_level<=d.close_level?t("Die Höhe offen muss über der Höhe geschlossen liegen.","The open height must be above the closed height."):""}),
      ()=>({title:t("Wann soll er fahren?","When should it move?"),
        body:t("Es gibt drei Zeitpläne für Wohnen, Schlafen und Kinder. Rollläden mit demselben Zeitplan fahren gemeinsam. An freien Tagen gelten eigene Zeiten: am Wochenende und wenn du Urlaub hast.","There are three schedules for living, sleeping and children's rooms. Shutters on the same schedule move together. Days off have their own times: weekends and holidays."),
        live:planHelp,
        tip:d.customTime?t("Diese Uhrzeiten gelten für alle Rollläden mit diesem Zeitplan","These times apply to every shutter on this schedule")+(members(d.plan)?t(`, also auch für ${members(d.plan)} weitere.`,`, including ${members(d.plan)} more.`):".")
          :old?t("Du kannst jederzeit von Hand fahren. Die Automatik macht beim nächsten geplanten Zeitpunkt weiter, wenn du nichts anderes eingestellt hast.","You can always operate it by hand. Automation continues at the next scheduled time unless you changed that setting.")
          :t("Nimm für den Anfang den empfohlenen Zeitplan und schau ein paar Tage zu. Du kannst jederzeit von Hand fahren.","Start with the recommended schedule and watch it for a few days. You can always operate it by hand."),
        fields:[["plan",t("Zeitplan","Schedule"),"select",plans(),true],
          ...(isGroup()?[["customTime",t("Eigene Uhrzeiten festlegen","Set my own times"),"bool",null,true,t("Statt mit der Sonne fährt er dann zu festen Zeiten.","It then moves at fixed times instead of following the sun.")]]:[]),
          ...(d.customTime?TIMES.map((k,i)=>[k,t(["Arbeitstag auf","Arbeitstag zu","Freier Tag auf","Freier Tag zu"][i],["Workday open","Workday close","Day off open","Day off close"][i]),"time"]):[])],
        more:[["up_mode",t("Nur Öffnen ändern","Change opening only"),"select",modes("up_mode")],["down_mode",t("Nur Schließen ändern","Change closing only"),"select",modes("down_mode")],
          ["area",t("Gruppe für „Alle öffnen“ je Bereich","Group for area commands"),"select",[["auto",t("Wie der Zeitplan","Same as schedule")],...groups,["none",t("Keine","None")]],true]],
        validate:()=>d.customTime&&(d.up_week_min>=d.down_week||d.up_weekend_min>=d.down_weekend)?t("Die Öffnungszeit muss vor der Schließzeit liegen.","The opening time must be before the closing time."):""}),
      ()=>{
        const chosen=d.window_entity||d.tilt_entity, found=contactIds(false).length;
        return {title:t("Gibt es einen Fensterkontakt?","Is there a window contact?"),
        body:found||chosen?t("Ein Kontakt meldet, ob Fenster oder Tür offen ist. So sperrt dich der Rollladen nicht aus, wenn du gerade draußen bist.","A contact reports whether a window or door is open. It keeps the shutter from locking you out while you are outside.")
          :t("Es wurde kein Fensterkontakt gefunden. Das ist in Ordnung, die Automatik läuft auch ohne.","No window contact was found. That is fine, automation works without one."),
        tip:chosen?t("Öffne das Fenster einmal und sieh nach, ob der Kontakt in Home Assistant umspringt.","Open the window once and check that the contact changes in Home Assistant.")
          :t("Bei einer Terrassentür ohne Kontakt kann die Automatik nicht erkennen, dass du draußen bist.","Without a contact on a patio door, automation cannot tell that you are outside."),
        skip:chosen?null:()=>{},
        fields:[["window_entity",t("Kontakt an Fenster oder Tür","Contact on the window or door"),"select",contacts("window_entity"),true],
          ...(chosen?[["contact",t("Was soll der Rollladen tun?","What should the shutter do?"),"select",profiles(),true]]:[])],
        more:[["allContacts",t("Mein Sensor fehlt: alle Sensoren anzeigen","My sensor is missing: show all sensors"),"bool",null,true],
          ["tilt_entity",t("Zweiter Kontakt für „gekippt“","Second contact for tilted"),"select",contacts("tilt_entity"),true],
          ...(chosen&&d.contact==="vent_window"?[pct("window_open_level",t("Höhe bei offenem Fenster","Height when the window is open")),pct("window_tilt_level",t("Höhe bei gekipptem Fenster","Height when tilted"))]:[])],
        validate:()=>d.window_entity&&d.window_entity===d.tilt_entity?t("Bitte zwei verschiedene Kontakte wählen.","Choose two different contacts."):""};
      },
      ()=>{
        const kind=d.shade, sun=!["none","keep"].includes(kind), heat=["heat","both"].includes(kind), glare=["glare","both"].includes(kind);
        return {title:t("Stört dich hier die Sonne?","Does the sun bother you here?"),
        body:old&&inherits()?t("Dieser Rollladen nutzt bereits den Sonnenschutz 2.0. Ändern kannst du ihn unter Rollläden → Bearbeiten.","This shutter already uses protection 2.0. Change it under Shutters → Edit.")
          :t("Shutter Captain kennt den Sonnenstand. Der Rollladen fährt nur dann herunter, wenn die Sonne wirklich auf dieses Fenster scheint.","Shutter Captain knows where the sun is. The shutter only comes down while the sun is on this window."),
        live:()=>drive.full||kind==="keep"?thermometers().length||!drive.full?"":t("Für Hitzeschutz fehlt ein Temperatursensor oder eine Wetter-Entität in Home Assistant. Blendschutz geht ohne.","Heat protection needs a temperature sensor or weather entity in Home Assistant. Glare protection works without.")
          :t("Hitze- und Blendschutz 2.0 braucht einen Antrieb, der seine Position meldet und Zwischenhöhen anfährt. Hier geht die einfache Beschattung. Sie prüft weder Wetter noch Temperatur und fährt auch an kühlen Tagen.",
            "Heat and glare protection 2.0 needs a drive that reports its position and stops at partial heights. Simple shading works here. It checks neither weather nor temperature and also moves on cool days."),
        tip:sun?t("Wo steht die Sonne, wenn sie in dieses Fenster scheint? Morgens ist es meist Osten, mittags Süden, abends Westen. Auch der Kompass im Handy hilft: vom Fenster gerade nach draußen halten.",
            "Where is the sun when it shines into this window? Mornings usually mean east, noon south, evenings west. South of the equator, noon means north. A phone compass helps, too: point it straight out of the window.")
          :t("Wenn du unsicher bist, überspringe den Schritt. Sonnenschutz kannst du später jederzeit ergänzen.","If you are unsure, skip this step. You can add sun protection at any time."),
        skip:sun?null:()=>{},
        fields:[["shade",t("Sonnenschutz","Sun protection"),"select",shades(),true],
          ...(sun?[["facing",t("Wohin zeigt das Fenster?","Which way does the window face?"),"select",[["",t("Bitte auswählen","Choose one")],...directions,["own",t("Genauer Winkel","Exact angle")]],true]]:[]),
          ...(sun&&d.facing==="own"?[["angle",t("Winkel in Grad","Angle in degrees"),"number",[0,359],true,t("Norden 0, Osten 90, Süden 180, Westen 270.","North 0, east 90, south 180, west 270.")]]:[]),
          ...(heat?[["outdoor",t("Woher kommt die Außentemperatur?","Where does the outdoor temperature come from?"),"select",[["",t("Bitte auswählen","Choose one")],...thermometers().map(x=>[x,panel._friendly(x)+" · "+x])],true],
            ["outside",t("Hitzeschutz ab (°C draußen)","Heat protection from (°C outdoors)"),"number",[10,50],true,t("30 °C ist ein guter Anfang.","30 °C (86 °F) is a good start.")]]:[])],
        more:sun?[...(heat?[pct("heat",t("Öffnung bei Hitze","Opening in heat"),t("20 % hält viel Wärme draußen und lässt etwas Licht herein.","20% keeps most heat out and lets some light in."))]:[]),
          ...(glare?[pct("glare",t("Öffnung bei Blendung","Opening in glare"),t("60 % nimmt die tiefe Sonne weg, der Raum bleibt hell.","60% blocks low sun while the room stays bright."))]:[]),
          ...(kind==="simple"&&drive.canSet?[pct("sun_level",t("Öffnung bei Sonne","Opening in sun"))]:[]),
          ["width",t("Bereich, aus dem die Sonne hereinscheint (Grad)","Sector the sun shines in from (degrees)"),"number",[10,360],true,t("100 passt für die meisten Fenster. Kleiner, wenn Wände oder Vordächer seitlich Schatten werfen.","100 suits most windows. Choose less if walls or roofs shade the sides.")]]:[],
        validate:()=>!sun?"":!d.facing?t("Bitte die Himmelsrichtung wählen.","Please choose the direction."):heat&&!d.outdoor?t("Bitte eine Quelle für die Außentemperatur wählen.","Please choose an outdoor temperature source."):""};
      }
    ];

    function changed(k){
      if(k==="plan"){if(d.plan!=="split")d.up_mode=d.down_mode=d.plan;resetTimes()}
      if(k==="up_mode"||k==="down_mode"){d.plan=d.up_mode===d.down_mode?d.up_mode:"split";resetTimes()}
      if(["plan","up_mode","down_mode","area"].includes(k))syncShade();
      if(k==="window_entity"||k==="tilt_entity"){
        const eid=d.window_entity||d.tilt_entity;
        if(!eid)d.contact="";
        else if(!d.contact)d.contact=["door","garage_door"].includes(states()[eid]?.attributes?.device_class)?"terrace_door":"protect_only";
      }
    }
    function result(){
      const angle=d.facing==="own"?d.angle:Number(d.facing), out={
        name:d.name.trim(),area:d.area,open_level:d.open_level,close_level:d.close_level,no_position:!!d.no_position,
        up_mode:d.up_mode,down_mode:d.down_mode,window_entity:d.window_entity||null,tilt_entity:d.tilt_entity||null};
      if(d.contact)out.window_profile=d.contact;
      if(d.contact==="vent_window")Object.assign(out,{window_open_level:d.window_open_level,window_tilt_level:d.window_tilt_level});
      if(d.shade==="keep")return out;
      // The general facing also serves the sun protection command and older Connect partners.
      if(d.shade!=="none")Object.assign(out,{azimuth:angle,azimuth_range:Math.max(5,Math.min(180,Math.round(d.width/2)))});
      const layer=(mode,rules={})=>({version:2,...base.solar_shutter,mode,...rules});
      const rule=(kind,values)=>({...base.solar_shutter?.[kind],...values});
      if(d.shade==="simple"){
        Object.assign(out,{sun_mode:"azimuth",sun_level:drive.canSet?d.sun_level:d.close_level});
        if(inherits())out.solar_shutter=layer("legacy");
      }else if(d.shade==="none"){
        out.sun_mode="off";
        if(inherits())out.solar_shutter=layer("v2",{heat:rule("heat",{enabled:false}),glare:rule("glare",{enabled:false})});
      }else{
        const view={enabled:true,direction:"window",facing:angle,width:d.width};
        out.solar_shutter=layer("v2",{
          heat:rule("heat",d.shade==="glare"?{enabled:false}:{...view,target:d.heat,outdoor:d.outdoor,outside:d.outside}),
          glare:rule("glare",d.shade==="heat"?{enabled:false}:{...view,target:d.glare})});
      }
      return out;
    }
    function summary(){
      const contact={protect_only:t("Solange das Fenster offen ist, fährt er nicht herunter.","It does not close while the window is open."),
        terrace_door:t("Öffnest du die Tür, fährt er hoch und bleibt oben, bis sie wieder zu ist.","It opens with the door and stays up until the door is closed."),
        vent_window:t("Bei offenem oder gekipptem Fenster fährt er auf Lüftungshöhe.","It moves to a ventilation height while the window is open or tilted."),
        custom:t("Das bisherige Verhalten am Fenster bleibt.","The current window behaviour stays.")}[d.contact];
      const where=d.facing==="own"?d.angle+"°":t("im ","in the ")+(directions.find(([v])=>v===d.facing)?.[1]||"").replace(/^./,c=>panel.lang==="de"?c:c.toLowerCase());
      const heat=t(`Steht die Sonne ${where} und sind es draußen mindestens ${d.outside} °C, fährt er auf ${d.heat} %.`,`With the sun ${where} and at least ${d.outside} °C outdoors, it moves to ${d.heat}%.`);
      const glare=t(`Steht die Sonne ${where}, fährt er auf ${d.glare} %.`,`With the sun ${where}, it moves to ${d.glare}%.`);
      const sun={heat,glare,both:glare+" "+heat,simple:t(`Steht die Sonne ${where}, fährt er auf ${drive.canSet?d.sun_level:d.close_level} %.`,`With the sun ${where}, it moves to ${drive.canSet?d.sun_level:d.close_level}%.`)}[d.shade];
      return [(isGroup()?groupName(d.plan)+"\n":"")+planHelp(),contact,sun].filter(Boolean).join("\n");
    }
    return {draft:d,old,original,originalRoom,steps,summary,changed,
      dynamic:["plan","up_mode","down_mode","area","customTime","type","window_entity","tilt_entity","contact","allContacts","shade","facing","no_position"],
      warning:()=>(d.haRoom!==originalRoom?t("Der Raum wird auch in Home Assistant geändert. ","This also changes the room in Home Assistant. "):"")+
        (d.customTime?t("Alle Rollläden im Zeitplan ","All shutters on the schedule ")+groupName(d.plan)+t(" erhalten diese Uhrzeiten. "," will use these times. "):"")+
        t("Nach dem Speichern ist die Automatik aktiv. Der Rollladen kann sofort losfahren.","Automation is active once you save. The shutter may move right away."),
      changes:()=>{
        const next=result(), data={};
        for(const [k,value] of Object.entries(next))if(!old||!same(value,base[k]))data[k]=value;
        if(!old)Object.assign(data,{cover_entity:id,device_type:"shutter"});
        const options={};
        if(d.customTime){
          const prefix=d.plan+"_";
          options[prefix+"mode"]="time";
          for(const k of TIMES)options[prefix+k]=d[k]+":00";
          for(const k of ["up_week","up_weekend"])options[prefix+k+"_max"]=options[prefix+k+"_min"];
        }
        return {data,options};
      }};
  }

  async function save(flow){
    const {old,original,draft}=flow, {data,options}=flow.changes();
    const rpc=(action,args={})=>panel._hass.callWS({type:"shutter_captain/"+action,entry_id:original.entry_id,...args});
    const read=()=>rpc("get_config",{language:panel.lang});
    const current=await read(),find=cfg=>cfg.shutters.find(x=>x.data.cover_entity===draft.cover_entity);
    const found=find(current);
    if(found?.subentry_id!==old?.subentry_id||(old&&Object.keys(old.data).some(k=>!same(found?.data[k],old.data[k])))||
      Object.keys(options).some(k=>current.options[k]!==original.options[k]))
      throw Error(t("Konfiguration geändert. Bitte neu laden.","Configuration changed. Reload first."));
    let saved=false,note="";
    try{
      if(Object.keys(data).length){await rpc("save_shutter",{subentry_id:old?.subentry_id||null,data});saved=true}
      if(Object.keys(options).length){
        const interim=await read();
        if(!find(interim)||Object.keys(options).some(k=>interim.options[k]!==original.options[k]))
          throw Error(t("Gruppe unverändert. Bitte zuerst die Zuordnung prüfen.","Group unchanged. Check the assignment first."));
        await rpc("update_options",{options});saved=true;
      }
      const updated=await read(),row=find(updated);
      if(!row||Object.keys(data).some(k=>!same(row.data[k],data[k]))||Object.keys(options).some(k=>updated.options[k]!==options[k]))
        throw Error(t("Rückmeldung stimmt nicht überein.","Read-back differs."));
      if(draft.haRoom!==flow.originalRoom){
        const id=draft.cover_entity, device=panel._hass.devices?.[panel._hass.entities?.[id]?.device_id];
        try{await assignRoom(panel,id,flow.originalRoom,draft.haRoom)}
        catch(error){
          if(!device||!needsDevice(error))throw error;
          // Never replace a room somebody chose. The room dialog asks before it moves a device.
          if(flow.originalRoom||device.area_id)note=" "+t("Der Raum bleibt unverändert, weil Home Assistant hier nur das gesamte Gerät zuordnen kann. Das geht unter „Räume“.","The room stays unchanged, because Home Assistant can only assign the entire device here. You can do that under “Rooms”.");
          else{
            await assignDeviceRoom(panel,id,"","",draft.haRoom);
            note=" "+t("Home Assistant hat das gesamte Gerät dem Raum zugeordnet.","Home Assistant assigned the entire device to the room.");
          }
        }
        saved=true;
      }
      return (panel.lang==="de"?"„"+row.title+"“ ":"“"+row.title+"” ")+t("ist eingerichtet. Die Automatik läuft.","is set up. Automation is running.")+note;
    }catch(error){
      if(saved)throw Error(t("Daten wurden geschrieben. Bitte Gerät und Gruppenzeiten prüfen. ","Data was written. Check device and group times. ")+error.message);
      throw error;
    }finally{if(saved)await panel._loadConfig()}
  }

  function partnerNames(){
    const loaded=panel._hass.config?.components||[];
    return [...new Set(Object.keys(PARTNERS).filter(k=>loaded.includes(k)).map(k=>PARTNERS[k]))];
  }
  function openSettings(group,field){
    panel._settingsGroup=group;
    panel._setView("settings");
    const box=panel.shadowRoot.querySelector("#f_"+field)?.closest("details");
    if(box){box.open=true;box.scrollIntoView({block:"start"})}
  }
  function done(id){
    const opts=cfg().options, partners=partnerNames(), actions=[];
    if(!opts.weather_entity&&Object.keys(states()).some(x=>x.startsWith("weather.")))
      actions.push({leave:true,label:t("Wetter anzeigen","Show the weather"),run:()=>openSettings("weather","weather_entity")});
    if(!opts.workday_entity)actions.push({leave:true,label:t("Feiertage beachten","Respect public holidays"),run:()=>openSettings("shutters","workday_entity")});
    if(!opts.warning_enabled)
      actions.push({leave:true,label:t("Vor Unwetter schützen","Protect against storms"),run:()=>openSettings("warnings","warning_enabled")});
    if(partners.length)actions.push({leave:true,label:t("Mit ","Connect ")+partners.join(", ")+t(" verbinden",""),run:()=>panel._setView("connect")});
    return {actions,
      hint:t("Schau dem Rollladen ein paar Tage zu, bevor du mehr einstellst. In der Übersicht steht immer, warum er zuletzt gefahren ist.","Watch the shutter for a few days before you change more. The overview always shows why it last moved.")+
        " "+t("Hast du frei und bleibst daheim, schalte „Urlaub zu Hause“ ein: Dann fahren die Rollläden wie am Wochenende. „Verreist“ ist für die Zeit, in der niemand da ist. Dann kann Shutter Captain auf Wunsch so fahren, als wärt ihr zu Hause. Beide Schalter findest du in den Schnellaktionen.",
          "If you are off work and stay at home, switch on Holiday at home: the shutters then move as on a weekend. Travelling is for the time when nobody is there. Shutter Captain can then move them as if you were home, if you like. You find both switches in the quick actions.")+
        (partners.length?" "+t("Captain Connect teilt Daten zwischen deinen Captains. Freigegeben wird nur, was du dort einschaltest.","Captain Connect shares data between your Captains. Only what you enable there is shared."):""),
      live:()=>{
        const a=Object.values(states()).find(s=>s.attributes?.shutter_captain==="shutter"&&s.attributes.cover_entity===id)?.attributes;
        const next=[["next_open",t("öffnet","opens")],["next_close",t("schließt","closes")]].filter(([k])=>a?.[k]).map(([k,word])=>[new Date(a[k]),word]).sort((x,y)=>x[0]-y[0])[0];
        return next?t("Nächste Fahrt: ","Next movement: ")+next[1]+" "+next[0].toLocaleString(panel.locale,{weekday:"long",hour:"2-digit",minute:"2-digit"}):"";
      }};
  }
  return setupGuide(panel,{t,title:"Shutter Captain",devices,create,save,done,others,count:4,light:panel.classList.contains("light"),
    key:"sc.setup."+cfg().entry_id+"."+panel._hass.user?.id,first:!cfg().shutters.length,
    heading:cfg().shutters.length?t("Welcher Rollladen?","Which shutter?"):t("Willkommen bei Shutter Captain","Welcome to Shutter Captain"),
    othersTitle:t("Markise, Tor oder Dachfenster einrichten","Set up an awning, gate or roof window"),
    intro:cfg().shutters.length?t("Wähle einen weiteren Rollladen oder ändere einen vorhandenen.","Choose another shutter or change an existing one."):
      t("Shutter Captain öffnet und schließt deine Rollläden automatisch. Wir richten jetzt den ersten ein. Das dauert wenige Minuten, und du kannst später alles ändern.","Shutter Captain opens and closes your shutters automatically. Let's set up the first one. It takes a few minutes and you can change everything later."),
    empty:free().some(id=>views[panel._coverCategory(id)])?t("Es gibt noch keinen freien Rollladen in Home Assistant. Deine anderen Geräte kannst du hier einrichten:","There is no unused shutter in Home Assistant yet. You can set up your other devices here:"):
      t("Home Assistant kennt noch keinen Rollladen. Verbinde zuerst deinen Antrieb unter Einstellungen → Geräte & Dienste. Danach erscheint er hier.","Home Assistant does not know any shutter yet. Connect your drive under Settings → Devices & services first. It then shows up here."),
    after:""});
}
