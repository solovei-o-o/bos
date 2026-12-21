import AppKit
import SwiftUI
import WebKit
import Foundation

@main struct NativeTest {
    @MainActor static func main() async throws {
        signal(SIGPIPE,SIG_IGN)
        setbuf(stdout,nil)
        let app=NSApplication.shared
        app.setActivationPolicy(.prohibited)
        let base=FileManager.default.temporaryDirectory.appending(path:"bos-desktop-"+UUID().uuidString)
        try FileManager.default.createDirectory(at:base,withIntermediateDirectories:false,attributes:[.posixPermissions:0o700])
        defer {try? FileManager.default.removeItem(at:base)}
        let secret=Data((0..<32).map {_ in UInt8.random(in:0...255)})
        guard FileManager.default.createFile(atPath:base.appending(path:"test.key").path,contents:secret,attributes:[.posixPermissions:0o600])
              else {throw LaunchFault.storage}
        if let path=ProcessInfo.processInfo.environment["BOS_CHATGPT_ZIP"] {
            let kit=ChatGPTInstaller(testRoot:base)
            let archive=URL(filePath:path)
            do {_=try kit.stage(base.appending(path:"test.key")); throw LaunchFault.link}
            catch ChatGPTInstaller.Problem.changed {}
            let clean=try await Task.detached {try kit.stage(archive)}.value
            guard clean==kit.target,ChatGPTInstaller.installed(clean),kit.present==clean else {throw LaunchFault.damaged}
            do {_=try kit.stage(archive); throw LaunchFault.link}
            catch ChatGPTInstaller.Problem.changed {}
            print("Verified signed ChatGPT plus Codex in a fresh temporary user folder. Replacement refused.")
        }
        try await StartupPreview.verify(base)
        let local=LocalService(base:base)
        let info=["op":"init","company":"TEST Workspace","email":"test@company.example","password":UUID().uuidString]
        func check(_ condition:Bool,_ area:String) throws {
            guard condition else {print("failed",area);throw LaunchFault.link}
        }
        for invalid in ["http://staff.test","https://u@staff.test","https://staff.test/other","localhost","staff.test:8864","https://127.0.0.1"] {
            try check(BOSSite.company(invalid)==nil,"URL")
        }
        try check(BOSSite.company("staff.example.test")?.absoluteString=="https://staff.example.test","company")
        try check(BOSSite.isLaunch([URL(string:"bosworkspace://open")!]),"clean activation from Sites")
        for address in ["bosworkspace://open?account=admin","bosworkspace://other","bosworkspace://open/remote","bosworkspace://open#owner","https://localhost:18868"] {
            try check(!BOSSite.isLaunch([URL(string:address)!]),"launch must not carry state")
        }
        try check(BOSSite.localURL("https://localhost:18868")==nil,"another profile is not our endpoint")
        let stream=try local.start(info)
        try await local.responses(stream,restoring:false){signal in
            try check(signal.origin==BOSSite.profileOrigin.absoluteString && BOSSite.profileOrigin.port==18867,"separate profile port")
            print("Private handshake",signal.cookie != nil)
            if #available(macOS 26.0,*) {try check(signal.hybridRequired==true,"required local hybrid handshake")}
            let shell=try await LocalService.window(signal)
            print("Loopback TLS hybrid required:",signal.hybridRequired==true)
            print("Window created")
            if ProcessInfo.processInfo.environment["BOS_CHATGPT_ZIP"] != nil {
                let app=ChatGPTInstaller(testRoot:base).target
                let config=base.appending(path:".codex")
                try FileManager.default.createDirectory(at:config,withIntermediateDirectories:false,attributes:[.posixPermissions:0o700])
                let installer=FrontierInstaller(home:base,bundle:Bundle.main.bundleURL,
                    cli:app.appending(path:ChatGPTInstaller.relativeCLI))
                let linked=await Task.detached {() -> [FrontierLink] in
                    [installer.state(.codex),installer.change(.codex,connect:true),installer.change(.codex,connect:true),
                     installer.change(.codex,connect:false),installer.state(.codex)]
                }.value
                print("Fresh local MCP registration",linked)
                try check(linked == [.ready,.linked,.linked,.ready,.ready],"local connector")
                try check(FileManager.default.fileExists(atPath:config.appending(path:"config.toml").path),"private config")
            }
            let desk=AstraDesktop(shell)
            desk.setup()
            try check(!shell.desk.activity.visible,"a newly created hidden window must be idle")
            defer {shell.shutdown()}
            let window=desk.window!
            // An unattended or locked Mac reports a hidden app even with a
            // window. Simulate foreground visibility in the test page only.
            // No origin, response, seat, cookie or toolbar behavior is mocked.
            let active=WKUserScript(source:"""
                if(document.hidden){
                  Object.defineProperty(document,'hidden',{get:()=>false});
                  Object.defineProperty(document,'visibilityState',{get:()=>'visible'});
                }
                """,injectionTime:.atDocumentStart,forMainFrameOnly:true,in:.page)
            shell.web.configuration.userContentController.addUserScript(active)
            try check(!shell.web.configuration.websiteDataStore.isPersistent,"ephemeral")
            try check(!AstraAddress.inside(URL(string:"https://localhost:8844")),"wrong port")
            try check(!AstraAddress.inside(URL(string:"https://staff.example.test")),"wrong host")
            @MainActor func wait(_ done:@MainActor ()->Bool)async {
                for _ in 0..<180 {
                    if done(){return}
                    try? await Task.sleep(for:.milliseconds(130))
                }
            }
            shell.chatProfile=StartupPreview.fixture.owner
            shell.autoGuide=GuideStart(profile:shell.chatProfile,mode:.create)
            shell.launch()
            await wait{shell.authenticated || shell.offline}
            if !shell.authenticated {
                print("Offline",shell.offline,shell.loading)
                print("Cookies",await shell.web.configuration.websiteDataStore.httpCookieStore.allCookies().map {($0.domain,$0.name,$0.isSecure)})
                let diagnostic = try? await shell.web.callAsyncJavaScript("""
                    const r=await fetch('/api/leadgen/session?device=1',{cache:'no-store'})
                    return {state:document.readyState,visible:!document.hidden,code:r.status,plain:document.body.innerText.slice(0,160),role:document.querySelector('.ym')?.className||'none',tab:!!sessionStorage.getItem('crm.password.tab')}
                    """,arguments:[:],in:nil,contentWorld:.page)
                print("Local test",diagnostic ?? "no page")
            }
            try check(shell.authenticated,"first login")
            print("Authenticated")
            await wait{shell.station.ready && shell.desk.account != nil}
            try check(shell.station.ready && shell.station.owner,"native seat")
            try check(shell.station.engines.isEmpty,"no implicit model consent")
            do {
            try check(shell.guide?.mode == .create && shell.autoGuide==nil,"guide after first verified login")
            await wait{StartupPreview.activeGuide?.ready==true}
            guard let guide=StartupPreview.activeGuide else {throw LaunchFault.damaged}
            try check(guide.ready && guide.page == .domain && !guide.accepted,"real presentation, domain first")
            guide.field="team.example.org";guide.finish()
            try check(guide.page == .apps && guide.connected==1,"plugins follow domain")
            shell.guide=nil
            try await Task.sleep(for:.milliseconds(550))
            shell.autoGuide=GuideStart(profile:shell.chatProfile,mode:.resume)
            shell.presentWelcomeIfNeeded()
            await wait{StartupPreview.activeGuide !== guide && StartupPreview.activeGuide?.ready==true}
            guard let picked=StartupPreview.activeGuide else{throw LaunchFault.damaged}
            try check(picked.page == .apps && picked.field=="team.example.org","continue previous page")
            picked.finish()
            try check(picked.page == .sync && picked.canContinue,"fresh setup checks")
            picked.finish()
            let channel=shell.desk.work
            await wait{shell.guide==nil || picked.issue != nil}
            try check(shell.guide==nil && channel.linked==true && channel.topic==3 && channel.currentThread==StartupPreview.fixture.thread,
                      "guided thread connection")
            try check(channel.lines.last?.text=="TEST · Codex to bOS","inbound message")
            try check(channel.brain?.persistent==true && !channel.persistent,"verified effort but explicit opt-in")
            channel.persistent=true
            channel.draft="TEST · bOS to Codex"
            channel.send()
            await wait{!channel.sending && !channel.loading && channel.lines.count==3}
            try check(channel.lines.map(\.text)==["TEST · Codex to bOS","TEST · bOS to Codex","TEST · reply"]
                      && channel.draft.isEmpty,"ordered outbound message and reply")
            for i in [0,1,2,3] {
                channel.change(i)
                await wait{!channel.loading}
                try check(channel.topic==i && channel.linked==true && channel.lines.count==(i==3 ? 3:0),"isolated topic")
            }
            shell.desk.hide();shell.desk.show(.day)
            shell.autoGuide=GuideStart(profile:shell.chatProfile,mode:.resume)
            shell.presentWelcomeIfNeeded()
            try check(shell.guide==nil && shell.autoGuide==nil,"no repeat after finishing")
            print("PASS: automatic owner setup, encrypted plan resume, four private chats, native message and answer")
            try await Task.sleep(for:.milliseconds(600))
            }
            try check(WindowBridge.Intent.shortcut("  /Sales ") == .salesReport &&
                      WindowBridge.Intent.shortcut("/traffic") == .trafficReport &&
                      WindowBridge.Intent.shortcut("/mcp") == .agents &&
                      WindowBridge.Intent.shortcut("/clients") == .service &&
                      WindowBridge.Intent.shortcut("/trading") == .trading &&
                      WindowBridge.Intent.shortcut("/3D") == .space &&
                      WindowBridge.Intent.shortcut("/space") == .space &&
                      WindowBridge.Intent.shortcut("/core3d") == .core3d &&
                      WindowBridge.Intent.shortcut("/playback") == .playback &&
                      WindowBridge.Intent.shortcut("/aio") == .aio &&
                      WindowBridge.Intent.shortcut("/adspower") == .adspower &&
                      WindowBridge.Intent.shortcut("/locker") == .locker &&
                      WindowBridge.Intent.shortcut("/waiting") == .waiting &&
                      WindowBridge.Intent.shortcut("/studio") == .studio &&
                      WindowBridge.Intent.shortcut("please /mcp") == nil,"local commands")
            print("Station OK")
            let preserved=window.contentView
            let originalURL=shell.web.url
            desk.toggleTour()
            guard let trial=desk.tour else {throw LaunchFault.damaged}
            try check(trial.page.configuration.websiteDataStore !== trial.other.configuration.websiteDataStore &&
                      !trial.page.configuration.websiteDataStore.isPersistent &&
                      !trial.other.configuration.websiteDataStore.isPersistent,"private demo windows")
            guard let opening=trial.rehearsal else {throw LaunchFault.damaged}
            await wait{opening.ready || opening.failed}
            try check(opening.ready,"direct full demo on first launch")
            opening.mode = .finance
            opening.openRole(.finance)
            try check(await present(opening.finance,"[data-bos=finance] .bosfin-chart"),"signed-in Finance demo")
            opening.mode = .buyer
            opening.openRole(.buyer)
            try check(await present(opening.buyer,"[data-page=aio]"),"buyer demo")
            trial.backToTour()
            await wait{trial.ready || trial.failed}
            try check(trial.ready && !trial.failed,"native preview TLS")
            @MainActor func present(_ web:WKWebView,_ query:String)async->Bool{
                for _ in 0..<65{
                    if (try? await web.evaluateJavaScript("!!document.querySelector('\(query)')")) as? Bool == true {return true}
                    try? await Task.sleep(for:.milliseconds(110))
                }
                return false
            }
            try check(await present(trial.page,"[data-bs=tour-action]"),"preparation in the employee view")
            try check(await present(trial.other,"[data-step=start]"),"customer in demo")
            let a=await trial.page.configuration.websiteDataStore.httpCookieStore.allCookies()
            let b=await trial.other.configuration.websiteDataStore.httpCookieStore.allCookies()
            try check(a.count==1 && b.count==1 && a.first?.name=="__Host-leadgen_session" &&
                      b.first?.name.hasPrefix("__Host-bosclient-")==true,"demo sessions")
            _=try await trial.page.evaluateJavaScript("document.querySelector('[data-bs=tour-action]').click()")
            try check(await present(trial.page,"[data-bs=publish-step]"),"draft")
            _=try await trial.page.evaluateJavaScript("document.querySelector('[data-bs=publish-step]').click()")
            try check(await present(trial.page,"[data-step=proposed]"),"staff publishes proposal")
            // The unattended test uses an off-screen window. Signal foreground on the real pages.
            _=try await trial.other.evaluateJavaScript("if(document.hidden) Object.defineProperty(document,'hidden',{get:()=>false}); document.dispatchEvent(new Event('visibilitychange'))")
            try check(await present(trial.other,"[data-step=proposed]"),"customer receives proposal")
            trial.showOffice()
            guard let full=trial.rehearsal else{throw LaunchFault.damaged}
            await wait{full.ready}
            try check(full.ready,"embedded office ready")
            try check(await present(full.employee,"[data-cam=playback]"),"embedded 3D")
            try check(full.employee.configuration.websiteDataStore !== trial.page.configuration.websiteDataStore &&
                full.employee.configuration.websiteDataStore !== shell.web.configuration.websiteDataStore,"separate working and rehearsal seats")
            full.go("playback")
            try check(await present(full.employee,"[data-replay-event][data-source=demo]"),"same app playback")
            trial.backToTour()
            try check(trial.rehearsal==nil && !full.ready,"release separate demo server")
            try check(await present(trial.page,"[data-step=proposed]"),"original demo retained")
            print("PASS: embedded 3D rehearsal has isolated credentials, playback and a route back")
            desk.toggleTour()
            try check(window.contentView===preserved && desk.tour==nil && originalURL==shell.web.url,"workspace restored")
            print("PASS: demo has two isolated sessions, a live proposal and the same office on return")
            guard let signed=shell.desk.account else {throw LaunchFault.denied}
            // This is the real native model and a separate HTTPS submission.
            // It must refresh without a manual reload or losing a local draft.
            // The QA window stays off screen. Supply the foreground state
            // explicitly, without changing which app owns the Mac keyboard.
            let activity=WindowActivity()
            let inbox=NativeMessenger(activity:activity)
            var completed=false
            let turn=Task {
                try await activity.waitForUse(inFlight:true)
                completed=true
            }
            activity.update(visible:true,active:true,enabled:false)
            try await Task.sleep(for:.milliseconds(50))
            try check(!completed && !activity.visible,"screen sleep pauses detached completion")
            activity.update(visible:false,active:true,enabled:true)
            await wait{completed}
            try check(completed && !activity.foreground,"only an in-flight turn may continue when hidden")
            _=try await turn.value
            let stopped=Task {try await activity.waitForUse()}
            await Task.yield()
            stopped.cancel()
            activity.update(visible:true,active:true,enabled:true)
            do {try await stopped.value;throw LaunchFault.denied}catch is CancellationError {}
            try check((try? NativeRoute.changes(UUID(),"123&extra=1").path()) == nil,"restricted update cursor")
            inbox.start(signed)
            await wait{!inbox.loading}
            let route="general"
            guard let chat=inbox.dialogs.first(where:{$0.to.room==route}) else {
                print("Missing native general conversation")
                throw LaunchFault.denied
            }
            inbox.select(chat)
            await wait{!inbox.loading}
            inbox.draft="TEST unsent on Mac"
            let arrival="TEST background update "+UUID().uuidString
            let began=Date()
            let _:NativeAck=try await signed.native(.room(route),["action":"send","id":UUID().uuidString.lowercased(),"body":arrival,"reply":NSNull()])
            for _ in 0..<80 {
                if inbox.lines.contains(where:{$0.body==arrival}){break}
                try await Task.sleep(for:.milliseconds(25))
            }
            let elapsed=Int(Date().timeIntervalSince(began)*1000)
            try check(inbox.lines.filter{$0.body==arrival}.count==1,"incoming native chat within two seconds")
            try check(inbox.draft=="TEST unsent on Mac","unsent native draft")
            activity.update(visible:true,active:false,enabled:true)
            let queued="TEST inactive window "+UUID().uuidString
            let _:NativeAck=try await signed.native(.room(route),["action":"send","id":UUID().uuidString.lowercased(),"body":queued,"reply":NSNull()])
            try await Task.sleep(for:.milliseconds(500))
            try check(!inbox.lines.contains(where:{$0.body==queued}),"inactive window must not refresh messages")
            activity.update(visible:true,active:true,enabled:true)
            await wait{inbox.lines.contains(where:{$0.body==queued})}
            try check(inbox.lines.filter{$0.body==queued}.count==1 && inbox.draft=="TEST unsent on Mac","one resumed delivery and unsent draft")
            print("PASS: suspended user, cancelled reader, inactive window, one delivery on resume")
            inbox.hide()
            try check(inbox.lines.isEmpty && inbox.draft.isEmpty && inbox.dialogs.isEmpty,"closed native view clears visible content")
            inbox.reset()
            print("PASS: native team delivery in",elapsed,"ms, draft retained, clean close")
            let guide=NativeAgenda()
            @MainActor func next(_ action:String?=nil,_ extra:[String:Any]=[:])async throws->DayGuide{
                guide.issue(signed,desk:shell.desk,action,extra)
                await wait{!guide.loading}
                guard let state=guide.day,!guide.failure else {
                    print("Day guide unavailable after",action ?? "open")
                    throw LaunchFault.link
                }
                return state
            }
            let fresh=try await next()
            try check(!fresh.setup && fresh.state.stage=="welcome","first conversation")
            try check(Lexicon.shared.text("gdMeet","uk") != "gdMeet","native guide resources")
            try await StartupPreview.conversation(shell,seat:signed,phase:"setup")
            try await StartupPreview.conversation(shell,seat:signed,phase:"week")
            var prefs=fresh.preferences
            prefs.alias="Test";prefs.context="TEST only";prefs.voice="kind"
            prefs.rhythm = .init(custom:true,days:[false,true,true,true,true,true,false],start:600,end:1140,pause:840)
            let planned=prefs.rhythm.preview(fresh.official)
            let saved=try await next("profile",["preferences":prefs.fields,"officialRevision":fresh.officialRevision])
            try check(saved.setup && saved.state.stage=="updates" && planned.mine==2400 && planned.common==2400 &&
                      saved.rhythm.shared==planned.common && saved.rhythm.personal==planned.mine,"shared hours")
            let alternate=NativeAgenda()
            alternate.issue(signed,desk:shell.desk)
            await wait{!alternate.loading}
            try check(alternate.day?.preferences.alias=="Test","resumed day")
            let changes=try await next("seen",["through":saved.summary.through])
            try check(changes.state.stage=="impact","updates viewed")
            alternate.issue(signed,desk:shell.desk,"seen",["through":saved.summary.through])
            await wait{!alternate.loading}
            try check(alternate.failure && alternate.day==nil,"refuse stale response")
            alternate.stop()
            let impact=try await next("continue")
            try check(impact.state.stage=="plan","open day choices")
            try await StartupPreview.conversation(shell,seat:signed,phase:"plan")
            let rest=try await next("draft",["mood":"skipMood","approach":"nothing","wish":"","first":NSNull()])
            try check(rest.state.stage=="preview" && rest.gentle && rest.route.isEmpty,"private break")
            let result=try await next("accept",["auto":false])
            try check(result.state.stage=="live" && result.signal=="rest" && !result.auto,"accepted rest")
            let readBack:NativeReturn=try await signed.native(.arrival,["action":"arrive"])
            try check(readBack.alias=="Test" && !readBack.firstSetup && readBack.gentle && readBack.direct==0,"cross-device catch up")
            guide.stop()
            try check(guide.prefs.context.isEmpty && guide.day==nil,"close private session")
            print("PASS: native onboarding, 40h overlap, stale second device, private rest and arrival")
            func inPanel(_ selector:String) async -> Bool {
                for _ in 0..<100 {
                    if let ok=try? await shell.web.callAsyncJavaScript("""
                        return !!document.querySelector('dialog.ym-messenger-window[open]')?.querySelector(selector)
                        """,arguments:["selector":selector],in:nil,contentWorld:.page) as? Bool,ok{return true}
                    try? await Task.sleep(for:.milliseconds(120))
                }
                return false
            }
            @MainActor func checkDesk() async throws {
                let crm=OutsideDesk.aio,ads=OutsideDesk.adspower
                for link in ["https://app.aio.tech.evil.example/app","https://app.aio.tech:3443",
                            "https://user@app.aio.tech/app","http://app.aio.tech","file:///tmp/demo",shell.origin.absoluteString] {
                    try check(!crm.accepts(URL(string:link)!),"outside origin boundary")
                }
                try check(!ads.accepts(OutsideRoute.campaigns.url) && !crm.accepts(OutsideRoute.website.url),"separate service origins")
                try check(OutsideRoute.aio.url.absoluteString=="https://app.aio.tech/app/" && OutsideRoute.website.url.absoluteString=="https://www.adspower.com/" && ads.accepts(OutsideRoute.ads.url),"public app addresses")
                try check(crm.activity(URL(string:"https://app.aio.tech/app/mtk/tracker/sources?example=mock#none")!)=="aio.sources",
                    "no provider URL in logs")
                try check(ads.activity(URL(string:"https://app.adspower.com/login?a=TEST")!)=="adspower.open","no page state in logs")
                try check(OutsideRoute(rawValue:"open:https://test.example")==nil,"no dynamic application targets")
                let token=UUID().uuidString
                try check(AdsService.request(.status,"demo1",token) != nil &&
                          AdsService.request(.start,"demo/2",token)==nil &&
                          AdsService.request(.start,"demo1",token+"\r\n")==nil,"native profile input")
                try check(AdsService.ownedSocket("p512\nn127.0.0.1:50325->127.0.0.1:62143\n",62143)==512 &&
                    AdsService.ownedSocket("p512\nn127.0.0.1:50325->127.0.0.1:62142\n",62143)==nil,
                    "exact peer proof")
                let reply="{\"code\":0,\"data\":{\"status\":\"Active\",\"ws\":{\"ignored\":\"TEST\"}}}"
                let head="HTTP/1.1 200 OK\r\nContent-Type: application/json; charset=utf-8\r\nContent-Length: "+String(reply.utf8.count)+"\r\n\r\n"
                try check(AdsService.read(Data((head+reply).utf8),.status) == .active &&
                          AdsService.read(Data((head+reply).utf8),.start) == .accepted &&
                          AdsService.read(Data((head+reply+"abc").utf8),.status) == .denied,"only bounded provider status")
                await wait{shell.active=="space"}
                let capability=try await shell.web.evaluateJavaScript("!window.dispatchEvent(new Event('bos:outside-capable',{cancelable:true}))")
                try check((capability as? Bool)==true,"mac panel capability")
                _=try await shell.web.evaluateJavaScript("document.querySelector('[data-app=aio]').dispatchEvent(new MouseEvent('click',{bubbles:false}))")
                try check(shell.outside==nil,"synthetic clicks cannot open a provider")
                shell.openOutside(.campaigns)
                await wait{shell.outside?.desk == .aio}
                guard let first=shell.outside else {throw LaunchFault.link}
                let store=first.web.configuration.websiteDataStore
                let profile=try await OutsideAccount.allow(signed,.aio)
                try check(first.web !== shell.web && store.isPersistent && profile != nil && store.identifier == profile && store !== shell.web.configuration.websiteDataStore,
                          "separate named AIO data store")
                try check(OutsideAccount.partition("A",nil)==nil && OutsideAccount.partition("A","untrusted")==nil &&
                          OutsideAccount.partition("A",String(repeating:"a",count:64)) != OutsideAccount.partition("B",String(repeating:"a",count:64)), "source separation")
                let fixture=HTTPCookie(properties:[.domain:"qa.invalid",.path:"/",.name:"bOS-fixture",.value:"test",.expires:Date(timeIntervalSinceNow:3600),.secure:"TRUE"])!
                await store.httpCookieStore.setCookie(fixture)
                try check(first.web.configuration.userContentController.userScripts.isEmpty,"no provider scripts")
                first.mark(.meta)
                try check(first.marker==nil,"a platform is not an AIO event")
                first.mark(.link)
                shell.openOutside(.ads)
                await wait{shell.outside?.desk == .adspower}
                guard let second=shell.outside else{throw LaunchFault.link}
                try check(second.desk == .adspower && second.web.configuration.websiteDataStore !== store &&
                          first.parked && !second.parked && shell.otherDesk == .aio,"switch providers")
                try check(second.browserLogin && !second.web.configuration.websiteDataStore.isPersistent,"OAuth leaves embedded WebKit")
                await second.signInInBrowser()
                try check(second.launched==OutsideRoute.ads.url,"fixed AdsPower login URL")
                await first.signInInBrowser()
                try check(first.launched==nil,"parked provider cannot launch a browser")
                second.mark(.meta)
                first.mark(.reddit)
                try check(second.marker == .meta && first.marker != .reddit,"only foreground, desk-specific markers")
                shell.openOutside(.aio)
                await wait{shell.outside===first}
                try check(shell.outside===first && second.parked && !first.parked && shell.otherDesk == .adspower,"resume the same AIO window")
                shell.closeCurrentOutside()
                await wait{shell.outside===second}
                try check(first.web.navigationDelegate==nil && !second.parked && shell.otherDesk==nil,"close one app and keep the other one")
                shell.openOutside(.overview)
                await wait{shell.outside?.desk == .aio}
                let third=shell.outside
                let cookies=await store.httpCookieStore.allCookies()
                try check(third?.web.configuration.websiteDataStore.identifier==profile && cookies.contains{$0.domain=="qa.invalid" && $0.name=="bOS-fixture"},"reopen named profile after panel closed")
                shell.forgetOutside()
                await wait{!shell.forgettingOutside}
                let remaining=await store.httpCookieStore.allCookies()
                try check(!remaining.contains{$0.name=="bOS-fixture"},"manual clear destroys the synthetic session")
                try check(shell.outside==nil && second.web.navigationDelegate==nil && third?.web.navigationDelegate==nil && shell.otherDesk==nil,"release foreground and parked app")
                struct Log:Decodable {struct Row:Decodable{let event:String};let events:[Row]}
                var saved=Set<String>()
                for _ in 0..<30 {
                    let log:Log=try await signed.native(.workActivity,["action":"replay","requestId":UUID().uuidString.lowercased()])
                    saved=Set(log.events.map(\.event))
                    if saved.contains("adspower.return") && saved.contains("aio.return"){break}
                    try await Task.sleep(for:.milliseconds(60))
                }
                try check(Set(["aio.campaigns","aio.return","aio.link","adspower.open","adspower.return","ads.meta"]).isSubset(of:saved),
                    "exact outside events")
                print("PASS: two offline provider panels, isolated browser stores, role gate, local profile contract, event playback and close")
            }
            for (intent,mode) in [(WindowBridge.Intent.space,"workspace"),(.core3d,"core")] {
                shell.open(intent)
                let scene=".b3[data-scene="+mode+"]"
                try check(await present(shell.web,scene),"native shortcut to "+mode)
                try check(await present(shell.web,scene+" canvas[data-calls]"),"native spatial view "+mode)
                try check(await present(shell.web,scene+" [data-seat]"),"spatial controls "+mode)
                if mode=="workspace"{try await checkDesk()}
            }
            _=try await shell.web.evaluateJavaScript("document.querySelector('[data-cam=close]').click()")
            try check(await present(shell.web,"[data-bos=core-3d]"),"return to Core")
            try check(!((try await shell.web.evaluateJavaScript("!!document.querySelector('.b3 canvas')")) as? Bool ?? true),"release 3D scene")
            print("PASS: native keyboard shortcuts, both WebGL views and return to Core")
            shell.open(.waiting)
            try check(await present(shell.web,"[data-bs=waiting]"),"open local waiting queue")
            shell.open(.studio)
            try check(await present(shell.web,"[data-bf=studio]"),"open local funnel studio")
            shell.open(.suite)
            try check(await present(shell.web,"[data-bos=core-3d]"),"back from service tools")
            print("PASS: native Studio and unanswered queue shortcuts")
            let before=shell.active
            shell.open(.team)
            try check(await inPanel(".ym-conversations") && shell.active==before,"team over current work")
            print("Team OK")
            shell.wallet=true
            guard let seat=shell.vaultSession else {throw LaunchFault.denied}
            let book=try await seat.accounts()
            try check(book.wallets.isEmpty && book.transfersEnabled && book.seat.count==40 && book.workspace.count==40,"initially empty wallet")
            shell.wallet=false
            shell.open(.pilot)
            try check(await inPanel(".aj-compose,.aj-thread,.or-first") && shell.active==before,"private assistant")
            desk.floating?.alphaValue=0.01
            desk.floating?.ignoresMouseEvents=true
            try check(desk.windowShouldClose(window)==false,"close activates companion")
            try check(!shell.desk.activity.visible,"closing the workspace must pause its readers")
            desk.floating?.orderOut(nil)
            print("PASS: isolated TLS, first login, active owner, same window team, wallet and companion")
            local.stop()
        }
    }
}
