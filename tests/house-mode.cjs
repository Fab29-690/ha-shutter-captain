// House mode page and the settings for TV, recorded moves and daylight, in the real panel. NODE_PATH has to contain Playwright.
const {chromium}=require('playwright')
const assert=require('node:assert/strict')
const {join}=require('node:path')
const root=join(__dirname,'../custom_components/shutter_captain/frontend')
const modes=[['home','a'],['away','b'],['vacation_home','d'],['vacation_away','c'],['guests','a'],['homeoffice','a']]
const follow=(home,away,vacation)=>({on:false,map:{},last:null,chosen:{mode:'mode_1',name:'<b>Putztag</b>',base:'away',since:'2026-12-01T10:00:00+00:00'},
  modes:[...modes.map(([id,k])=>({id,name:null,base:id,default:{a:home,b:away,c:vacation,d:'vacation:home'}[k]})),{id:'mode_1',name:'<b>Putztag</b>',base:'away',default:away}]})
;(async()=>{
  const b=await chromium.launch({executablePath:process.env.CHROME_PATH})
  try{
    const page=await b.newPage({viewport:{width:1100,height:900}}),errors=[],asked=[]
    page.setDefaultTimeout(4000);page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>{asked.push(d.message());d.accept()})
    await page.route('**/*',r=>{const file=/\/f\/([a-z-]+\.js)/.exec(r.request().url())?.[1]
      return file?r.fulfill({contentType:'text/javascript',path:join(root,file)}):r.fulfill({contentType:'text/html',body:'<!doctype html><style>body{margin:0}</style>'})})
    await page.goto('http://panel.test/')
    await page.evaluate(async state=>{
      await import('/f/shutter-captain-panel.js')
      window.calls=[];window.lang='de';window.answer={follow:state,manifest:{plugin_version:'4',capabilities:[]},bindings:[],partners:[],deviations:[]}
      const policy={enabled:false,at:540,level:100,wake:0,request:false,angle:false,forecast:false,heat:26,night:false,watts:150,ignore:''}
      window.dash={rows:[{sid:'one',name:'Wohnzimmer',cover:'cover.a',up:[],down:[],policy,missing:[],days:Array(4).fill({seconds:0,runs:0,gain:0,night:0}),stats:{}}],
        settings:{learn:false,threshold:4,holiday:false,replay:false,player:'',cinema:'',tv:false,test:false,price:30,tariff:10,connect_match:false,connect_weather:false},recorded:5,scenes:{Kino:{}},plan:[],events:[],forecast:[],weather:{},rooms:{},summary:{}}
      const cfg={entry_id:'e',global_schema:{},shutter_schema:{},options:{},is_admin:true,shutters:[{title:'Wohnzimmer',subentry_id:'one',data:{cover_entity:'cover.a'}}]}
      const states={'cover.a':{entity_id:'cover.a',state:'open',attributes:{current_position:100}},'sensor.hub':{entity_id:'sensor.hub',state:'x',attributes:{shutter_captain:'hub',alarms:[]}}}
      const p=window.panel=document.createElement('shutter-captain-panel')
      document.body.append(p)
      p.hass={user:{id:'u',is_admin:true},language:'de',states,entities:{},devices:{},areas:{},floors:{},services:{},themes:{},config:{},callWS:async o=>{
        window.calls.push(structuredClone(o))
        if(o.type.endsWith('get_config'))return structuredClone(cfg)
        if(o.action==='connect_status')return structuredClone(answer)
        if(o.action==='connect_follow'){Object.assign(answer.follow,o.data);return {}}
        if(o.action==='configure'){Object.assign(dash.settings,o.data.settings);Object.assign(dash.rows[0].policy,o.data.policy);return {}}
        return structuredClone(dash)}}
    },follow('vacation:off','keep','vacation:on'))
    await page.waitForFunction(()=>panel._config)
    await page.evaluate(()=>panel._setView('connect'))
    const box=page.locator('section',{has:page.locator('.cc-follow')}),save=box.getByRole('button',{name:'Hausmodus speichern'})
    await box.waitFor()
    assert.equal(await box.getByRole('checkbox').isChecked(),false,'off at first')
    await box.locator('summary').click()
    assert.equal(await box.locator('select[data-follow=vacation_away] option').first().innerText(),'Vorschlag: Verreist einschalten')
    assert.equal(await box.locator('select[data-follow=vacation_home] option').first().innerText(),'Vorschlag: Urlaub zu Hause einschalten')
    assert.ok((await box.innerText()).includes('<b>Putztag</b>'))
    if(process.env.SHOT)await page.screenshot({path:process.env.SHOT+'/follow-shutter.png'})
    await box.getByRole('checkbox').check()
    await box.locator('select[data-follow=guests]').selectOption('keep')
    await save.click()
    await page.waitForFunction(()=>answer.follow.on)
    assert.deepEqual(await page.evaluate(()=>calls.filter(c=>c.action==='connect_follow').map(c=>c.data)),[{on:true,map:{guests:'keep'}}])
    await box.locator('details[open]').waitFor()
    for(const width of [320,390,1024,1440]){
      await page.setViewportSize({width,height:840});await page.waitForTimeout(50)
      assert.ok(await box.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'width '+width)
    }
    // Rules page: three new switches, all off, saved with the others
    await page.evaluate(()=>panel._setView('automation','one'))
    for(const name of ['tv','replay','request'])assert.equal(await page.locator('[name='+name+']').isChecked(),false,name)
    await page.getByText('Aufgezeichnete Tage: 5').waitFor()
    if(process.env.SHOT)await page.screenshot({path:process.env.SHOT+'/rules-shutter.png'})
    for(const name of ['tv','replay','request'])await page.locator('[name='+name+']').check()
    await page.locator('[name=cinema]').selectOption('Kino')
    await page.getByRole('button',{name:'Regeln speichern'}).click()
    await page.waitForFunction(()=>dash.settings.tv)
    const sent=await page.evaluate(()=>calls.find(c=>c.action==='configure').data)
    assert.ok(sent.settings.tv&&sent.settings.replay&&sent.settings.cinema==='Kino'&&sent.policy.request&&sent.policy.at===540)
    assert.equal(asked.length,1,'saving rules asks once')
    assert.ok(!await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+2))
    assert.deepEqual(errors,[])
    console.log('House mode page and new rules of Shutter Captain passed')
  }finally{await b.close()}
})().catch(e=>{console.error(e);process.exit(1)})
