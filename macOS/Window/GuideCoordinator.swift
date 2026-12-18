import Foundation
import AppKit
import Security
import CryptoKit

enum GuidePage:Int,CaseIterable,Identifiable,Sendable {
    case domain, apps, sync
    var id:Int {rawValue}
    var icon:String {switch self{case .domain:"globe";case .apps:"square.grid.2x2";case .sync:"bubble.left.and.bubble.right"}}
}
struct GuideStart:Identifiable,Sendable {
    enum Mode {case create,resume,review}
    let id=UUID()
    var profile:String?
    var mode:Mode = .review
    var step:GuidePage?
}
enum AddressChoice:String,CaseIterable,Codable {
    case register,existing,local
    var icon:String {switch self{case .register:"plus.circle";case .existing:"link";case .local:"desktopcomputer"}}
}
struct GuidePlan:Codable,Equatable {
    var choice:AddressChoice
    var domain:String
    static func make(_ choice:AddressChoice,_ field:String)->Self? {
        if choice == .local {return .init(choice:.local,domain:"")}
        guard let host=BOSSite.company(field)?.host,
              !["local","internal","invalid","test","example","localhost","lan","onion","home","arpa"].contains(String(host.split(separator:".").last ?? "")) else{return nil}
        return .init(choice:choice,domain:host)
    }
    // No workspace cookies, OAuth state, redirects or DNS changes. A positive
    // result proves only that the public bOS health endpoint answered.
    static func valid(_ response:URLResponse,_ bytes:Data,at expected:URL)->Bool {
        guard response.url==expected,(response as? HTTPURLResponse)?.statusCode==200,bytes.count<512,
              let data=try? JSONSerialization.jsonObject(with:bytes) as? [String:Any],
              let ready=data["ready"] as? NSNumber,CFGetTypeID(ready)==CFBooleanGetTypeID(),ready.boolValue,
              data["workspace"] as? String=="bOS" else{return false}
        return true
    }
    func probe() async -> Bool {
        guard choice == .existing,Self.make(.existing,domain)==self,
              let url=BOSSite.company(domain)?.appending(path:"_health") else{return false}
        let session=NoRedirect.ephemeral()
        defer{session.invalidateAndCancel()}
        do {
            let request=URLRequest(url:url,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:10)
            let (stream,response)=try await session.bytes(for:request)
            guard response.expectedContentLength<512 else{return false}
            var data=Data()
            for try await b in stream {
                guard data.count<511 else{return false}
                data.append(b)
            }
            return Self.valid(response,data,at:url)
        } catch {return false}
    }
}

// Progress contains only an opaque per-seat key and a navigation index. Store
// the optional domain plan exclusively in this Mac's unlocked Keychain.
struct GuideStore {
    let key:String
    private let defaults:UserDefaults
    init(profile:String,seat:String,origin:String,defaults:UserDefaults = .standard){
        key="bOS.guide.1."+SHA256.hash(data:Data([origin,seat,profile].joined(separator:"|").utf8)).map{String(format:"%02x",$0)}.joined()
        self.defaults=defaults
    }
    var done:Bool {defaults.bool(forKey:key+".complete")}
    var page:GuidePage {GuidePage(rawValue:defaults.integer(forKey:key)) ?? .domain}
    func save(_ step:GuidePage){defaults.set(step.rawValue,forKey:key)}
    func finish(){defaults.set(true,forKey:key+".complete")}
    #if BOS_TEST
    private static var plans=[String:GuidePlan]()
    #else
    private var query:[String:Any] {[
        kSecClass as String:kSecClassGenericPassword,
        kSecAttrService as String:"app.workspace.bos.standalone.onboarding.v1",
        kSecAttrAccount as String:key,kSecAttrSynchronizable as String:false
    ]}
    #endif
    func plan()->GuidePlan?{
        #if BOS_TEST
        return Self.plans[key]
        #else
        guard defaults.bool(forKey:key+".planned") else{return nil}
        var q=query,item:CFTypeRef?
        q[kSecReturnData as String]=true;q[kSecMatchLimit as String]=kSecMatchLimitOne
        guard SecItemCopyMatching(q as CFDictionary,&item)==errSecSuccess,let data=item as? Data,
              let plan=try? JSONDecoder().decode(GuidePlan.self,from:data),GuidePlan.make(plan.choice,plan.domain)==plan else{return nil}
        return plan
        #endif
    }
    func remember(_ plan:GuidePlan)->Bool{
        guard GuidePlan.make(plan.choice,plan.domain)==plan else{return false}
        #if BOS_TEST
        Self.plans[key]=plan
        return true
        #else
        if plan.choice == .local {
            if defaults.bool(forKey:key+".planned"){
                let r=SecItemDelete(query as CFDictionary)
                guard r==errSecSuccess || r==errSecItemNotFound else{return false}
            }
            defaults.removeObject(forKey:key+".planned")
            return true
        }
        guard let data=try? JSONEncoder().encode(plan) else{return false}
        let values=[kSecValueData as String:data]
        var result=SecItemUpdate(query as CFDictionary,values as CFDictionary)
        if result==errSecItemNotFound{
            var q=query
            q[kSecValueData as String]=data
            q[kSecAttrLabel as String]="Workspace bOS · Domain"
            q[kSecAttrAccessible as String]=kSecAttrAccessibleWhenUnlockedThisDeviceOnly
            result=SecItemAdd(q as CFDictionary,nil)
        }
        guard result==errSecSuccess else{return false}
        defaults.set(true,forKey:key+".planned")
        return true
        #endif
    }
}

