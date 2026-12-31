import AppKit
import Foundation

// Pipe handles belong exclusively to this signed desktop process. Markdown,
// DOM events and external URL handlers have no way to enter this interface.
@MainActor final class WorkChannel:ObservableObject {
    // The detached assistant observes only a coarse delivery state. It never
    // renders the account, prompt, response, employee or customer name.
    enum Delivery {case working, ready, uncertain}
    @Published private(set) var delivery:Delivery?
    private let activity:WindowActivity
    init(activity:WindowActivity){self.activity=activity}
    private var detached=false
    private var following=false
    func park(_ hidden:Bool) {
        detached=hidden
        if !hidden && !following {delivery=nil}
    }
    private func progressChanged(_ status:String?,active:Bool) {
        if active {
            following=true
            delivery = .working
        }else if following {
            following=false
            switch status {
            case "done":delivery = detached ? .ready:nil
            case "stopped":delivery=nil
            default:delivery = detached ? .uncertain:nil
            }
        }
    }
    @Published private(set) var topic=0
    @Published private(set) var lines:[WorkLine]=[]
    @Published private(set) var linked:Bool?
    @Published private(set) var error:String?
    @Published private(set) var loading=false
    @Published private(set) var sending=false
    @Published private(set) var live=false
    @Published private(set) var earlier=false
    @Published private(set) var progress:String?
    @Published private(set) var sample:WorkSample?
    @Published private(set) var brain:WorkBrain?
    @Published var persistent=false
    @Published var draft=""
    private var notes=[Int:String]()
    @Published private(set) var currentThread:String?
    private var workOwner:String?
    var sessionProfile:String?
    private var guided:(owner:String,thread:String,complete:@MainActor (Bool)->Void)?
    func refreshIfVisible(){
        guard watch != nil,NSApp.isActive,instance != nil,!loading else{return}
        request("view")
    }
    func openChatGPT() async {
        guard let id=currentThread,let owner=workOwner,let account=seat,linked==true else{return}
        let marker=generation, selected=topic
        let current=await Task.detached {WorkSetup.call()}.value
        guard generation==marker,selected==topic,id==currentThread,linked==true else{return}
        guard current.canJoin,current.owner==owner,await account.current(),let state=try? await account.status(),
              state.seat==pin,state.restricted != true,generation==marker,selected==topic,id==currentThread,
              let app=ChatGPTInstaller().present else {
            if generation==marker && selected==topic {locked("changed")}
            return
        }
        do {try await WorkSetup.open(app,thread:id)}catch{self.error="unverified"}
    }
    // Only a native, user-confirmed button can bind the installation conversation.
    // Keep the request tied to the verified setup profile, thread and workspace.
    func install(_ seat:Seat,marker:String,owner:String,thread:String,complete:@escaping @MainActor (Bool)->Void){
        guard !sending,!loading,AstraAddress.validSeat(marker),UUID(uuidString:thread) != nil,
              owner.range(of:"^[a-f0-9]{24}$",options:.regularExpression) != nil else{complete(false);return}
        if self.seat !== seat || pin != marker {
            reset()
            self.seat=seat;pin=marker
        }
        if topic != 3 {
            notes[topic]=draft;draft=notes[3] ?? "";topic=3
            lines=[];live=false;earlier=false;previous=nil;linked=nil;currentThread=nil;workOwner=nil
        }
        guided=(owner,thread,complete)
        open(seat,marker:marker)
    }
    private func endGuide(_ ok:Bool){
        let callback=guided?.complete
        guided=nil
        callback?(ok)
    }
    private var previous:String?
    private var instance:Process?
    private var sendTo:FileHandle?
    private var generation=UUID()
    private var serial=0
    private var pin=""
    private var view=""
    private var inFlight:String?
    private var followUp=false
    private var deadline:Task<Void,Never>?
    private var watch:Task<Void,Never>?
    private weak var seat:Seat?

