// Rooms belong to Home Assistant. The three Shutter Captain schedule groups stay independent.
export function coverRoom(hass, id) {
  const entity = hass.entities?.[id];
  return entity?.area_id || hass.devices?.[entity?.device_id]?.area_id || "";
}

export function roomName(panel, id) {
  const room = coverRoom(panel._hass, id);
  return panel._hass.areas?.[room]?.name || room || (panel.lang === "de" ? "Ohne Raum" : "Unassigned");
}

export function roomList(panel) {
  return Object.values(panel._hass.areas || {}).filter(a => a.area_id && a.name)
    .sort((a,b) => a.name.localeCompare(b.name, panel.locale, {numeric:true}));
}

export function choices(panel, id) {
  const h = panel._hass, device = h.devices?.[h.entities?.[id]?.device_id];
  const inherited = h.areas?.[device?.area_id]?.name;
  return [["", (panel.lang==="de" ? "Vom Gerät übernehmen" : "Use device area") +
    (inherited ? " · "+inherited : "")], ...roomList(panel).map(a => [a.area_id,a.name])];
}

export async function assignRoom(panel, id, previous, next) {
  if (!panel._config?.is_admin || !id.startsWith("cover.")) throw Error("Invalid cover");
  if (previous === next) return;
  const h = panel._hass;
  const read = () => h.callWS({type:"config/entity_registry/get",entity_id:id});
  const current = await read();
  if (current.entity_id !== id || (current.area_id || "") !== previous || (next && !h.areas?.[next])) {
    throw Error(panel.lang==="de" ? "Zuordnung geändert. Bitte neu laden." : "Assignment changed. Reload first.");
  }
  await h.callWS({type:"config/entity_registry/update",entity_id:id,area_id:next || null});
  if (((await read()).area_id || "") !== next) {
    throw Error(panel.lang==="de" ? "Bitte Raumzuordnung prüfen." : "Check the area assignment.");
  }
}

/** Newer Home Assistant versions only accept a room of its own for an entity that also has a name of its own. */
export const needsDevice = error => /cannot have an area of its own/i.test(error?.message || "");

/** Moves the whole device. A room of its own that this cover still has is removed, otherwise it would win. */
export async function assignDeviceRoom(panel,id,own,previous,next) {
  const h=panel._hass, deviceId=h.entities?.[id]?.device_id, device=h.devices?.[deviceId];
  const read=()=>h.callWS({type:"config/entity_registry/get",entity_id:id});
  const entry=await read();
  if(!panel._config?.is_admin || !id.startsWith("cover.") || entry.entity_id!==id ||
      entry.device_id!==deviceId || (entry.area_id||"")!==own || !device ||
      (device.area_id||"")!==previous || (next&&!h.areas?.[next])) {
    throw Error(panel.lang==="de"?"Zuordnung geändert. Bitte neu laden.":"Assignment changed. Reload first.");
  }
  if(previous!==next){
    const updated=await h.callWS({type:"config/device_registry/update",device_id:deviceId,area_id:next||null});
    if(updated.id!==deviceId || (updated.area_id||"")!==next)
      throw Error(panel.lang==="de"?"Bitte Gerätezuordnung prüfen.":"Check the device area.");
  }
  if(own){
    await h.callWS({type:"config/entity_registry/update",entity_id:id,area_id:null});
    if((await read()).area_id)
      throw Error(panel.lang==="de"?"Bitte Raumzuordnung prüfen.":"Check the area assignment.");
  }
}

