// Day control uses the panel's editor draft, entity picker, save bar and theme.
const directions = ["up","down"];
const domains = ["binary_sensor","input_boolean","switch","input_select","select","sensor"];
const words = {
  global:["Global","Global"], living:["Wohnen","Living"], sleep:["Schlafen","Sleeping"], children:["Kinder","Children"],
  shutter:["Rollladen","Shutter"], off:["Deaktiviert","Disabled"], own:["Eigene Regeln","Custom rules"],
  awake:["Wach","Awake"], asleep:["Schlafend","Asleep"], ignore:["Ignorieren","Ignore"],
  unknown:["Status unbekannt","State unknown"], regular:["Wartet auf regulären Auslöser","Waiting for regular trigger"],
  outside:["Außerhalb des Zeitfensters","Outside window"], idle:["Bereit","Ready"],
  minimum:["Mindestdauer läuft","Checking stability"], delay:["Verzögerung läuft","Delay running"],
  skipped:["Heute übersprungen","Skipped today"], expired:["Zeitfenster beendet","Window ended"],
  cancelled:["Abgebrochen","Cancelled"], released:["Freigabe erteilt","Released"],
  forced:["Fristfreigabe","Deadline release"], blocked:["Fahrt blockiert","Movement blocked"],
  manual:["Manuell oder pausiert","Manual or paused"], safety:["Schutz aktiv","Safety guard"],
  drive:["Antrieb nicht bereit","Drive not ready"], condition:["Eigene Bedingung","Custom condition"],
  heat:["Hitzeschutz","Heat protection"], privacy:["Sichtschutz oder Lüftung","Privacy or ventilation"],
  automation:["Automatik aus","Automation disabled"], summer:["Sommerregel","Summer rule"],
  and:["UND","AND"], or:["ODER","OR"], only:["Nur Bewohnerstatus","Residents only"],
  up:["Morgendliche Öffnung","Morning opening"], down:["Abendliche Schließung","Evening closing"],
  wait:["Weiter warten","Keep waiting"], skip:["Überspringen","Skip"], force:["Freigabe erzwingen","Force release"],
};
const word = (lang,k) => words[k]?.[lang==="de"?0:1] || "—";
const defaults = dir=>({mode:"off",start:dir==="up"?"06:00":"18:00",end:dir==="up"?"10:00":"23:30",minimum:0,delay:0,deadline:"skip"});
const clock = (ts,p)=>ts?new Date(ts*1000).toLocaleTimeString(p.lang,{hour:"2-digit",minute:"2-digit",hour12:false,timeZone:p._hass.config?.time_zone}):"—";

function status(p,d,x,mode){
  const de=p.lang==="de";
  if(x.status==="resident")return d==="up"?(de?"Wartet auf Aufstehen":"Waiting for wake-up"):(de?"Wartet auf Nachtruhe":"Waiting for sleep");
  if(x.status==="regular"&&mode==="brightness")return de?"Wartet auf Helligkeitsschwelle":"Waiting for brightness threshold";
  return word(p.lang,x.status);
}
export function daySummary(p,x){
  const d=directions.find(k=>x?.[k]?.pending);
  return d ? (d==="up"?"↑ ":"↓ ")+status(p,d,x[d],x[d].trigger) : "";
}
export function dayRows(p,x){
  const de=p.lang==="de";
  const flag=v=>v==null?"—":v?(de?"Ja":"Yes"):(de?"Nein":"No");
  const rows=[[de?"Tagessteuerung":"Daily control",word(p.lang,x.source)]];
  for(const [id,role] of Object.entries(x.states||{}))rows.push([id,word(p.lang,role||"unknown")]);
  if(x.brightness!=null)rows.push([de?"Helligkeit":"Brightness",x.brightness+" lx"]);
  for(const d of directions){
    const c=x[d]; if(!c)continue;
    rows.push([word(p.lang,d),status(p,d,c,c.trigger)],
      [de?"Auslöser · Bewohnerfreigabe":"Trigger · resident permission",flag(c.regular)+" · "+flag(c.permission)],
      [de?"Zeitfenster":"Window",clock(c.start,p)+" – "+clock(c.deadline,p)]);
    if(c.granted)rows.push([de?"Freigabe erteilt":"Granted at",clock(c.granted,p)]);
    if(c.status==="delay")rows.push([de?"Freigabe ab":"Release at",clock(c.due,p)]);
  }
  return rows;
}

