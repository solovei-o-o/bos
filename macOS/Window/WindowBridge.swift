import AppKit
import AuthenticationServices
import Combine
import Security
import SwiftUI
import WebKit

@MainActor
final class WindowBridge: NSObject, ObservableObject, WKScriptMessageHandler, WKHTTPCookieStoreObserver, ASWebAuthenticationPresentationContextProviding {
    enum Intent: String, CaseIterable {
        case apps, agents, activity, report, handoff, salesReport, trafficReport, service, trading, suite, space, core3d, playback, aio, adspower, locker, aioKey, adsKey, waiting
        static func shortcut(_ text:String) -> Intent? {
            let key=text.trimmingCharacters(in:.whitespacesAndNewlines).lowercased()
            switch key {
            case "/sales","/crm","/leads": return .salesReport
            case "/traffic","/tracker","/ads": return .trafficReport
            case "/report","/pulse": return .report
            case "/mcp","/agents": return .agents
            case "/bos","/apps": return .apps
            case "/inbox","/updates": return .activity
            case "/client","/clients","/service": return .service
            case "/trading": return .trading
            case "/suite": return .suite
            case "/3d","/space": return .space
            case "/core3d": return .core3d
            case "/playback","/replay": return .playback
            case "/aio": return .aio
            case "/adspower": return .adspower
            case "/locker": return .locker
            case "/studio": return .studio
            case "/waiting": return .waiting
            case "/team": return .team
            case "/calendar": return .calendar
            case "/plan": return .plan
            case "/mail": return .mail
            default: return nil
            }
        }
        case dashboard, team, pilot, plan, calendar, owner, autopilot, leads, studio, calls, visits, mail, services, traffic
    }
    enum Problem { case offline, permission, signIn, failed, download }
    let web: WKWebView
    let station = Station()
    let desk = NativeDesk()
    @Published private(set) var draftKinds:[WorkDestination]=[]
    private(set) var draftSlot=""
    @Published var loading = true
    @Published var authenticated = false
    @Published var problem: Problem?
    @Published var offline = false
    @Published var locale = "uk"
    @Published var pilot = UserPilot()
    @Published var compact = false
    @Published var models = false
    @Published var frontierSetup = false
    @Published var guide:GuideStart?
    var autoGuide:GuideStart?
    var chatProfile:String?
    var nextGuide:GuideStart?
    var guideRun:Task<WorkIdentity,Never>?
    var guideRunID:UUID?
    @Published var googleDisplay = false
    @Published var reviews = 0
    @Published var wallet = false
    var vaultSession:Seat? {authenticated && !offline && wallet ? credentials:nil}
    @Published var active = ""
    @Published var reading: URL?
    @Published var outside: OutsideAccount?
    private var pendingOutside: Task<Void,Never>?
    private var parkedPanel:OutsideAccount?
    var otherDesk:OutsideDesk?{parkedPanel?.desk}
    private var outsideStores: [OutsideDesk:WKWebsiteDataStore] = [:]
    private(set) var forgettingOutside=false
    func openOutside(_ route: OutsideRoute) {
        guard !forgettingOutside, authenticated, !offline, let seat=credentials, !models, !wallet,
              ["space","aio","adspower","insights","traffic","campaigns"].contains(active) || route.desk == otherDesk,
              AstraAddress.inside(web.url) else {toast(.permission);return}
        pendingOutside?.cancel()
        let id=requestID
        pendingOutside=Task { [weak self] in
            guard let self else {return}
            do {
                let profile=try await OutsideAccount.allow(seat,route.desk)
                guard !Task.isCancelled,id==requestID,seat===credentials,authenticated,!offline else{return}
                if let current=outsideStores[route.desk],current.identifier != profile {
                    endOutside(clear:true,report:false)
                    toast(.permission);return
                }
                if let active=outside,active.desk==route.desk {
                    if route != active.desk.home || route == .ads {active.visit(route)}
                    return
                }
                // Retain one isolated, suspended panel for the other app.
                // Resuming a panel requires a fresh permission check above.
                let previous=parkedPanel
                parkedPanel=outside
                parkedPanel?.park()
                if let previous,previous.desk==route.desk {
                    previous.resume(route)
                    outside=previous
                    return
                }
                previous?.stop(report:false)
                desk.hide()
                reading=nil
                let store=outsideStores[route.desk] ?? profile.map { WKWebsiteDataStore(forIdentifier:$0) } ?? .nonPersistent()
                outsideStores[route.desk]=store
                let pane=OutsideAccount(route,seat,store) { [weak self] in
                    self?.endOutside(clear:true);self?.toast(.permission)
                }
                outside=pane
                pane.start(route)
            } catch {if !Task.isCancelled {toast(.permission)}}
        }
    }
    func closeCurrentOutside(){
        guard let prior=parkedPanel else{endOutside();return}
        pendingOutside?.cancel()
        endPanel()
        openOutside(prior.desk.home)
    }
    private func endPanel(report:Bool=true) {
        let current=outside
        outside=nil
        current?.stop(report:report)
    }
    func forgetOutside(){
        guard !forgettingOutside else{return}
        forgettingOutside=true
        let stores=Array(outsideStores.values)
        endOutside(clear:true)
        Task { [weak self] in
            defer {self?.forgettingOutside=false}
            for store in stores {
                await store.removeData(ofTypes:WKWebsiteDataStore.allWebsiteDataTypes(),modifiedSince:.distantPast)
            }
        }
    }
    func endOutside(clear:Bool=false,report:Bool=true) {
        pendingOutside?.cancel()
        pendingOutside=nil
        endPanel(report:report)
        parkedPanel?.stop(report:false);parkedPanel=nil
        if clear {outsideStores.removeAll()}
    }
    @Published var messages = 0
    var onResize: (Bool) -> Void = { _ in }
    var toFront: () -> Void = {}
    var restore: () -> Void = {}
    var preview: () -> Void = {}
    var pin: () -> Void = {}
    var drag: (CGSize?) -> Void = { _ in }
    private(set) var origin = AstraAddress.host
    var downloads: [ObjectIdentifier: URL] = [:]
    @Published private(set) var systemPrompt: LoginAttempt?
    @Published var chromeLogin=false
    let chromeURL=NSWorkspace.shared.urlForApplication(withBundleIdentifier:"com.google.Chrome")

