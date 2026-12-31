import AppKit
import WebKit
import SwiftUI

struct Stage: NSViewRepresentable {
    let web: WKWebView
    func makeNSView(context:Context) -> WKWebView { web }
    func updateNSView(_ view: WKWebView, context:Context) {}
}
// External references live in a separate ephemeral tab. It has no native
// handler, device login, assistant bridge, permissions or access to Astra.
private struct Reference: NSViewRepresentable {
    let url: URL
    @Binding var domain: String
    final class Check: NSObject, WKNavigationDelegate {
        var changed: (String) -> Void = {_ in}
        func webView(_ webView:WKWebView,decidePolicyFor action:WKNavigationAction,
                     decisionHandler:@escaping(WKNavigationActionPolicy)->Void) {
            guard let url = action.request.url, let host = url.host, url.scheme == "https",
                  url.port == nil || url.port == 443, url.user == nil, url.password == nil, action.targetFrame != nil,
                  !AstraAddress.inside(url), action.request.httpMethod == "GET" else {decisionHandler(.cancel);return}
            if action.targetFrame?.isMainFrame == true {changed(host)}
            decisionHandler(.allow)
        }
    }
    func makeCoordinator() -> Check {Check()}
    func makeNSView(context:Context) -> WKWebView {
        let cfg = WKWebViewConfiguration()
        cfg.websiteDataStore = .nonPersistent()
        cfg.preferences.javaScriptCanOpenWindowsAutomatically = false
        cfg.defaultWebpagePreferences.allowsContentJavaScript = false
        let web = WKWebView(frame:.zero,configuration:cfg)
        web.allowsBackForwardNavigationGestures = true
        context.coordinator.changed = {value in self.domain = value}
        web.navigationDelegate = context.coordinator
        web.load(URLRequest(url:url))
        return web
    }
    func updateNSView(_ view: WKWebView, context:Context) {}
    static func dismantleNSView(_ view:WKWebView,coordinator:Check) {view.stopLoading()}
}
struct Move: NSViewRepresentable {
    private final class Handle: NSView {
        override var mouseDownCanMoveWindow:Bool {true}
        override func mouseDown(with event:NSEvent) {
            guard let window else {return}
            if event.clickCount > 1 {window.performZoom(nil)}
            else {window.performDrag(with:event)}
        }
    }
    func makeNSView(context: Context) -> NSView {Handle()}
    func updateNSView(_ view: NSView, context: Context) {}
}

