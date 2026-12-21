import AppKit
import SwiftUI
import WebKit

enum StageView:Int,CaseIterable {
    case space=0, together, customer, colleague, buyer, finance
    var icon:String {["cube","rectangle.split.2x1","person.crop.rectangle","person.2","chart.line.uptrend.xyaxis","wallet.bifold"][rawValue]}
}
struct Lines {
    let lang:String
    func callAsFunction(_ uk:String,_ ru:String,_ en:String,_ he:String)->String {
        switch lang {case "ru":return ru;case "en":return en;case "he":return he;default:return uk}
    }
    func title(_ mode:StageView)->String {
        switch mode {
        case .space:return self("Офіс","Офис","Office","משרד")
        case .together:return self("Разом","Вместе","Together","יחד")
        case .customer:return self("Клієнт","Клиент","Customer","לקוח")
        case .buyer:return self("Баєр","Байер","Buyer","מדיה")
        case .finance:return self("Фінанси","Финансы","Finance","כספים")
        case .colleague:return self("Колега","Коллега","Teammate","עמית")
        }
    }
    var reset:String {self("Почати спочатку","Начать заново","Start over","התחלה מחדש")}
    var client:String {self("Відкрити діалог","Открыть диалог","Open conversation","פתיחת שיחה")}
    var arrival:String {self("Отримати завдання","Получить задачу","Receive task","קבלת משימה")}
    var result:String {self("До завдання","К задаче","Open task","פתיחת משימה")}
    var fall:String {self("Сеанс перервався. Спробуй ще раз.","Сеанс прервался. Попробуй ещё раз.","The session ended. Try again.","ההדגמה הסתיימה. נסו שוב.")}
}
struct DemoProgress:Decodable,Sendable {
    var coViewed=false
    var exercise="open"
    var signed=false
    var assigned=false
    var done=false
    var steps:Int {[coViewed,exercise=="approved",signed,assigned,done].filter{$0}.count}
}
struct DemoFrame:Decodable,Sendable {
    var origin,pin,room,employee,customer,colleague,buyer,finance,assignment:String?
    var progress:DemoProgress?
    var ready:Bool?
}

// One process per rehearsal. Each role retains a separate ephemeral WK data
// store even in split view. Browsing never leaves the demo's pinned origin.
// WKWebView retains its delegates weakly. Both rehearsal modes deny
// camera, microphone and local file dialogs, even when switching roles.
@MainActor final class PreviewUI:NSObject,WKUIDelegate {
    static let shared=PreviewUI()
    func webView(_ web:WKWebView,requestMediaCapturePermissionFor site:WKSecurityOrigin,initiatedByFrame frame:WKFrameInfo,
                 type:WKMediaCaptureType,decisionHandler:@escaping (WKPermissionDecision)->Void){decisionHandler(.deny)}
    func webView(_ web:WKWebView,runOpenPanelWith p:WKOpenPanelParameters,initiatedByFrame frame:WKFrameInfo,
                 completionHandler:@escaping ([URL]?)->Void){completionHandler(nil)}
}