function area(data){
  if(data.area&&data.area!=="auto")return data.area;
  return [data.down_mode,data.up_mode].map(v=>v?.replace(/_auto$/,"")).find(v=>["living","sleep","children"].includes(v));
}
function effective(data,options,key){
  const local=key==="day_shutter";
  const value=data[key];
  if(value?.source==="own"||value?.source==="off")return [key.slice(4),value];
  const group=local&&value?.source!=="global"?area(data):null;
  const g=options["day_"+group];
  if(g&&g.source!=="inherit")return [group,g];
  return ["global",options.day_global||{source:"off"}];
}

export function dayError(data,lang){
  const de=lang==="de";
  for(const key of ["day_global","day_living","day_sleep","day_children","day_shutter"]){
    const c=data[key]; if(c?.source!=="own")continue;
    const prefix=word(lang,key.slice(4))+" · ";
    const [u,d]=directions.map(dir=>({...defaults(dir),...c[dir]}));
    if(!u.start||!u.end||!d.start||!d.end||!(u.start<u.end&&u.end<d.start&&(d.end>d.start||d.end<u.start)))
      return prefix+(de?"Morgen- und Abendfenster dürfen sich nicht überschneiden.":"Morning and evening windows must not overlap.");
    for(const dir of directions){
      const r=dir==="up"?u:d;
      if(["minimum","delay"].some(k=>!Number.isInteger(r[k])||r[k]<0||r[k]>240))
        return prefix+(de?"Ganze Minuten von 0 bis 240 eingeben.":"Enter whole minutes from 0 to 240.");
      const mapped=Object.values(c.entities||{}).map(m=>Object.values(m).includes(dir==="up"?"awake":"asleep"));
      if(r.mode!=="off"&&(!mapped.includes(true)||(c.match==="all"&&mapped.includes(false))))
        return prefix+word(lang,dir)+" · "+(de?"Zuordnung fehlt":"Missing mapping")+" ("+word(lang,dir==="up"?"awake":"asleep")+")";
    }
  }
}

