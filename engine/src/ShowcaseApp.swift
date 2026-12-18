import AppKit
import SwiftUI
import WebKit

@main @MainActor final class ShowcaseApp:NSObject,NSApplicationDelegate,NSWindowDelegate {
    private let demo=Exhibit()
    private var window:NSWindow?
    private static var keep:ShowcaseApp?
    static func main(){
        signal(SIGPIPE,SIG_IGN)
        let app=NSApplication.shared
        let runner=ShowcaseApp()
        Self.keep=runner
        app.delegate=runner
        #if BOS_REHEARSAL
        app.setActivationPolicy(.prohibited)
        #else
        app.setActivationPolicy(.regular)
        #endif
        app.run()
    }
    func applicationDidFinishLaunching(_ notification:Notification){
        let menu=NSMenu(),root=NSMenuItem(),edit=NSMenuItem(),product=NSMenu(title:"bOS Demo")
        root.submenu=product
        menu.addItem(root)
        product.addItem(withTitle:"Quit bOS Demo",action:#selector(NSApp.terminate(_:)),keyEquivalent:"q")
        let editing=NSMenu(title:"Edit")
        edit.submenu=editing
        menu.addItem(edit)
        for (title,action,key) in [("Cut",#selector(NSText.cut(_:)),"x"),("Copy",#selector(NSText.copy(_:)),"c"),("Paste",#selector(NSText.paste(_:)),"v"),("Select All",#selector(NSText.selectAll(_:)),"a")] {
            editing.addItem(withTitle:title,action:action,keyEquivalent:key)
        }
        NSApp.mainMenu=menu
        let frame=NSScreen.main?.visibleFrame ?? NSRect(x:0,y:0,width:1360,height:858)
        let size=NSSize(width:min(1650,frame.width-24),height:min(1060,frame.height-52))
        let win=NSWindow(contentRect:NSRect(origin:.zero,size:size),styleMask:[.titled,.closable,.miniaturizable,.resizable],backing:.buffered,defer:false)
        win.title="bOS Demo · Money Station"
        win.appearance=NSAppearance(named:.darkAqua)
        win.isReleasedWhenClosed=false
        win.contentMinSize=NSSize(width:860,height:595)
        win.isRestorable=false
        win.delegate=self
        win.contentView=NSHostingView(rootView:ShowcaseView(demo:demo))
        win.center()
        window=win
        demo.start()
        #if BOS_REHEARSAL
        win.isExcludedFromWindowsMenu=true
        win.ignoresMouseEvents=true
        win.orderBack(nil)
        Task {await rehearsal(demo,window:win)}
        #else
        win.makeKeyAndOrderFront(nil)
        NSApp.activate()
        #endif
    }
    func applicationShouldTerminateAfterLastWindowClosed(_ app:NSApplication)->Bool {true}
    func applicationWillTerminate(_ notification:Notification){demo.stop()}
}
