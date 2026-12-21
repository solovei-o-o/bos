import AppKit
import SwiftUI

@MainActor final class NativeDesk:ObservableObject {
    enum Page {case day, work, chat}
    enum Pace {case ready, rested, quiet}
    let activity:WindowActivity
    let work:WorkChannel
    let inbox:NativeMessenger
    init() {
        let state=WindowActivity()
        activity=state
        work=WorkChannel(activity:state)
        inbox=NativeMessenger(activity:state)
    }
    @Published var page:Page?
    @Published var docked=false
    @Published var pace:Pace?
    @Published var hint:WindowBridge.Intent?
    @Published private(set) var greeting:NativeReturn?
    @Published private(set) var snapshot:NativePulse?
    @Published private(set) var failed=false
    @Published private(set) var restricted=false
    @Published private(set) var loading=false
    @Published private(set) var selecting=false
    @Published private(set) var celebrating=false
    @Published private(set) var prompt:NativeReview?
    @Published private(set) var briefTime=Date.distantPast
    private(set) weak var account:Seat?
    private var seat=""
    private var epoch=UUID()
    private var welcome:Task<Void,Never>?
    private var reload:Task<Void,Never>?
    private var keep:Task<Void,Never>?
    private var watch:Task<Void,Never>?
    private var glow:Task<Void,Never>?
    private var keyMonitor:Any?
    private var lastInput=Date()
    private var lastMark=Date.distantPast
    private var hasActivated=false
    var style:String {greeting?.layout ?? "focus"}
    var quiet:Bool {pace == .quiet || greeting?.voice=="silent" || style=="detail"}
    var rested:Bool {pace == .rested}
    var resumePage:Page? {
        if page == .chat && (!inbox.draft.isEmpty || inbox.reply != nil || inbox.sources.hasWork) {return .chat}
        if !restricted && (work.delivery != nil || work.sending || page == .work) {return .work}
        return page == .chat ? .chat:nil
    }
    var expired:Bool {Date().timeIntervalSince(briefTime)>600}
    var canShowContext:Bool {snapshot?.allowContext==true && !expired && !restricted && !failed}

