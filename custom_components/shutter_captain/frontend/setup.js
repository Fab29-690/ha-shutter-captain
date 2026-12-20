import { roomName, choices as roomChoices, assignRoom } from "./rooms.js?v=4.2.0-rooms";
import { setupGuide } from "./captain-guide.js";
import { solarMode } from "./solar.js?v=4.6.1";
export function shutterSetup(panel) {
  const t=(de,en)=>panel.lang==="de"?de:en;
  const cfg=()=>panel._config;
  const devices=()=>{
    const chosen=cfg().shutters.filter(x=>(x.data.device_type||"shutter")==="shutter");
    const used=new Set(cfg().shutters.map(x=>x.data.cover_entity));
    return [...Object.keys(panel._hass.states).filter(id=>id.startsWith("cover.") && panel._coverCategory(id)==="shutters" && !used.has(id))
      .map(id=>({id,label:panel._friendly(id)+" · "+roomName(panel,id)+" · "+id})),
      ...chosen.map(x=>({id:x.data.cover_entity,label:x.title+" · "+roomName(panel,x.data.cover_entity)+" · "+t("eingerichtet","configured")+" · "+x.data.cover_entity}))];
  };
  function create(id){
    const original=cfg(), old=original.shutters.find(x=>x.data.cover_entity===id);
    const base=old?.data||original.shutter_defaults;
    const d={...base,cover_entity:id,name:base.name||panel._friendly(id),device_type:"shutter",customTime:false};
    const originalRoom=panel._hass.entities?.[id]?.area_id||"";
    d.haRoom=originalRoom;
    const directions=(panel.lang==="de"?["Nord","Nordost","Ost","Südost","Süd","Südwest","West","Nordwest"]:
      ["North","Northeast","East","Southeast","South","Southwest","West","Northwest"])
      .map((name,i)=>[String(i*45),name+" · "+i*45+"°"]);
    d.facing=directions.find(([key])=>key===String(d.azimuth))?.[0]||"";
    const groups=[["living",t("Wohnbereich","Living")],["sleep",t("Schlafbereich","Sleeping")],["children",t("Kinderbereich","Children")]];
    const modes=[["off",t("Aus","Off")],...groups,["sun",t("Sonnenaufgang / Sonnenuntergang","Sunrise / sunset")],["golden_hour",t("Goldene Stunde","Golden hour")],["manual",t("Manuell · keine Gruppenfahrten","Manual · no group moves")]];
    const choices=(k,options)=>options.some(([v])=>v===d[k])?options:[...options,[d[k],panel._optionLabel(k,d[k])||d[k]]];
    const contacts=k=>[["","—"],...[...new Set([d[k],...Object.keys(panel._hass.states).filter(x=>/^(binary_sensor|input_boolean|sensor)\./.test(x))])].filter(Boolean)
      .sort((a,b)=>Number(["door","window","opening"].includes(panel._hass.states[b]?.attributes.device_class))-Number(["door","window","opening"].includes(panel._hass.states[a]?.attributes.device_class)))
      .map(x=>[x,panel._friendly(x)+" · "+x])];
    const pct=(k,label)=>[k,label+" (%)","number",[0,100]];
    const group=()=>groups.find(([v])=>v===d.up_mode&&v===d.down_mode);
    const times=["up_week_min","down_week","up_weekend_min","down_weekend"];
    function resetTimes(){
      d.customTime=false;
      for(const field of times)d[field]=original.options[group()?.[0]+"_"+field]?.slice(0,5)||"";
    }
    resetTimes();
    const steps=[
      ()=>({title:t("Rollladen & Positionen","Shutter & positions"),body:t("Prüfe den Namen und die Endpositionen. Die Werte beziehen sich auf die Öffnung.","Check the name and positions. Values describe how far the shutter is open."),
        hint:t("100 % ist ganz offen, 0 % ganz geschlossen. Der Assistent sendet keine Testfahrt.","100% is fully open, 0% fully closed. No test movement is sent."),
        fields:[["name",t("Name","Name"),"text",null,true],...(panel._hass.entities?.[id]?[["haRoom",t("Raum in Home Assistant","Home Assistant room"),"select",roomChoices(panel,id),true]]:[]),["area",t("Steuergruppe","Control group"),"select",[["auto",t("Automatisch","Automatic")],...groups,["none",t("Keine","None")]],true],pct("open_level",t("Öffnen","Open")),pct("close_level",t("Schließen","Close"))],
        validate:()=>!d.name.trim()||d.open_level<=d.close_level?t("Name eingeben und Öffnung höher als Schließposition wählen.","Enter a name and make the open position higher than the closed position."):""}),
      ()=>({title:t("Fahrzeiten","Schedule"),body:t("Wähle die Zeitsteuerung für beide Richtungen. Gleiche Bereichsprofile erlauben feste Zeiten für die ganze Gruppe.","Choose timing for each direction. Matching area profiles allow fixed times for the entire group."),
        hint:d.customTime?t("Achtung, die festen Zeiten ersetzen die bisherige Zeit- oder Sonnensteuerung für alle Geräte in diesem Zeitprofil.","Fixed times replace time or solar scheduling for every device using this profile."):
          t("Bestehende Bereichszeiten bleiben erhalten. Aus deaktiviert die jeweilige Zeitfahrt.","Existing area schedules are kept. Off disables that timed movement."),
        fields:[["up_mode",t("Öffnen","Open"),"select",choices("up_mode",modes)],["down_mode",t("Schließen","Close"),"select",choices("down_mode",modes)],
          ...(group()?[["customTime",t("Feste Zeiten für die ganze Gruppe setzen","Set fixed times for the entire group"),"bool"]]:[]),
          ...(d.customTime?times.map((k,i)=>[k,t(["Werktag auf","Werktag zu","Wochenende auf","Wochenende zu"][i],["Weekday open","Weekday close","Weekend open","Weekend close"][i]),"time"]):[])],
        validate:()=>d.customTime&&(d.up_week_min>=d.down_week||d.up_weekend_min>=d.down_weekend)?t("Öffnen muss vor Schließen liegen.","Open before closing."):""}),
      ()=>({title:t("Fenster & Türen","Windows & doors"),body:t("Ordne den passenden Kontakt zu. Ein zweiter Sensor kann die Kippstellung melden.","Choose the matching contact. A second sensor can detect tilt."),
        hint:t("Bei einer Terrassentür verhindert „Nur öffnen“ automatische Abwärtsfahrten bei offenem Kontakt. Prüfe den Sensor in Home Assistant.","For patio doors, “Open only” blocks automatic downward travel while open. Check the sensor in Home Assistant."),
        fields:[["window_entity",t("Öffnungskontakt","Opening contact"),"select",contacts("window_entity"),true],["tilt_entity",t("Kippkontakt","Tilt contact"),"select",contacts("tilt_entity"),true],
          ...(d.window_entity||d.tilt_entity?[["lockout",t("Bei offenem Kontakt erlaubt","Allowed while open"),"select",[["open",t("Nur öffnen","Open only")],["off",t("Keine Fahrt","No movement")],["close",t("Nur schließen","Close only")],["open_close",t("Beide Richtungen","Both directions")]]],
          ["window_action",t("Reaktion","Response"),"select",[["off",t("Keine","None")],["open",t("Beim Öffnen","On opening")],["close",t("Beim Schließen","On closing")],["open_close",t("Bei beidem","Both")]]],
          pct("window_open_level",t("Offen","Open")),pct("window_tilt_level",t("Gekippt","Tilted"))]:[])],
        validate:()=>d.window_entity&&d.window_entity===d.tilt_entity?t("Zwei verschiedene Kontakte wählen.","Choose different contacts."):""}),
      ()=>solarMode(d,original.options)==="v2"?{
        title:t("Sonnenschutz 2.0","Solar protection 2.0"),fields:[],
        body:t("Hitze- und Blendschutz im Rollladen-Editor einrichten.","Configure heat and glare protection in the shutter editor."),
        hint:t("Der Assistent erhält die bestehenden Regeln.","The wizard preserves existing rules.")
      }:({title:t("Sonnenschutz","Sun protection"),body:t("Beschattung nach Sonnenrichtung ist ohne Temperatursensor möglich.","Sun direction can be used without a temperature sensor."),
        hint:t("Ost 90°, Süd 180°, West 270°. Die Breite gilt beidseitig. Bestehende Zusatzbedingungen bleiben erhalten.","East 90°, south 180°, west 270°. The range applies on either side. Existing extra conditions are retained."),
        fields:[["sun_mode",t("Beschattung","Shading"),"select",choices("sun_mode",[["off",t("Aus","Off")],["azimuth",t("Sonnenrichtung","Sun direction")]]),true],
        ...(d.sun_mode!=="off"?[pct("sun_level",t("Öffnung bei Sonne","Opening in sun")),...(["azimuth","out_temp_azimuth","all"].includes(d.sun_mode)?[
          ["facing",t("Blickrichtung nach draußen","Window facing outwards"),"select",[["",t("Eigener Winkel","Custom angle")],...directions]],
          ...(!d.facing?[["azimuth",t("Ausrichtung °","Direction °"),"number",[0,359]]]:[]),
          ["azimuth_range",t("Bereich ± °","Range ± °"),"number",[5,180]]]:[])]:[])]})
    ];
    return {draft:d,old,original,originalRoom,steps,dynamic:["up_mode","down_mode","customTime","window_entity","tilt_entity","sun_mode","facing"],
      changed:k=>{if(k==="facing"&&d.facing)d.azimuth=Number(d.facing);if(k==="up_mode"||k==="down_mode")resetTimes()},
      warning:()=>(d.haRoom!==originalRoom?t("Die Raumzuordnung der Entität wird in Home Assistant geändert. ","This changes the entity area in Home Assistant. "):"")+t("Speichern kann automatische Fahrten auslösen. ","Saving can trigger automatic movement. ")+(d.customTime?t("Alle Geräte im Zeitprofil ","All devices on the schedule ")+group()[1]+t(" erhalten diese festen Zeiten."," will use these fixed times."):""),
      changes:()=>{
        const fields=steps.flatMap(fn=>fn().fields).map(([k])=>k==="facing"?"azimuth":k).filter(k=>!times.includes(k)&&k!=="customTime"&&k!=="haRoom");
        const data={};
        for(const k of fields){
          const value=typeof d[k]==="string"?d[k].trim()||null:d[k];
          if(!old||value!==(base[k]===""?null:base[k]))data[k]=value;
        }
        if(!old)Object.assign(data,{cover_entity:id,device_type:"shutter"});
        if(["lockout","window_action"].some(k=>k in data))data.window_profile="custom";
        const options={};
        if(d.customTime){
          const prefix=group()[0]+"_";
          options[prefix+"mode"]="time";
          for(const k of times)options[prefix+k]=d[k]+":00";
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
    if(found?.subentry_id!==old?.subentry_id||(old&&Object.keys(old.data).some(k=>JSON.stringify(found?.data[k])!==JSON.stringify(old.data[k])))||
      Object.keys(options).some(k=>current.options[k]!==original.options[k]))
      throw Error(t("Konfiguration geändert. Bitte neu laden.","Configuration changed. Reload first."));
    let saved=false;
    try{
      if(Object.keys(data).length){await rpc("save_shutter",{subentry_id:old?.subentry_id||null,data});saved=true}
      if(Object.keys(options).length){
        const interim=await read();
        if(!find(interim)||Object.keys(options).some(k=>interim.options[k]!==original.options[k]))
          throw Error(t("Gruppe unverändert. Bitte zuerst die Zuordnung prüfen.","Group unchanged. Check the assignment first."));
        await rpc("update_options",{options});saved=true;
      }
      const updated=await read(),row=find(updated);
      if(!row||Object.keys(data).some(k=>row.data[k]!==data[k])||Object.keys(options).some(k=>updated.options[k]!==options[k]))
        throw Error(t("Rückmeldung stimmt nicht überein.","Read-back differs."));
      if(draft.haRoom!==flow.originalRoom){
        await assignRoom(panel,draft.cover_entity,flow.originalRoom,draft.haRoom);
        saved=true;
      }
      return t("Einstellungen bestätigt für ","Settings confirmed for ")+row.title;
    }catch(error){
      if(saved)throw Error(t("Daten wurden geschrieben. Bitte Gerät und Gruppenzeiten prüfen. ","Data was written. Check device and group times. ")+error.message);
      throw error;
    }finally{if(saved)await panel._loadConfig()}
  }
  setupGuide(panel,{t,title:"Shutter Captain",devices,create,save,count:4,light:panel.classList.contains("light"),
    key:"sc.setup."+cfg().entry_id+"."+panel._hass.user?.id,first:!cfg().shutters.length,
    intro:t("Richte einen Rollladen oder eine Jalousie ein. Du kannst danach weitere Geräte hinzufügen.","Set up one shutter or blind. You can add more devices afterwards."),
    empty:t("Füge zuerst einen Rollladen in Home Assistant hinzu.","Add a shutter to Home Assistant first."),
    after:t("Prüfe unter Analyse den Testlauf und die Kontakte. Captain Connect ist optional.","Check the dry run and contacts in Analysis. Captain Connect is optional.")});
}

