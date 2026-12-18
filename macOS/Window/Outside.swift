import AppKit
import WebKit
import SwiftUI
import CryptoKit

enum OutsideDesk:String,Hashable {
    case aio,adspower
    var name:String {self == .aio ? "AIO":"AdsPower"}
    var home:OutsideRoute {self == .aio ? .aio:.ads}
    func accepts(_ u:URL) -> Bool {
        guard u.scheme=="https",u.user==nil,u.password==nil,u.port==nil || u.port==443,
              let host=u.host?.lowercased(),!AstraAddress.inside(u) else {return false}
        return self == .aio ? host=="app.aio.tech":host=="app.adspower.com" || host=="app.adspower.net" || host=="www.adspower.com"
    }
    func activity(_ u:URL) -> String? {
        guard accepts(u) else{return nil}
        if self == .aio, let section=OutsideRoute.allCases.first(where:{$0.desk == .aio && $0.url.path==u.path}){
            return section == .aio ? "aio.open":section.rawValue
        }
        return rawValue+".open"
    }
}

enum OutsideRoute:String,CaseIterable {
    case aio,overview="aio.dashboard",campaigns="aio.campaigns",sources="aio.sources",destinations="aio.destinations",ads="adspower",website="adspower.site"
    var desk:OutsideDesk {self == .ads || self == .website ? .adspower:.aio}
    var url:URL {
        switch self{
        case .ads:return URL(string:"https://app.adspower.com/login")!
        case .website:return URL(string:"https://www.adspower.com/")!
        case .aio:return URL(string:"https://app.aio.tech/app/")!
        case .overview:return URL(string:"https://app.aio.tech/app/dashboard")!
        case .campaigns:return URL(string:"https://app.aio.tech/app/mtk/tracker/campaigns")!
        case .sources:return URL(string:"https://app.aio.tech/app/mtk/tracker/sources")!
        case .destinations:return URL(string:"https://app.aio.tech/app/mtk/tracker/destinations")!
        }
    }
    func title(_ w:ShellLanguage) -> String {
        switch self {
        case .website:return "www.adspower.com"
        case .aio:return "AIO"
        case .overview:return w("Огляд","Обзор","Overview","סקירה")
        case .campaigns:return w("Кампанії","Кампании","Campaigns","קמפיינים")
        case .destinations:return w("Напрямки","Направления","Destinations","יעדים")
        case .sources:return w("Джерела","Источники","Sources","מקורות")
        case .ads:return "AdsPower"
        }
    }
}

