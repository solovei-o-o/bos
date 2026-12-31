import AppKit
import Foundation
import SwiftUI
import Security
import Darwin

// Only the native panel can initiate a local request. No instruction from
// the web, a URL, an agent or a saved replay can supply a profile or token.
enum AdsService {
    enum Action {case launch, status, start}
    enum Result {
        case launched, active, inactive, accepted, unavailable, invalid, unverified, denied
        func title(_ w:ShellLanguage)->String{
            switch self{
            case .launched:return w("AdsPower відкрито на Mac","AdsPower открыт на Mac","AdsPower opened on Mac","AdsPower נפתח ב־Mac")
            case .active:return w("Профіль активний","Профиль активен","Profile active","פרופיל פעיל")
            case .inactive:return w("Профіль неактивний","Профиль неактивен","Profile inactive","פרופיל לא פעיל")
            case .accepted:return w("Запит прийнято. Перевірте статус.","Запрос принят. Проверьте статус.","Request accepted. Check the status.","הבקשה התקבלה. יש לבדוק מצב.")
            case .unavailable:return w("Перевірте, чи ввімкнено Local API на порту 50325.","Проверьте Local API на порту 50325.","Check Local API on port 50325.","יש לבדוק את Local API ביציאה 50325.")
            case .invalid:return w("Перевірте ID та ключ.","Проверьте ID и ключ.","Check the ID and key.","יש לבדוק מזהה ומפתח.")
            case .unverified:return w("Не вдалося перевірити підпис AdsPower. Ключ залишився в bOS.",
                "Не удалось проверить подпись AdsPower. Ключ остался в bOS.","Could not verify AdsPower’s signature. Key withheld.",
                "לא ניתן לאמת את חתימת AdsPower. המפתח לא נשלח.")
            case .denied:return w("AdsPower не підтвердив операцію.","AdsPower не подтвердил операцию.","AdsPower did not confirm the request.","AdsPower לא אישר את הבקשה.")
            }
        }
    }
    static let identifier="com.adspower.global"
    private static let developer="anchor apple generic and certificate leaf[subject.OU] = \"Y28UF294S5\""
    static func validBundle(_ path:URL)->Bool{
        var app:SecStaticCode?,rule:SecRequirement?
        let match=developer+" and identifier \""+identifier+"\""
        guard SecStaticCodeCreateWithPath(path as CFURL,[],&app)==errSecSuccess,
              SecRequirementCreateWithString(match as CFString,[],&rule)==errSecSuccess,
              let app,let rule else{return false}
        return SecStaticCodeCheckValidity(app,[],rule)==errSecSuccess
    }
    @MainActor static func perform(_ action:Action,profile:String,token:String) async ->Result{
        #if BOS_TEST
        return .unavailable
        #else
        if action == .launch {
            guard let path=NSWorkspace.shared.urlForApplication(withBundleIdentifier:identifier),
                  await Task.detached(priority:.userInitiated,operation:{validBundle(path)}).value,
                  !Task.isCancelled else{return .unverified}
            do {
                let live=try await NSWorkspace.shared.openApplication(at:path,configuration:.init())
                return live.bundleIdentifier==identifier ? .launched:.unverified
            }catch{return .unavailable}
        }
        guard let wire=request(action,profile,token) else{return .invalid}
        return await Task.detached(priority:.userInitiated){local(wire,action)}.value
        #endif
    }
    static func request(_ action:Action,_ profile:String,_ token:String)->Data?{
        guard action != .launch, (1...64).contains(profile.utf8.count),(12...512).contains(token.utf8.count),
            profile.utf8.allSatisfy({(48...57).contains($0)||(65...90).contains($0)||(97...122).contains($0)||$0==45||$0==95}),
            token.utf8.allSatisfy({$0>32 && $0<127}) else{return nil}
        let start=action == .start
        let method=start ? "POST":"GET"
        let suffix=start ? "start":"active?profile_id="+profile
        let body=start ? "{\"profile_id\":\""+profile+"\"}":""
        let lines=[method+" /api/v2/browser-profile/"+suffix+" HTTP/1.1","Host: 127.0.0.1:50325",
            "Accept: application/json","Accept-Encoding: identity","Content-Type: application/json",
            "Authorization: Bearer "+token,"Connection: close","Content-Length: "+String(body.utf8.count),"",body]
        return Data(lines.joined(separator:"\r\n").utf8)
    }