    struct LoginAttempt {
        let id: UUID
        let session: ASWebAuthenticationSession?
        var external:Bool {session == nil}
        let finish: (URL?) -> Void
    }
    private var promptDeadline: Task<Void, Never>?

    // Clear the handle before cancelling the OS sheet. Its completion can
    // race with a retry, a document replacement or a new workspace login.
    func endPrompt(_ id: UUID, result: URL? = nil, notify: Bool = true) {
        guard let active = systemPrompt, id == active.id else {return}
        systemPrompt = nil
        promptDeadline?.cancel()
        promptDeadline = nil
        if result == nil {active.session?.cancel()}
        if notify {active.finish(result)}
    }
    private nonisolated static func signedChrome(_ path:URL)->Bool {
        let required="anchor apple generic and certificate leaf[subject.OU] = \"EQHXZ8M8AV\" and identifier \"com.google.Chrome\""
        var app:SecStaticCode?,rule:SecRequirement?
        guard SecStaticCodeCreateWithPath(path as CFURL,[],&app)==errSecSuccess,
              SecRequirementCreateWithString(required as CFString,[],&rule)==errSecSuccess,
              let app,let rule else{return false}
        return SecStaticCodeCheckValidity(app,[],rule)==errSecSuccess
    }

    // A browser round trip still ends at the existing in-app challenge.
    // The custom URL alone is never an authenticated session. It is ignored
    // unless this exact window is waiting for a browser callback.
    func returnFromChrome(_ urls:[URL])->Bool {
        guard let pending=systemPrompt,pending.external,urls.count==1,
              !authenticated, !offline, web.url?.host==origin.host, AstraAddress.inside(web.url),
              let url=urls.first,AstraAddress.bridge(url,origin:origin) != nil else{return false}
        endPrompt(pending.id,result:url)
        return true
    }

