import AppKit
import SwiftUI
import Combine

// The main window and floating pilot stay mounted so that hiding either
// does not lose drafts. Only a visible surface needs decorative motion.
@MainActor final class WindowActivity: ObservableObject {
    private enum State {case suspended, hidden, unfocused, foreground}
    @Published private var state:State = .suspended
    var visible:Bool {state == .unfocused || state == .foreground}
    var foreground:Bool {state == .foreground}
    func update(_ window:NSWindow, enabled:Bool) {
        let drawing = window.isVisible && !window.isMiniaturized && window.occlusionState.contains(.visible)
        update(visible:drawing,active:NSApp.isActive,enabled:enabled)
    }
    func update(visible:Bool,active:Bool,enabled:Bool) {
        let next:State = !enabled ? .suspended : !visible ? .hidden : active ? .foreground : .unfocused
        if state != next {state=next}
    }

    // Hidden readers sleep until AppKit reports a usable window. An existing
    // turn can finish for the floating pilot, but not during sleep or user switch.
    func waitForUse(inFlight:Bool=false) async throws {
        func ready(_ value:State)->Bool {value == .foreground || (inFlight && value != .suspended)}
        try Task.checkCancellation()
        if ready(state) {return}
        for await value in $state.values {
            try Task.checkCancellation()
            if ready(value) && ready(state) {return}
        }
        throw CancellationError()
    }
    func nextRead(after seconds:Int) async throws {
        try await Task.sleep(for:.seconds(seconds))
        try await waitForUse()
    }
}
private struct WindowContent<Content:View>: View {
    @ObservedObject var activity:WindowActivity
    let content:Content
    var body:some View {content.environment(\.bosWindowVisible,activity.visible)}
}

@MainActor
final class AstraDesktop: NSObject, NSApplicationDelegate, NSWindowDelegate, NSMenuItemValidation {
    let shell: WindowBridge
    private(set) var window: NSWindow!
    private(set) var floating: NSPanel!
    private(set) var tour: FrontierTour?
    private var savedWorkspace: NSView?
    private var workFrame: NSRect?
    private var dragOrigin: NSPoint?
    private var observers: Set<AnyCancellable> = []
    private let pilotActivity = WindowActivity()
    private var screensAwake = true
    private var sessionActive = true
    private var pending = false
    private var returning = false
    private let minWork = NSSize(width:760,height:550)
    private let minChat = NSSize(width:410,height:552)

