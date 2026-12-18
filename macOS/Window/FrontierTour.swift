import AppKit
import WebKit
import SwiftUI

// Two nonpersistent stores, two server-issued identities. The ordinary office,
// local login, browser, permissions and command bridge are never attached.
@MainActor final class FrontierTour: NSObject, ObservableObject, WKNavigationDelegate, WKUIDelegate {
    struct Entry:Decodable {
        let origin, pin, room, employee, customer:String
    }
    static func pane()->WKWebView {
        let conf=WKWebViewConfiguration()
        conf.websiteDataStore = .nonPersistent()
        conf.preferences.javaScriptCanOpenWindowsAutomatically=false
        let web=WKWebView(frame:.zero,configuration:conf)
        web.underPageBackgroundColor=NSColor(Color.canvas)
        web.allowsBackForwardNavigationGestures=false
        return web
    }
    let page=pane(),other=pane()
    let words:ShellLanguage
    let close:()->Void
    @Published private(set) var rehearsal:Exhibit?
    func showOffice(){
        guard rehearsal==nil else{return}
        let session=Exhibit()
        rehearsal=session
        session.start(words.lang)
    }
    func backToTour(){
        rehearsal?.stop()
        rehearsal=nil
        if child==nil && !failed {start()}
    }
    private var child:Process?
    private var writer:FileHandle?
    private var pin:String?
    private var port=0
    private var pages:[ObjectIdentifier:URL]=[:]
    private var done=Set<ObjectIdentifier>()
    private var version=UUID()
    @Published private(set) var ready=false
    @Published private(set) var failed=false

    init?(locale:String,close:@escaping ()->Void){
        guard Bundle.main.resourceURL != nil else {return nil}
        self.words=ShellLanguage(["uk","ru","he","en"].contains(locale) ? locale:"uk")
        self.close=close
        super.init()
        showOffice()
    }
    private func start(){
        let id=version
        do {
            guard let contents=Bundle.main.executableURL?.deletingLastPathComponent().deletingLastPathComponent(),
                  let resource=Bundle.main.resourceURL else {throw LaunchFault.damaged}
            let p=Process(),input=Pipe(),output=Pipe()
            p.executableURL=contents.appending(path:"Helpers/node")
            p.arguments=[resource.appending(path:"Workspace/mac/demo.mjs").path]
            p.environment=["PATH":"/usr/bin:/bin:/usr/sbin","LANG":"en_US.UTF-8","TMPDIR":NSTemporaryDirectory()]
            if #available(macOS 26.0,*) {p.environment?["BOS_LOOPBACK_HYBRID"]="required"}
            p.currentDirectoryURL=FileManager.default.temporaryDirectory
            p.standardInput=input;p.standardOutput=output;p.standardError=FileHandle.nullDevice
            try p.run()
            child=p
            writer=input.fileHandleForWriting
            try writer?.write(contentsOf:Data((words.lang+"\n").utf8))
            let reader=output.fileHandleForReading
            Task{ [weak self] in
                do {
                    for try await entry in WorkReplies.stream(reader,limit:1999,as:Entry.self) {
                        guard let self,self.version==id else {return}
                        guard self.pin==nil else {throw LaunchFault.link}
                        try await self.load(entry)
                    }
                }catch{}
                if let self,self.version==id {self.fail()}
            }
            Task{ [weak self] in
                try? await Task.sleep(for:.seconds(25))
                if let self,self.version==id,!self.ready {self.fail()}
            }
        }catch{fail()}
    }
    private func load(_ item:Entry) async throws {
        guard let base=URL(string:item.origin),let number=base.port,number>=15000,number<45100,
              item.origin=="https://localhost:\(number)",
              item.pin.range(of:"^([0-9A-F]{2}:){31}[0-9A-F]{2}$",options:.regularExpression) != nil,
              UUID(uuidString:item.room) != nil else {throw LaunchFault.link}
        let request=version
        pin=item.pin;port=number
        for guest in [false,true] {
            let web=guest ? other:page
            web.navigationDelegate=self;web.uiDelegate=self
            let cookies=HTTPCookie.cookies(withResponseHeaderFields:["Set-Cookie":guest ? item.customer:item.employee],for:base)
            guard cookies.count==1,let cookie=cookies.first,cookie.isSecure,cookie.isHTTPOnly,
                  cookie.path=="/",cookie.domain=="localhost",
                  guest ? cookie.name.hasPrefix("__Host-bosclient-"):cookie.name=="__Host-leadgen_session" else {throw LaunchFault.denied}
            await web.configuration.websiteDataStore.httpCookieStore.setCookie(cookie)
            guard version==request else {return}
            let role=guest ? "guest":"employee"
            let path=URL(string:"\(item.origin)/tour?lang=\(words.lang)&role=\(role)&room=\(item.room)")!
            pages[ObjectIdentifier(web)]=path
            web.load(URLRequest(url:path,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:15))
        }
    }
    func stop(){
        rehearsal?.stop()
        rehearsal=nil
        version=UUID()
        try? writer?.close()
        writer=nil;child=nil
        pages.removeAll()
        for web in [page,other] {
            web.stopLoading()
            web.navigationDelegate=nil
            web.uiDelegate=nil
        }
        pin=nil;port=0
    }
    private func fail(){stop();failed=true}
    func webView(_ web:WKWebView,decidePolicyFor navigation:WKNavigationAction,decisionHandler:@escaping (WKNavigationActionPolicy)->Void){
        guard navigation.request.httpMethod=="GET",navigation.targetFrame?.isMainFrame==true,navigation.navigationType == .other,
              let url=pages[ObjectIdentifier(web)],navigation.request.url==url else {decisionHandler(.cancel);return}
        decisionHandler(.allow)
    }
    func webView(_ web:WKWebView,didReceive challenge:URLAuthenticationChallenge,
                 completionHandler:@escaping (URLSession.AuthChallengeDisposition,URLCredential?)->Void){
        guard challenge.protectionSpace.host=="localhost" else {completionHandler(.cancelAuthenticationChallenge,nil);return}
        BOSSite.handle(challenge,pin:pin,port:port,done:completionHandler)
    }
    func webView(_ web:WKWebView,didFinish navigation:WKNavigation!){
        guard !failed,let expected=pages[ObjectIdentifier(web)],web.url==expected else {return}
        done.insert(ObjectIdentifier(web))
        ready=done.count==2
    }
    func webView(_ web:WKWebView,didFailProvisionalNavigation nav:WKNavigation!,withError error:Error){fail()}
    func webView(_ web:WKWebView,didFail nav:WKNavigation!,withError error:Error){fail()}
    func webViewWebContentProcessDidTerminate(_ web:WKWebView){fail()}
    func webView(_ web:WKWebView,requestMediaCapturePermissionFor site:WKSecurityOrigin,initiatedByFrame frame:WKFrameInfo,
                 type:WKMediaCaptureType,decisionHandler:@escaping (WKPermissionDecision)->Void){decisionHandler(.deny)}
    func webView(_ web:WKWebView,runOpenPanelWith p:WKOpenPanelParameters,initiatedByFrame frame:WKFrameInfo,
                 completionHandler:@escaping ([URL]?)->Void){completionHandler(nil)}
}