    func present(_ target: URL, key: Bool, done: @escaping (URL?) -> Void) {
        guard systemPrompt == nil else {return}
        let token = UUID()
        if chromeLogin,!key,!authenticated,!offline,target.path=="/app-login",
           target.host==origin.host,AstraAddress.inside(target),let chrome=chromeURL {
            systemPrompt=LoginAttempt(id:token,session:nil,finish:done)
            promptDeadline=Task { [weak self] in
                let verified=await Task.detached(priority:.userInitiated){WindowBridge.signedChrome(chrome)}.value
                guard let self,systemPrompt?.id==token,!Task.isCancelled else{return}
                guard verified else{chromeLogin=false;endPrompt(token);return}
                do {
                    _ = try await NSWorkspace.shared.open([target],withApplicationAt:chrome,configuration:.init())
                    try await Task.sleep(for:.seconds(580))
                }catch{if Task.isCancelled{return}}
                endPrompt(token)
            }
            return
        }
        let session = ASWebAuthenticationSession(url:target,callbackURLScheme:AstraAddress.callback) { [weak self] result,error in
            Task { @MainActor in self?.endPrompt(token,result:error == nil ? result : nil) }
        }
        session.presentationContextProvider = self
        session.prefersEphemeralWebBrowserSession = key
        systemPrompt = LoginAttempt(id:token,session:session,finish:done)
        promptDeadline = Task { [weak self] in
            do {try await Task.sleep(for: .seconds(key ? 115 : 590))} catch {return}
            self?.endPrompt(token)
        }
        if !session.start() {endPrompt(token)}
    }
    var requestID = UUID()
    private var credentials: Seat?
    private var currentTab: String?
    private var blank = false
    private var connection: Task<Void, Never>?
    private var recover: Task<Void, Never>?
    private var lastNudge = Date.distantPast
    private var lastNotice: Task<Void,Never>?
    private var firstLoad = false
    private var store: WKHTTPCookieStore { web.configuration.websiteDataStore.httpCookieStore }
    private var defaults: UserDefaults { .standard }
    static let listener = "yudState"

    override convenience init() { self.init(dataStore: .nonPersistent()) }
    init(dataStore: WKWebsiteDataStore) {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = dataStore
        config.applicationNameForUserAgent = AstraAddress.marker
        config.preferences.javaScriptCanOpenWindowsAutomatically = false
        web = WKWebView(frame: .zero, configuration: config)
        super.init()
        web.navigationDelegate = self
        web.uiDelegate = self
        web.underPageBackgroundColor = NSColor(Color.canvas)
        web.allowsBackForwardNavigationGestures = true
        web.allowsMagnification = true
        web.configuration.userContentController.add(self, contentWorld: .defaultClient, name: Self.listener)
        store.add(self)
        station.changed = { [weak self] in self?.notifyPage() }
        station.expired = { [weak self] in self?.lostSeat() }
        station.verified = { [weak self] source in
            guard let self,let account=self.credentials,account === source,self.authenticated,
                  !Task.isCancelled,self.desk.account !== account || self.desk.restricted != self.station.restricted else{return}
            self.desk.start(account,self.station,show:self.active=="overview" && !self.compact && Self.dailyRoute(self.web.url))
            self.desk.work.sessionProfile=self.chatProfile
            self.presentWelcomeIfNeeded()
        }
        install()
    }