    func stop(){
        epoch=UUID()
        for task in [welcome,reload,keep,watch,glow] {task?.cancel()}
        if let keyMonitor {NSEvent.removeMonitor(keyMonitor)}
        keyMonitor=nil
        work.reset();inbox.reset()
        account=nil;seat="";greeting=nil;snapshot=nil;prompt=nil
        hint=nil;page=nil;pace=nil;celebrating=false;docked=false
        loading=false;failed=false;selecting=false;restricted=false
        lastInput=Date();lastMark = .distantPast;hasActivated=false
        briefTime = .distantPast
    }
    func start(_ source:Seat,_ station:Station,show:Bool) {
        stop()
        guard AstraAddress.validSeat(station.seatID) else{return}
        account=source;seat=station.seatID;restricted=station.restricted
        if show {page = .day}
        begin()
        // Local interactive events only. The key, coordinates, content and
        // the active document are deliberately never inspected or logged.
        keyMonitor=NSEvent.addLocalMonitorForEvents(matching:[.leftMouseDown,.keyDown,.scrollWheel]) { [weak self] event in
            if self?.activity.foreground == true {self?.engaged()}
            return event
        }
        watch=Task { [weak self,activity] in
            while !Task.isCancelled {
                do {try await activity.nextRead(after:25)}catch{return}
                guard let self,self.page != nil,self.account != nil else {continue}
                if Date().timeIntervalSince(self.lastInput)<1800 {self.refresh()}
            }
        }
    }
    func engaged(returned:Bool=false) {
        guard account != nil else {return}
        let now=Date(),absent=now.timeIntervalSince(lastInput)
        lastInput=now
        if absent>=1800 {
            // Do not displace a reply in progress, a meeting or a draft.
            if !work.sending && inbox.draft.isEmpty && !inbox.sources.hasWork && work.draft.isEmpty && NSApp.keyWindow?.attachedSheet == nil &&
                (returned || page == .day) {page = .day;docked=false}
            begin()
        }else if hasActivated && now.timeIntervalSince(lastMark)>150 {touch()}
    }
    private func begin(){
        guard let account else {return}
        welcome?.cancel()
        pace=nil;hasActivated=false
        let run=epoch
        welcome=Task {
            do {
                let arrival:NativeReturn=try await account.native(.arrival,["action":"arrive"])
                guard epoch==run,!Task.isCancelled else{return}
                greeting=arrival
                hasActivated=true
                touch()
            }catch{
                guard epoch==run,!Task.isCancelled else{return}
                failed=true
            }
        }
        refresh()
    }
    func applyConversation(_ g:DayGuide) {
        // Keep the opening summary stable while the guide writes its own
        // private preferences. Never mark a room or direct chat as read.
        greeting?.firstSetup = !g.setup
        greeting?.alias=g.preferences.alias
        greeting?.voice=g.preferences.voice
        greeting?.gentle=g.gentle
        greeting?.remaining=g.remaining
        greeting?.next=g.next?.title ?? g.choices.first?.title
        greeting?.together=g.rhythm.together
        greeting?.nextOverlap=nil
        if let v=g.rhythm.next,v.range.count==2 {
            greeting?.nextOverlap = .init(days:v.offset,start:v.range[0],end:v.range[1])
        }
        refresh()
    }
    func refreshAll(){if greeting==nil {begin()} else {refresh()}}
    private func touch(){
        guard let account,hasActivated,greeting?.recent==true,!selecting else {return}
        let run=epoch
        lastMark=Date()
        keep?.cancel()
        keep=Task {
            if let value:NativePreset=try? await account.native(.arrival,["action":"active"]),
               epoch==run,!Task.isCancelled,let old=greeting,value.revision>=old.revision {apply(value)}
        }
    }
    private func apply(_ value:NativePreset){
        greeting?.revision=value.revision;greeting?.layout=value.layout;greeting?.style=value.style
    }
    func choose(_ style:String){
        guard let account,let greeting,!selecting,["auto","focus","decisions","detail"].contains(style) else{return}
        let run=epoch
        selecting=true
        Task {
            _=await keep?.result
            guard epoch==run else{return}
            defer {if epoch==run {selecting=false}}
            do{
                let value:NativePreset=try await account.native(.arrival,["action":"style","style":style,
                    "revision":self.greeting?.revision ?? greeting.revision])
                if epoch==run {apply(value)}
            }catch{
                if epoch==run {failed=true;begin()}
            }
        }
    }
    func refresh(_ business:String?=nil){
        guard let account,!restricted else{return}
        if loading && business==nil {return}
        let area=business ?? snapshot?.intake?.area
        let run=epoch
        reload?.cancel();loading=true
        reload=Task {
            defer {if epoch==run && !Task.isCancelled {loading=false}}
            do {
                let value:NativePulse=try await account.native(.pulse(area))
                guard epoch==run,!Task.isCancelled else{return}
                guard value.seat==seat,value.version==1 else{stop();return}
                if let was=snapshot?.work?.doneDueToday,let done=value.work?.doneDueToday,done>was {cheer()}
                snapshot=value;briefTime=Date();failed=false
            }catch{
                if epoch==run && !Task.isCancelled {
                    snapshot=nil;failed=true
                    if let e=error as? LinkError,[.auth,.changed].contains(e){work.reset();inbox.reset()}
                }
            }
        }
    }
    func install(owner:String,thread:String,complete:@escaping @MainActor (Bool)->Void){
        guard let account,!restricted else {complete(false);return}
        inbox.hide()
        work.install(account,marker:seat,owner:owner,thread:thread){[weak self] ok in
            guard ok,let self,self.account===account,!self.restricted else {complete(false);return}
            self.docked=true;self.page = .work
            complete(true)
        }
    }
    func show(_ tab:Page,dock:Bool=false){
        guard let account else {return}
        docked=dock;page=tab
        if tab != .work {work.suspend()}
        if tab != .chat {inbox.hide()}
        if tab == .work && !restricted {work.open(account,marker:seat)}
        if tab == .chat {inbox.start(account)}
        if tab == .day {refreshAll()}
    }
    func hide(){page=nil;work.suspend();inbox.hide();hint=nil}
    func cheer(){
        glow?.cancel();celebrating=true
        glow=Task {
            do {try await Task.sleep(for:.seconds(2))}catch{return}
            celebrating=false
        }
    }
    func decide(_ review:NativeReview,open:Bool,shell:WindowBridge) {
        guard let account,prompt==nil,snapshot?.reviews.contains(where:{$0.id==review.id})==true,
              UUID(uuidString:review.id) != nil,let target=review.screen else{return}
        let run=epoch
        prompt=review
        Task {
            do {
                let _:NativeAck=try await account.native(.review,["action":"review","id":review.id,"decision":open ? "opened":"dismissed"])
                guard epoch==run else{return}
                prompt=nil;refresh()
                if open {shell.open(target)} else {cheer()}
            }catch{if epoch==run {prompt=nil;failed=true;refresh()}}
        }
    }
}