export function wireDay(panel,root,data,changed,esc){
  const boxes=[...root.querySelectorAll("[data-day-key]")];
  const de=panel.lang==="de", t=(a,b)=>de?a:b, w=k=>word(panel.lang,k);
  const scope=panel._editing||panel._draftGlobal;
  if(!scope||!boxes.length)return;
  const opts=panel._editing?panel._config.options:data;
  const select=(name,label,value,choices)=>`<label>${label}<span class="input"><select data-day-input="${name}">${Object.entries(choices).map(([v,n])=>`<option value="${v}" ${v===value?"selected":""}>${n}</option>`).join("")}</select></span></label>`;
  const choices=(...ids)=>Object.fromEntries(ids.map(k=>[k,w(k)]));
  const live=(box,key)=>{
    const [from,c]=effective(data,opts,key), active=c.source==="own";
    const states=panel._hass.states;
    const out=[[t("Wirksame Regel","Effective rule"),w(from)+(active?"":" · "+w("off"))]];
    if(active){
      const values=[];
      for(const [id,rows] of Object.entries(c.entities||{})){
        const s=states[id], raw=s?.state;
        const valid=!/^(select|input_select)\./.test(id)||s?.attributes?.options?.includes(raw);
        const role=valid&&Object.hasOwn(rows,raw)&&!["unavailable","unknown"].includes(raw)?rows[raw]:null;
        values.push(["awake","asleep"].includes(role)?role:null);
        out.push([id,(raw??"—")+" · "+w(role||"unknown")]);
      }
      for(const d of directions){
        const r={...defaults(d),...c[d]};
        const flags=values.map(v=>v==null?null:v===(d==="up"?"awake":"asleep"));
        const decisive=c.match!=="all", ok=flags.includes(decisive)?decisive:!flags.length||flags.includes(null)?null:!decisive;
        const extra=r.mode==="off"?"":` · ${r.start}–${r.end} · ${w(r.deadline)} · ${ok==null?w("unknown"):ok?t("Erfüllt","Met"):t("Ausstehend","Pending")}`;
        out.push([w(d),w(r.mode)+extra]);
        if(key==="day_shutter"&&r.mode!=="off"&&(["off","manual"].includes(data[d+"_mode"])||[data.up_mode,data.down_mode].includes("manual")))
          out.push([w(d),t("Automatische Betriebsart erforderlich","Automatic drive mode required")]);
      }
      if(key!=="day_global"&&data[key]?.source==="own"){
        const base=opts.day_global||{};
        const diff=["entities","match","unknown","up","down"].filter(k=>JSON.stringify(base[k])!==JSON.stringify(c[k]));
        out.push([t("Abweichung von Global","Global overrides"),diff.map(k=>({entities:t("Quellen","Sources"),match:t("Verknüpfung","Match"),unknown:t("Bei Unklarheit","Unknown policy")}[k]||w(k))).join(", ")||"—"]);
      }
      const lux=states[opts.brightness_entity]?.state;
      if(lux!=null)out.push([t("Helligkeit","Brightness"),lux+" lx"]);
    }
    const ids=panel._editing?.ids||[];
    if(ids.length>1)out.push([t("Mehrfachbearbeitung","Bulk edit"),t("Vorschau am ersten Rollladen. Geänderte Regeln gelten für alle ausgewählten Rollläden.","Preview uses the first shutter. Edited rules apply to all selected shutters.")]);
    const runtime=Object.values(states).filter(s=>s.attributes?.shutter_captain==="shutter"&&s.attributes.day_control&&
      (key==="day_shutter"?ids.includes(s.attributes.subentry_id):s.attributes.day_control.source===from&&key.slice(4)===from));
    for(const s of runtime){
      const a=s.attributes;
      out.push([t("Gespeichert","Saved"),a.name||a.cover_entity],...dayRows(panel,a.day_control));
    }
    const html=out.map(([k,v])=>`<div><small>${esc(k)}</small><strong>${esc(v)}</strong></div>`).join("");
    const target=box.querySelector(".delay-live");
    if(target&&target.innerHTML!==html)target.innerHTML=html;
  };
  function render(box){
    const key=box.dataset.dayKey, global=key==="day_global", local=key==="day_shutter";
    const c=structuredClone(data[key]||{source:global?"off":"inherit"});
    c.entities??={};
    const own=c.source==="own";
    const modes=global?{off:w("off"),own:t("Aktiviert","Enabled")}:
      {inherit:local?t("Bereich übernehmen","Inherit area"):t("Global übernehmen","Inherit global"),...(local?{global:t("Direkt global","Use global directly")}:{ }),...choices("own","off")};
    const form=(direction,section)=>{
      const r={...defaults(direction),...c[direction]};
      const field=(k,label,type)=>`<label>${label}<span class="input"><input data-day-input="${direction}.${k}" type="${type}" ${type==="number"?'min="0" max="240" step="1"':""} value="${esc(r[k])}"></span></label>`;
      if(section==="time")return `<strong>${w(direction)}</strong><div class="day-grid">${field("start",t("Frühestens","Earliest"),"time")}${field("end",t("Spätestens","Latest"),"time")}${select(direction+".deadline",t("Bei Fristablauf","At deadline"),r.deadline,choices("skip","wait","force"))}</div>`;
      return `<section><b>${w(direction)}</b>${select(direction+".mode",t("Freigabe","Permission"),r.mode,choices("off","and","or","only"))}
        ${r.mode!=="off"?`<div class="day-grid">${field("minimum",t("Mindestdauer (min)","Minimum duration (min)"),"number")}${field("delay",t("Verzögerung (min)","Delay (min)"),"number")}</div>`:""}</section>`;
    };
    const source=(id,index)=>{
      const s=panel._hass.states[id], domain=id.split(".")[0], sensor=domain==="sensor";
      const available=domains.slice(0,3).includes(domain)?["on","off"]:sensor?[s?.state,...Object.keys(c.entities[id])]:s?.attributes?.options||[];
      const rows=[...new Set([...available,...Object.keys(c.entities[id])])].filter(v=>v&&!["unknown","unavailable"].includes(v));
      const map=rows.map((v,i)=>{
        const role=Object.hasOwn(c.entities[id],v)?c.entities[id][v]:null;
        return `<div class="presence-row"><span>${esc(v)} ${!available.includes(v)?t("· Entfernt","· Removed"):!role?t("· Neu","· New"):""}</span><div class="ms">
        ${["awake","asleep","ignore"].map(r=>`<button type="button" class="chip ${role===r?"on":""}" aria-pressed="${role===r}" data-assign="${index}:${i}:${r}" title="${esc(v)} → ${w(r)}">${w(r)}</button>`).join("")}</div></div>`;
      }).join("");
      box.dayRows.push(rows);
      return `<div class="presence-map"><button type="button" class="chip" data-drop="${index}">${t("Entfernen","Remove")}</button> <strong>${esc(id)}</strong>${map||t("Keine Optionen verfügbar","No options available")}
        ${sensor?`<div class="input"><input placeholder="${t("Exakter Sensorwert","Exact sensor value")}" aria-label="${t("Sensorwert","Sensor state")}"><button type="button" class="chip" data-add-value="${index}">+</button></div>`:""}</div>`;
    };
    box.dayRows=[];
    const ids=Object.keys(c.entities);
    const expanded=box.querySelector("details")?.open;
    box.innerHTML=`<div class="day-head">${select("source",w(key.slice(4)),c.source,modes)}</div>
      ${own?`<section><b>${t("Bewohnerstatus","Resident state")}</b>
      <p class="help">${t("Wach gibt morgens frei, schlafend abends. Ignorierte Werte bleiben unbekannt.","Awake permits opening, asleep permits closing. Ignored states remain unknown.")}</p>
      ${select("match",t("Je Fahrtrichtung","Per direction"),c.match||"any",{any:t("Mindestens eine Quelle","Any source"),all:t("Alle Quellen","All sources")})}
      ${ids.map(source).join("")}
      <div class="combo"><div class="input"><input data-day-add data-combo="${domains.join(",")}" placeholder="${t("Entität hinzufügen","Add entity")}" aria-label="${t("Entität hinzufügen","Add entity")}" autocomplete="off"><ha-icon class="combo-chev" icon="mdi:menu-down"></ha-icon></div><div class="combo-list" role="listbox"></div></div></section>
      <div class="day-grid">${directions.map(d=>form(d)).join("")}</div>
      <section><b>${t("Zeitfenster und Fristen","Windows and deadlines")}</b>
      ${directions.map(d=>form(d,"time")).join("")}
      <p class="help">${t("Erzwingen ersetzt nur die Tagesfreigabe. Schutzfunktionen und Schließverzögerung bleiben aktiv.","Force only overrides daily permission. Safety and Close Delay still apply.")}</p></section>
      <details ${expanded?"open":""}><summary>${t("Erweiterte Einstellungen","Advanced settings")}</summary>
      ${select("unknown",t("Bei unbekanntem Status","When unknown"),c.unknown||"wait",{wait:w("wait"),regular:t("Regulären Auslöser verwenden","Use regular trigger"),skip:w("skip")})}
      <p class="help">${t("UND merkt sich den regulären Auslöser. ODER akzeptiert auch die Bewohnerfreigabe allein.","AND remembers a regular trigger. OR also accepts resident permission alone.")}</p></details>`:""}
      <div class="help" role="alert"></div><section><b>${t("Live-Status","Live status")}</b><div class="delay-live" aria-live="polite"></div></section>`;
    function save(rebuild=true){
      data[key]=c;changed.add(key);box.closest(".field").classList.add("changed");panel._showSavebar(true);
      if(rebuild)render(box);
      scope.refreshDay?.();
    }
    box.querySelectorAll("[data-day-input]").forEach(el=>{
      el.onchange=()=>{
        const [part,k]=el.dataset.dayInput.split(".");
        if(k){c[part]??={};c[part][k]=el.type==="number"?el.valueAsNumber:el.value;}
        else c[part]=el.value;
        save(k==="mode"||part==="source");
      };
    });
    if(own){
      const add=box.querySelector("[data-day-add]");
      panel._wireCombo(add,()=>ids);
      add.onchange=()=>{
        const id=add.value.trim();
        if(panel._hass.states[id]&&domains.includes(id.split(".")[0])&&!ids.includes(id)){c.entities[id]={};save();}
      };
      box.querySelectorAll("[data-drop]").forEach(b=>b.onclick=()=>{delete c.entities[ids[b.dataset.drop]];save();});
      box.querySelectorAll("[data-add-value]").forEach(b=>b.onclick=()=>{
        const v=b.previousElementSibling.value, id=ids[b.dataset.addValue];
        if(v&&!["unknown","unavailable"].includes(v)&&!Object.hasOwn(c.entities[id],v)){
          c.entities[id]={...c.entities[id],[v]:"ignore"};save();
        }
      });
      box.querySelectorAll("[data-assign]").forEach(b=>b.onclick=()=>{
        const [i,j,role]=b.dataset.assign.split(":"),id=ids[i];
        c.entities[id]={...c.entities[id],[box.dayRows[i][j]]:role};save();
      });
    }
    box.signature=signature(key);
    live(box,key);
  }
  const signature=key=>JSON.stringify(Object.keys(data[key]?.entities||{}).map(id=>panel._hass.states[id]?.attributes?.options));
  scope.refreshDay=()=>{
    for(const box of boxes){
      const key=box.dataset.dayKey;
      if(box.signature!==signature(key))render(box);
      live(box,key);
      box.querySelector("[role=alert]").textContent=dayError({[key]:data[key]},panel.lang)||"";
    }
  };
  boxes.forEach(render);scope.refreshDay();
}