    // Native code only accepts a tiny UI state notification in a private
    // JavaScript world. No custom website message can issue agent commands,
    // read the session, or ask to open an arbitrary URL or local file.
    private func install() {
        let c = web.configuration.userContentController
        c.removeAllUserScripts()
        let tabs = "{}"
        let script = """
        (function(){
          if(location.origin!=="https://\(BOSSite.shared.authority)")return
          const store="crm.password.tab", tabs=\(tabs)
          try { if(!sessionStorage.getItem(store)&&tabs[location.hostname])sessionStorage.setItem(store,tabs[location.hostname]) }catch{}
          let before="", timer, nudge=0
          const emit=(force=false)=>{
            const root=document.querySelector(".ym.ya[data-page]")
            let tab="default"
            try{tab=sessionStorage.getItem(store)||tab}catch{}
            const view=root?.getAttribute("data-page")||""
            const state={tab,view,reviews:root?.getAttribute("data-agent-reviews")||"0",language:root?.lang||document.documentElement?.lang||"uk",count:root?.getAttribute("data-unread")||"0",
              slot:root?.dataset.draftSlot||"",drafts:root?.dataset.draftKinds||"",
              tint:root?.getAttribute("data-pilot-color")||"",skin:root?.getAttribute("data-pilot-skin")||""}
            const key=JSON.stringify(state)
            if(before!==key||force) {before=key;window.webkit.messageHandlers.yudState.postMessage(state)}
          }
          const schedule=()=>{if(!timer)timer=setTimeout(()=>{timer=0;emit()},120)}
          new MutationObserver(schedule).observe(document,{subtree:true,childList:true,attributes:true,
            attributeFilter:["data-page","lang","data-unread","data-agent-reviews","data-draft-slot","data-draft-kinds","data-pilot-color","data-pilot-skin"]})
          window.addEventListener("ym:key-capable",e=>e.preventDefault())
          window.addEventListener("ym:display-capable",e=>e.preventDefault())
          window.addEventListener("pageshow",()=>emit(true))
          window.addEventListener("ym:agent-change",()=>{if(Date.now()-nudge>500){nudge=Date.now();window.webkit.messageHandlers.yudState.postMessage("sync")}})
          window.addEventListener("ym:models",()=>window.webkit.messageHandlers.yudState.postMessage("models"))
          window.addEventListener("bos:outside-capable",e=>e.preventDefault())
          document.addEventListener("click",event=>{
            const tool=event.target?.closest?.("button[data-bos-outside]")
            if(event.isTrusted&&tool&&!tool.disabled&&tool.getClientRects().length&&
               tool.closest('.ym.ya:is([data-page="space"],[data-page="aio"],[data-page="adspower"],[data-page="insights"],[data-page="traffic"],[data-page="campaigns"])')&&
               !document.querySelector('dialog[open]')){
              emit(true)
              window.webkit.messageHandlers.yudState.postMessage("outside/"+tool.getAttribute("data-bos-outside"))
              return
            }
            if(event.isTrusted&&event.target?.closest?.("[data-bos-wallet-native]")&&
               document.querySelector('.ym.ya:is([data-page="wallets"],[data-page="finance"])'))
              window.webkit.messageHandlers.yudState.postMessage("wallet")
          },true)
          window.addEventListener("popstate",schedule)
          setInterval(schedule,5000)
        })()
        """
        c.addUserScript(WKUserScript(source: script, injectionTime: .atDocumentStart, forMainFrameOnly: true, in: .defaultClient))
    }
    func trusted(_ info: WKFrameInfo) -> Bool {
        info.isMainFrame && info.securityOrigin.protocol == "https" &&
        info.securityOrigin.host == origin.host && BOSSite.accepts(port:info.securityOrigin.port) &&
        web.url?.host == origin.host && AstraAddress.inside(web.url)
    }
    func userContentController(_ controller: WKUserContentController, didReceive msg: WKScriptMessage) {
        guard msg.webView === web, msg.name == Self.listener, trusted(msg.frameInfo), !offline else {return}
        if let command = msg.body as? String, authenticated {
            if command == "sync" && Date().timeIntervalSince(lastNudge) > 1 {
                lastNudge = Date()
                Task {await station.pulse()}
            }
            if command == "models", !wallet, web.window?.isKeyWindow == true {models = true}
            if command.hasPrefix("outside/"),web.window?.isKeyWindow==true,
               let route=OutsideRoute(rawValue:String(command.dropFirst(8))) {openOutside(route)}
            if command == "wallet", !models, credentials != nil, web.window?.isKeyWindow == true {wallet = true}
            return
        }
        guard let data = msg.body as? [String:String], let tab = data["tab"], Seat.selector(tab),
              let view = data["view"], view.count < 55 else {return}
        let lang = (data["language"] ?? "uk").prefix(2).lowercased()
        if ["uk","en","ru","he"].contains(lang) {locale = lang}
        blank = view.isEmpty
        if blank {
            if authenticated || currentTab != nil {reset()}
            return
        }
        if currentTab != tab {reset()}
        chromeLogin=false
        authenticated = true
        active = view
        let slot=data["slot"] ?? ""
        draftSlot=UUID(uuidString:slot) == nil ? "":slot
        let offers=String((data["drafts"] ?? "").prefix(60)).split(separator:" ")
        draftKinds=draftSlot.isEmpty ? []:WorkDestination.allCases.filter{offers.contains(Substring($0.rawValue))}
        let count = Int(data["count"] ?? "0") ?? 0
        messages = min(999, max(0, count))
        reviews = min(999, max(0, Int(data["reviews"] ?? "0") ?? 0))
        let pending = min(999, reviews + messages)
        NSApp?.dockTile.badgeLabel = pending > 0 ? String(pending) : nil
        if let tint = data["tint"], !tint.isEmpty, tint.count < 22 {pilot.color = tint}
        if let skin = data["skin"], !skin.isEmpty, skin.count < 22 {pilot.skin = skin}
        if currentTab != tab {identify(tab)}
    }