    func open(_ seat:Seat,marker:String) {
        guard AstraAddress.validSeat(marker) else {return}
        if self.seat !== seat || pin != marker {
            reset()
            self.seat=seat
            pin=marker
        }
        if instance==nil {start()}
        else if !loading {request("view")}
        watch?.cancel()
        watch=Task { [weak self,activity] in
            while !Task.isCancelled {
                do {
                    try await Task.sleep(for:.seconds(self?.sending==true || self?.live==true ? 3:8))
                    try await activity.waitForUse(inFlight:self?.sending==true || self?.live==true)
                }catch{return}
                guard let self,self.instance != nil,!self.loading else {continue}
                // Complete an existing turn for the detached delivery badge.
                if self.activity.foreground || self.sending || self.live {self.request("view")}
            }
        }
    }
    func suspend() {
        watch?.cancel()
        watch=nil
        if !sending && !loading {closeTransport();lines=[];linked=nil;error=nil}
    }
    func reset() {
        closeTransport()
        detached=false;following=false;delivery=nil
        seat=nil;pin="";topic=0;notes.removeAll();draft="";previous=nil
        linked=nil;error=nil;lines=[];earlier=false
        live=false;sending=false;progress=nil;sample=nil
    }
    private func closeTransport(){
        generation=UUID()
        brain=nil;persistent=false
        currentThread=nil;workOwner=nil
        endGuide(false)
        deadline?.cancel();deadline=nil;watch?.cancel();watch=nil
        loading=false;followUp=false;inFlight=nil;view=""
        let p=instance
        instance=nil
        try? sendTo?.close()
        sendTo=nil
        // EOF lets the transport interrupt only turns created by this panel.
        if let p {
            DispatchQueue.global().asyncAfter(deadline:.now()+4) {if p.isRunning {p.terminate()}}
        }
    }
    private func locked(_ issue:String) {
        let sticky=["changed","locked","signedOut","unverified","policy"].contains(issue)
        closeTransport()
        lines=[];linked=nil;live=false;sending=false;sample=nil;progress=nil
        if sticky {draft="";previous=nil;notes.removeAll();following=false;delivery=nil}
        else {progressChanged(nil,active:false)}
        error=issue
    }
    private func start(){
        guard instance==nil,seat != nil else {return}
        let url=Bundle.main.bundleURL.appendingPathComponent("Contents")
        let program=url.appendingPathComponent("Helpers/node")
        #if BOS_TEST
        let script=url.appendingPathComponent("Resources/chat-fixture.mjs")
        #else
        let script=url.appendingPathComponent("Resources/work-chat.mjs")
        #endif
        let pipes=Pipe(),output=Pipe(),proc=Process()
        let run=UUID()
        generation=run;loading=true;error=nil
        // SecStaticCode verification can involve a large signed binary.
        Task {
            #if BOS_TEST
            let cli:String?="test"
            #else
            let cli=await Task.detached(priority:.userInitiated){FrontierInstaller().signedWorkCLI()}.value
            #endif
            guard generation==run else{return}
            guard let cli,FileManager.default.isExecutableFile(atPath:program.path),
                FileManager.default.fileExists(atPath:script.path) else {locked("unverified");return}
            proc.executableURL=program
            proc.arguments=[script.path,cli]
            proc.environment=["HOME":NSHomeDirectory(),"PATH":"/usr/bin:/bin","LANG":"en_US.UTF-8","USER":NSUserName(),"TMPDIR":NSTemporaryDirectory()]
            proc.currentDirectoryURL=FileManager.default.temporaryDirectory
            proc.standardOutput=output;proc.standardInput=pipes;proc.standardError=FileHandle.nullDevice
            instance=proc
            sendTo=pipes.fileHandleForWriting
            do {try proc.run()}catch{locked("closed");return}
            try? pipes.fileHandleForReading.close()
            try? output.fileHandleForWriting.close()
            let file=output.fileHandleForReading
            Task.detached(priority:.userInitiated){ [weak self=self] in
                var frames=WorkReplies(file)
                defer {try? file.close()}
                do {
                    while let next=try frames.next() {
                        await self?.receive(next,run:run)
                    }
                }catch{}
                await self?.eof(run:run)
            }
            loading=false
            request("view")
        }
    }
    private func eof(run:UUID){if run==generation{locked("closed")}}
    func retry() {if let seat{open(seat,marker:pin)}}
    func change(_ number:Int){
        guard (0...3).contains(number),number != topic,!loading,!sending else{return}
        notes[topic]=draft;draft=notes[number] ?? ""
        lines=[];earlier=false;live=false;progress=nil;error=nil;previous=nil
        currentThread=nil;workOwner=nil;linked=nil
        topic=number
        if instance==nil {retry()} else {request("view")}
    }
    func consent(){if linked==false {request("link")}}
    func older(){if earlier {request("earlier")}}
    func send(){
        guard linked==true,!sending,!live,!loading,!draft.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty,draft.utf16.count<=6000 else{return}
        request("send")
    }
    func stop(){if sending {request("stop")}}
    private func request(_ action:String){
        guard !loading,let writer=sendTo,let seat,instance?.isRunning==true else{return}
        serial+=1
        let id=serial,run=generation
        var command:[String:Any]=["kind":action,"id":id,"topic":topic,"seat":pin]
        if action != "view" {command["view"]=view}
        if let sessionProfile {command["profile"]=sessionProfile}
        if let guided {
            command["expected"]=guided.owner
            command["installId"]=guided.thread
        }
        if action=="send" {
            progressChanged(nil,active:true)
            previous=draft
            command["text"]=draft
            command["nonce"]=UUID().uuidString.lowercased()
            if persistent,let brain,brain.persistent {command["persistent"]=brain.model}
        }
        guard var bytes=try? JSONSerialization.data(withJSONObject:command,options:[.withoutEscapingSlashes]) else {return}
        bytes.append(10)
        inFlight=action;loading=true
        if action != "view" {error=nil}
        deadline?.cancel()
        deadline=Task { [weak self] in
            do {try await Task.sleep(for:.seconds(42))}catch{return}
            if let self,self.generation==run,self.serial==id {self.locked(action=="send" ? "uncertain":"timeout")}
        }
        Task {
            // Check revocation and native session continuity before opening
            // a transcript or sending text. The web view never supplies a prompt.
            guard await seat.current(),generation==run else {if generation==run {locked("changed")};return}
            if action=="link" || action=="send" {
                guard let result=try? await seat.status(),result.seat==pin,result.restricted != true,generation==run else {
                    if generation==run {locked("changed")}
                    return
                }
            }
            do {try writer.write(contentsOf:bytes)}catch{if run==generation {locked("closed")}}
        }
    }
    private func receive(_ r:WorkReply,run:UUID) async {
        guard generation==run else{return}
        if r.refresh==true {
            if loading {followUp=true} else {request("view")}
            return
        }
        guard let seat,await seat.current(),generation==run else {if generation==run {locked("changed")};return}
        if r.error=="closed"{locked("closed");return}
        guard r.id==serial,let kind=inFlight else{return}
        deadline?.cancel();inFlight=nil;loading=false
        if let failure=r.error {
            endGuide(false)
            if ["signedOut","locked","changed","unverified","closed","policy","setup","duplicate"].contains(failure){
                locked(failure)
            }else {
                error=failure
                if kind=="send" {progressChanged(nil,active:false)}
                if failure=="uncertain" {previous=nil}
            }
            return
        }
        guard r.topic==topic,let mark=r.view,mark.count==32 else{locked("changed");return}
        view=mark;linked=r.connected
        let target=r.connected==true ? r.brain:nil
        if target != brain || target?.persistent != true {persistent=false}
        brain=target
        if let guided {
            if r.connected==false && kind=="view" {request("link");return}
            guard r.connected==true,r.owner==guided.owner,r.thread==guided.thread else {locked("changed");return}
        }
        if r.connected==true,let thread=r.thread,let owner=r.owner {
            guard UUID(uuidString:thread) != nil,owner.range(of:"^[a-f0-9]{24}$",options:.regularExpression) != nil else {locked("changed");return}
            currentThread=thread;workOwner=owner
        }else if r.connected != true {currentThread=nil;workOwner=nil;lines=[]}
        if let busy=r.sending {
            sending=busy
            progressChanged(r.progress,active:busy)
        }
        if let busy=r.live {live=busy}
        sample=r.lastUse;progress=r.progress
        if let more=r.more {earlier=more}
        if let items=r.messages {
            if kind=="earlier" {
                let seen=Set(lines.map(\.id))
                lines=Array((items.filter{!seen.contains($0.id)}+lines).suffix(300))
                if lines.count>=300 {earlier=false}
            }else if let first=items.first,let at=lines.firstIndex(where:{$0.id==first.id}){
                lines=Array((Array(lines[..<at])+items).suffix(300))
            }else {lines=items}
        }
        if r.accepted==true {
            if draft==previous {draft="";notes[topic]=nil}
            previous=nil
        }
        if r.progress=="failed"{error="failed"}
        else if ["busy","timeout","failed"].contains(error ?? "") || kind != "view" {error=nil}
        if guided != nil {endGuide(true)}
        if followUp || kind=="send" || kind=="stop" {
            followUp=false;request("view")
        }else if watch==nil && !sending {suspend()}
    }
}