// A provider never shares a data store, message handler, authentication
// delegate, keychain access, or JS bridge with the office or another provider.
// The only reportable navigation is an exact, fixed mapping to a work event.
@MainActor
final class OutsideAccount:NSObject,ObservableObject,Identifiable,WKNavigationDelegate,WKUIDelegate {
    let id=UUID()
    let desk:OutsideDesk
    let web:WKWebView
    private let seat:Seat
    private let revoke:()->Void
    private var checkpoint:Task<Void,Never>?
    private var reporter:Task<Void,Never>?
    private var navigation:NSKeyValueObservation?
    private var running=false
    private(set) var parked=false
    private var last=""
    @Published var unavailable=false
    @Published var delayed=false
    @Published var origin:String
    @Published var changing=false
    @Published var serviceOpening=false
    @Published var state:AdsService.Result?
    @Published private(set) var browserLogin=false
    @Published private(set) var openFailed=false
    private struct Access:Decodable {let app:String;let allowed:Bool;let demo:Bool;let profile:String?}
    private struct Stored:Decodable {let ok:Bool}
    // No cookie extraction, OAuth URL forwarding or cross-service profile.
    // An older server can still open a temporary view, but cannot name a
    // persistent partition. Only an authenticated AIO seat supplies an id.
    static func partition(_ source:String,_ profile:String?) -> UUID? {
        guard let profile,AstraAddress.validSeat(profile) else{return nil}
        var bytes=Array(SHA256.hash(data:Data(("bOS/aio/1:"+source+":"+profile).utf8)).prefix(16))
        bytes[6]=(bytes[6]&0x0f)|0x80
        bytes[8]=(bytes[8]&0x3f)|0x80
        return bytes.withUnsafeBytes { UUID(uuid:$0.loadUnaligned(as:uuid_t.self)) }
    }
    @discardableResult
    static func allow(_ seat:Seat,_ desk:OutsideDesk) async throws -> UUID? {
        let access:Access=try await seat.native(.workActivity,[
            "action":"outside","app":desk.rawValue,"requestId":UUID().uuidString.lowercased()])
        guard access.app==desk.rawValue,access.allowed,!access.demo else {throw LinkError.auth}
        return desk == .aio ? partition(seat.source,access.profile):nil
    }
    init(_ target:OutsideRoute,_ account:Seat,_ store:WKWebsiteDataStore,revoke:@escaping()->Void){
        desk=target.desk
        seat=account
        self.revoke=revoke
        origin=target.url.host ?? ""
        let config=WKWebViewConfiguration()
        config.websiteDataStore=store
        config.userContentController=WKUserContentController()
        config.preferences.javaScriptCanOpenWindowsAutomatically=false
        config.preferences.isElementFullscreenEnabled=false
        config.allowsAirPlayForMediaPlayback=false
        config.mediaTypesRequiringUserActionForPlayback = .all
        web=WKWebView(frame:.zero,configuration:config)
        super.init()
        web.navigationDelegate=self
        web.uiDelegate=self
        web.allowsMagnification=true
        web.allowsBackForwardNavigationGestures=true
    }
    func start(_ route:OutsideRoute){
        guard !running else{return}
        running=true
        navigation=web.observe(\.url,options:[.new]){[weak self] _,_ in
            Task { @MainActor [weak self] in self?.track() }
        }
        visit(route)
        checkpoint=Task { [weak self,seat,desk] in
            while !Task.isCancelled {
                do {
                    try await Task.sleep(for:.seconds(12))
                    let expected=try await Self.allow(seat,desk)
                    if let self,expected != self.web.configuration.websiteDataStore.identifier {throw LinkError.changed}
                }catch{
                    if !Task.isCancelled{self?.revoke()}
                    return
                }
            }
        }
    }
    func park(){
        guard running,!parked else{return}
        parked=true
        web.pauseAllMediaPlayback(completionHandler:nil)
        write(desk.rawValue+".return")
    }
    func resume(_ route:OutsideRoute){
        guard running,route.desk==desk,parked else{return}
        parked=false
        if route != desk.home || route == .ads {visit(route);return}
        write(desk.rawValue+".open")
        if let url=web.url {changed(url)}
    }
    func visit(_ page:OutsideRoute){
        guard running,!parked,page.desk==desk,desk.accepts(page.url) else{return}
        unavailable=false
        browserLogin=page == .ads
        if browserLogin {
            // Start authentication and finish it in the same real browser.
            // Google OAuth must not run inside a WKWebView.
            web.stopLoading();changing=false;changed(page.url)
            return
        }
        #if BOS_TEST
        // Never let the test executable connect to an actual provider.
        web.loadHTMLString("<title>TEST</title><h1>TEST · "+desk.name+"</h1>",baseURL:nil)
        changed(page.url)
        #else
        web.load(URLRequest(url:page.url,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:24))
        #endif
    }
    func signInInBrowser() async {
        guard running,!parked,!serviceOpening else{return}
        serviceOpening=true;openFailed=false
        defer{serviceOpening=false}
        do {
            let expected=try await Self.allow(seat,desk)
            guard expected==web.configuration.websiteDataStore.identifier else{throw LinkError.changed}
        }catch{revoke();return}
        guard running,!parked,!Task.isCancelled else{return}
        let target=desk.home.url
        guard desk.accepts(target) else{return}
        #if BOS_TEST
        launched=target
        #else
        openFailed = !NSWorkspace.shared.open(target)
        #endif
        if !openFailed {write(desk.rawValue+".open")}
    }
    #if BOS_TEST
    private(set) var launched: URL?
    #endif
    func stop(report:Bool){
        guard running else{return}
        running=false
        checkpoint?.cancel();checkpoint=nil
        navigation?.invalidate();navigation=nil
        web.stopLoading()
        web.navigationDelegate=nil;web.uiDelegate=nil
        web.removeFromSuperview()
        if report{write(desk.rawValue+".return")}else{reporter?.cancel()}
    }
    private func write(_ event:String){
        guard last != event else{return}
        last=event
        let prior=reporter
        reporter=Task { [weak self,seat] in
            _=await prior?.value
            if Task.isCancelled {return}
            do {
                let ok:Stored=try await seat.native(.workActivity,[
                    "event":event,"action":"record","requestId":UUID().uuidString.lowercased()])
                if !ok.ok{self?.delayed=true}
            }catch {self?.delayed=true}
        }
    }
    private func changed(_ url:URL) {
        guard let event=desk.activity(url),running,!parked else{return}
        origin=url.host ?? desk.name
        if event != last {marker=nil}
        write(event)
    }
    private func track(){
        if running,!web.isLoading,let url=web.url{changed(url)}
    }
    func webView(_ webView:WKWebView,didFinish navigation:WKNavigation!){
        changing=false
        if let url=webView.url {changed(url)}
    }
    func webView(_ webView:WKWebView,didStartProvisionalNavigation navigation:WKNavigation!){changing=true}
    func webView(_ webView:WKWebView,didFailProvisionalNavigation navigation:WKNavigation!,withError error:Error){failed(error)}
    func webView(_ webView:WKWebView,didFail navigation:WKNavigation!,withError error:Error){failed(error)}
    private func failed(_ error:Error){
        changing=false
        if (error as NSError).code != NSURLErrorCancelled{unavailable=true}
    }
    func webViewWebContentProcessDidTerminate(_ webView:WKWebView){unavailable=true;changing=false}
    func webView(_ webView:WKWebView,decidePolicyFor action:WKNavigationAction,
                 decisionHandler:@escaping(WKNavigationActionPolicy)->Void){
        #if BOS_TEST
        if action.request.url?.absoluteString=="about:blank"{decisionHandler(.allow);return}
        decisionHandler(.cancel)
        #else
        guard running,let frame=action.targetFrame,!action.shouldPerformDownload,
              let url=action.request.url,let method=action.request.httpMethod,["GET","POST"].contains(method) else {
            decisionHandler(.cancel);return
        }
        if !frame.isMainFrame,url.absoluteString=="about:blank"{decisionHandler(.allow);return}
        if desk == .adspower,frame.isMainFrame,
           url.host=="app.adspower.com" || url.host=="app.adspower.net" || url.host=="accounts.google.com" {
            browserLogin=true;changing=false;decisionHandler(.cancel);return
        }
        guard desk.accepts(url) else {
            if frame.isMainFrame{unavailable=true;changing=false}
            decisionHandler(.cancel);return
        }
        decisionHandler(.allow)
        #endif
    }
    func webView(_ webView:WKWebView,decidePolicyFor response:WKNavigationResponse,
                 decisionHandler:@escaping(WKNavigationResponsePolicy)->Void){
        #if BOS_TEST
        decisionHandler(response.response.url?.absoluteString=="about:blank" ? .allow:.cancel)
        #else
        guard running,response.canShowMIMEType,let url=response.response.url,desk.accepts(url),
              let result=response.response as? HTTPURLResponse,
              !(result.value(forHTTPHeaderField:"Content-Disposition")?.lowercased().contains("attachment") ?? false) else {
            decisionHandler(.cancel);return
        }
        decisionHandler(.allow)
        #endif
    }
    func webView(_ webView:WKWebView,requestMediaCapturePermissionFor origin:WKSecurityOrigin,
                 initiatedByFrame frame:WKFrameInfo,type:WKMediaCaptureType,decisionHandler:@escaping(WKPermissionDecision)->Void){
        decisionHandler(.deny)
    }
    func webView(_ webView:WKWebView,runOpenPanelWith parameters:WKOpenPanelParameters,initiatedByFrame frame:WKFrameInfo,
                 completionHandler:@escaping([URL]?)->Void){completionHandler(nil)}
    func webView(_ webView:WKWebView,createWebViewWith configuration:WKWebViewConfiguration,
                 for navigationAction:WKNavigationAction,windowFeatures:WKWindowFeatures)->WKWebView?{nil}
    // This is an explicit user marker, never a clipboard or browsing probe.
    enum Marker: String,CaseIterable {
        case link="aio.link", meta="ads.meta", google="ads.google", snap="ads.snap", reddit="ads.reddit", tiktok="ads.tiktok", other="ads.other"
        var label:String{
            switch self{
            case .link: return "AIO"
            case .meta: return "Meta Ads"
            case .google: return "Google Ads"
            case .snap: return "Snapchat Ads"
            case .reddit: return "Reddit Ads"
            case .tiktok: return "TikTok Ads"
            case .other: return "…"
            }
        }
    }
    @Published private(set) var marker: Marker?
    func mark(_ action:Marker){
        guard running,!parked, (desk == .aio) == (action == .link) else{return}
        marker=action
        write(action.rawValue)
    }
    func ads(_ request:AdsService.Action,profile:String="",token:String="") async {
        guard desk == .adspower,running,!parked,!serviceOpening else{return}
        state=nil;serviceOpening=true
        defer{serviceOpening=false}
        do{try await Self.allow(seat,desk)}catch{revoke();return}
        guard running,!parked,!Task.isCancelled else{return}
        if request == .start {write("adspower.start")}
        let result=await AdsService.perform(request,profile:profile,token:token)
        guard running,!parked else{return}
        state=result
        if result == .active{write("adspower.active")}
        if result == .launched{write("adspower.desktop")}
    }
}