    private func identify(_ tab: String) {
        currentTab = tab
        let token = requestID
        connection?.cancel()
        connection = Task { [weak self] in
            guard let self else {return}
            for delay in [0,1,3] {
                if delay > 0 {try? await Task.sleep(for:.seconds(delay))}
                guard !Task.isCancelled, requestID == token, authenticated else {return}
                guard let account = try? await Seat(store, origin: origin, tab: tab) else {continue}
                guard !Task.isCancelled, requestID == token, authenticated else {account.stop();return}
                credentials = account
                await station.open(account)
                return
            }
            if requestID == token && !Task.isCancelled {lostSeat()}
        }
    }
    func cookiesDidChange(in cookieStore: WKHTTPCookieStore) {
        guard let credentials else {return}
        Task {
            let still = await credentials.current()
            guard !still, self.credentials === credentials else {return}
            lostSeat()
            notifyPage()
        }
    }
    private func lostSeat() {
        reset()
        toast(.signIn)
    }
    func reset() {
        requestID = UUID()
        if authenticated {autoGuide=nil}
        guide=nil;nextGuide=nil;guideRun?.cancel();guideRun=nil;guideRunID=nil
        if let active = systemPrompt {endPrompt(active.id,notify:false)}
        connection?.cancel()
        desk.stop()
        station.end()
        endOutside(clear:true,report:false)
        credentials?.stop()
        credentials = nil
        currentTab = nil
        authenticated = false
        active = ""
        draftSlot="";draftKinds=[]
        messages = 0
        reviews = 0
        frontierSetup = false
        googleDisplay = false
        NSApp?.dockTile.badgeLabel = nil
        models = false
        wallet = false
        reading = nil
        pilot = UserPilot()
    }
    func shutdown() {
        reset()
        recover?.cancel()
        lastNotice?.cancel()
        web.stopLoading()
        store.remove(self)
        web.configuration.userContentController.removeScriptMessageHandler(forName:Self.listener,contentWorld:.defaultClient)
    }
    func toast(_ mode: Problem) {
        problem = mode
        lastNotice?.cancel()
        lastNotice = Task { [weak self] in
            try? await Task.sleep(for:.seconds(5))
            if !Task.isCancelled {self?.problem = nil}
        }
    }
    func refreshWallet() {
        guard authenticated,AstraAddress.inside(web.url),web.url?.host==origin.host else {return}
        Task { _ = try? await web.callAsyncJavaScript(
            "window.dispatchEvent(new Event('bos-refresh'));", arguments:[:], in:nil, contentWorld:.defaultClient) }
    }
    private func notifyPage() {
        guard authenticated, AstraAddress.inside(web.url), web.url?.host == origin.host else {return}
        lastNudge = Date()
        Task { _ = try? await web.callAsyncJavaScript(
            "window.dispatchEvent(new Event('ym:agent-change'));", arguments:[:], in:nil, contentWorld:.defaultClient) }
    }