enum WorkPlugin:String,CaseIterable,Identifiable {
    case gmail,calendar="google-calendar",drive="google-drive",github,cloudflare,slack
    case icloudMail="icloud-mail",icloudCalendar="icloud-calendar",sharepoint,outlook="outlook-email",ads="ads-manager"
    var id:String {rawValue}
    var link:URL {URL(string:"https://chatgpt.com/plugins/"+rawValue)!}
    var title:String {
        switch self {
        case .gmail:"Gmail"
        case .calendar:"Google Calendar"
        case .drive:"Google Drive"
        case .github:"GitHub"
        case .cloudflare:"Cloudflare"
        case .slack:"Slack"
        case .icloudMail:"iCloud Mail"
        case .icloudCalendar:"iCloud Calendar"
        case .sharepoint:"SharePoint"
        case .outlook:"Outlook Email"
        case .ads:"ChatGPT Ads Manager"
        }
    }
    var symbol:String {
        switch self {
        case .gmail,.icloudMail,.outlook:"envelope"
        case .calendar,.icloudCalendar:"calendar"
        case .drive,.sharepoint:"folder"
        case .github:"chevron.left.forwardslash.chevron.right"
        case .slack:"bubble.left.and.bubble.right"
        case .cloudflare:"cloud"
        case .ads:"chart.bar"
        }
    }
}

extension WindowBridge {
    var mayGuide:Bool {
        authenticated && !offline && !station.restricted && !desk.restricted &&
            desk.account != nil && AstraAddress.validSeat(station.seatID)
    }
    func presentWelcomeIfNeeded(){
        guard let pending=autoGuide,let profile=pending.profile,mayGuide,
              pending.mode != .create || station.owner else{return}
        autoGuide=nil
        let store=GuideStore(profile:profile,seat:station.seatID,origin:BOSSite.shared.identifier)
        guard pending.mode == .create || !store.done else{return}
        guide=pending
    }
    func startGuide(profile:String?=nil,mode:GuideStart.Mode = .review,step:GuidePage?=nil){
        guard mayGuide,!wallet,!googleDisplay,!models else{toast(authenticated ? .permission:.signIn);return}
        guard guide==nil else{return}
        guard profile==nil || chatProfile==nil || profile==chatProfile else{toast(.permission);return}
        let start=GuideStart(profile:profile ?? chatProfile,mode:mode,step:step)
        if frontierSetup {nextGuide=start;frontierSetup=false}
        else {guide=start}
    }
    func resumeGuide(){
        defer{nextGuide=nil}
        guard let start=nextGuide,mayGuide else{return}
        guide=start
    }
    func verifyGuide(_ route:GuideStart,seat:String) async -> Bool{
        guard guide?.id==route.id,mayGuide,let account=desk.account,station.seatID==seat,
              await account.current(),let pair=try? await account.status(),pair.seat==seat,
              pair.owner==station.owner,pair.restricted != true,!pair.owner || pair.pinned==true,
              desk.account===account,guide?.id==route.id,mayGuide else{return false}
        return true
    }
}