    // Only consume an acknowledgement / active status. Do not parse profile
    // settings, debugging addresses or any browser data into application state.
    static func read(_ bytes:Data,_ action:Action)->Result{
        guard bytes.count<=65536,let split=bytes.range(of:Data("\r\n\r\n".utf8)),split.lowerBound<=8192,
              let head=String(data:bytes[..<split.lowerBound],encoding:.ascii) else{return .denied}
        let headers=head.components(separatedBy:"\r\n").map{$0.lowercased()}
        guard headers.first?.hasPrefix("http/1.1 200 ")==true,
              headers.contains(where:{$0.hasPrefix("content-type: application/json")}),
              !headers.contains(where:{$0.hasPrefix("transfer-encoding:")||$0.hasPrefix("location:")}) else{return .denied}
        let body=bytes[split.upperBound...]
        let lengths=headers.filter{$0.hasPrefix("content-length:")}
        guard lengths.count==1,lengths[0]=="content-length: "+String(body.count) else{return .denied}
        struct Reply:Decodable {
            struct Detail:Decodable {let status:String?}
            let code:Int
            let data:Detail?
        }
        guard let reply=try? JSONDecoder().decode(Reply.self,from:body),reply.code==0 else{return .denied}
        if action == .start{return .accepted}
        switch reply.data?.status {
        case "Active":return .active
        case "Inactive":return .inactive
        default:return .denied
        }
    }
    static func ownedSocket(_ lines:String,_ port:UInt16)->pid_t?{
        var pid:pid_t?
        var holder:pid_t?
        let target="n127.0.0.1:50325->127.0.0.1:"+String(port)
        for line in lines.split(separator:"\n"){
            if line.hasPrefix("p"){pid=pid_t(line.dropFirst())}
            if line==target{
                guard let pid,pid>1,holder==nil else{return nil}
                holder=pid
            }
        }
        return holder
    }
    // Bind the bearer token to the *connected* peer. A check that the
    // application is installed or that the listener used to be signed would
    // let an unrelated local process substitute itself on the same port.
    private static func verifiedPeer(_ port:UInt16)->Bool{
        let task=Process(),pipe=Pipe()
        task.executableURL=URL(fileURLWithPath:"/usr/sbin/lsof")
        task.arguments=["-nP","-a","-iTCP@127.0.0.1:50325","-sTCP:ESTABLISHED","-Fpn"]
        task.environment=["PATH":"/usr/bin:/usr/sbin:/bin","LC_ALL":"C"]
        task.standardOutput=pipe;task.standardError=FileHandle.nullDevice
        do{try task.run()}catch{return false}
        let output=pipe.fileHandleForReading.readDataToEndOfFile()
        task.waitUntilExit()
        guard task.terminationStatus==0,output.count<65536,let records=String(data:output,encoding:.utf8),
              let pid=ownedSocket(records,port) else{return false}
        let criteria=[kSecGuestAttributePid as String:NSNumber(value:pid)] as CFDictionary
        var peer:SecCode?,rule:SecRequirement?
        let match=developer+" and (identifier \""+identifier+"\" or identifier \""+identifier+".helper\")"
        guard SecCodeCopyGuestWithAttributes(nil,criteria,[],&peer)==errSecSuccess,
              SecRequirementCreateWithString(match as CFString,[],&rule)==errSecSuccess,
              let peer,let rule else{return false}
        return SecCodeCheckValidity(peer,[],rule)==errSecSuccess
    }
    private static func local(_ wire:Data,_ action:Action)->Result{
        // Bounded IPv4 loopback connection. No DNS, proxies, redirects,
        // shared cookie jar, request logs, cache or credential persistence.
        let socket=Darwin.socket(AF_INET,SOCK_STREAM,0)
        guard socket>=0 else{return .unavailable}
        defer{Darwin.close(socket)}
        var timeout=timeval(tv_sec:12,tv_usec:0),one:Int32=1
        guard setsockopt(socket,SOL_SOCKET,SO_NOSIGPIPE,&one,socklen_t(MemoryLayout.size(ofValue:one)))==0,
              setsockopt(socket,SOL_SOCKET,SO_RCVTIMEO,&timeout,socklen_t(MemoryLayout<timeval>.size))==0,
              setsockopt(socket,SOL_SOCKET,SO_SNDTIMEO,&timeout,socklen_t(MemoryLayout<timeval>.size))==0 else{return .unavailable}
        var address=sockaddr_in()
        let size=socklen_t(MemoryLayout<sockaddr_in>.size)
        address.sin_len=UInt8(size);address.sin_family=sa_family_t(AF_INET)
        address.sin_addr=in_addr(s_addr:inet_addr("127.0.0.1"))
        address.sin_port=UInt16(50325).bigEndian
        let connected=withUnsafePointer(to:&address){$0.withMemoryRebound(to:sockaddr.self,capacity:1){Darwin.connect(socket,$0,size)}}
        guard connected==0 else{return .unavailable}
        var here=sockaddr_in(),length=size
        let ok=withUnsafeMutablePointer(to:&here){$0.withMemoryRebound(to:sockaddr.self,capacity:1){getsockname(socket,$0,&length)}}
        guard ok==0,verifiedPeer(UInt16(bigEndian:here.sin_port)) else{return .unverified}
        let count=wire.withUnsafeBytes{Darwin.send(socket,$0.baseAddress,wire.count,0)}
        guard count==wire.count else{return .unavailable}
        var output=Data(),buffer=[UInt8](repeating:0,count:2048)
        let deadline=ProcessInfo.processInfo.systemUptime+15
        while output.count<=65536 && ProcessInfo.processInfo.systemUptime<deadline {
            let n=buffer.withUnsafeMutableBytes{Darwin.recv(socket,$0.baseAddress,$0.count,0)}
            if n==0{return read(output,action)}
            if n<0{break}
            output.append(contentsOf:buffer.prefix(n))
        }
        return .unavailable
    }
}

