import AppKit
import CryptoKit
import Foundation
import Security

// Only the fixed, digest-pinned desktop archive is fetched. A company URL,
// page, chat reply or deep link cannot select a download or executable.
struct ChatGPTInstaller: Sendable {
    static let release = "26.1215.22330"
    static let expected = "70ccd16fa213e0b089a6546fe4ac1e9d9d54856fcb70a239fb747f057b31b1fc"
    static let bytes: Int64 = 746315347
    static let resource = URL(string: "https://persistent.oaistatic.com/codex-app-prod/ChatGPT-darwin-arm64-\(release).zip")!
    static let relativeCLI = "Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex"
    static let official = URL(string:"https://chatgpt.com/download/")!
    enum Problem: Error { case changed, invalid, permission, unavailable, timeout }
    private let destination: URL
    private let library: URL
    init() {
        let home=FileManager.default.homeDirectoryForCurrentUser
        destination=home.appending(path:"Applications")
        library=URL(filePath:"/Applications")
    }
    #if BOS_TEST
    init(testRoot:URL) {
        destination=testRoot.appending(path:"Applications")
        library=testRoot.appending(path:"shared")
    }
    #endif
    var target:URL { destination.appending(path:"ChatGPT.app") }
    var present:URL? {
        [library.appending(path:"ChatGPT.app"),target].first(where: {FileManager.default.fileExists(atPath:$0.path)})
    }
    static func signed(_ url:URL,identifier:String)->Bool {
        var code: SecStaticCode?
        var constraint: SecRequirement?
        let required="anchor apple generic and certificate leaf[subject.OU] = \"2DC432GLL2\" and identifier \"\(identifier)\""
        guard url.resolvingSymlinksInPath().standardizedFileURL.path==url.standardizedFileURL.path,
              SecStaticCodeCreateWithPath(url as CFURL,[],&code)==errSecSuccess,
              SecRequirementCreateWithString(required as CFString,[],&constraint)==errSecSuccess,
              let code,let constraint else {return false}
        return SecStaticCodeCheckValidity(code,[],constraint)==errSecSuccess
    }
    static func installed(_ app:URL)->Bool {
        signed(app,identifier:"com.openai.codex") && signed(app.appending(path:relativeCLI),identifier:"codex")
    }
    private func tool(_ name:String,_ args:[String])throws {
        let process=Process()
        process.executableURL=URL(filePath:name=="spctl" ? "/usr/sbin/spctl":"/usr/bin/"+name)
        process.arguments=args
        process.environment=["LANG":"en_US.UTF-8","PATH":"/usr/bin:/bin:/usr/sbin:/sbin"]
        process.standardOutput=FileHandle.nullDevice
        process.standardError=FileHandle.nullDevice
        process.standardInput=FileHandle.nullDevice
        try process.run()
        let deadline=DispatchWorkItem{if process.isRunning {process.terminate()}}
        DispatchQueue.global().asyncAfter(deadline:.now()+180,execute:deadline)
        defer{deadline.cancel()}
        process.waitUntilExit()
        guard process.terminationStatus==0 else {throw Problem.invalid}
    }
    func stage(_ file:URL)throws -> URL {
        let manager=FileManager.default
        guard present==nil,
              let size=try manager.attributesOfItem(atPath:file.path)[.size] as? NSNumber,
              size.int64Value==Self.bytes else {throw Problem.changed}
        let fd=try FileHandle(forReadingFrom:file)
        defer{try? fd.close()}
        var digest=SHA256()
        while let block=try fd.read(upToCount:1024*1024),!block.isEmpty { digest.update(data:block) }
        guard digest.finalize().map({String(format:"%02x",$0)}).joined()==Self.expected else {throw Problem.invalid}
        try manager.createDirectory(at:destination,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
        guard destination.resolvingSymlinksInPath().standardizedFileURL.path==destination.standardizedFileURL.path else {throw Problem.permission}
        let staging=destination.appending(path:".bos-chatgpt-"+UUID().uuidString)
        try manager.createDirectory(at:staging,withIntermediateDirectories:false,attributes:[.posixPermissions:0o700])
        defer{try? manager.removeItem(at:staging)}
        try tool("ditto",["-xk","--rsrc",file.path,staging.path])
        let candidate=staging.appending(path:"ChatGPT.app")
        guard Self.installed(candidate),
              Bundle(url:candidate)?.object(forInfoDictionaryKey:"CFBundleShortVersionString") as? String==Self.release else {throw Problem.invalid}
        try tool("codesign",["--verify","--strict","--deep",candidate.path])
        try tool("spctl",["--assess","--type","execute",candidate.path])
        guard present==nil else {throw Problem.changed}
        try manager.moveItem(at:candidate,to:target)
        return target
    }
    func install() async throws -> URL {
        guard present==nil else {throw Problem.changed}
        let session=NoRedirect.ephemeral()
        defer{session.invalidateAndCancel()}
        var request=URLRequest(url:Self.resource,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:300)
        request.setValue("identity",forHTTPHeaderField:"Accept-Encoding")
        let (url,response)=try await session.download(for:request)
        defer{try? FileManager.default.removeItem(at:url)}
        guard (response as? HTTPURLResponse)?.statusCode==200,
              response.url==Self.resource,response.expectedContentLength==Self.bytes else {throw Problem.unavailable}
        return try stage(url)
    }
}

enum WorkAccess:String,Decodable,Sendable {case unknown,demo,join,create}
struct WorkIdentity:Decodable,Sendable,Equatable {
    var signedIn:Bool?
    var email:String?
    var owner:String?
    var organization:String?
    var access:WorkAccess?
    var canCreate:Bool {active && access == .create}
    var canJoin:Bool {active && (access == .join || access == .create)}
    var free:Bool {active && access == .demo}
    var thread:String?
    var count:Int?
    var installed:[String]?
    var error:String?
    var greeting:String?
    var connectors:[String:String]?
    var issue:String?
    var offline:Bool?
    var hasSuite:Bool {installed == ["bos-work","bos-connect"] && count==4 && thread.flatMap(UUID.init(uuidString:)) != nil}
    var active:Bool {
        signedIn==true && email?.isEmpty==false &&
          owner?.range(of:"^[a-f0-9]{24}$",options:.regularExpression) != nil
    }
}
enum WorkSetup {
    // Account metadata is used to create a fresh local installation after
    // confirmation, never to grant a role on an existing company server.
    // The guide checks eligibility after the workspace verifies its own session.
    static func call(profile:String?=nil,thread:String?=nil,lang:String="uk",connections:Bool=false,team:Bool=false) -> WorkIdentity {
        guard let cli=FrontierInstaller().signedWorkCLI(),let resources=Bundle.main.resourceURL else {
            return WorkIdentity(error:"client")
        }
        let node=Bundle.main.bundleURL.appending(path:"Contents/Helpers/node")
        let helper=resources.appending(path:"Plugins/setup.mjs")
        let proc=Process(),pipe=Pipe(),input=Pipe()
        proc.executableURL=node
        proc.standardOutput=pipe
        proc.standardError=FileHandle.nullDevice
        proc.standardInput=input
        let operation=profile==nil ? "inspect":connections ? "connections":thread==nil ? "setup":"welcome"
        var request=profile ?? ""
        if let profile,profile.range(of:"^[a-f0-9]{24}$",options:.regularExpression)==nil {return WorkIdentity(error:"profile")}
        if let thread {
            guard UUID(uuidString:thread) != nil else {return WorkIdentity(error:"thread")}
            let language=["en","he","ru","uk"].contains(lang) ? lang : "uk"
            request+="\n"+thread+"\n"+language+(team ? "\nteam":"")
        }
        proc.arguments=[helper.path,cli,operation]
        let home=FileManager.default.homeDirectoryForCurrentUser
        proc.currentDirectoryURL=FileManager.default.temporaryDirectory
        proc.environment=["HOME":home.path,"LANG":"en_US.UTF-8","PATH":"/usr/bin:/bin:/usr/sbin:/sbin",
                          "TMPDIR":NSTemporaryDirectory(),"USER":NSUserName()]
        let timeout=DispatchWorkItem {if proc.isRunning {proc.terminate()}}
        defer{
            timeout.cancel()
            if proc.isRunning {proc.terminate()}
            try? input.fileHandleForWriting.close()
            try? pipe.fileHandleForReading.close()
        }
        do {
            try proc.run()
            DispatchQueue.global().asyncAfter(deadline:.now()+(profile==nil ? 35:150),execute:timeout)
            try input.fileHandleForWriting.write(contentsOf:Data(request.utf8))
            try input.fileHandleForWriting.close()
            var bytes=Data()
            while let part=try pipe.fileHandleForReading.read(upToCount:2048),!part.isEmpty {
                guard bytes.count+part.count<8192 else {throw ChatGPTInstaller.Problem.invalid}
                bytes+=part
            }
            defer{bytes.resetBytes(in:0..<bytes.count)}
            proc.waitUntilExit()
            guard proc.terminationStatus==0 else {throw ChatGPTInstaller.Problem.unavailable}
            return try JSONDecoder().decode(WorkIdentity.self,from:bytes)
        } catch {return WorkIdentity(error:"client")}
    }
    @MainActor static func open(_ app:URL,thread:String?=nil) async throws {
        guard await Task.detached(operation:{ChatGPTInstaller.installed(app)}).value else {throw ChatGPTInstaller.Problem.invalid}
        let config=NSWorkspace.OpenConfiguration()
        config.activates=true
        if let thread {
            guard UUID(uuidString:thread) != nil,let link=URL(string:"codex://threads/"+thread) else {throw ChatGPTInstaller.Problem.invalid}
            _=try await NSWorkspace.shared.open([link],withApplicationAt:app,configuration:config)
        }else{
            _=try await NSWorkspace.shared.openApplication(at:app,configuration:config)
        }
    }
    // Installation changes the local user's plugin directory. It never
    // approves a company pairing code or signs an OAuth consent for them.
    @MainActor static func prepare(_ profile:String,words w:ShellLanguage,team:Bool) async -> WorkIdentity {
        #if !BOS_TEST
        let lang=w.lang
        let outcome=await Task.detached {() -> WorkIdentity in
            let bridge=FrontierInstaller()
            let result=WorkSetup.call(profile:profile)
            guard result.owner==profile,let id=result.thread,result.count==4,result.installed==["bos-work","bos-connect"] else {return result}
            let account=WorkSetup.call()
            guard account.canJoin,account.owner==profile else {return WorkIdentity(error:"changed")}
            guard bridge.change(.codex,connect:true) == .linked else {return WorkIdentity(error:"bridge")}
            let welcome=WorkSetup.call(profile:profile,thread:id,lang:lang,team:team)
            guard welcome.owner==profile,welcome.thread==id else {return WorkIdentity(error:welcome.error ?? "changed")}
            var verified=result
            verified.greeting=welcome.greeting
            return verified
        }.value
        return outcome
        #else
        return WorkIdentity(error:"test")
        #endif
    }
}