@MainActor final class Exhibit:NSObject,ObservableObject,WKNavigationDelegate {
    @Published var mode:StageView = .space
    @Published private(set) var lang="uk"
    @Published private(set) var ready=false
    @Published private(set) var failed=false
    @Published private(set) var step=DemoProgress()
    @Published private(set) var waiting=false
    @Published var note=""
    @Published var resetID=UUID()
    var w:Lines {Lines(lang:lang)}
    private var pages=[WKWebView]()
    var employee:WKWebView {pages[0]}
    var customer:WKWebView {pages[1]}
    var colleague:WKWebView {pages[2]}
    var buyer:WKWebView {pages[3]}
    var finance:WKWebView {pages[4]}
    private var initial:[Int:URL]=[:]
    func openRole(_ next:StageView){
        guard ready else {return}
        let i=next == .buyer ? 3:next == .finance ? 4:next == .customer ? 1:next == .colleague ? 2:0
        if let url=initial.removeValue(forKey:i) {
            pages[i].load(URLRequest(url:url,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:21))
        } else {
            pages[i].evaluateJavaScript("window.dispatchEvent(new Event('bos-refresh'))")
        }
    }
    func openFinance(){dispatch("ym:open","/crm?view=finance&show=ledger")}
    private var child:Process?
    private var writer:FileHandle?
    private var stamp=UUID()
    private var pin:String?
    private var base:URL?
    private(set) var room:String?
    private(set) var assigned:String?
    private var done=Set<ObjectIdentifier>()
    private func pane()->WKWebView {
        let conf=WKWebViewConfiguration()
        conf.websiteDataStore = .nonPersistent()
        conf.preferences.javaScriptCanOpenWindowsAutomatically=false
        #if BOS_REHEARSAL || BOS_TEST
        // The rehearsal runs behind all windows even on a locked Mac.
        conf.preferences.inactiveSchedulingPolicy = .none
        conf.userContentController.addUserScript(WKUserScript(source:"""
            if(document.hidden) {
                Object.defineProperty(document,'hidden',{get:()=>false})
                Object.defineProperty(document,'visibilityState',{get:()=>'visible'})
            }
            """,injectionTime:.atDocumentStart,forMainFrameOnly:true,in:.page))
        #endif
        let source="try{localStorage.setItem('leadgen.locale.v1','\(lang)')}catch{}"
        conf.userContentController.addUserScript(WKUserScript(source:source,injectionTime:.atDocumentStart,forMainFrameOnly:true))
        let v=WKWebView(frame:.zero,configuration:conf)
        v.underPageBackgroundColor=NSColor(red:0.051,green:0.061,blue:0.101,alpha:1)
        v.navigationDelegate=self
        v.uiDelegate=PreviewUI.shared
        v.allowsBackForwardNavigationGestures=false
        v.allowsMagnification=false
        return v
    }
    func start(_ language:String="uk"){
        stop()
        failed=false
        ready=false
        waiting=false
        room=nil;assigned=nil;pin=nil;base=nil;note=""
        step=DemoProgress()
        mode = .space
        lang=["uk","en","ru","he"].contains(language) ? language:"uk"
        let version=stamp
        pages=[pane(),pane(),pane(),pane(),pane()]
        resetID=version
        do{
            guard let app=Bundle.main.executableURL?.deletingLastPathComponent().deletingLastPathComponent(),
                  let resource=Bundle.main.resourceURL else {throw LaunchFault.damaged}
            let proc=Process(),input=Pipe(),output=Pipe()
            proc.executableURL=app.appending(path:"Helpers/node")
            proc.arguments=[resource.appending(path:"Workspace/mac/showcase.mjs").path]
            proc.environment=["PATH":"/usr/bin:/bin:/usr/sbin","LANG":"en_US.UTF-8","TMPDIR":NSTemporaryDirectory()]
            if #available(macOS 26.0,*){proc.environment?["BOS_LOOPBACK_HYBRID"]="required"}
            proc.currentDirectoryURL=FileManager.default.temporaryDirectory
            proc.standardInput=input
            proc.standardOutput=output
            proc.standardError=FileHandle.nullDevice
            try proc.run()
            child=proc;writer=input.fileHandleForWriting
            try writer?.write(contentsOf:Data((lang+"\n").utf8))
            let stream=WorkReplies.stream(output.fileHandleForReading,limit:3584,as:DemoFrame.self)
            Task { [weak self] in
                do{
                    for try await item in stream {
                        guard let self,self.stamp==version else {return}
                        if let next=item.progress {self.step=next}
                        else if let id=item.assignment,UUID(uuidString:id) != nil {
                            self.assigned=id
                            self.waiting=false
                            _=try? await self.employee.evaluateJavaScript("window.dispatchEvent(new Event('bos-refresh'))")
                        }else{try await self.load(item)}
                    }
                }catch{}
                if let self,self.stamp==version {self.fail()}
            }
            Task { [weak self] in
                try? await Task.sleep(for:.seconds(40))
                if let self,self.stamp==version,!self.ready {self.fail()}
            }
        }catch{fail()}
    }
    enum LaunchFault:Error {case damaged,link,denied}
    private func load(_ entry:DemoFrame) async throws {
        guard entry.ready==true,pin==nil,let origin=entry.origin,let url=URL(string:origin),
              let port=url.port,(22000..<45099).contains(port),origin=="https://localhost:\(port)",
              let fingerprint=entry.pin,fingerprint.range(of:"^([0-9A-F]{2}:){31}[0-9A-F]{2}$",options:.regularExpression) != nil,
              let id=entry.room,UUID(uuidString:id) != nil,
              let worker=entry.employee,let guest=entry.customer,let peer=entry.colleague,
              let buying=entry.buyer,let book=entry.finance,
              Set([worker,peer,buying,book]).count==4 else {throw LaunchFault.link}
        pin=fingerprint;base=url;room=id
        let version=stamp
        for (i,raw) in [worker,guest,peer,buying,book].enumerated(){
            guard stamp==version else {return}
            let v=pages[i],list=HTTPCookie.cookies(withResponseHeaderFields:["Set-Cookie":raw],for:url)
            guard list.count==1,let cookie=list.first,cookie.path=="/",cookie.domain=="localhost",
                  cookie.isSecure,cookie.isHTTPOnly,
                  i==1 ? cookie.name.hasPrefix("__Host-bosclient-"):cookie.name=="__Host-leadgen_session"
            else {throw LaunchFault.denied}
            await v.configuration.websiteDataStore.httpCookieStore.setCookie(cookie)
            guard stamp==version else {return}
            let path=i==1 ? "/client?lang="+lang:i==3 ? "/crm?view=aio":i==4 ? "/crm?view=finance&show=ledger":"/crm?view=space"
            guard let link=URL(string:origin+path) else {throw LaunchFault.link}
            initial[i]=link
        }
        for i in 0..<3 {
            guard let link=initial.removeValue(forKey:i) else {throw LaunchFault.link}
            pages[i].load(URLRequest(url:link,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:21))
        }
    }
    func stop(){
        stamp=UUID();done.removeAll();initial.removeAll()
        ready=false
        for v in pages {v.navigationDelegate=nil;v.uiDelegate=nil;v.stopLoading()}
        pages.removeAll()
        try? writer?.close();writer=nil
        if let old=child {
            child=nil
            DispatchQueue.global().asyncAfter(deadline:.now()+8){if old.isRunning{old.terminate()}}
        }
    }
    private func fail(){stop();failed=true}
    func arrival(){
        guard ready,!waiting,let writer else {return}
        mode = .space;note=""
        if assigned != nil {focusJob();return}
        do{waiting=true;try writer.write(contentsOf:Data("assign\n".utf8))}catch{fail()}
    }
    private func dispatch(_ name:String,_ detail:String,split:Bool=false){
        guard ready else{return}
        note=""
        let version=stamp
        Task {
            let result=try? await employee.callAsyncJavaScript("""
              const evt = new CustomEvent(kind,{detail:value,cancelable:true})
              return !window.dispatchEvent(evt)
              """,arguments:["kind":name,"value":detail],in:nil,contentWorld:.page)
            guard version==stamp else{return}
            if result as? Bool != true {self.attention();return}
            mode=split ? .together:.space
        }
    }
    private func attention(){
        note=w("Закрий діалог або збережи чернетку й повтори.","Закрой диалог или сохрани черновик и повтори.",
          "Close the dialog or save your draft and try again.","סגרו את השיחה או שמרו את הטיוטה ונסו שוב.")
    }
    func go(_ intent:String){dispatch("ym:native-intent",intent)}
    func pair(){
        guard let id=room else{return}
        dispatch("ym:open","/crm?view=service&case="+id,split:true)
    }
    func focusJob(){
        guard ready else{return}
        mode = .space
        let version=stamp
        employee.evaluateJavaScript("""
          (()=>{ const task=document.querySelector('[data-crew=task]')
            if(!task || document.querySelector('dialog[open]'))return false
            task.click();return true
          })()
        """){ [weak self] ok,_ in
            guard let self,self.stamp==version else{return}
            if ok as? Bool != true {self.dispatch("ym:open","/crm?view=plan")}
        }
    }
    func webView(_ web:WKWebView,decidePolicyFor action:WKNavigationAction,decisionHandler:@escaping (WKNavigationActionPolicy)->Void){
        guard let base,let u=action.request.url,action.request.httpMethod=="GET",action.targetFrame?.isMainFrame==true,
              u.scheme=="https",u.host=="localhost",u.port==base.port,u.user==nil,u.password==nil,
              let index=pages.firstIndex(of:web),(index==1 ? ["/client"]:["/crm","/buyer"]).contains(u.path) else {decisionHandler(.cancel);return}
        decisionHandler(.allow)
    }
    func webView(_ web:WKWebView,didReceive challenge:URLAuthenticationChallenge,
                 completionHandler:@escaping (URLSession.AuthChallengeDisposition,URLCredential?)->Void){
        guard challenge.protectionSpace.host=="localhost",let port=base?.port else {completionHandler(.cancelAuthenticationChallenge,nil);return}
        BOSSite.handle(challenge,pin:pin,port:port,done:completionHandler)
    }
    func webView(_ web:WKWebView,didFinish navigation:WKNavigation!){
        guard pages.contains(web) else{return}
        done.insert(ObjectIdentifier(web))
        if done.count==3 {ready=true}
    }
    func webView(_ web:WKWebView,didFailProvisionalNavigation nav:WKNavigation!,withError error:Error){if pages.contains(web){fail()}}
    func webView(_ web:WKWebView,didFail nav:WKNavigation!,withError error:Error){if pages.contains(web){fail()}}
    func webViewWebContentProcessDidTerminate(_ web:WKWebView){if pages.contains(web){fail()}}
}
