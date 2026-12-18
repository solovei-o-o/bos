import AppKit
import WebKit
import SwiftUI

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
    private struct Access:Decodable {let app:String;let allowed:Bool;let demo:Bool}
    private struct Stored:Decodable {let ok:Bool}
    static func allow(_ seat:Seat,_ desk:OutsideDesk) async throws {
        let access:Access=try await seat.native(.workActivity,[
            "action":"outside","app":desk.rawValue,"requestId":UUID().uuidString.lowercased()])
        guard access.app==desk.rawValue,access.allowed,!access.demo else {throw LinkError.auth}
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
                    try await Self.allow(seat,desk)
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
        if route != desk.home {visit(route);return}
        write(desk.rawValue+".open")
        if let url=web.url {changed(url)}
    }
    func visit(_ page:OutsideRoute){
        guard running,!parked,page.desk==desk,desk.accepts(page.url) else{return}
        unavailable=false
        #if BOS_TEST
        // Never let the test executable connect to an actual provider.
        web.loadHTMLString("<title>TEST</title><h1>TEST · "+desk.name+"</h1>",baseURL:nil)
        changed(page.url)
        #else
        web.load(URLRequest(url:page.url,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:24))
        #endif
    }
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
                Button{account.web.goBack()}label:{Image(systemName:"chevron.backward")}.help(w.back)
                Button{account.visit(account.desk.home)}label:{Image(systemName:"house")}.help(w.today)
                Button{shell.endOutside(clear:true)}label:{Image(systemName:"lock.shield")}
                   .help(w("Закрити й забути сесії апок","Закрыть и очистить сеансы приложений","Close and clear app sessions","סגירה וניקוי ההפעלות"))
                Button{shell.closeCurrentOutside()}label:{Image(systemName:"xmark")}.help(w.close)
            }.padding(12).background(Color.rail)
            if account.desk == .aio {
                ScrollView(.horizontal,showsIndicators:false) {
                    HStack {
                        ForEach([OutsideRoute.overview,.campaigns,.sources,.destinations],id:\.rawValue){p in
                            Button(p.title(w)){account.visit(p)}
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
            if account.unavailable{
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
