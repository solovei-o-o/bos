import AppKit
import SwiftUI
import WebKit

// Execute a rehearsal in the same native window on a fresh temporary tenant.
@MainActor func rehearsal(_ demo:Exhibit,window:NSWindow)async{
    setbuf(stdout,nil)
    func finish(_ good:Bool,_ label:String)->Never{
        print(good ? "PASS: "+label:"FAILED: "+label)
        demo.stop()
        exit(good ? 0:1)
    }
    func until(_ tag:String,_ check:@escaping @MainActor ()async->Bool)async{
        for _ in 0..<180{
            if demo.failed {finish(false,"native boot / "+tag)}
            if await check(){return}
            try? await Task.sleep(for:.milliseconds(125))
        }
        for v in [demo.employee,demo.customer,demo.colleague,demo.buyer,demo.finance]{
            print((try? await v.evaluateJavaScript("(JSON.stringify([document.hidden,innerWidth,innerHeight,location.pathname,document.querySelector('[data-history=play]')?.getAttribute('aria-pressed'),document.querySelector('[data-replay-event]')?.dataset.replayEvent,performance.getEntriesByType('resource').filter(t=>t.name.includes('/api/')).map(t=>[new URL(t.name).pathname,t.responseStatus]).slice(-9),document.querySelector('.b3-stage canvas')?.dataset?.calls])+' '+document.body.innerText.slice(0,90))")) as? String ?? "-")
        }
        finish(false,tag)
    }
    func script(_ web:WKWebView,_ code:String)async->Bool{
        (try? await web.evaluateJavaScript(code)) as? Bool == true
    }
    func wait(_ web:WKWebView,_ selector:String,click:Bool=false)async{
        await until(selector){
            await script(web,"(()=>{let n=[...document.querySelectorAll('\(selector)')].find(x=>x.getClientRects().length && !x.disabled);if(!n)return false;\(click ? "n.click();":"")return true})()")
        }
    }
    func send(_ web:WKWebView,_ action:String)async{
        await wait(web,"[data-bs="+action+"]",click:true)
    }
    func shoot(_ name:String,_ view:WKWebView)async{
        guard let dir=ProcessInfo.processInfo.environment["BOS_SHOTS"] else{return}
        guard let image=try? await view.takeSnapshot(configuration:nil),let data=image.tiffRepresentation,
              let bitmap=NSBitmapImageRep(data:data),let png=bitmap.representation(using:.png,properties:[:]) else{return}
        try? png.write(to:URL(filePath:dir).appending(path:name+".png"))
    }
    await until("initial session"){demo.ready}
    let s=demo.employee,c=demo.customer,x=demo.colleague
    guard s.configuration.websiteDataStore !== c.configuration.websiteDataStore,
          s.configuration.websiteDataStore !== x.configuration.websiteDataStore,
          !s.configuration.websiteDataStore.isPersistent,!c.configuration.websiteDataStore.isPersistent,
          !x.configuration.websiteDataStore.isPersistent else {finish(false,"Storage")}
    await wait(s,".b3-stage canvas[data-calls]")
    await wait(s,"[data-companion=\"2\"]")
    await wait(c,"[data-bs=message]")
    await wait(x,"[data-crew=task]")
    print("PASS: disposable workspace, client and colleague")
    await shoot("space",s)
    demo.go("playback")
    await wait(s,"[data-theatre] canvas[data-calls]")
    await wait(s,"[data-source=demo]")
    await wait(s,"[data-history=play]",click:true)
    await wait(s,"[data-replay-event=\"crm.open\"]")
    await wait(s,"[data-history=play][aria-pressed=true]",click:true)
    await wait(s,"[data-history=list]",click:true)
    await wait(s,"[data-replay-jump=\"5\"]",click:true)
    await wait(s,"[data-replay-event=\"tracker.copied\"]")
    try? await Task.sleep(for:.milliseconds(380))
    await shoot("playback",s)
    await wait(s,"[data-history=live]",click:true)
    await wait(s,"[data-history=live][aria-pressed=true]")
    await wait(s,"[data-replay-event]")
    _=await script(x,"!window.dispatchEvent(new CustomEvent('ym:open',{detail:'/crm?view=plan',cancelable:true}))")
    await wait(x,"[data-page=plan]")
    await wait(s,"[data-replay-event=\"planning.open\"][data-source=app]")
    await shoot("live",s)
    await wait(s,"[data-history=close]",click:true)
    await wait(s,"[data-app=aio]",click:true)
    await wait(s,"[data-outside=aio] [data-tab=campaigns]",click:true)
    await wait(s,"[data-example=next]",click:true)
    await wait(s,"[data-example=start]",click:true)
    await wait(s,"[data-platform=meta]",click:true)
    await wait(s,"[data-platform=meta][aria-pressed=true]")
    await shoot("apps",s)
    await wait(s,"[data-cam=return]",click:true)
    await wait(s,"[data-page=space] .b3 canvas[data-calls]")
    print("PASS: native team playback and live seat, offline AIO and AdsPower")
    demo.go("pilot")
    await wait(s,".ym-messenger-window[open]")
    _=await script(s,"(()=>{let d=document.querySelector('.ym-messenger-window[open]');d?.dispatchEvent(new Event('cancel',{cancelable:true})); if(d?.open)d.close();return true})()")
    demo.arrival()
    await until("arrival"){demo.assigned != nil && demo.step.assigned}
    await wait(s,"[data-crew=task]")
    demo.pair()
    await until("split"){demo.mode == .together}
    await wait(s,"[data-page=service][data-docked] [data-bs=message]")
    await shoot("split",s)
    await send(s,"quick")
    await send(s,"quick-browser")
    await send(s,"browse-start")
    await send(s,"browse-send")
    await send(c,"browse-notice")
    await send(c,"browse-join")
    await wait(c,"[data-bs=academy]")
    await until("verified co-browse"){demo.step.coViewed}
    await shoot("viewer",c)
    await send(s,"browse-stop")
    print("PASS: native task, CRM, Custom URL and customer consent")
    demo.mode = .customer
    await send(c,"care")
    await send(c,"care-open")
    await wait(c,"[data-bs=lab-result]")
    await shoot("lab",c)
    demo.mode = .colleague
    await wait(x,"[data-crew=task]")
    demo.mode = .buyer
    await wait(demo.buyer,"[data-page=aio]")
    _=await script(demo.buyer,"!window.dispatchEvent(new CustomEvent('ym:open',{detail:'/buyer?view=traffic&channel=meta',cancelable:true}))")
    await wait(demo.buyer,".buyer-performance")
    _=demo.buyer.reload()
    await wait(demo.buyer,".buyer-performance")
    await shoot("tracking",demo.buyer)
    demo.mode = .finance
    await wait(demo.finance,".bosfin-chart")
    await wait(demo.finance,".bosfin-choices button:nth-child(2)",click:true)
    await wait(demo.finance,"[data-bf=propose]")
    await shoot("finance",demo.finance)
    guard !demo.buyer.configuration.websiteDataStore.isPersistent,!demo.finance.configuration.websiteDataStore.isPersistent,
       demo.finance.configuration.websiteDataStore !== demo.buyer.configuration.websiteDataStore,
       demo.finance.configuration.websiteDataStore !== s.configuration.websiteDataStore else {finish(false,"Finance and buyer storage")}
    print("PASS: buyer Tracker reload and cash forecast in distinct native seats")
    let id=demo.room
    demo.start("he")
    await until("fresh workspace"){demo.ready && demo.room != id && demo.step.steps==0}
    await wait(demo.customer,"html[lang=he] [data-bs=message]")
    await wait(demo.employee,"html[lang=he] .b3 canvas[data-calls]")
    finish(true,"native paper research, colleague switch, repeat in Hebrew")
}