struct AdsAccess:View {
    @ObservedObject var account:OutsideAccount
    let w:ShellLanguage
    @ViewState private var profile=""
    @ViewState private var key=""
    var body:some View{
        VStack(alignment:.leading,spacing:8) {
            HStack {
                TextField("Profile ID",text:$profile).frame(maxWidth:165).disableAutocorrection(true)
                SecureField("AdsPower API key",text:$key)
            }
            HStack {
                ForEach([AdsService.Action.status,.start],id:\.self){operation in
                    Button(operation == .start ? w("Запустити профіль","Запустить профиль","Start profile","הפעלת פרופיל"):
                           w("Перевірити стан","Проверить статус","Check status","בדיקת מצב")){
                        let value=key,id=profile
                        key=""
                        Task{await account.ads(operation,profile:id,token:value)}
                    }.disabled(account.serviceOpening||profile.isEmpty||key.isEmpty)
                }
            }
            Text(w("Тільки Local API на цьому Mac. Ключ використовується один раз. Профіль відкривається окремо в AdsPower.",
                  "Только Local API на этом Mac. Ключ используется один раз. Профиль открывается отдельно в AdsPower.",
                  "This Mac’s Local API only. The key is used once. Profiles open in AdsPower.",
                  "רק ה־API המקומי במחשב זה. המפתח חד־פעמי. הפרופיל נפתח ב־AdsPower."))
                .font(.caption).foregroundStyle(Color.secondary)
        }.padding(12).onDisappear{key="";profile=""}
    }
}