struct OutsidePane:View {
    @ObservedObject var account:OutsideAccount
    @ObservedObject var shell:WindowBridge
    @ViewState private var local=false
    @ViewState private var forgetting=false
    private var w:ShellLanguage{shell.words}
    var body:some View {
        VStack(spacing:0) {
            HStack {
                Image(systemName:"rectangle.on.rectangle").foregroundStyle(Color.plum)
                Text(account.desk.name).bold()
                Text(account.origin).font(.caption.monospaced()).foregroundStyle(Color.secondary).lineLimit(1)
                Spacer()
                if let alternate=shell.otherDesk{
                    Button{shell.openOutside(alternate.home)} label:{Label(alternate.name,systemImage:"arrow.left.arrow.right")}
                }
                Button{
                    if (account.web.window?.contentView?.frame.width ?? 0)<1000 {shell.endOutside()}
                    shell.open(account.desk == .aio ? .aioKey:.adsKey)
                }label:{Image(systemName:"key")}
                    .help(w("Робочі паролі","Рабочие пароли","Work passwords","סיסמאות עבודה"))
                Button{account.web.goBack()}label:{Image(systemName:"chevron.backward")}.disabled(account.browserLogin).help(w.back)
                Button{account.visit(account.desk.home)}label:{Image(systemName:"house")}.help(w.today)
                Button{forgetting=true}label:{Image(systemName:"lock.shield")}
                   .help(w("Забути сесії панелі","Забыть сеансы панели","Forget panel sessions","ניקוי הפעלות בחלונית"))
                   .confirmationDialog(w("Очистити дані відкритих панелей на цьому Mac?","Очистить данные открытых панелей на этом Mac?","Clear open panels on this Mac?","לנקות את נתוני החלוניות ב‑Mac זה?"),isPresented:$forgetting,titleVisibility:.visible){
                       Button(w("Очистити","Очистить","Clear","ניקוי"),role:.destructive){shell.forgetOutside()}
                   }message:{
                       Text(w("Після цього в AIO знадобиться повторний вхід. Сеанси в браузері збережуться.",
                              "После этого в AIO потребуется повторный вход. Сеансы в браузере сохранятся.",
                              "You’ll need to sign in to AIO again here. Browser sessions will remain active.",
                              "יהיה עליך להתחבר מחדש ל‑AIO כאן. ההפעלות בדפדפן יישמרו."))
                   }
                Button{shell.closeCurrentOutside()}label:{Image(systemName:"xmark")}.help(w.close)
            }.padding(12).background(Color.rail)
            if account.desk == .aio {
                ScrollView(.horizontal,showsIndicators:false) {
                    HStack {
                        ForEach([OutsideRoute.overview,.campaigns,.sources,.destinations],id:\.rawValue){p in
                            Button(p.title(w)){account.visit(p)}
                        }
                        Button{Task{await account.signInInBrowser()}}label:{
                            Label(w("У браузері","В браузере","Open in browser","פתיחה בדפדפן"),systemImage:"safari")
                        }.disabled(account.serviceOpening)
                        if account.web.configuration.websiteDataStore.isPersistent {
                            Label(w("На цьому Mac","На этом Mac","On this Mac","ב‑Mac זה"),systemImage:"lock.shield.fill")
                                .font(.caption).foregroundStyle(Color.secondary)
                        }
                        Button{account.mark(.link)}label:{
                            Label(w("Позначити копіювання","Отметить копирование","Mark link copied","סימון העתקת קישור"),
                                  systemImage:account.marker == .link ? "checkmark.circle.fill":"link")
                        }
                    }.padding(9)
                }
            }else{
                ScrollView(.horizontal,showsIndicators:false){HStack{
                    Button("AdsPower · Mac"){Task{await account.ads(.launch)}}.disabled(account.serviceOpening)
                    Button("Local API"){local.toggle()}
                    Menu{
                        ForEach(OutsideAccount.Marker.allCases.filter{$0 != .link},id:\.self){item in
                            Button(item.label){account.mark(item)}
                        }
                    }label:{Text(account.marker?.label ?? w("Позначити платформу","Отметить платформу","Mark platform","סימון פלטפורמה"))}
                    .fixedSize()
                    Button("www.adspower.com"){account.visit(.website)}
                    Spacer()
                    if account.serviceOpening{ProgressView().controlSize(.small)}
                }.padding(9)}
                if local{AdsAccess(account:account,w:w)}
                if let status=account.state{Text(status.title(w)).font(.callout).padding(8)}
            }
            if account.delayed{Text(w("Подію не збережено","Событие не сохранено","Event was not saved","האירוע לא נשמר")).font(.caption)}
            if account.changing{ProgressView().progressViewStyle(.linear).tint(Color.plum)}
            if account.openFailed{
                Text(w("Не вдалося відкрити браузер. Спробуй ще раз.","Не удалось открыть браузер. Попробуй ещё раз.","Couldn’t open your browser. Try again.","הדפדפן לא נפתח. יש לנסות שוב."))
            }
            if account.browserLogin{
                VStack(spacing:14){
                    Image(systemName:"safari").font(.system(size:40)).foregroundStyle(Color.plum)
                    Text("AdsPower · Google").font(.title2.bold())
                    Text(w("Відкрий AdsPower і вибери Google. Заверши вхід у тому самому браузері. Сеанс залишиться в його профілі.",
                           "Открой AdsPower и выбери Google. Заверши вход в этом же браузере. Сеанс останется в его профиле.",
                           "Open AdsPower and choose Google. Finish signing in in the same browser. Your session stays in that browser profile.",
                           "יש לפתוח את AdsPower ולבחור ב‑Google. יש לסיים את הכניסה באותו דפדפן. ההפעלה תישמר בפרופיל הדפדפן."))
                        .multilineTextAlignment(.center).foregroundStyle(Color.secondary).frame(maxWidth:355)
                    Button{Task{await account.signInInBrowser()}} label:{
                        Label(w("Відкрити AdsPower у браузері","Открыть AdsPower в браузере","Open AdsPower in browser","פתיחת AdsPower בדפדפן"),systemImage:"arrow.up.forward.app")
                    }.buttonStyle(.borderedProminent).disabled(account.serviceOpening)
                }.padding(18).frame(maxWidth:.infinity,maxHeight:.infinity)
            }else if account.unavailable{
                VStack(spacing:16){
                    Image(systemName:"lock.rectangle").font(.title)
                    Text(w("Сервіс не відповів або вимагає окремого входу.",
                           "Сервис не ответил или требует отдельного входа.",
                           "The service is offline or requires a separate sign-in.",
                           "השירות אינו זמין או דורש כניסה נפרדת."))
                    Button(w.refreshData){account.visit(account.desk.home)}
                }.frame(maxWidth:.infinity,maxHeight:.infinity)
            }else{
                Stage(web:account.web).environment(\.layoutDirection,.leftToRight).frame(maxWidth:.infinity,maxHeight:.infinity)
            }
            Text(w("У повтор потрапляють лише переходи, твої позначки й стан профілю. Зміст сторінки залишається у сервісі.",
              "В повтор попадают только переходы, твои отметки и состояние профиля. Содержимое остаётся в сервисе.",
              "Playback shows navigation, your markers and profile status. Page content stays with the provider.",
              "ההפעלה מציגה ניווט, סימונים ומצב הפרופיל. תוכן העמוד נשאר בשירות."))
                .font(.caption).foregroundStyle(Color.secondary).padding(10)
        }.background(Color.surface)
    }
}
