import AppKit
import Foundation
import SwiftUI
import WebKit
import Security

private enum SavedSite {
    static let query:[String:Any]=[
        kSecClass as String:kSecClassGenericPassword,
        kSecAttrService as String:"app.workspace.bos.standalone.server.v1",
        kSecAttrAccount as String:"selected",
        kSecAttrSynchronizable as String:false
    ]
    static func read()->URL? {
        guard UserDefaults.standard.bool(forKey:"serverSelected") else {return nil}
        var q=query,item:CFTypeRef?
        q[kSecReturnData as String]=true
        q[kSecMatchLimit as String]=kSecMatchLimitOne
        guard SecItemCopyMatching(q as CFDictionary,&item)==errSecSuccess,
              let data=item as? Data,let text=String(data:data,encoding:.utf8) else {return nil}
        return BOSSite.company(text)
    }
    static func select(_ target:URL?){
        var ok=false
        if let target {
            let val=[kSecValueData as String:Data(target.absoluteString.utf8)]
            let r=SecItemUpdate(query as CFDictionary,val as CFDictionary)
            ok=r==errSecSuccess
            if r==errSecItemNotFound {
                var q=query
                q[kSecValueData as String]=Data(target.absoluteString.utf8)
                q[kSecAttrLabel as String]="Workspace bOS · Server"
                q[kSecAttrAccessible as String]=kSecAttrAccessibleWhenUnlockedThisDeviceOnly
                ok=SecItemAdd(q as CFDictionary,nil)==errSecSuccess
            }
        }
        UserDefaults.standard.set(ok,forKey:"serverSelected")
    }
}
@MainActor final class BOSBoot:NSObject,ObservableObject,NSApplicationDelegate,NSWindowDelegate {
    static weak var active:BOSBoot?
    private let local:LocalService
    private var desktop:AstraDesktop?
    private var start:NSWindow?
    private var demo:FrontierTour?
    private var savedEntry:(NSView,NSRect)?
    func openDemo(){
        guard demo==nil,!workBusy,!busy,!local.running,desktop==nil,
              let win=start,let view=win.contentView,let frame=win.screen?.visibleFrame,
              let scene=FrontierTour(locale:language,close:{[weak self] in self?.closeDemo()}) else {return}
        savedEntry=(view,win.frame)
        demo=scene
        win.contentView=nil
        let width=min(1220,frame.width-32),height=min(864,frame.height-30)
        win.setFrame(NSRect(x:frame.midX-width/2,y:frame.midY-height/2,width:width,height:height),display:true)
        win.contentView=NSHostingView(rootView:DemoCanvas(tour:scene))
    }
    func closeDemo(){
        demo?.stop()
        demo=nil
        if let win=start,let (view,frame)=savedEntry {
            win.contentView=nil
            win.setFrame(frame,display:true)
            win.contentView=view
            savedEntry=nil
        }
    }
    func windowShouldClose(_ sender:NSWindow)->Bool {
        if demo != nil {closeDemo();return false}
        return true
    }
    private var destination:URL?
    private var exporting=false
    private var terminating=false
    @Published var busy=false
    @Published var failure:LaunchFault?
    @Published var language="uk"
    @Published var profile=WorkIdentity()
    @Published var workBusy=false
    @Published var downloading=false
    @Published var workWaiting=false
    private var prepareWork:String?
    var profileStored:Bool {FileManager.default.fileExists(atPath:local.folder.appending(path:"device-profile").path)}
    func detectProfile(launch:Bool=false){
        guard !workBusy,!busy,desktop==nil,demo==nil else {return}
        #if !BOS_TEST
        workBusy=true
        Task {
            defer {workBusy=false;downloading=false}
            let kit=ChatGPTInstaller()
            do {
                var installed=kit.present
                if installed==nil && launch {
                    downloading=true
                    installed=try await kit.install()
                    downloading=false
                }
                guard let target=installed else {profile=WorkIdentity(error:"missing");return}
                let result=await Task.detached {WorkSetup.call()}.value
                profile=result
                if result.active {workWaiting=false}
                else if launch {
                    workWaiting=true
                    try await WorkSetup.open(target)
                }
            }catch {profile=WorkIdentity(error:"download")}
        }
        #endif
    }
    func chooseAccount(){
        guard !workBusy,!busy,demo==nil else{return}
        guard let target=ChatGPTInstaller().present else{detectProfile(launch:true);return}
        workWaiting=true
        Task {do {try await WorkSetup.open(target)}catch{profile=WorkIdentity(error:"client")}}
    }
    func createWithChatGPT(company:String,rescue:String) {
        guard !busy,!workBusy,!stored,profile.canCreate,let owner=profile.owner,let email=profile.email else {return}
        #if !BOS_TEST
        workBusy=true
        Task {
            let current=await Task.detached {WorkSetup.call()}.value
            workBusy=false
            guard current.canCreate,current.owner==owner,current.email==email else {profile=current;return}
            prepareWork=owner
            run(["op":"init","company":company,"email":email,"password":rescue,"profile":owner])
        }
        #endif
    }
    func openExisting(automatic:Bool=false){
        guard !busy,!workBusy,stored,desktop==nil else{return}
        busy=true
        Task{
            let current=await Task.detached {WorkSetup.call()}.value
            busy=false
            guard current.canCreate,automatic || profile.owner==current.owner,
                  let owner=current.owner,let email=current.email else{profile=current;return}
            profile=current
            if profileStored {run(["op":"start","email":email,"profile":owner])}
            else {run(["op":"start"])}
        }
    }
    func restore(_ file:URL,passphrase:String){
        guard !busy,!workBusy,!stored,profile.canCreate else{return}
        busy=true
        Task {
            let current=await Task.detached {WorkSetup.call()}.value
            busy=false
            guard current.canCreate,current.owner==profile.owner else {profile=current;return}
            run(["op":"restore","path":file.path,"passphrase":passphrase])
        }
    }
    var stored:Bool {local.stored}
    private var w:ShellLanguage {desktop?.shell.words ?? ShellLanguage(language)}
    #if BOS_TEST
    init(testRoot:URL){
        local=LocalService(base:testRoot)
        super.init()
    }
    #else
    override init(){
        let base=FileManager.default.urls(for:.applicationSupportDirectory,in:.userDomainMask)[0]
        local=LocalService(base:base.appending(path:"Workspace bOS Standalone",directoryHint:.isDirectory))
        super.init()
    }
    #endif
    func message(_ issue:LaunchFault,_ w:ShellLanguage)->String{
        switch issue {
        case .port:return w("Локальний порт зайнято. Перевірте, чи bOS уже запущено в цьому профілі.","Локальный порт занят. Проверьте, запущен ли bOS в этом профиле.","Local port busy. Check whether bOS is running in this account.","היציאה המקומית תפוסה. יש לבדוק אם bOS כבר פועל בפרופיל הזה.")
        case .key:return w("Розблокуйте В’язку ключів і підтвердьте відкриття простору.","Разблокируйте Связку ключей и подтвердите доступ.","Unlock your Keychain and authorize bOS.","יש לפתוח את צרור המפתחות ולאשר גישה.")
        case .storage,.restore:return w("Перевірте доступ до файлів, особисту папку й фразу відновлення.","Проверьте доступ к файлам, личную папку и фразу восстановления.","Check file access, the private folder and recovery passphrase.","בדקו גישה לקבצים, לתיקייה הפרטית ולסיסמת השחזור.")
        case .closed:return w("Локальний сервер зупинився.","Локальный сервер остановлен.","The local service stopped.","השירות המקומי הופסק.")
        case .denied:return w("Потрібен вхід власника.","Требуется вход владельца.","Owner sign-in required.","נדרשת כניסת הבעלים.")
        default:return w("Не вдалося перевірити сервер. Звірте адресу й сертифікат.","Проверьте адрес и сертификат сервера.","Check the workspace address and TLS certificate.","בדקו את כתובת השרת ואת אישור האבטחה.")
        }
    }
    func applicationDidFinishLaunching(_ notification:Notification){
        Self.active=self
        NotificationCenter.default.addObserver(self,selector:#selector(quit),name:NSApplication.willTerminateNotification,object:nil)
        entryMenu()
        let win=NSWindow(contentRect:NSRect(x:0,y:0,width:492,height:660),styleMask:[.titled,.closable,.miniaturizable],backing:.buffered,defer:false)
        win.title="Workspace bOS"
        win.appearance=NSAppearance(named:.darkAqua)
        win.delegate=self
        win.contentView=NSHostingView(rootView:Setup(boot:self))
        win.isReleasedWhenClosed=false
        win.center()
        start=win
        win.makeKeyAndOrderFront(nil)
        NSApp.activate()
        let chooser=UserDefaults.standard.bool(forKey:"chooser") || NSEvent.modifierFlags.contains(.option)
        UserDefaults.standard.removeObject(forKey:"chooser")
        if !chooser,let site=SavedSite.read(){remote(site,automatic:true)}
        else if !chooser && stored{openExisting(automatic:true)}
        else{detectProfile()}
    }
    func application(_ sender:NSApplication,open urls:[URL]){
        guard BOSSite.isLaunch(urls),let win=start else {return}
        if win.isMiniaturized {win.deminiaturize(nil)}
        win.makeKeyAndOrderFront(nil)
        NSApp.activate()
    }
    private func entryMenu(){
        let root=NSMenu(),app=NSMenu(title:"Workspace bOS"),edit=NSMenu(title:"Edit")
        for menu in [app,edit] {
            let item=NSMenuItem()
            item.submenu=menu;root.addItem(item)
        }
        app.addItem(withTitle:"Quit Workspace bOS",action:#selector(NSApplication.terminate(_:)),keyEquivalent:"q")
        for (name,key,command) in [("Select All","a","selectAll:"),("Copy","c","copy:"),("Cut","x","cut:"),("Paste","v","paste:"),("Undo","z","undo:")]{
            edit.addItem(withTitle:name,action:Selector(command),keyEquivalent:key)
        }
        NSApp.mainMenu=root
    }
    @objc private func quit(){
        demo?.stop()
        terminating=true
        local.stop()
    }
    func windowWillClose(_ notification:Notification){
        if desktop==nil {NSApp.terminate(nil)}
    }
    func remote(_ target:URL,automatic:Bool=false){
        guard !busy,!local.running,desktop==nil else {return}
        busy=true;failure=nil
        Task {
            let current=await Task.detached {WorkSetup.call()}.value
            guard current.canJoin,automatic || current.owner==profile.owner else {busy=false;profile=current;return}
            profile=current
            let session=NoRedirect.ephemeral()
            defer{session.invalidateAndCancel()}
            let req=URLRequest(url:target.appending(path:"_health"),cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:12)
            guard BOSSite.company(target.absoluteString)==target,let (data,r)=try? await session.data(for:req),
                  r.url==req.url,(r as? HTTPURLResponse)?.statusCode==200,data.count<512,
                  let meta=try? JSONSerialization.jsonObject(with:data) as? [String:Any],
                  meta["ready"] as? Bool == true,meta["workspace"] as? String=="bOS",BOSSite.shared.set(target)
                  else {busy=false;failure = .wrongHost;return}
            SavedSite.select(target)
            let shell=WindowBridge()
            shell.chatProfile=current.owner
            shell.autoGuide=GuideStart(profile:current.owner,mode:.resume)
            show(shell)
        }
    }
    func run(_ payload:[String:String]){
        guard !busy,!local.running,profile.canCreate else {return}
        if payload["op"]=="init" {
            guard profile.owner != nil,payload["profile"]==profile.owner,prepareWork==profile.owner else{return}
        }
        busy=true;failure=nil
        let restoring=payload["op"]=="restore"
        let resuming=payload["op"]=="start"
        if payload["op"] != "init" || payload["profile"]==nil {prepareWork=nil}
        if resuming,let owner=payload["profile"]{prepareWork=owner}
        let stream:FileHandle
        do {stream=try local.start(payload)}
        catch {busy=false;failure=error as? LaunchFault ?? .damaged;return}
        Task{
            do{
                try await local.responses(stream,restoring:restoring){reply in
                    if reply.backup==true,let destination=self.destination {
                        self.terminating=true
                        let alert=NSAlert()
                        alert.messageText=self.w("Копію збережено","Копия сохранена","Backup saved","הגיבוי נשמר")
                        alert.informativeText=destination.path
                        alert.runModal()
                        NSApp.terminate(nil)
                        return
                    }
                    let shell=try await LocalService.window(reply)
                    SavedSite.select(nil)
                    shell.chatProfile=self.profile.owner
                    if let profile=self.prepareWork,reply.cookie != nil {
                        shell.autoGuide=GuideStart(profile:profile,mode:resuming ? .resume:.create)
                    }
                    self.prepareWork=nil
                    self.show(shell)
                }
            }catch{
                guard !self.terminating else {return}
                self.busy=false
                self.failure=error as? LaunchFault ?? .damaged
                if let desktop=self.desktop {
                    desktop.shell.offline=true
                    let notice=NSAlert()
                    notice.messageText=self.message(self.failure!,self.w)
                    notice.informativeText=self.w("Відкрийте bOS повторно.","Откройте bOS снова.","Reopen bOS.","פתחו את bOS מחדש.")
                    notice.runModal()
                    if self.exporting {NSApp.terminate(nil)}
                }
            }
        }
    }
    private func show(_ shell:WindowBridge){
        let desk=AstraDesktop(shell)
        desktop=desk
        NSApp.delegate=desk
        desk.setup()
        start?.orderOut(nil);start=nil
        desk.present();shell.launch()
        busy=false
    }
    func change(){
        guard !exporting else {return}
        let q=NSAlert()
        q.messageText=w("Змінити простір?","Сменить пространство?","Switch workspace?","להחליף סביבת עבודה?")
        q.informativeText=w("Збережіть чернетки. Застосунок закриється. Під час наступного запуску виберіть простір.","Сохраните черновики. После закрытия приложения выберите пространство при новом запуске.","Save any drafts. Quit now and choose a workspace on next launch.","שמרו טיוטות. היישום ייסגר ותוכלו לבחור סביבת עבודה בפתיחה הבאה.")
        q.addButton(withTitle:w.close);q.addButton(withTitle:w.cancel)
        guard q.runModal() == .alertFirstButtonReturn else {return}
        UserDefaults.standard.set(true,forKey:"chooser");NSApp.terminate(nil)
    }
    func backup(){
        guard local.running,!exporting,let desk=desktop else {return}
        let modal=NSAlert()
        guard desk.shell.authenticated,desk.shell.station.ready,desk.shell.station.owner else {
            modal.messageText=message(.denied,w);modal.runModal();return
        }
        modal.messageText=w("Резервна копія компанії","Резервная копия компании","Company backup","גיבוי החברה")
        modal.informativeText=w("Збережіть чернетки. Застосунок закриється. Запишіть у менеджері паролів окрему фразу від 20 символів. Гаманці потребують власних копій.",
            "Сохраните черновики. Приложение закроется. Сохраните отдельную фразу от 20 символов в менеджере паролей. Кошельки требуют отдельных копий.",
            "Save drafts first. The app will quit. Save a separate passphrase (20 or more characters) in your password manager. Back up wallets separately.",
            "שמרו טיוטות לפני הסגירה. שמרו במנהל הסיסמאות סיסמה נפרדת של לפחות 20 תווים. יש לגבות ארנקים בנפרד.")
        let first=NSSecureTextField(),second=NSSecureTextField()
        first.placeholderString=w("Фраза відновлення","Фраза восстановления","Recovery passphrase","סיסמת שחזור")
        second.placeholderString=w("Повторіть фразу","Повторите фразу","Confirm passphrase","אימות סיסמה")
        let fields=NSStackView(views:[first,second])
        fields.orientation = .vertical;fields.alignment = .leading;fields.spacing=10
        fields.frame=NSRect(x:0,y:0,width:340,height:70)
        first.widthAnchor.constraint(equalToConstant:340).isActive=true
        second.widthAnchor.constraint(equalToConstant:340).isActive=true
        first.nextKeyView=second
        modal.accessoryView=fields
        modal.addButton(withTitle:w("Вибрати папку","Выбрать папку","Choose folder","בחירת תיקייה"));modal.addButton(withTitle:w.cancel)
        modal.window.initialFirstResponder=first
        guard modal.runModal() == .alertFirstButtonReturn else {return}
        defer{first.stringValue="";second.stringValue=""}
        guard first.stringValue.trimmingCharacters(in:.whitespacesAndNewlines).unicodeScalars.count>=20,
              first.stringValue.utf16.count<=256, first.stringValue==second.stringValue else {
            let alert=NSAlert()
            alert.messageText=w("Фрази мають збігатися і містити від 20 до 256 символів.","Фразы должны совпадать и содержать от 20 до 256 символов.","Match both fields using 20–256 characters.","הסיסמאות חייבות להיות זהות ולכלול 20–256 תווים.")
            alert.runModal();return
        }
        let picker=NSOpenPanel()
        picker.canChooseDirectories=true;picker.canCreateDirectories=true;picker.canChooseFiles=false;picker.allowsMultipleSelection=false
        guard picker.runModal() == .OK,let dir=picker.url,desk.shell.authenticated,desk.shell.station.owner else {return}
        let folder=dir.appending(path:"Workspace bOS "+ISO8601DateFormatter().string(from:Date()).replacingOccurrences(of:":",with:"-"))
        let file=folder.appending(path:"Workspace.bos")
        do{
            try FileManager.default.createDirectory(at:folder,withIntermediateDirectories:false,attributes:[.posixPermissions:0o700])
            try local.export(file,passphrase:first.stringValue)
            destination=file;exporting=true
            desk.window?.orderOut(nil)
            desk.floating?.orderOut(nil)
        }catch{
            let alert=NSAlert()
            alert.messageText=message(.storage,w);alert.runModal()
        }
    }
}
#if !BOS_TEST
@main struct BOSApplication {
    @MainActor static func main(){
        signal(SIGPIPE,SIG_IGN)
        let app=NSApplication.shared,boot=BOSBoot()
        app.setActivationPolicy(.regular)
        app.delegate=boot
        withExtendedLifetime(boot){app.run()}
    }
}
#endif
