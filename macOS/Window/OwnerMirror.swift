import Foundation

struct WorkReceipt:Decodable {
    let id,prompt,answer:String
    let started,finished:Int64
    func upload(_ credential:Credentials,since:Int64)throws -> [String:Any] {
        guard UUID(uuidString:id) != nil,started>since,finished>=started,
              !prompt.isEmpty,prompt.utf16.count<=6000,!answer.isEmpty,answer.utf16.count<=16000 else{throw LinkError.invalid}
        var body=credential.request("mirror")
        body["id"]=id;body["prompt"]=prompt;body["answer"]=answer
        body["since"]=since;body["started"]=started;body["finished"]=finished
        return body
    }
}
@MainActor protocol WorkExchange:AnyObject {
    func available(_ seat:String) async -> Bool
    func receive(_ seat:String,since:Int64,after:Int64) async throws -> [WorkReceipt]
    func send(_ seat:String,_ task:Turn) async throws -> LocalAnswer
    func close()
}

/// One scoped process per signed-in seat. No local listener or generic
/// request transport. The Work process never receives session credentials.
@MainActor final class OwnerMirror:WorkExchange {
    private struct Reply:Decodable {
        let ok:Bool
        let items:[WorkReceipt]?
        let result:LocalAnswer?
    }
    private let provider:PrivateAdviser
    init(_ provider:PrivateAdviser){self.provider=provider}
    private var process:Process?,sink:FileHandle?
    private var pending:CheckedContinuation<Reply,Error>?
    private var generation=UUID()
    private var deadline:Task<Void,Never>?

    private func start() throws {
        guard process==nil else{return}
        let dir=Bundle.main.bundleURL.appendingPathComponent("Contents")
        let script=dir.appendingPathComponent("Resources/mirror.mjs")
        guard FileManager.default.fileExists(atPath:script.path) else{throw LinkError.unavailable}
        let input=Pipe(),output=Pipe(),app=Process()
        app.executableURL=dir.appendingPathComponent("Helpers/node")
        app.arguments=[script.path,"--mirror"]
        app.currentDirectoryURL=FileManager.default.temporaryDirectory
        app.environment=["HOME":NSHomeDirectory(),"USER":NSUserName(),"LANG":"en_US.UTF-8",
                         "PATH":"/usr/bin:/bin:/usr/sbin:/sbin","TMPDIR":NSTemporaryDirectory()]
        app.standardInput=input;app.standardOutput=output;app.standardError=FileHandle.nullDevice
        try app.run()
        process=app;sink=input.fileHandleForWriting
        try? input.fileHandleForReading.close();try? output.fileHandleForWriting.close()
        let file=output.fileHandleForReading,run=generation
        Task.detached(priority:.utility) { [weak self] in
            var frames=WorkReplies(file,limit:1_400_000)
            do {
                while let result=try frames.frame(Reply.self) {
                    await self?.reply(result,run)
                }
            }catch{}
            try? file.close()
            await self?.end(run)
        }
    }
    private func reply(_ value:Reply,_ run:UUID) {
        guard generation==run else{return}
        guard let receiver=pending,value.ok else{close();return}
        deadline?.cancel();deadline=nil;pending=nil
        receiver.resume(returning:value)
    }
    private func end(_ run:UUID) { if generation==run {close()} }
    func close() {
        generation=UUID();deadline?.cancel();deadline=nil
        let receiver=pending,child=process
        pending=nil;process=nil
        try? sink?.close();sink=nil
        if let child {
            DispatchQueue.global().asyncAfter(deadline:.now()+3) {if child.isRunning {child.terminate()}}
        }
        receiver?.resume(throwing:LinkError.unavailable)
    }
    private func call(_ fields:[String:Any],seconds:Int=40) async throws ->Reply {
        guard pending==nil else{throw LinkError.unavailable}
        try Task.checkCancellation()
        try start()
        let run=generation
        guard let writer=sink else{throw LinkError.unavailable}
        guard let pin=provider.workProfile,AstraAddress.validSeat(pin) else{throw LinkError.auth}
        let envelope:[String:Any]=["request":fields,"pin":pin]
        let bytes=try JSONSerialization.data(withJSONObject:envelope)+Data([10])
        return try await withTaskCancellationHandler {
            try await withCheckedThrowingContinuation { part in
                pending=part
                deadline=Task { [weak self] in
                    do{try await Task.sleep(for:.seconds(seconds))}catch{return}
                    self?.end(run)
                }
                Task.detached(priority:.utility) { [weak self] in
                    do{try writer.write(contentsOf:bytes)}catch{await self?.end(run)}
                }
            }
        } onCancel: { [weak self] in Task { @MainActor in self?.end(run) } }
    }
    func available(_ seat:String) async -> Bool {
        guard AstraAddress.validSeat(seat) else{return false}
        do{return try await call(["op":"check","seat":seat]).ok}catch{return false}
    }
    func receive(_ seat:String,since:Int64,after:Int64) async throws -> [WorkReceipt] {
        guard since>0,after>=since,AstraAddress.validSeat(seat) else{throw LinkError.invalid}
        let reply=try await call(["op":"poll","seat":seat,"since":since,"after":after])
        guard let rows=reply.items,rows.count<=8 else{throw LinkError.invalid}
        return rows
    }
    func send(_ seat:String,_ task:Turn) async throws -> LocalAnswer {
        guard task.engine=="codex",task.isValid,AstraAddress.validSeat(seat) else{throw LinkError.invalid}
        var command=["op":"ask","seat":seat,"prompt":task.prompt,"context":task.context,"id":task.id]
        command["persistent"]=task.persistent
        let reply=try await call(command,seconds:540)
        guard let value=reply.result,value.answer != nil else{throw LinkError.unavailable}
        return value
    }
}