struct DemoCanvas: View {
    @ObservedObject var tour: FrontierTour
    @ViewState private var side=0
    var body: some View {
        if let session=tour.rehearsal{
            ShowcaseView(demo:session,leave:tour.backToTour)
        }else{dialog}
    }
    private var dialog: some View {
        let w=tour.words
        return VStack(spacing:0) {
            ZStack{
                Color.rail
                Move()
                HStack(spacing:10) {
                    Text("bOS").font(.system(size:17,weight:.bold))
                    Text("DEMO").font(.system(size:10,weight:.semibold,design:.monospaced)).padding(.horizontal,6).padding(.vertical,3)
                        .background(Color.purple.opacity(0.26),in:Capsule())
                    Text(w("Локальні підказки · Дані зникнуть після виходу","Локальные подсказки · Данные исчезнут при выходе","Local hints · Data is cleared on exit","רמזים מקומיים · הנתונים יימחקו ביציאה"))
                        .font(.system(size:12)).foregroundStyle(Color.muted).lineLimit(2)
                    Spacer()
                    Button(action:tour.showOffice){
                        Label(w("Команда 3D","Команда 3D","3D team","צוות בתלת־ממד"),systemImage:"cube.transparent")
                    }.keyboardShortcut("6",modifiers:[.command,.shift]).foregroundStyle(Color.plum)
                    Button(action:tour.close){
                        Label(w.close,systemImage:"xmark.circle.fill")
                    }.keyboardShortcut(.cancelAction).controlSize(.regular)
                }.padding(.leading,76).padding(.trailing,16)
            }.frame(height:50)
            if tour.failed {
                Spacer()
                Text(w("Закрий демо й відкрий його знову.","Закрой демо и открой его снова.","Close the demo and reopen it.","סגרו את ההדגמה ופתחו אותה שוב."))
                Spacer()
            }else{
                GeometryReader{g in
                    let narrow=g.size.width<820
                    VStack(spacing:0){
                        if narrow {
                            Picker("",selection:$side){
                                Text(w("Менеджер","Менеджер","Manager","מנהל")).tag(0)
                                Text(w("Клієнт","Клиент","Customer","לקוח")).tag(1)
                            }.labelsHidden().pickerStyle(.segmented).frame(maxWidth:290).padding(.top,5)
                        }
                        HStack(spacing:0){
                            Stage(web:tour.page).frame(width:narrow ? (side==0 ? g.size.width:0):g.size.width*0.54)
                                .clipped().accessibilityHidden(narrow && side != 0)
                            Stage(web:tour.other).frame(width:narrow ? (side==1 ? g.size.width:0):g.size.width*0.46)
                                .clipped().accessibilityHidden(narrow && side != 1)
                        }
                    }.overlay {if !tour.ready {ZStack{Color.canvas;ProgressView()}}}
                }
            }
        }.environment(\.layoutDirection,w.lang=="he" ? .rightToLeft:.leftToRight)
        .background(Color.canvas).ignoresSafeArea().preferredColorScheme(.dark)
    }
}