@MainActor final class NativeMessenger:ObservableObject {
    let sources=NativeSources()
    @Published private(set) var dialogs:[NativeDialog]=[]
    @Published private(set) var current:NativeDialog?
    @Published private(set) var lines:[NativeLine]=[]
    @Published private(set) var loading=false
    @Published private(set) var writing=false
    @Published private(set) var trouble=false
    @Published private(set) var more=false
    @Published private(set) var older=false
    @Published var reply:NativeLine?
    @Published var draft=""
    private var drafts=[NativeTarget:String]()
    private var run=UUID()
    private var request=UUID()
    private weak var seat:Seat?
    private var watch:Task<Void,Never>?
    private var load:Task<Void,Never>?
    private var sent:(target:NativeTarget,text:String,reply:String?,nonce:String)?
    private var arrived:String?
    private var active=false
    private let activity:WindowActivity
    init(activity:WindowActivity) {self.activity=activity}
    func hide(){
        sources.suspend()
        active=false;watch?.cancel();load?.cancel();loading=false
        if let current {drafts[current.to]=draft}
        dialogs=[];lines=[];current=nil;draft="";reply=nil;trouble=false
    }
    func reset(){
        hide()
        sources.reset()
        seat=nil;drafts.removeAll();sent=nil;arrived=nil;run=UUID()
        more=false;older=false;writing=false
    }
    func start(_ account:Seat) {
        if seat !== account {reset();seat=account}
        active=true
        sources.start(account,activity:activity)
        watch?.cancel()
        refresh()
        // The cursor is a change signal only. The list and history are
        // always loaded through the current, freshly validated seat.
        watch=Task { [weak self,weak account,activity] in
            let client=UUID()
            var cursor=""
            while !Task.isCancelled,let account,self?.active==true {
                do {try await activity.waitForUse()}catch{return}
                do {
                    let hint:NativeChange=try await account.native(.changes(client,cursor))
                    try Task.checkCancellation()
                    guard NativeChange.valid(hint.cursor) else{throw LinkError.invalid}
                    cursor=hint.cursor
                    // Batch typing hints without blocking a send in progress.
                    try await Task.sleep(for:.milliseconds(110))
                }catch{
                    if Task.isCancelled{return}
                    if let fault=error as? LinkError,[.auth,.changed].contains(fault) {
                        self?.reset()
                        self?.trouble=true
                        return
                    }
                    // Older offices provide regular reads only.
                    do {try await Task.sleep(for:.seconds(self?.current == nil ? 14:5))}catch{return}
                }
                // If a signal arrives while the current page is loading,
                // queue one fresh read instead of dropping the signal.
                do {
                    try await activity.waitForUse()
                    while self?.active==true && (self?.loading==true || self?.writing==true) {
                        try await Task.sleep(for:.milliseconds(300))
                        try await activity.waitForUse()
                    }
                }catch{return}
                guard !Task.isCancelled,self?.active==true else{return}
                self?.refresh()
            }
        }
    }
    func select(_ dialog:NativeDialog?) {
        guard !writing,!sources.writing else{return}
        sources.focus(dialog?.to)
        if let current {drafts[current.to]=draft}
        current=dialog;reply=nil;lines=[];older=false;arrived=nil
        draft=dialog.flatMap{drafts[$0.to]} ?? ""
        load?.cancel();loading=false
        refresh(list:dialog==nil)
    }
    func open(_ source:ChatOrigin,reply:RemoteMessage?=nil){
        guard !writing,!sources.writing else{return}
        if let current {drafts[current.to]=draft}
        load?.cancel();loading=false;current=nil;lines=[];draft="";self.reply=nil;older=false;arrived=nil
        sources.select(source,reply:reply)
    }
    func refresh(list:Bool=true,previous:Bool=false){
        guard let seat,active,!loading else{return}
        let token=run,selected=current?.to,before=previous ? lines.first?.seq:nil
        let id=UUID()
        request=id;loading=true
        load=Task {
            defer {if request==id {loading=false}}
            do {
                if list || selected==nil {
                    let list:NativeDialogs=try await seat.native(.dialogs)
                    guard token==run,active,!Task.isCancelled else{return}
                    dialogs=list.rows.filter{$0.to.valid};more=list.more
                }
                if let to=selected {
                    let data:NativeHistory=try await seat.native(.history(to,before))
                    guard token==run,active,!Task.isCancelled,current?.to==to else{return}
                    guard data.row.to==to else{throw LinkError.changed}
                    current=data.row
                    if previous {
                        let keys=Set(lines.map(\.id))
                        lines=Array((data.lines.filter{!keys.contains($0.id)}+lines).suffix(300))
                    }else if let first=data.lines.first,let index=lines.firstIndex(where:{$0.id==first.id}) {
                        lines=Array((Array(lines[..<index])+data.lines).suffix(300))
                    }else{lines=data.lines}
                    older=lines.count<300 && (previous ? data.older : lines.count>data.lines.count ? older:data.older)
                    if let quote=reply,!lines.contains(where:{$0.id==quote.id}){reply=nil}
                    if let at=dialogs.firstIndex(where:{$0.to==to}){dialogs[at]=data.row}
                    sources.permit(to)
                }
                trouble=false
            }catch{
                if token==run && !Task.isCancelled {
                    sources.denyInternal()
                    trouble=true;lines=[];dialogs=[];reply=nil
                    if let e=error as? LinkError,[.auth,.changed].contains(e){drafts.removeAll();current=nil;draft="";sent=nil}
                }
            }
        }
    }
    func seen(_ line:NativeLine) {
        guard let seat,let dialog=current,dialog.unread>0,active,NSApp.isActive,arrived != line.id,
              let window=NSApp.keyWindow,window.isVisible,window.occlusionState.contains(.visible),
              window.attachedSheet==nil,window.sheetParent==nil,
              lines.last?.id==line.id else{return}
        arrived=line.id
        Task {
            do{
                if let room=dialog.to.room {
                    let _:NativeAck=try await seat.native(.room(room),["action":"read","seq":line.seq])
                }else if let thread=dialog.thread {
                    let _:NativeAck=try await seat.native(.direct,["action":"read","kind":"chat","threadId":thread,"throughId":line.id])
                }
            }catch{if arrived==line.id {arrived=nil}}
        }
    }
    func submit(){
        let text=draft.trimmingCharacters(in:.whitespacesAndNewlines)
        guard !text.isEmpty,text.utf16.count<=4000,!writing,!trouble,let seat,let dialog=current,dialog.canWrite else{return}
        let to=dialog.to,quote=reply?.id
        let id=sent.flatMap{$0.target==to && $0.text==text && $0.reply==quote ? $0.nonce:nil} ?? UUID().uuidString.lowercased()
        sent=(to,text,quote,id)
        let token=run
        writing=true
        Task {
            defer{if token==run {writing=false}}
            do {
                if let room=to.room {
                    let _:NativeAck=try await seat.native(.room(room),["action":"send","id":id,"body":text,"reply":quote as Any? ?? NSNull()])
                }else if let recipient=to.peer,let revision=to.revision{
                    var body:[String:Any]=["action":"send","kind":"chat","recipientId":recipient,"recipientRevision":revision,"requestId":id,"body":text]
                    if let thread=dialog.thread {body["threadId"]=thread}
                    if let quote {body["reply"]=quote}
                    let _:NativeAck=try await seat.native(.direct,body)
                }else{throw LinkError.invalid}
                guard token==run else{return}
                drafts[to]=nil;sent=nil
                if current?.to==to {draft="";reply=nil;load?.cancel();loading=false;refresh()}
            }catch{if token==run {trouble=true}}
        }
    }
    func change(_ line:NativeLine,reaction:String?=nil){
        guard let seat,let current,active,!writing else{return}
        var body:[String:Any]=["action":"save","id":line.id,"to":current.to.json,"enabled":!line.saved]
        if let reaction {
            let mine=line.reactions.contains{$0.icon==reaction && $0.me}
            body=["action":"react","id":line.id,"to":current.to.json,"icon":mine ? NSNull() as Any:reaction as Any]
        }
        let token=run
        writing=true
        Task {
            defer {if token==run {writing=false}}
            do {
                let _:NativeAck=try await seat.native(.messenger,body)
                if token==run {refresh(list:false)}
            }catch{if token==run{trouble=true}}
        }
    }
}