struct DesktopCanvas: View {
    @ObservedObject var shell: WindowBridge
    @ObservedObject var agent: Station
    @ViewState private var site = ""
    @ViewState private var focus = ""
    private var w: ShellLanguage {shell.words}
    private func icon(_ id:String, label:String, active:Bool = false, accent:Bool = false, perform:@escaping()->Void) -> some View {
        Button(action:perform) {
            Image(systemName:id).font(.system(size:15,weight:.medium))
                .frame(width:32,height:28).foregroundStyle(accent ? Color.aqua : (active ? Color.plum : Color.ink))
                .background((active ? Color.plum : Color.white).opacity(active ? 0.15 : (focus == id ? 0.09:0)),in:RoundedRectangle(cornerRadius:8))
                .contentShape(Rectangle())
        }.buttonStyle(.plain).help(label).accessibilityLabel(label)
            .onHover { isOver in focus = isOver ? id:"" }
    }
    private func strip(_ width:CGFloat) -> some View {
        ZStack {
            Color.rail
            Move()
            HStack(spacing:6) {
                Spacer().frame(width:77)
                if width > 580 {
                    HStack(spacing:5) {
                        Text("Workspace").fontWeight(.semibold).tracking(-0.3)
                        Text("bOS").fontWeight(.heavy).foregroundStyle(Color.plum)
                    }.font(.system(size:14)).allowsHitTesting(false)
                    if width > 800 {
                        Divider().frame(height:14).padding(.horizontal,5)
                        Text("Frontier").font(.system(size:11,weight:.medium,design:.monospaced))
                            .foregroundStyle(Color.muted).allowsHitTesting(false)
                    }
                }
                Spacer(minLength:2)
                if shell.authenticated {
                    icon("rectangle.3.group",label:"bOS · " + w.home + "  ⌘9") {shell.desk.show(.day)}
                    if width > 730 {
                        icon("house",label:w.home + "  ⌘1",active:shell.active == "overview") {shell.open(.dashboard)}
                        icon("checklist",label:w.plan + "  ⌘2",active:shell.active == "plan") {shell.open(.plan)}
                    }
                    icon("bubble.left.and.bubble.right",label:w.chat + "  ⌘3",active:shell.active == "chat") {shell.open(.team)}
                        .overlay(alignment:.topTrailing) {
                            if shell.messages > 0 {
                                Circle().fill(Color.aqua).frame(width:8,height:8).allowsHitTesting(false)
                            }
                        }
                    if width >= 770 {
                        icon("envelope.open",label:"Google · Gmail  ⌘8") {shell.open(.mail)}
                    }
                    if width >= 560 {
                        icon("square.grid.2x2",label:"bOS · " + (shell.reviews > 0 ? w.activity + "  ⌘6" : w.apps + "  ⌘4"),
                             accent:shell.reviews > 0) {shell.open(shell.reviews > 0 ? .activity : .apps)}
                            .accessibilityValue(shell.reviews > 0 ? String(shell.reviews) : "")
                    }
                    icon("bubble.left.and.text.bubble.right.fill",label:"ChatGPT Work  ⇧⌘K",accent:agent.ready) {shell.desk.show(.work,dock:true)}
                    Button {shell.open(.pilot)} label:{
                        HStack(spacing:5) {
                            Image(systemName:"sparkles").font(.system(size:13,weight:.semibold))
                            if width >= 470 {Text("Astra").font(.system(size:12,weight:.semibold))}
                            if agent.working != nil {ProgressView().controlSize(.mini)}
                        }.padding(.horizontal,11).frame(height:28).foregroundStyle(Color.ink)
                            .background(Color.accent.opacity(0.74),in:Capsule())
                    }.buttonStyle(.plain).help(w.agent + "  ⌘K").accessibilityLabel(w.agent)
                    icon("point.3.connected.trianglepath.dotted",label:w.models + "  ⌘,",accent:agent.online) {shell.models = true}
                    Divider().frame(height:16).padding(.horizontal,3)
                } else {
                    if shell.offline {icon("arrow.clockwise",label:w.retry){shell.retry()}}
                    if shell.systemPrompt == nil {
                        if shell.chromeURL != nil && !shell.offline && width>600 {
                            Button {shell.chromeLogin.toggle()} label:{
                                Label(shell.chromeLogin ? "Chrome":"macOS",systemImage:shell.chromeLogin ? "checkmark.circle.fill":"globe")
                                    .font(.system(size:12,weight:.semibold)).padding(.horizontal,10).frame(height:28)
                                    .foregroundStyle(shell.chromeLogin ? Color.aqua:Color.muted)
                                    .background(Color.white.opacity(0.06),in:Capsule())
                            }.buttonStyle(.plain).help(shell.chromeLogin ?
                                w("Використати системний вхід","Использовать системный вход","Use system sign-in","כניסה דרך המערכת"):
                                w("Використати профіль Chrome для входу","Использовать профиль Chrome для входа","Sign in with your Chrome profile","כניסה דרך פרופיל Chrome"))
                        }
                        Button(action:shell.preview){
                            Label(w.demo,systemImage:"play.circle").font(.system(size:12,weight:.semibold))
                                .padding(.horizontal,10).frame(height:28).foregroundStyle(Color.plum)
                                .background(Color.plum.opacity(0.11),in:Capsule())
                        }.buttonStyle(.plain).help(w.demo + "  ⇧⌘D")
                    }
                }
                icon(shell.compact ? "arrow.up.backward.and.arrow.down.forward":"rectangle.inset.filled.on.rectangle",
                     label:shell.compact ? w.open : w.small,active:shell.compact) {shell.setSmall(!shell.compact)}
                icon("arrow.down.right.and.arrow.up.left",label:w.pin) {shell.pin()}
            }.padding(.trailing,11)
        }.frame(height:43).environment(\.layoutDirection,.leftToRight)
    }
    private var reconnect: some View {
        ZStack {
            Color.canvas
            Firmament().opacity(0.65)
            VStack(spacing:14) {
                Pilot(pilot:shell.pilot,size:114,sad:true)
                Text(w.offline).font(.system(size:24,weight:.semibold))
                Text(w("Я тут. Відновлю простір, коли з’явиться зв’язок.",
                       "Я рядом. Верну пространство, когда появится связь.",
                       "I’m still here. I can reconnect when you’re back online.",
                       "אני כאן. אפשר לחדש את החיבור כשהרשת תחזור."))
                    .lineSpacing(3).font(.body).frame(maxWidth:270).multilineTextAlignment(.center).foregroundStyle(Color.muted)
                Button(w.retry) {shell.retry()}.controlSize(.large).buttonStyle(.borderedProminent).tint(Color.accent)
            }
        }
    }
    private func notice(_ message:WindowBridge.Problem) -> String {
        switch message {
        case .signIn:return w.session
        case .offline:return w.offline
        case .permission:return w("Завершіть поточну дію або перевірте доступ.","Завершите действие или проверьте доступ.","Finish your current action or check access.","סיימו את הפעולה הנוכחית או בדקו את ההרשאות.")
        case .download:return w("Спробуйте зберегти під іншою назвою.","Сохраните под другим именем.","Choose another file name.","בחרו שם קובץ אחר.")
        case .failed:return w.retry
        }
    }
    var body: some View {
        GeometryReader {box in
            VStack(spacing:0) {
                strip(box.size.width)
                Rectangle().fill(Color.line).frame(height:1)
                ZStack(alignment:.top) {
                    HStack(spacing:0){
                        let split=shell.outside != nil && box.size.width>=1000 && !shell.offline && shell.reading==nil
                        let size=split ? max(376,min(580,box.size.width*0.36)):box.size.width
                        DesktopBody(shell:shell,desk:shell.desk,width:size)
                            .frame(width:size)
                            .allowsHitTesting(split || shell.outside==nil)
                            .accessibilityHidden(!split && shell.outside != nil)
                        if split,let panel=shell.outside {
                            Rectangle().fill(Color.line).frame(width:1)
                            OutsidePane(account:panel,shell:shell).id(panel.id)
                        }
                    }
                    if let panel=shell.outside,box.size.width<1000,!shell.offline,shell.reading==nil {
                        OutsidePane(account:panel,shell:shell).id(panel.id).background(Color.canvas)
                    }
                    if let url = shell.reading {
                        VStack(spacing:0) {
                            HStack {
                                Image(systemName:"book.closed").foregroundStyle(Color.plum)
                                Text(site.isEmpty ? url.host ?? "" : site).font(.callout.monospaced()).lineLimit(1)
                                Spacer()
                                Button(w.close) {site = "";shell.reading = nil}
                            }.padding(12).background(Color.surface)
                            Reference(url:url,domain:$site).id(url)
                        }
                    }
                    if shell.offline {reconnect}
                    if shell.loading {
                        ProgressView().progressViewStyle(.linear).tint(Color.plum).frame(height:2)
                            .allowsHitTesting(false)
                    }
                    if let active = shell.systemPrompt {
                        HStack(spacing:12) {
                            Image(systemName:"lock.shield").foregroundStyle(Color.aqua)
                            Text(active.external ?
                                w("Підтвердьте вхід у Chrome і поверніться сюди.","Подтвердите вход в Chrome и вернитесь сюда.","Confirm in Chrome and return here.","אשרו את הכניסה ב־Chrome וחזרו לכאן."):
                                w("Підтвердьте вхід у вікні macOS.","Подтвердите вход в окне macOS.",
                                   "Confirm sign-in in the macOS window.","אשרו את הכניסה בחלון של macOS."))
                                .font(.callout).fixedSize(horizontal:false,vertical:true)
                            Button(w.cancel) {shell.endPrompt(active.id)}.keyboardShortcut(.cancelAction)
                        }.padding(12).background(Color.surface,in:RoundedRectangle(cornerRadius:12))
                            .overlay(RoundedRectangle(cornerRadius:12).stroke(Color.line))
                            .shadow(color:.black.opacity(0.22),radius:12,y:4)
                            .padding(.horizontal,20).padding(.top,14)
                    } else if let value = shell.problem {
                        Text(notice(value)).font(.callout).lineLimit(3).padding(12)
                            .background(Color.surface,in:RoundedRectangle(cornerRadius:12))
                            .overlay(RoundedRectangle(cornerRadius:12).stroke(Color.line))
                            .shadow(color:.black.opacity(0.18),radius:10,y:4)
                            .padding(.horizontal,20).padding(.top,14).allowsHitTesting(false)
                    }
                }.frame(maxWidth:.infinity,maxHeight:.infinity)
            }
        }
        .background(Color.canvas).foregroundStyle(Color.ink).preferredColorScheme(.dark).ignoresSafeArea()
        .onChange(of:shell.offline){ _, lost in if lost {shell.endOutside(clear:true,report:false)} }
        .sheet(isPresented:$shell.wallet) {
            if let session=shell.vaultSession {WalletPanel(shell:shell,session:session)}
        }
        .sheet(isPresented:$shell.googleDisplay) {GoogleDesk(shell:shell,station:agent)}
        .sheet(isPresented:$shell.frontierSetup,onDismiss:{shell.resumeGuide()}) {FrontierSetup(shell:shell)}
        .sheet(item:$shell.guide) { route in
            FirstRun(shell:shell,route:route)
                .environment(\.layoutDirection,shell.locale == "he" ? .rightToLeft : .leftToRight)
        }
        .sheet(isPresented:$shell.models) {ModelPanel(shell:shell,agent:agent)}
        .environment(\.layoutDirection,shell.locale == "he" ? .rightToLeft : .leftToRight)
    }
}

