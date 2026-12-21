import SwiftUI
import AppKit

/// Personal links are ACL-scoped projections. Messages and drafts never
/// enter an internal thread, the assistant, the pasteboard or local storage.
struct ChatOrigin:Decodable,Identifiable,Equatable {
    enum Service:String,Decodable {
        case telegram,slack
        var label:String {self == .telegram ? "Telegram":"Slack"}
        var symbol:String {self == .telegram ? "paperplane.fill":"number"}
    }
    let provider:Service,room:String,epoch:String,version:Int,name:String,group:Bool
    let to:NativeTarget?,at:Int64?,preview:String?,unread:Int?,hidden:Bool?
    var id:String {provider.rawValue+"."+epoch+"."+room}
    var valid:Bool {
        guard version>=0,!name.isEmpty,to?.valid != false else{return false}
        switch provider {
        case .telegram:
            return [room,epoch].allSatisfy{$0.utf8.count==48 && $0.utf8.allSatisfy{(48...57).contains($0)||(97...102).contains($0)}}
        case .slack:
            return UUID(uuidString:epoch) != nil && room.range(of:"^[CGD][A-Z0-9]{4,30}$",options:.regularExpression) != nil
        }
    }
    func link(_ target:NativeTarget?,hidden hide:Bool)->[String:Any] {
        var args:[String:Any]=["provider":provider.rawValue,"room":room,"epoch":epoch,"version":version,"hidden":hide]
        if let target {args["to"]=target.json}else{args["to"]=NSNull()}
        return args
    }
}
struct SourceDirectory:Decodable {
    let rows:[ChatOrigin]
    let telegram,slack:Bool?
    let trouble:[String]?
}
struct RemoteMessage:Identifiable,Equatable {
    let origin:ChatOrigin,remoteID:String,author:String,text:String,instant:Date,mine:Bool,edited:Bool
    var id:String {origin.id+"."+remoteID}
}
struct RemotePage {
    let lines:[RemoteMessage],write:Bool,external:Bool,display:String
    let readAt:Date
}
struct SourceSlack:Decodable {
    struct Room:Decodable {let id:String,archived:Bool,external:Bool}
    struct Post:Decodable {let ts,when,author,text:String,mine,edited:Bool,files:[String]}
    let room:Room,messages:[Post]
}
enum FeedItem:Identifiable {
    case internalPost(NativeLine,Date)
    case linked(RemoteMessage)
    var id:String{
        switch self {case .internalPost(let p,_):return "office."+p.id;case .linked(let p):return p.id}
    }
    var time:Date{
        switch self {case .internalPost(_,let date):return date;case .linked(let p):return p.instant}
    }
    var mine:Bool{
        switch self {case .internalPost(let p,_):return p.mine;case .linked(let p):return p.mine}
    }
    static func merge(_ team:[NativeLine],_ external:[RemoteMessage])->[FeedItem] {
        let parse=ISO8601DateFormatter(),whole=ISO8601DateFormatter()
        parse.formatOptions=[.withInternetDateTime,.withFractionalSeconds]
        let a=team.map{FeedItem.internalPost($0,parse.date(from:$0.at) ?? whole.date(from:$0.at) ?? .distantPast)}
        return (a + external.map{FeedItem.linked($0)}).sorted{$0.time<$1.time}
    }
}
@MainActor final class NativeSources:ObservableObject {
    @Published private(set) var rows:[ChatOrigin]=[]
    @Published private(set) var selected:ChatOrigin?
    @Published private(set) var feeds:[String:RemotePage]=[:]
    @Published private(set) var trouble=false
    @Published private(set) var loading=false
    @Published private(set) var writing=false
    @Published private(set) var updating=false
    @Published private(set) var uncertain=false
    @Published private(set) var slack:Bool?
    @Published var draft=""
    @Published var quote:RemoteMessage?
    private var target:NativeTarget?
    private var telegram=false,lastListPoll=Date.distantPast
    private var authorized=false
    private var drafts=[String:String]()
    private var nonce:(id:String,body:String,reply:String?,key:String)?
    private var readTask:Task<Void,Never>?,heartbeat:Task<Void,Never>?
    private var generation=UUID(),run=UUID()
    private weak var previous:Seat?
    private weak var user:Seat?
    var hasWork:Bool {writing || updating || !draft.isEmpty || quote != nil}
    var direct:RemotePage? {selected.flatMap{feeds[$0.id]}}
    var links:[ChatOrigin] {
        guard let target,authorized else{return []}
        return rows.filter{$0.to==target && $0.hidden != true}
    }
    var shared:[RemoteMessage] {links.flatMap{feeds[$0.id]?.lines ?? []}}
    func start(_ value:Seat, activity:WindowActivity) {
        if previous !== value {reset();previous=value}
        user=value
        heartbeat?.cancel()
        refresh(force:true)
        heartbeat=Task { [weak self] in
            while !Task.isCancelled {
                do{try await activity.nextRead(after:11)}catch{return}
                guard let self else{return}
                self.refresh()
            }
        }
    }
    private func cancel() {
        generation=UUID();readTask?.cancel();readTask=nil;loading=false
    }
    private func saveDraft(){
        if let selected {drafts[selected.id]=draft.isEmpty ? nil:draft}
    }
    func suspend(){
        saveDraft();cancel();heartbeat?.cancel();heartbeat=nil;user=nil;run=UUID()
        rows=[];selected=nil;feeds=[:];target=nil;authorized=false;slack=nil
        trouble=false;writing=false;updating=false;uncertain=false;draft="";quote=nil
    }
    func reset(){
        suspend();previous=nil;telegram=false;lastListPoll = .distantPast;drafts.removeAll();nonce=nil
    }
    func focus(_ to:NativeTarget?){
        saveDraft();cancel();feeds=[:];target=to;authorized=false;selected=nil
        draft="";quote=nil;uncertain=false
        if to==nil {refresh(force:true)}
    }
    func denyInternal() {
        guard target != nil else{return}
        authorized=false;cancel();feeds=[:]
    }
    func permit(_ to:NativeTarget) {
        if to==target && !authorized {authorized=true;refresh(force:true)}
    }
    func select(_ origin:ChatOrigin,reply:RemoteMessage?=nil){
        guard rows.contains(where:{$0.id==origin.id && $0.hidden != true}) else{return}
        saveDraft();cancel();feeds=[:];target=nil;authorized=false;selected=origin
        draft=drafts[origin.id] ?? "";quote=reply?.origin.id==origin.id ? reply:nil;uncertain=false
        refresh(force:true)
    }
    private func read(_ origin:ChatOrigin,seat:Seat) async throws -> RemotePage {
        switch origin.provider {
        case .telegram:
            let b:TelegramBrief=try await seat.native(.telegram,["action":"sync","room":origin.room])
            guard b.enabled,b.linked,let found=b.rooms.first(where:{$0.id==origin.room && $0.epoch==origin.epoch}) else{throw LinkError.changed}
            let posts=(b.lines ?? []).map{RemoteMessage(origin:origin,remoteID:$0.id,author:$0.author,text:$0.text,
                instant:Date(timeIntervalSince1970:Double($0.at)/1000),mine:$0.mine,edited:$0.edited)}
            return RemotePage(lines:posts,write:found.write,external:false,display:"@"+(b.bot ?? ""),readAt:Date())
        case .slack:
            let b:SourceSlack=try await seat.native(.slack,["action":"room","stamp":origin.epoch,"channel":origin.room])
            guard b.room.id==origin.room else{throw LinkError.changed}
            let f=ISO8601DateFormatter(),whole=ISO8601DateFormatter()
            f.formatOptions=[.withInternetDateTime,.withFractionalSeconds]
            let posts=b.messages.compactMap{m->RemoteMessage? in
                guard let at=f.date(from:m.when) ?? whole.date(from:m.when) else{return nil}
                return RemoteMessage(origin:origin,remoteID:m.ts,author:m.author,text:m.text.isEmpty ? m.files.joined(separator:", "):m.text,
                                     instant:at,mine:m.mine,edited:m.edited)
            }
            return RemotePage(lines:posts,write:!b.room.archived,external:b.room.external,display:origin.name,readAt:Date())
        }
    }
    func refresh(force:Bool=false){
        guard let user,!writing,!updating,force || !loading else{return}
        cancel();loading=true
        let version=generation
        readTask=Task {
            defer {if version==generation {loading=false}}
            do {
                // Refresh new bot messages while looking at the list. The
                // directory still independently verifies access on each read.
                if telegram,selected==nil,!authorized || links.isEmpty,force || Date().timeIntervalSince(lastListPoll)>18 {
                    lastListPoll=Date()
                    let _:TelegramBrief?=try? await user.native(.telegram,["action":"sync"])
                    guard !Task.isCancelled,self.user===user,generation==version else{return}
                }
                let result:SourceDirectory=try await user.native(.sources)
                guard !Task.isCancelled,self.user===user,generation==version else{return}
                let sources=result.rows.filter(\.valid)
                guard sources.count<=64,Set(sources.map(\.id)).count==sources.count else{throw LinkError.invalid}
                rows=sources;slack=result.slack;telegram=result.telegram==true
                let failed = !(result.trouble ?? []).isEmpty
                trouble=failed
                if !failed {
                    let keys=Set(rows.filter{$0.hidden != true}.map(\.id))
                    drafts=drafts.filter{keys.contains($0.key)}
                }
                if let old=selected {
                    selected=rows.first{$0.id==old.id && $0.hidden != true}
                    if selected==nil {draft="";quote=nil;uncertain=false;nonce=nil}
                }
                let visible=selected.map{[$0]} ?? links
                feeds=feeds.filter{key,_ in visible.contains{$0.id==key}}
                var complete=[String:RemotePage]()
                for source in visible {
                    if source.provider == .slack,!force,let cached=feeds[source.id],Date().timeIntervalSince(cached.readAt)<60 {
                        complete[source.id]=cached;continue
                    }
                    do {
                        let page=try await read(source,seat:user)
                        guard !Task.isCancelled,version==generation,self.user===user else{return}
                        complete[source.id]=page
                    }catch{
                        guard !Task.isCancelled,version==generation else{return}
                        trouble=true
                    }
                }
                guard !Task.isCancelled,version==generation else{return}
                feeds=complete
                if let quote,direct?.lines.contains(where:{$0.id==quote.id}) != true {self.quote=nil}
            }catch{
                if !Task.isCancelled && version==generation {
                    rows=[];feeds=[:];slack=nil;trouble=true
                    if let err=error as? LinkError,[.changed,.auth].contains(err) {
                        nonce=nil;selected=nil;draft="";quote=nil;drafts.removeAll()
                    }
                }
            }
        }
    }
    func link(_ row:ChatOrigin,to:NativeTarget?,hide:Bool=false) async -> Bool{
        guard let user,!writing,!updating,to?.valid != false,!hide || to==nil,rows.contains(row) else{return false}
        cancel();updating=true
        let stamp=run
        defer {if stamp==run {updating=false;refresh(force:true)}}
        do{
            let _:NativeAck=try await user.native(.sources,row.link(to,hidden:hide))
            guard stamp==run,self.user===user else{return false}
            feeds[row.id]=nil;rows.removeAll{$0.id==row.id}
            if selected?.id==row.id {saveDraft();selected=nil;quote=nil;draft=""}
            return true
        }catch{return false}
    }
    func send(approvedExternal:Bool=false){
        let body=draft.trimmingCharacters(in:.whitespacesAndNewlines)
        guard let user,let selected,let page=direct,page.write,!writing,!updating,!body.isEmpty,
              !page.external || approvedExternal,
              body.utf16.count <= (selected.provider == .telegram ? 4000:3000) else{return}
        cancel()
        let id=selected.id,ref=quote?.remoteID
        let key=nonce.flatMap{$0.id==id && $0.body==body && $0.reply==ref ? $0.key:nil} ?? UUID().uuidString.lowercased()
        nonce=(id,body,ref,key)
        var request:[String:Any]=["action":"send","id":key,"text":body]
        let route:NativeRoute
        switch selected.provider {
        case .telegram:
            request["room"]=selected.room;request["epoch"]=selected.epoch
            if let ref {request["reply"]=ref}
            route = .telegram
        case .slack:
            request["channel"]=selected.room;request["stamp"]=selected.epoch;request["external"]=page.external
            if let ref {request["root"]=ref}
            route = .slack
        }
        let stamp=run
        writing=true;uncertain=false
        Task {
            defer {if stamp==run {writing=false;refresh(force:true)}}
            do{
                let _:NativeAck=try await user.native(route,request)
                guard stamp==run,self.user===user else{return}
                drafts[id]=nil;nonce=nil;draft="";quote=nil
            }catch{if stamp==run {uncertain=true}}
        }
    }
}