    override convenience init() {self.init(WindowBridge())}
    init(_ bridge: WindowBridge) {shell = bridge; super.init()}
    func applicationDidFinishLaunching(_ notification: Notification) {
        setup()
        present()
        shell.launch()
    }
    func setup() {
        guard window == nil else {return}
        let screen = NSScreen.main?.visibleFrame ?? NSRect(x:0,y:0,width:1280,height:840)
        let box = NSRect(x:0,y:0,width:min(1500,screen.width-70),height:min(980,screen.height-68))
        let w = NSWindow(contentRect:box,styleMask:[.titled,.closable,.miniaturizable,.resizable,.fullSizeContentView],
                         backing:.buffered,defer:false)
        w.isReleasedWhenClosed = false
        w.delegate = self
        let release = Bundle.main.object(forInfoDictionaryKey:"CFBundleShortVersionString") as? String
        w.title = "Workspace bOS" + (release.map {" · "+$0} ?? "")
        w.titleVisibility = .hidden
        w.titlebarAppearsTransparent = true
        w.isMovableByWindowBackground = false
        w.tabbingMode = .disallowed
        w.appearance = NSAppearance(named:.darkAqua)
        w.backgroundColor = NSColor(Color.canvas)
        w.minSize = minWork
        w.contentView = NSHostingView(rootView:WindowContent(activity:shell.desk.activity,content:DesktopCanvas(shell:shell,agent:shell.station)))
        w.center()
        _ = w.setFrameUsingName("AstraDesktopWorkspace")
        window = w

        let panel = NSPanel(contentRect:NSRect(x:0,y:0,width:96,height:96),
                            styleMask:[.borderless,.nonactivatingPanel],backing:.buffered,defer:false)
        panel.title = "Astra"
        panel.contentView = NSHostingView(rootView:WindowContent(activity:pilotActivity,content:OrbitButton(shell:shell,agent:shell.station,desk:shell.desk,work:shell.desk.work)))
        panel.isOpaque = false
        panel.backgroundColor = .clear
        panel.isReleasedWhenClosed = false
        panel.hidesOnDeactivate = false
        panel.isFloatingPanel = true
        panel.level = .floating
        panel.hasShadow = false
        panel.collectionBehavior = [.canJoinAllSpaces,.fullScreenAuxiliary,.ignoresCycle]
        panel.isMovableByWindowBackground = false
        panel.setFrameOrigin(NSPoint(x:screen.maxX - 110,y:screen.minY+40))
        _ = panel.setFrameUsingName("AstraDetachedAssistant")
        floating = panel
        for surface in [w,panel] {
            NotificationCenter.default.publisher(for:NSWindow.didChangeOcclusionStateNotification,object:surface)
                .sink { [weak self] _ in self?.updateActivity() }.store(in:&observers)
        }
        let workspace = NSWorkspace.shared.notificationCenter
        for name in [NSWorkspace.sessionDidResignActiveNotification,NSWorkspace.sessionDidBecomeActiveNotification,
                     NSWorkspace.screensDidSleepNotification,NSWorkspace.screensDidWakeNotification] {
            workspace.publisher(for:name).receive(on:DispatchQueue.main).sink { [weak self] _ in
                guard let self else {return}
                switch name {
                case NSWorkspace.sessionDidResignActiveNotification: sessionActive=false
                case NSWorkspace.sessionDidBecomeActiveNotification: sessionActive=true
                case NSWorkspace.screensDidSleepNotification: screensAwake=false
                default: screensAwake=true
                }
                updateActivity()
            }.store(in:&observers)
        }
        updateActivity()
        shell.toFront = { [weak self] in self?.miniChat() }
        shell.restore = { [weak self] in self?.present() }
        shell.pin = { [weak self] in self?.hide() }
        shell.preview = { [weak self] in self?.toggleTour() }
        shell.drag = { [weak self] value in self?.move(value) }
        shell.onResize = { [weak self] small in self?.resize(small) }
        shell.$locale.removeDuplicates().sink { [weak self] locale in self?.menu(ShellLanguage(locale)) }.store(in:&observers)
        shell.$active.removeDuplicates().sink { [weak self] page in
            guard let self, shell.compact, !page.isEmpty, !shell.active.isEmpty, page != shell.active,
                  page != "chat", !self.returning else {return}
            DispatchQueue.main.async {self.shell.setSmall(false)}
        }.store(in:&observers)
        NSWorkspace.shared.notificationCenter.publisher(for:NSWorkspace.didWakeNotification)
            .sink { [weak self] _ in Task { @MainActor in
                guard let self else {return}
                if self.shell.offline { self.shell.retry() }
                else {await self.shell.station.pulse()}
            }}.store(in:&observers)
    }
    private func updateActivity() {
        guard window != nil, floating != nil else {return}
        let available = sessionActive && screensAwake
        shell.desk.activity.update(window,enabled:available && tour == nil)
        pilotActivity.update(floating,enabled:available)
    }
    private func move(_ size:CGSize?) {
        guard let size else {dragOrigin = nil;floating.saveFrame(usingName:"AstraDetachedAssistant");return}
        let start = dragOrigin ?? floating.frame.origin
        dragOrigin = start
        let frame = NSScreen.screens.first {$0.visibleFrame.contains(NSEvent.mouseLocation)}?.visibleFrame ?? floating.screen?.visibleFrame
        guard let frame else {return}
        floating.setFrameOrigin(NSPoint(x:min(frame.maxX-96,max(frame.minX,start.x+size.width)),
                                        y:min(frame.maxY-96,max(frame.minY,start.y-size.height))))
    }
    private func resize(_ small:Bool) {
        guard window != nil else {return}
        if small {
            let area = floating.isVisible ? floating.screen?.visibleFrame : window.screen?.visibleFrame
            let rect = area ?? NSScreen.main!.visibleFrame
            workFrame = window.frame
            window.minSize = minChat
            window.level = .floating
            let width:CGFloat = min(rect.width,452), height:CGFloat = min(rect.height-22,742)
            window.setFrame(NSRect(x:rect.maxX - width - 14,y:rect.minY+12,width:width,height:height),display:true)
        } else {
            window.level = .normal
            window.minSize = minWork
            if let old = workFrame { window.setFrame(window.constrainFrameRect(old,to:window.screen),display:true) }
            workFrame = nil
        }
    }
    func miniChat() {
        if tour != nil {present();return}
        if !shell.authenticated {present(); if shell.offline {shell.retry()};return}
        if shell.offline || window.attachedSheet != nil {present();return}
        let target=shell.desk.resumePage
        returning = true
        shell.setSmall(true)
        present(small:true)
        if let target {shell.desk.show(target)} else {shell.open(.pilot)}
        returning = false
    }
    func present(small:Bool = false) {
        shell.desk.work.park(false)
        floating.orderOut(nil)
        if !small {shell.setSmall(false)}
        if window.isMiniaturized {window.deminiaturize(nil)}
        window.makeKeyAndOrderFront(nil)
        updateActivity()
        if window.attachedSheet == nil {window.makeFirstResponder(tour?.page ?? shell.web)}
        NSApp.activate(ignoringOtherApps:true)
    }
    func hide() {
        if window.styleMask.contains(.fullScreen) {pending = true;window.toggleFullScreen(nil);return}
        guard window.attachedSheet == nil else {return}
        shell.station.hideHistory()
        shell.desk.work.park(true)
        if !shell.compact {window.saveFrame(usingName:"AstraDesktopWorkspace")}
        window.orderOut(nil)
        if !NSScreen.screens.contains(where: {$0.visibleFrame.contains(floating.frame.center)}) {
            if let area = NSScreen.main?.visibleFrame {floating.setFrameOrigin(NSPoint(x:area.maxX - 112,y:area.minY+48))}
        }
        floating.orderFrontRegardless()
        updateActivity()
    }
    func windowDidExitFullScreen(_ notification:Notification) {if pending {pending = false;hide()}}
    func windowShouldClose(_ sender:NSWindow) -> Bool {hide();return false}
    func applicationShouldTerminateAfterLastWindowClosed(_ sender:NSApplication) -> Bool {false}
    func application(_ sender:NSApplication,open urls:[URL]) {
        guard window != nil,BOSSite.isLaunch(urls) || shell.returnFromChrome(urls) else{return}
        present()
    }
    func applicationShouldHandleReopen(_ sender:NSApplication,hasVisibleWindows flag:Bool) -> Bool {present();return true}
    func applicationDidBecomeActive(_ notification:Notification) {updateActivity()}
    func applicationDidResignActive(_ notification:Notification) {updateActivity()}
    func applicationWillTerminate(_ notification:Notification) {
        tour?.stop()
        if !shell.compact {window?.saveFrame(usingName:"AstraDesktopWorkspace")}
        shell.shutdown()
        observers.removeAll()
    }
    private func menu(_ w:ShellLanguage) {
        let root = NSMenu()
        func add(_ name:String)->NSMenu {
            let item = NSMenuItem(), bar = NSMenu(title:name)
            item.submenu = bar
            root.addItem(item)
            return bar
        }
        func command(_ bar:NSMenu,_ title:String,_ key:String,_ action:Selector,own:Bool = true,shift:Bool = false) {
            let item = bar.addItem(withTitle:title,action:action,keyEquivalent:key)
            if own {item.target = self}
            if shift {item.keyEquivalentModifierMask = [.command,.shift]}
        }
        let app = add("Workspace bOS")
        command(app,w.models,",",#selector(modelPanel))
        app.addItem(.separator())
        command(app,w("Сховати","Скрыть","Hide","הסתרה")+" Workspace bOS","h",#selector(NSApplication.hide(_:)),own:false)
        command(app,w("Завершити","Завершить","Quit","יציאה")+" Workspace bOS","q",#selector(NSApplication.terminate(_:)),own:false)
        if BOSSite.shared.pin != nil {
            command(app,w("Резервна копія…","Резервная копия…","Back up…","גיבוי…"),"b",#selector(exportBOS),shift:true)
        }
        command(app,w("Змінити простір…","Сменить пространство…","Switch workspace…","החלפת סביבת עבודה…"),"",#selector(switchBOS))
        let edit = add(w("Зміни","Правка","Edit","עריכה"))
        command(edit,w("Скасувати дію","Отменить","Undo","ביטול"),"z",Selector(("undo:")),own:false)
        command(edit,w("Повторити дію","Повторить","Redo","ביצוע חוזר"),"z",Selector(("redo:")),own:false,shift:true)
        edit.addItem(.separator())
        command(edit,w("Вирізати","Вырезать","Cut","גזירה"),"x",#selector(NSText.cut(_:)),own:false)
        command(edit,w("Копіювати","Копировать","Copy","העתקה"),"c",#selector(NSText.copy(_:)),own:false)
        command(edit,w("Вставити","Вставить","Paste","הדבקה"),"v",#selector(NSText.paste(_:)),own:false)
        command(edit,w("Виділити все","Выделить всё","Select All","בחירה בכול"),"a",#selector(NSResponder.selectAll(_:)),own:false)
        let work = add(w("Простір","Пространство","Workspace","סביבת עבודה"))
        command(work,w.home,"1",#selector(home))
        command(work,w.plan,"2",#selector(plan))
        command(work,w.chat,"3",#selector(chat))
        command(work,w.agent,"k",#selector(pilot))
        work.addItem(.separator())
        command(work,w.open,"0",#selector(desktop))
        command(work,w.small,"j",#selector(small))
        command(work,w.pin,"w",#selector(pin))
        command(work,w("Збільшити","Увеличить","Zoom In","הגדלה"),"=",#selector(more))
        command(work,w("Зменшити","Уменьшить","Zoom Out","הקטנה"),"-",#selector(less))
        let frontier = add("bOS")
        command(frontier,"bOS · " + w.home,"9",#selector(nativeDay))
        command(frontier,"ChatGPT Work","k",#selector(nativeWork),shift:true)
        command(frontier,"bOS · " + w.chat,"j",#selector(nativeChat),shift:true)
        command(frontier,w.apps,"4",#selector(apps))
        command(frontier,w.report,"5",#selector(report))
        command(frontier,w.activity,"6",#selector(activity))
        command(frontier,w.agents,"7",#selector(agents))
        command(frontier,"Google · Gmail","8",#selector(google))
        frontier.addItem(.separator())
        command(frontier,w.welcomeGuide,"i",#selector(welcomeGuide),shift:true)
        command(frontier,w.setUp,",",#selector(installBridge),shift:true)
        command(frontier,w.demo,"d",#selector(toggleTour),shift:true)
        NSApp.mainMenu = root
    }
    func validateMenuItem(_ item:NSMenuItem)->Bool {
        if item.action == #selector(toggleTour) {
            return window.attachedSheet == nil && shell.systemPrompt == nil && !shell.wallet &&
                !shell.frontierSetup && !shell.googleDisplay && !shell.models
        }
        if tour != nil {return item.action == #selector(pin)}
        return true
    }
    // Keep the working view alive, detached from the accessibility tree.
    // Closing the preview restores the very same document and its drafts.
    @objc func toggleTour() {
        if let savedWorkspace {
            tour?.stop()
            tour=nil
            window.contentView=savedWorkspace
            self.savedWorkspace=nil
            updateActivity()
            window.makeFirstResponder(shell.web)
            return
        }
        guard shell.systemPrompt == nil, window.attachedSheet == nil,
              !shell.wallet, !shell.frontierSetup, !shell.googleDisplay, !shell.models,
              let entry=FrontierTour(locale:shell.locale,close:{ [weak self] in
                  if self?.tour != nil {self?.toggleTour()}
              }) else {return}
        shell.setSmall(false)
        savedWorkspace=window.contentView
        tour=entry
        updateActivity()
        window.contentView=NSHostingView(rootView:DemoCanvas(tour:entry))
        if NSApp.activationPolicy() == .regular {present()}
    }
    @objc private func apps() {present();shell.open(.apps)}
    @objc private func report() {present();shell.open(.report)}
    @objc private func welcomeGuide() {present();shell.startGuide()}
    @objc private func agents() {present();shell.open(.agents)}
    @objc private func activity() {present();shell.open(.activity)}
    @objc private func google() {
        present()
        if shell.authenticated && !shell.models && !shell.wallet && !shell.frontierSetup {shell.open(.mail)}
    }
    @objc private func installBridge() {
        present()
        if shell.guide==nil && !shell.wallet && !shell.models && !shell.googleDisplay { shell.frontierSetup = true }
    }
    @objc private func exportBOS() { BOSBoot.active?.backup() }
    @objc private func switchBOS() { BOSBoot.active?.change() }
    @objc private func modelPanel() {present();if shell.authenticated {shell.models = true}}
    @objc private func nativeDay() {present();shell.desk.show(.day)}
    @objc private func nativeWork() {present();shell.desk.show(.work,dock:true)}
    @objc private func nativeChat() {present();shell.desk.show(.chat)}
    @objc private func home() {present();shell.open(.dashboard)}
    @objc private func plan() {present();shell.open(.plan)}
    @objc private func chat() {present(small:shell.compact);shell.open(.team)}
    @objc private func pilot() {present(small:shell.compact);shell.open(.pilot)}
    @objc private func pin() {if window.isVisible {window.performClose(nil)}}
    @objc private func desktop() {present()}
    @objc private func small() {if shell.compact {present()} else {miniChat()}}
    @objc private func more() {shell.web.pageZoom = min(1.75,shell.web.pageZoom + 0.1)}
    @objc private func less() {shell.web.pageZoom = max(0.8,shell.web.pageZoom - 0.1)}
}
private extension CGRect {
    var center:NSPoint {NSPoint(x:midX,y:midY)}
}