struct OrbitButton: View {
    @ObservedObject var shell:WindowBridge
    @ObservedObject var agent:Station
    @ObservedObject var desk:NativeDesk
    @ObservedObject var work:WorkChannel
    @Environment(\.accessibilityReduceMotion) private var reduced
    private var running:Bool {work.delivery == .working || agent.working != nil}
    private var done:Bool {work.delivery == .ready}
    private var check:Bool {shell.offline || work.delivery == .uncertain}
    private var status:String {
        if check {return w("Перевірити з’єднання","Проверить связь","Check the connection","בדיקת החיבור")}
        if done {return w("Відповідь готова","Ответ готов","Reply ready","התשובה מוכנה")}
        if running {return w("Працюю над запитом","Работаю над запросом","Working on your request","עובד על הבקשה")}
        return w.agent
    }
    @ViewState private var over = false
    @ViewState private var moving = false
    private var w:ShellLanguage {shell.words}
    var body:some View {
        Button {if !moving {shell.toFront()}} label:{
            ZStack {
                Circle().fill(Color.canvas.opacity(0.94)).frame(width:78,height:78)
                    .overlay(Circle().stroke((running || done ? Color.aqua:Color.plum).opacity(over || done ? 1:0.42),lineWidth:1.5))
                    .shadow(color:.black.opacity(0.25),radius:4,y:2)
                Pilot(pilot:shell.pilot,size:74,animate:!desk.quiet,bright:over || running || done,sad:check)
                    .rotationEffect(.degrees(done && !reduced && !desk.quiet ? -7:0))
                    .allowsHitTesting(false)
                if running && !check {
                    if reduced || desk.quiet {Image(systemName:"ellipsis.circle.fill").foregroundStyle(Color.aqua).offset(x:26,y:26)}
                    else {ProgressView().controlSize(.small).offset(x:26,y:26)}
                }else if done || check {
                    Image(systemName:check ? "exclamationmark.circle.fill":"checkmark.circle.fill")
                        .font(.system(size:19,weight:.bold)).foregroundStyle(check ? Color.honey:Color.aqua)
                        .background(Color.canvas,in:Circle()).offset(x:26,y:26)
                }
                if shell.messages > 0 {
                    Text(shell.messages > 99 ? "99+" : String(shell.messages)).font(.system(size:11,weight:.bold))
                        .foregroundStyle(Color.canvas).padding(.horizontal,5).frame(minWidth:21,minHeight:21)
                        .background(Color.aqua,in:Capsule()).offset(x:27,y:-27)
                }
            }.frame(width:96,height:96).contentShape(Circle())
             .animation(reduced || desk.quiet ? nil:.spring(response:0.3,dampingFraction:0.76),value:done)
        }.buttonStyle(.plain).accessibilityLabel(status).help(status).onHover {over = $0}
        .simultaneousGesture(DragGesture(minimumDistance:5,coordinateSpace:.global)
            .onChanged {gesture in moving = true; shell.drag(gesture.translation)}
            .onEnded {_ in shell.drag(nil);DispatchQueue.main.async {moving = false}})
        .contextMenu {
            Button(w.open){shell.restore()}
            if shell.authenticated {
                Button("ChatGPT Work"){shell.restore();shell.desk.show(.work,dock:true)}
                Button("bOS · " + w.chat){shell.restore();shell.desk.show(.chat)}
                Button(w.chat){shell.restore();shell.open(.team)}
                Button(w.plan){shell.restore();shell.open(.plan)}
                Button("bOS · " + w.activity){shell.restore();shell.open(.activity)}
                Button(w.models){shell.restore();shell.models = true}
            } else if shell.offline {Button(w.retry){shell.restore(); shell.retry()}}
            Divider()
            Button(w("Вийти з Workspace bOS","Выйти из Workspace bOS","Quit Workspace bOS","יציאה מ־Workspace bOS")) {NSApp.terminate(nil)}
        }
        .preferredColorScheme(.dark)
    }
}