@MainActor final class GuideModel:ObservableObject {
    @Published var page:GuidePage
    @Published var choice:AddressChoice = .register
    @Published var field=""
    @Published var who=WorkIdentity()
    @Published var status=WorkIdentity()
    @Published var bridge:FrontierLink?
    @Published var loading=false
    @Published var working=false
    @Published var checking=false
    @Published var linking=false
    @Published var health:Bool?
    @Published var issue:String?
    @Published var level:WorkPlugin?
    @Published var copied=false
    @Published var opened=false
    @Published var lastChecked:Date?
    @Published var authorized=false
    private var expected:String?
    private weak var shell:WindowBridge?
    private var pendingRefresh=false
    private var store:GuideStore?
    private let route:GuideStart
    private let seat:String
    private(set) var owner:Bool
    var steps:[GuidePage]{owner ? [.domain,.apps,.sync]:[.apps,.sync]}
    var plan:GuidePlan? {GuidePlan.make(choice,field)}
    var connected:Int {status.connectors?.values.filter{$0=="available"}.count ?? 0}
    var ready:Bool {authorized && status.hasSuite && bridge == .linked && who.owner==status.owner}
    var busy:Bool {working || linking}
    var accepted:Bool {choice == .local || plan != nil}
    var canContinue:Bool {
        if page == .sync {return ready && !loading && !busy}
        return !linking && authorized && (page != .domain || accepted)
    }
    init(_ shell:WindowBridge,_ route:GuideStart) {
        self.shell=shell;self.route=route;seat=shell.station.seatID
        expected=route.profile;owner=shell.station.owner
        page=route.step ?? (shell.station.owner ? .domain:.apps)
        if !shell.station.owner && page == .domain {page = .apps}
    }
    #if BOS_TEST
    init(sample:GuidePage,choice:AddressChoice = .register,owner:Bool=true) {
        route=GuideStart(step:sample);seat=String(repeating:"a",count:64)
        self.owner=owner;self.choice=choice;page=sample;authorized=true
        let profile=String(repeating:"b",count:24)
        who=WorkIdentity(signedIn:true,email:"owner@example.test",owner:profile,access:owner ? .create:.join)
        status=WorkIdentity(signedIn:true,owner:profile,thread:UUID().uuidString,count:4,installed:["bos-work","bos-connect"],connectors:["gmail":"available","google-drive":"unknown","google-calendar":"limited","cloudflare":"disabled"])
        self.bridge = .linked
        if choice == .existing {field="team.example.test"}
    }
    #endif
    func start() async {
        #if BOS_TEST
        StartupPreview.activeGuide=self
        #endif
        await check(create:route.mode == .create)
    }
    func failed(_ error:String) {
        authorized=false;who=WorkIdentity();status=WorkIdentity();issue=error
        bridge=nil;field="";health=nil;level=nil;lastChecked=nil
    }
    private func verify() async -> Bool{
        guard !Task.isCancelled,let shell,await shell.verifyGuide(route,seat:seat) else{return false}
        return true
    }
    func check(create:Bool=false) async {
        guard let shell,shell.guide?.id==route.id,!linking else{return}
        guard !loading else{pendingRefresh=true;return}
        loading=true
        defer{
            loading=false;working=false
            if pendingRefresh {pendingRefresh=false;Task {await check()}}
        }
        guard await verify() else{failed("seat");return}
        #if BOS_TEST
        let identity=StartupPreview.fixture
        #else
        let identity=await Task.detached {WorkSetup.call()}.value
        #endif
        guard identity.canJoin,let profile=identity.owner else{failed("profile");return}
        guard expected==nil || expected==profile,await verify() else{failed("changed");return}
        expected=profile;who=identity;authorized=true;issue=nil
        owner=shell.station.owner && identity.canCreate
        if !owner && page == .domain {page = .apps}
        if store==nil {
            let save=GuideStore(profile:profile,seat:seat,origin:BOSSite.shared.identifier)
            store=save
            if owner {
                if let old=save.plan(){choice=old.choice;field=old.domain}
                else if BOSSite.localURL(shell.origin.absoluteString)==nil,let host=shell.origin.host {
                    choice = .existing;field=host
                }else if save.page != .domain {choice = .local}
            }
            if route.step==nil && !save.done && steps.contains(save.page) {page=save.page}
        }
        if create && shell.guideRun==nil {
            let lang=shell.words
            shell.guideRunID=route.id
            let team = !owner || BOSSite.localURL(shell.origin.absoluteString)==nil
            shell.guideRun=Task {await WorkSetup.prepare(profile,words:lang,team:team)}
        }
        if let active=shell.guideRun {
            let run=shell.guideRunID
            working=true
            let prepared=await active.value
            if shell.guideRunID==run {shell.guideRun=nil;shell.guideRunID=nil}
            guard await verify() else{return}
            working=false;issue=prepared.error
            if prepared.error=="changed" {failed("changed");return}
        }
        #if BOS_TEST
        let report=StartupPreview.fixture
        let link=FrontierLink.linked
        #else
        let report=await Task.detached {WorkSetup.call(profile:profile,connections:true)}.value
        let link=await Task.detached {FrontierInstaller().state(.codex)}.value
        #endif
        guard report.signedIn==true,report.owner==profile,await verify() else{failed(report.error ?? "changed");return}
        guard await verify() else{return}
        status=report;bridge=link
        if report.hasSuite && link == .linked && issue != "uncertain" {issue=nil}
        if let code=report.issue {issue=code}
        lastChecked=report.connectors==nil ? nil:Date()
    }
    func onReturn(){
        guard !linking else{return}
        Task {await check()}
    }
    func go(_ next:GuidePage){
        guard steps.contains(next),!linking else{return}
        if page == .domain && next != .domain {
            guard let plan,let store,store.remember(plan) else{issue="storage";return}
            if issue=="storage" {issue=nil}
        }
        page=next;copied=false;store?.save(next)
    }
    func edited(){
        copied=false;opened=false;health=nil
        if issue=="storage" || issue=="browser" {issue=nil}
    }
    func probe() {
        guard let plan,!checking,plan.choice == .existing else{return}
        checking=true;health=nil
        Task {
            let outcome=await plan.probe()
            if self.plan==plan {health=outcome}
            checking=false
        }
    }
    func copyAddress(){
        guard owner,authorized,let plan,plan.choice != .local else{return}
        let board=NSPasteboard.general
        board.clearContents()
        copied=board.setString(plan.domain,forType:.string)
    }
    func openRegistrar(_ cloudflare:Bool){
        guard owner,authorized,choice == .register,plan != nil else{return}
        let url=cloudflare ? "https://dash.cloudflare.com/?to=/:account/registrar/register":"https://www.dynadot.com/domain/search"
        copyAddress()
        opened=NSWorkspace.shared.open(URL(string:url)!)
        if !opened {issue="browser"}
    }
    func openPlugin(_ item:WorkPlugin){
        guard authorized else{return}
        level=item
        if !NSWorkspace.shared.open(item.link){issue="browser"}
    }
    func finish(){
        guard canContinue,let shell else{return}
        if page == .domain {go(.apps);return}
        if page == .apps {go(.sync);return}
        guard let owner=expected,let id=status.thread,
              !shell.desk.work.sending,!shell.desk.work.loading else{issue="busy";return}
        linking=true
        Task { [self,shell] in
            guard await verify() else{linking=false;failed("seat");return}
            shell.desk.install(owner:owner,thread:id){[weak self,weak shell] ok in
                guard let self,let shell,shell.guide?.id==self.route.id else{return}
                self.linking=false
                guard ok else{self.issue="chat";return}
                self.store?.finish()
                shell.guide=nil
            }
        }
    }
    func routeTo(_ intent:WindowBridge.Intent){
        guard let shell,!linking,shell.guide?.id==route.id else{return}
        if intent == .services {
            guard owner,authorized else{return}
            if page == .domain {go(.apps);if page == .domain {return}}
        }
        shell.guide=nil
        shell.desk.hide()
        shell.open(intent)
    }
    func signIn() {
        if let app=ChatGPTInstaller().present{
            Task {do {try await WorkSetup.open(app)}catch{issue="browser"}}
        }else {NSWorkspace.shared.open(ChatGPTInstaller.official)}
    }
}