export function editRoom(panel, id, done) {
  if (!panel._config?.is_admin) return;
  const t=(de,en)=>panel.lang==="de"?de:en;
  const dialog=document.createElement("dialog");
  dialog.className="ha-room";
  const title=id?t("Raum zuordnen","Assign room"):t("Raum hinzufügen","Add room");
  const previous=panel._hass.entities?.[id]?.area_id || "";
  dialog.innerHTML=`<form>
    <h2>${title}</h2><p></p><label></label>
    <small></small><div role="alert"></div>
    <footer><button type="button" class="btn">${t("Abbrechen","Cancel")}</button>
    <button type="submit" class="btn primary">${t("In Home Assistant speichern","Save in Home Assistant")}</button></footer>
    </form>`;
  const q=s=>dialog.querySelector(s), form=q("form");
  dialog.setAttribute("aria-label",title);
  q("p").textContent=id?panel._friendly(id)+" · "+id:t("Erstellt einen neuen Bereich in Home Assistant.","Creates an area in Home Assistant.");
  q("label").textContent=t("Raum","Room");
  const field=document.createElement(id?"select":"input");
  if(id){
    for(const [key,name] of choices(panel,id)) field.add(new Option(name,key,false,key===previous));
    if(field.value!==previous) return panel._toast(t("Raumliste nicht aktuell. Bitte neu laden.","Reload the area list."),true);
  }else{
    field.required=true;
    field.maxLength=100;
    field.placeholder=t("z. B. Arbeitszimmer","e.g. Office");
  }
  q("label").append(field);
  q("small").textContent=id?t("Ändert nur den Raum dieser Rollladen-Entität in Home Assistant. Gerätezuordnung und Zeitprofil bleiben erhalten.","Changes only this cover entity’s Home Assistant area. Device area and schedule stay unchanged."):
    t("Danach kannst du einzelne Rollläden zuordnen.","You can assign individual shutters afterwards.");
  const deviceId=id && panel._hass.entities?.[id]?.device_id;
  const device=deviceId && panel._hass.devices?.[deviceId];
  const originalDeviceArea=device?.area_id||"";
  let scope;
  if(device){
    const hint=q("small").textContent;
    const label=document.createElement("label");
    label.textContent=t("Zuordnung für","Assign to");
    scope=document.createElement("select");
    scope.add(new Option(t("Nur diese Entität","Only this entity"),"entity"));
    scope.add(new Option(t("Gesamtes Gerät","Entire device"),"device"));
    label.append(scope);
    form.insertBefore(label,q("label"));
    scope.onchange=()=>{
      const whole=scope.value==="device";
      const items=whole?[["",t("Ohne Raum","No room")],...roomList(panel).map(a=>[a.area_id,a.name])]:choices(panel,id);
      field.replaceChildren(...items.map(([key,name])=>new Option(name,key)));
      field.value=whole?originalDeviceArea:previous;
      q("small").textContent=whole?t("Ändert den Raum für das Gerät und alle Entitäten, die seinen Raum übernehmen. Ein eigener Raum dieses Rollladens entfällt. Das Zeitprofil bleibt erhalten.","Changes the device area and all entities inheriting it. A room of its own for this cover is removed. The schedule stays unchanged."):hint;
      q('[role="alert"]').textContent="";
    };
  }
  let busy=false;
  q("button").onclick=()=>dialog.close();
  dialog.oncancel=e=>{if(busy)e.preventDefault()};
  dialog.onclose=()=>dialog.remove();
  form.onsubmit=async e=>{
    e.preventDefault();
    if(busy)return;
    busy=true;
    const value=field.value.trim();
    for(const el of form.querySelectorAll("input,select,button"))el.disabled=true;
    try {
      if(scope?.value==="device")await assignDeviceRoom(panel,id,previous,originalDeviceArea,value);
      else if(id)await assignRoom(panel,id,previous,value);
      else {
        if(!value||roomList(panel).some(a=>a.name.trim().localeCompare(value,panel.locale,{sensitivity:"accent"})===0))
          throw Error(t("Bitte einen neuen Raumnamen eingeben.","Enter a new room name."));
        await panel._hass.callWS({type:"config/area_registry/create",name:value});
      }
      dialog.close();
      panel._toast(t("Raum gespeichert","Room saved"));
      done();
    }catch(error){
      if(scope && needsDevice(error)){
        scope.value="device";
        scope.onchange();
        field.value=value;
        q('[role="alert"]').textContent=t("Home Assistant kann hier nur das gesamte Gerät zuordnen. Zum Bestätigen noch einmal speichern.","Home Assistant can only assign the entire device here. Save again to confirm.");
      }else q('[role="alert"]').textContent=error.message||t("Speichern fehlgeschlagen.","Save failed.");
    }finally{
      busy=false;
      for(const el of form.querySelectorAll("input,select,button"))el.disabled=false;
    }
  };
  panel.shadowRoot.append(dialog);
  dialog.showModal();
  field.focus();
}
