import Foundation
import AppKit
import WebKit

enum LaunchFault:Error {case damaged, storage, denied, port, link, closed, key, restore, wrongHost}
struct LocalSignal:Decodable {
    var ready:Bool?
    var origin:String?
    var pin:String?
    var error:String?
    var cookie:String?
    var backup:Bool?
    var hybridRequired:Bool?
}
@MainActor final class LocalService {
    private var process:Process?
    private var writer:FileHandle?
    private var closed=false
    var running:Bool {process?.isRunning == true}
    let folder:URL
    var stored:Bool {FileManager.default.fileExists(atPath:folder.appending(path:"installation").path)}
    init(base:URL){
        folder=base.appending(path:"Local",directoryHint:.isDirectory)
    }
    private func send(_ payload:[String:String]) throws {
        guard let writer,running else {throw LaunchFault.closed}
        var bytes=try JSONSerialization.data(withJSONObject:payload)
        bytes.append(10)
        defer {bytes.resetBytes(in:0..<bytes.count)}
        try writer.write(contentsOf:bytes)
    }
    func export(_ file:URL,passphrase:String)throws {
        try send(["op":"backup","path":file.path,"passphrase":passphrase])
    }
    func stop(){
        closed=true
        try? writer?.close()
        writer=nil
    }
    // Hand off the setup fields synchronously. The long-lived response
    // reader must never keep the login or recovery phrase in its capture.
    func start(_ input:[String:String]) throws -> FileHandle {
        guard !running,
              let contents=Bundle.main.executableURL?.deletingLastPathComponent().deletingLastPathComponent(),
              let resource=Bundle.main.resourceURL else {throw LaunchFault.damaged}
        let root=folder.deletingLastPathComponent()
        try FileManager.default.createDirectory(at:root,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
        let child=Process(),pipe=Pipe(),output=Pipe()
        child.executableURL=contents.appending(path:"Helpers/node")
        child.arguments=[resource.appending(path:"Workspace/runtime/desktop.mjs").path]
        child.environment=["PATH":"/usr/bin:/bin:/usr/sbin:/sbin","HOME":NSHomeDirectory(),"LANG":"en_US.UTF-8",
          "USER":NSUserName(),"TMPDIR":NSTemporaryDirectory(),"BOS_DATA_DIR":folder.path]
        if #available(macOS 26.0,*) {child.environment?["BOS_LOOPBACK_HYBRID"]="required"}
        #if BOS_TEST
        child.environment?["BOS_MASTER_FILE"]=root.appending(path:"test.key").path
        #endif
        child.currentDirectoryURL=root
        child.standardInput=pipe
        child.standardOutput=output
        child.standardError=FileHandle.nullDevice
        try child.run()
        closed=false
        writer=pipe.fileHandleForWriting
        process=child
        do {try send(input)}
        catch {stop();child.terminate();process=nil;throw error}
        return output.fileHandleForReading
    }
    func responses(_ output:FileHandle,restoring:Bool,notify:@MainActor(LocalSignal) async throws -> Void) async throws {
        defer {
            try? writer?.close()
            writer=nil
            if let child=process,child.isRunning {child.terminate()}
            process=nil
        }
        for try await response in WorkReplies.stream(output,limit:2399,as:LocalSignal.self) {
            if closed {break}
            if response.ready==false {
                switch response.error {
                case "port":throw LaunchFault.port
                case "Unlock the login Keychain and authorise bOS":throw LaunchFault.key
                case "This installation is not local":throw LaunchFault.wrongHost
                default:throw restoring ? LaunchFault.restore:LaunchFault.storage
                }
            }
            guard response.backup==true || (response.ready==true && BOSSite.localURL(response.origin) != nil &&
                response.pin != nil) else {throw LaunchFault.link}
            try await notify(response)
            if response.backup==true {closed=true}
        }
        if !closed {throw LaunchFault.closed}
    }
    static func window(_ signal: LocalSignal) async throws -> WindowBridge {
        if #available(macOS 26.0,*),signal.hybridRequired != true {throw LaunchFault.link}
        guard let pin=signal.pin,let origin=BOSSite.localURL(signal.origin),
          BOSSite.shared.set(origin,pin:pin) || BOSSite.shared.pin==pin && BOSSite.shared.url==origin
          else {throw LaunchFault.link}
        guard await WindowBridge.ready(origin) else {throw LaunchFault.link}
        let shell=WindowBridge()
        if let raw=signal.cookie {
            let list=HTTPCookie.cookies(withResponseHeaderFields:["Set-Cookie":raw],for:origin)
            guard list.count==1,let cookie=list.first,cookie.isSecure,cookie.isHTTPOnly,cookie.path=="/",
                  cookie.domain=="localhost",cookie.name=="__Host-leadgen_session",
                  cookie.value.range(of:"^[a-f0-9]{64}$",options:.regularExpression) != nil else {
                shell.shutdown()
                throw LaunchFault.denied
            }
            await shell.web.configuration.websiteDataStore.httpCookieStore.setCookie(cookie)
        }
        return shell
    }
}
