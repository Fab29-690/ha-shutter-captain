// The guide keeps drafts in memory. Device writes only happen from the final review.
export function setupGuide(panel, adapter) {
  const {t, title, devices, create, save, light, key} = adapter;
  const esc = value => String(value ?? "").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
  const slot = panel.shadowRoot.querySelector("[data-setup-guide]");
  if (!slot) return null;
  let invited = false;
  try { invited = localStorage.getItem(key) === "seen"; } catch {}
  const button = (cmd,label,primary=false) => `<button type="button" class="${primary?"primary":""}" data-cmd="${cmd}">${esc(label)}</button>`;
  slot.innerHTML = `<button type="button" class="btn" style="min-height:44px;white-space:normal;max-width:100%" data-notr>${t("Einrichtungsassistent","Setup guide")}</button>`;
  slot.querySelector("button").onclick = launch;
  // The first visit opens the guide once, whatever page is shown.
  function offer() {
    if (invited || !adapter.first || panel._guideOffered) return;
    panel._guideOffered=true;
    queueMicrotask(()=>{if(slot.isConnected)launch()});
  }
  if (!slot.hidden) offer();
  function launch() {
    if (panel._guideOpen) return;
    panel._guideOpen=true;
    const mount=document.createElement("div");
    document.body.append(mount);
    const shadow=mount.attachShadow({mode:"open"});
    shadow.innerHTML=`<style>
      dialog{color-scheme:dark;--ink:#f7f2e7;--sub:#c0bdba;--bg:#191c22;--line:#494741;--gold:#e6be69;--chip:#262930;
        background:var(--bg);color:var(--ink);border:1px solid var(--line);border-radius:22px;box-shadow:0 24px 80px #0006;
        padding:0;width:min(610px,94vw);max-width:94vw;max-height:91dvh;font:15px/1.48 system-ui;overflow:auto;overflow-wrap:anywhere}
      dialog.light{color-scheme:light;--ink:#282116;--sub:#655f56;--bg:#fffcf6;--line:#dfd7c7;--gold:#805600;--chip:#f5efe4}
      dialog::backdrop{background:#090a0db0}*{box-sizing:border-box}
      header,footer,.between{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}
      header,main,footer{padding:16px clamp(14px,4vw,25px)}header{color:var(--gold);font-weight:650;background:linear-gradient(110deg,#c294381c,transparent)}
      footer{border-top:1px solid var(--line)}h2{font-size:clamp(20px,4vw,25px);line-height:1.2;margin:10px 0}
      small,p{color:var(--sub);margin:7px 0 15px}progress{width:100%;height:8px;accent-color:var(--gold)}
      .fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:13px;margin:12px 0}
      label{display:grid;align-content:start;min-width:0;gap:5px;font-weight:550;font-size:14px}
      .check{display:flex;align-items:center;gap:10px;min-height:44px;cursor:pointer}
      .wide{grid-column:1/-1}input,select,button{max-width:100%;min-width:0;min-height:44px;background:var(--chip);color:inherit;
        border:1px solid var(--line);border-radius:11px;padding:8px 11px;font:inherit;font-size:16px}
      select,input{width:100%}input[type=checkbox]{width:21px;height:21px;min-height:0;flex:none;accent-color:#bb8b32}
      button{cursor:pointer;font-size:14px;font-weight:600}button:hover{border-color:var(--gold)}
      button.primary{color:#281c07;background:linear-gradient(120deg,#f7db97,#d4a449);border-color:transparent}
      button:disabled{opacity:.55;cursor:default}footer button{flex:1 1 105px}
      .hint{border-left:3px solid var(--gold);padding:6px 12px;background:var(--chip);font-size:14px}
      [role=alert]:not(:empty){border:1px solid #d28558;padding:10px;border-radius:10px;margin-top:8px}
      .line{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 12px;border-bottom:1px solid var(--line);padding:9px 0}
      .line span{color:var(--sub)}.line b{min-width:0}fieldset{border:0;padding:0;margin:0;min-width:0}
      label small{margin:0;font-weight:400;font-size:13px}.acts{display:flex;flex-wrap:wrap;gap:8px;margin:12px 0}
      details{border:1px solid var(--line);border-radius:11px;padding:4px 12px;margin:12px 0}summary{cursor:pointer;min-height:36px;display:flex;align-items:center;font-weight:600;font-size:14px}
      .live{background:var(--chip);border-radius:11px;padding:9px 12px;color:inherit;white-space:pre-line}.live:empty{display:none}
      .hint b{color:var(--gold)}
      :focus-visible{outline:2px solid var(--gold);outline-offset:2px}
    </style><dialog class="${light?"light":""}" aria-labelledby="heading"></dialog>`;
    const dlg=shadow.querySelector("dialog");
    
    let index=0, selected="", flow, busy=false, result="", dirty=false, open=false, actions=[];
    const labels = new Map();
    const values=()=>flow.draft;
    // Buttons and the live line come from the adapter. Both stay optional.
    const actionRow=list=>{
      if(!list?.length)return "";
      const from=actions.length;
      actions.push(...list);
      return `<div class="acts">${list.map((a,i)=>`<button type="button" data-act="${from+i}">${esc(a.label)}</button>`).join("")}</div>`;
    };
    const liveText=()=>(result?adapter.done?.(selected).live:index&&flow?.steps[index-1]?.().live)?.()||"";
    const refreshLive=()=>{
      const el=dlg.querySelector("[data-live]"),text=el?liveText():"";
      if(el&&el.textContent!==text)el.textContent=text;
    };
    const timer=setInterval(refreshLive,1000);
    const renderField=([name,label,kind,params,wide,help])=>{
      const note=help?`<small>${esc(help)}</small>`:"";
      labels.set(name,[label,kind,params]);
      const value=values()[name],attr=`name="${esc(name)}"`;
      const option=([id,text])=>`<option value="${esc(id)}" ${String(value??"")===String(id)?"selected":""}>${esc(text)}</option>`;
      if(kind==="bool")return `<label class="check wide"><input type="checkbox" ${attr} ${value?"checked":""}><span>${esc(label)}${help?`<br>${note}`:""}</span></label>`;
      if(kind==="many")return `<div class="wide"><b>${esc(label)}</b>${params.map(([id,text])=>`<label class="check"><input type="checkbox" ${attr} value="${esc(id)}" ${value.includes(id)?"checked":""}>${esc(text)}</label>`).join("")}</div>`;
      const limits=kind==="number"?`min="${params[0]}" max="${params[1]}" step="${params[2]||1}"`:"";
      return `<label class="${wide?"wide":""}">${esc(label)}${kind==="select"?
        `<select ${attr}>${params.map(option).join("")}</select>`:
        `<input type="${kind}" ${attr} value="${esc(value)}" ${limits} required maxlength="100">`}${note}</label>`;
    };
    function review() {
      const steps=flow.steps.map(step=>step()), more=steps.flatMap(step=>step.more||[]);
      const text=flow.summary?.();
      return (text?`<p class="live">${esc(text)}</p>`:"")+lines(steps.flatMap(step=>step.fields))+
        (more.length?`<details><summary>${t("Weitere Werte","More values")}</summary>${lines(more)}</details>`:"");
    }
    function lines(fields) {
      return fields.map(([name,label,kind,params])=>{
        const v=values()[name];
        const pretty=kind==="bool"?(v?t("Ja","Yes"):t("Nein","No")):
          kind==="many"?params.filter(([id])=>v.includes(id)).map(([,s])=>s).join(", "):
          kind==="select"?params.find(([id])=>String(id)===String(v??""))?.[1]:v;
        return `<div class="line"><span>${esc(label)}</span><b>${esc(pretty||pretty===0?pretty:"—")}</b></div>`;
      }).join("");
    }
    const warn=message=>{const el=dlg.querySelector("[role=alert]");el.textContent=message;el.scrollIntoView({block:"nearest"})};
    function draw(focus=true) {
      const total=(flow?.steps.length||adapter.count)+2;
      const end=index===total-1;
      const step=index&&!end&&!result?flow.steps[index-1]():null;
      const list=devices();
      const done=result?adapter.done?.(selected):null, others=index||result?null:adapter.others?.();
      actions=[];
      const heading=result?t("Einrichtung geprüft","Setup verified"):!index?adapter.heading||t("Gerät auswählen","Choose a device"):end?t("Einstellungen prüfen","Review settings"):step.title;
      dlg.innerHTML=`<header>${esc(title)} · ${t("Einrichtung","Setup")}${button("close",t("Schließen","Close"))}</header>
        <main><small>${result?esc(selected):t("Schritt","Step")+" "+(index+1)+" / "+total}</small>
        <progress max="${total}" value="${result?total:index+1}"></progress><h2 tabindex="-1" id="heading">${esc(heading)}</h2>
        ${result?`<p>${esc(result)}</p>${done?.live?'<p class="live" data-live aria-live="polite"></p>':""}<p class="hint">${esc(done?.hint||adapter.after)}</p>${actionRow(done?.actions)}`:!index?
        `<p>${esc(adapter.intro)}</p>${list.length?`<label>${t("Gerät","Device")}<select name="device"><option value="">${t("Bitte auswählen","Choose one")}</option>${list.map(d=>`<option value="${esc(d.id)}" ${selected===d.id?"selected":""}>${esc(d.label)}</option>`).join("")}</select></label>`:`<p class="hint">${esc(adapter.empty)}</p>`}
        <p>${t("Erst die letzte Bestätigung speichert die Einstellungen.","Only the final confirmation saves your settings.")}</p>
        ${others?.length?`<details ${list.length?"":"open"}><summary>${esc(adapter.othersTitle)}</summary>${actionRow(others)}</details>`:""}`:
        `<small>${esc(selected)}</small>${end?review():`<p>${esc(step.body)}</p><fieldset class="fields">${step.fields.map(renderField).join("")}</fieldset>
        ${step.live?'<p class="live" data-live aria-live="polite"></p>':""}${actionRow(step.actions)}
        ${step.more?.length?`<details data-more ${open?"open":""}><summary>${t("Mehr Möglichkeiten","More options")}</summary><div class="fields">${step.more.map(renderField).join("")}</div></details>`:""}`}
        <p class="hint">${!end&&step.tip?`<b>${t("Tipp","Tip")}:</b> `:""}${esc(end?flow.warning():step.tip||step.hint)}</p>`}
        <div role="alert"></div></main><footer>
        ${result?button("again",t("Weiteres Gerät","Another device"))+button("close",t("Fertig","Done"),true):
        (index?button("back",t("Zurück","Back")):button("pause",t("Später","Later")))+
        (step?.skip?button("skip",t("Überspringen","Skip")):"")+
        (index||list.length?button(end?"save":"next",end?t("Verbindlich speichern","Apply settings"):t("Weiter","Next"),true):"")}</footer>`;
      dlg.scrollTop=0;
      refreshLive();
      const more=dlg.querySelector("[data-more]");
      if(more)more.ontoggle=()=>{open=more.open};
      if(focus)dlg.querySelector("h2").focus({preventScroll:true});
    }
    function close(){
      if(busy || (dirty && !confirm(t("Ungespeicherte Eingaben verwerfen?","Discard unsaved changes?"))))return;
      clearInterval(timer);
      try{localStorage.setItem(key,"seen")}catch{}
      dlg.close();mount.remove();panel._guideOpen=false;
    }
    dlg.oncancel=e=>{e.preventDefault();close()};
    dlg.oninput=e=>{
      const el=e.target,k=el.name;
      if(!k||k==="device")return;
      dirty=true;
      const kind=labels.get(k)?.[1];
      values()[k]=kind==="many"?Array.from(dlg.querySelectorAll("input:checked")).filter(x=>x.name===k).map(x=>x.value):
        kind==="bool"?el.checked:kind==="number"?(el.value===""?"":el.valueAsNumber):el.value;
    };
    dlg.onchange=e=>{
      if(e.target.name==="device")return;
      if(flow?.dynamic?.includes(e.target.name)){flow.changed?.(e.target.name);draw(false);dlg.querySelector('[name="'+e.target.name+'"]')?.focus()}
    };
    dlg.onclick=async e=>{
      const cmd=e.target.dataset.cmd, act=actions[e.target.dataset.act];
      if(act&&!busy){
        // An action either leaves the guide for another page or runs in place, such as a test movement.
        if(act.leave){dirty=false;close();act.run();return}
        try{await act.run()}catch(err){warn(err.message||String(err))}
        return;
      }
      if(!cmd||busy)return;
      if(cmd==="close"||cmd==="pause")return close();
      if(cmd==="again"){selected="";index=0;flow=null;result="";labels.clear();draw();return}
      if(cmd==="back"){index--;open=false;draw();return}
      if(cmd==="skip"){flow.steps[index-1]().skip();index++;open=false;draw();return}
      try {
        if(cmd==="next"){
          if(!index){
            const id=dlg.querySelector("select").value;
            if(!id)return warn(t("Bitte ein Gerät auswählen.","Select a device first."));
            if(selected!==id){
              if(dirty&&!confirm(t("Entwurf für das bisherige Gerät verwerfen?","Discard the draft for the previous device?")))return;
              flow=create(id);selected=id;dirty=false;labels.clear();
            }
          }else{
            for(const field of dlg.querySelectorAll("input,select")){
              const box=field.closest("details");
              if(box&&!field.checkValidity())box.open=true;
              if(!field.reportValidity())return;
            }
            const error=flow.steps[index-1]().validate?.();
            if(error)return warn(error);
          }
          index++;open=false;draw();return;
        }
        if(cmd==="save"){
          busy=true;dlg.querySelectorAll("button").forEach(b=>b.disabled=true);
          result=await save(flow);
          dirty=false;draw();
        }
      }catch(err){warn(err.message||String(err))}
      finally{busy=false;dlg.querySelectorAll("button").forEach(b=>b.disabled=false)}
    };
    draw(false);dlg.showModal();
  }
  return {launch,offer};
}