    static func dailyRoute(_ url:URL?) -> Bool {
        guard let url,let parts=URLComponents(url:url,resolvingAgainstBaseURL:false),
              ["/crm","/crm/","/"].contains(parts.path),parts.fragment==nil else{return false}
        return (parts.queryItems ?? []).allSatisfy{$0.name=="view" && $0.value=="overview"}
    }
    static let draftScript="""
        if(location.origin!==site||document.querySelector(".ym.ya[data-page]")?.dataset.draftSlot!==draft.slot)return false
        return !window.dispatchEvent(new CustomEvent("ym:native-draft",{detail:draft,cancelable:true}))
        """
    func focus(_ item:NativeReturn.Item) {
        guard let credentials,authenticated,!offline,!draftSlot.isEmpty,
              AstraAddress.inside(web.url),web.url?.host==origin.host else {toast(.permission);return}
        let details=["slot":draftSlot,"kind":item.kind,"id":item.id ?? "","day":item.day ?? "","room":item.room ?? ""]
        let id=requestID
        Task {
            guard await credentials.current(),id==requestID else{return}
            let ok=try? await web.callAsyncJavaScript("""
                if(location.origin!==site||document.querySelector(".ym.ya[data-page]")?.dataset.draftSlot!==target.slot)return false
                return !window.dispatchEvent(new CustomEvent("ym:native-focus",{detail:target,cancelable:true}))
                """,arguments:["site":origin.absoluteString,"target":details],in:nil,contentWorld:.defaultClient)
            guard id==requestID else{return}
            if ok as? Bool==true {desk.hide();desk.cheer()} else {toast(.permission)}
        }
    }
    func prepare(_ draft:WorkTransfer) async -> Bool {
        let id=requestID
        guard let credentials,authenticated,!offline,!desk.restricted,desk.work.linked==true,
              draft.valid,draftSlot==draft.slot,draftKinds.contains(draft.kind),
              AstraAddress.inside(web.url),web.url?.host==origin.host,
              await credentials.current(),id==requestID else{return false}
        let value=try? await web.callAsyncJavaScript(Self.draftScript,arguments:["site":origin.absoluteString,"draft":draft.fields],in:nil,contentWorld:.defaultClient)
        guard requestID==id,value as? Bool==true else{return false}
        if (web.window?.contentLayoutRect.width ?? 0)>=990 {desk.docked=true}
        else {desk.hide()}
        desk.cheer()
        return true
    }
    func open(_ intent: Intent) {
        if !desk.docked || desk.page != .work { desk.hide() }
        reading = nil
        if !authenticated { if offline {retry()}; return }
        guard AstraAddress.inside(web.url), web.url?.host == origin.host else {return}
        let id = requestID
        Task {
            let result = try? await web.callAsyncJavaScript("""
              if (location.origin!==site || !document.querySelector(".ym.ya[data-page]"))return false
              return !window.dispatchEvent(new CustomEvent("ym:native-intent",{detail:key,cancelable:true}))
              """, arguments:["key":intent.rawValue,"site":origin.absoluteString], in:nil, contentWorld:.defaultClient)
            if requestID == id && result as? Bool != true {toast(.permission)}
        }
    }
    func setSmall(_ flag: Bool) {
        if flag == compact {return}
        compact = flag
        onResize(flag)
    }
    func launch() {
        guard !firstLoad else {return}
        firstLoad = true
        showHome()
    }
    static func ready(_ address:URL) async -> Bool {
        guard AstraAddress.inside(address) else {return false}
        let client = NoRedirect.ephemeral()
        defer {client.invalidateAndCancel()}
        var r = URLRequest(url: address.appending(path:"api/team/auth/options"), timeoutInterval: 3.5)
        r.setValue(AstraAddress.marker, forHTTPHeaderField:"User-Agent")
        guard let (bytes, result) = try? await client.data(for:r), (result as? HTTPURLResponse)?.statusCode==200,
              result.url == r.url, bytes.count <= 12000,
              let options = try? JSONSerialization.jsonObject(with:bytes) as? [String:Any] else {return false}
        return options["chatgpt"] is Bool
    }
    func showHome() {
        offline = false
        loading = true
        problem = nil
        web.load(URLRequest(url:origin.appending(path:"crm"),cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:40))
    }
    func retry() {
        recover?.cancel()
        recover = Task {
            if !Task.isCancelled {showHome()}
        }
    }
    func markGood() {}
    func presentationAnchor(for session: ASWebAuthenticationSession) -> ASPresentationAnchor {
        web.window ?? NSApp.mainWindow ?? ASPresentationAnchor()
    }
}
