import SwiftUI
import AppKit

// Render the production view with temporary state, offscreen. Never create
// a user profile or read the user's saved server address for these checks.
enum StartupPreview {
    @MainActor static weak var activeGuide:GuideModel?
    static let fixture=WorkIdentity(signedIn:true,email:"test@company.example",owner:"0b10144d25c0a3e5074337fb",access:.create,
        thread:"18ac3f47-a892-460d-87e9-87eca0de3461",count:4,installed:["bos-work","bos-connect"],connectors:["gmail":"available"])
    @MainActor static func conversation(_ shell:WindowBridge,seat:Seat,phase:String)async throws {
        guard let dir=ProcessInfo.processInfo.environment["BOS_SHOTS"] else {return}
        let previous=shell.locale
        defer {shell.locale=previous}
        for language in ["uk","en","ru","he"] {
            shell.locale=language
            let screen=DailyConversation(shell:shell,desk:shell.desk,account:seat,hoursStep:phase=="week").preferredColorScheme(.dark)
            let host=NSHostingView(rootView:screen)
            host.frame=NSRect(x:0,y:0,width:510,height:558)
            let window=NSWindow(contentRect:host.frame,styleMask:[.borderless],backing:.buffered,defer:false)
            window.isReleasedWhenClosed=false
            window.appearance=NSAppearance(named:.darkAqua)
            window.contentView=host
            defer{window.contentView=nil;window.close()}
            host.layoutSubtreeIfNeeded()
            try await Task.sleep(for:.milliseconds(850))
            host.layoutSubtreeIfNeeded()
            let shot=host.bounds
            guard let image=host.bitmapImageRepForCachingDisplay(in:shot) else {throw LaunchFault.damaged}
            host.cacheDisplay(in:shot,to:image)
            guard let png=image.representation(using:.png,properties:[:]),png.count>11500 else {throw LaunchFault.damaged}
            let stem=URL(filePath:dir,directoryHint:.isDirectory).appending(path:"bos-guide-"+language+"-"+phase)
            try png.write(to:stem.appendingPathExtension("png"))
            // Draw a separate point-size representation for the self-hosted installer guide.
            guard let preview=NSBitmapImageRep(bitmapDataPlanes:nil,pixelsWide:Int(shot.width),pixelsHigh:Int(shot.height),
                                               bitsPerSample:8,samplesPerPixel:4,hasAlpha:true,isPlanar:false,
                                               colorSpaceName:.deviceRGB,bytesPerRow:0,bitsPerPixel:0)
                else {throw LaunchFault.damaged}
            host.cacheDisplay(in:shot,to:preview)
            guard let jpeg=preview.representation(using:.jpeg,properties:[.compressionFactor:0.88]),jpeg.count>5000
                else {throw LaunchFault.damaged}
            try jpeg.write(to:stem.appendingPathExtension("jpg"))
        }
    }
    @MainActor static func checkGuide() throws {
        let defaultKey="bos.guide.test."+UUID().uuidString
        let settings=UserDefaults(suiteName:defaultKey)!
        defer{settings.removePersistentDomain(forName:defaultKey)}
        func store(_ p:String="owner",_ seat:String="a",_ origin:String="first")->GuideStore{
            GuideStore(profile:p,seat:seat,origin:origin,defaults:settings)
        }
        let profile=String(repeating:"c",count:24)
        var id=WorkIdentity(signedIn:true,email:"demo@example.test",owner:profile,access:.demo)
        for saved in [true,false]{
            id.access = .demo
            precondition(SetupMode.choices(id,stored:saved)==[.demo] && !id.canJoin && !id.canCreate)
            id.access = .join
            precondition(SetupMode.choices(id,stored:saved)==[.company] && id.canJoin && !id.canCreate)
            id.access = .create
            precondition(SetupMode.choices(id,stored:saved)==(saved ? [.local,.company]:[.chatgpt,.company,.restore]) && id.canCreate)
            id.access = .unknown
            precondition(!id.canJoin && !id.canCreate)
        }
        id.signedIn=false;id.access = .create
        precondition(!id.canJoin && !id.canCreate)
        for invalid in ["https://example.org/a","file:///etc","http://example.com","192.168.1.1","host.local","example.com:80","a@example.com","host\n.example","bad-.tld","workspace.example.test"]{
            precondition(GuidePlan.make(.register,invalid)==nil)
        }
        let plan=GuidePlan.make(.existing," HTTPS://Team.example.org/ ")!
        precondition(plan.domain=="team.example.org" && GuidePlan.make(.local,plan.domain)?.domain=="")
        precondition(store().remember(plan))
        store().save(.apps)
        precondition(store().plan()==plan && store().page == .apps && !store().done)
        precondition(settings.dictionaryRepresentation().filter{$0.key.hasPrefix(store().key)}.values.allSatisfy{!String(describing:$0).contains(plan.domain)})
        store().finish()
        precondition(store().done)
        for other in [store("second"),store("owner","other"),store("owner","a","remote")] {
            precondition(other.plan()==nil && !other.done && other.page == .domain)
        }
        let target=URL(string:"https://team.example.org/_health")!
        let ok=HTTPURLResponse(url:target,statusCode:200,httpVersion:nil,headerFields:nil)!
        let data=Data(#"{"workspace":"bOS","ready":true}"#.utf8)
        precondition(GuidePlan.valid(ok,data,at:target))
        precondition(!GuidePlan.valid(ok,data,at:URL(string:"https://other.example.org/_health")!))
        precondition(!GuidePlan.valid(ok,Data(#"{"workspace":"bOS","ready":1}"#.utf8),at:target))
        precondition(!GuidePlan.valid(ok,Data(#"{"workspace":"other","ready":true}"#.utf8),at:target))
        precondition(!GuidePlan.valid(ok,Data(count:520),at:target))
        precondition(!GuidePlan.valid(HTTPURLResponse(url:target,statusCode:302,httpVersion:nil,headerFields:nil)!,data,at:target))
        let manifest=Bundle.main.resourceURL!.appending(path:"Plugins/marketplace/plugins/bos-connect/.app.json")
        let spec=try JSONSerialization.jsonObject(with:Data(contentsOf:manifest)) as! [String:Any]
        let apps=spec["apps"] as! [String:Any]
        precondition(Set(apps.keys)==Set(WorkPlugin.allCases.map(\.id)))
        precondition(WorkPlugin.allCases.allSatisfy{$0.link.host=="chatgpt.com" && $0.link.scheme=="https" && $0.link.path=="/plugins/"+$0.id})
        let member=GuideModel(sample:.apps,owner:false)
        precondition(member.steps == [.apps,.sync])
        member.go(.domain)
        precondition(member.page == .apps)
        let wizard=GuideModel(sample:.sync)
        precondition(wizard.canContinue)
        wizard.failed("changed")
        precondition(wizard.who.owner==nil && wizard.status.connectors==nil && !wizard.canContinue)
        print("Verified plan routing, address validation, per-seat recovery, health responses and all 11 plugin routes.")
    }
    @MainActor static func verify(_ base:URL) async throws {
        try checkGuide()
        guard let dir=ProcessInfo.processInfo.environment["BOS_SHOTS"] else {return}
        let output=URL(filePath:dir,directoryHint:.isDirectory)
        for language in ["uk","ru","en","he"] {
            for mode in ["chatgpt","download","signin","company","restore","error","unknown","member","free"] {
                let boot=BOSBoot(testRoot:base)
                if mode=="error" {boot.failure = .storage}
                let setup=Setup(boot:boot,language:language,selection:mode,mismatch:mode=="error")
                let host=NSHostingView(rootView:setup)
                host.frame=NSRect(x:0,y:0,width:492,height:660)
                let window=NSWindow(contentRect:host.frame,styleMask:[.borderless],backing:.buffered,defer:false)
                window.isReleasedWhenClosed=false
                window.appearance=NSAppearance(named:.darkAqua)
                window.contentView=host
                host.layoutSubtreeIfNeeded()
                try await Task.sleep(for:.milliseconds(170))
                host.layoutSubtreeIfNeeded()
                window.displayIfNeeded()
                let shot=host.bounds
                guard let image=host.bitmapImageRepForCachingDisplay(in:shot) else {throw LaunchFault.damaged}
                host.cacheDisplay(in:shot,to:image)
                guard let png=image.representation(using:.png,properties:[:]),png.count>1000 else {throw LaunchFault.damaged}
                try png.write(to:output.appending(path:"bos-welcome-"+language+"-"+mode+".png"))
                window.contentView=nil
                window.close()
            }
        }
        for language in ["uk","ru","en","he"] {
            for (name,stage,option) in [("domain",GuidePage.domain,AddressChoice.register),("existing",.domain,.existing),("local",.domain,.local),("apps",.apps,.register),("member",.apps,.local),("sync",.sync,.local)] {
                let state=GuideModel(sample:stage,choice:option,owner:name != "member")
                if stage == .domain && option != .local {state.field="team.example.org"}
                let content=GuideContent(model:state,w:ShellLanguage(language))
                let host=NSHostingView(rootView:content)
                host.frame=NSRect(x:0,y:0,width:636,height:582)
                let window=NSWindow(contentRect:host.frame,styleMask:[.borderless],backing:.buffered,defer:false)
                window.isReleasedWhenClosed=false;window.appearance=NSAppearance(named:.darkAqua)
                window.contentView=host
                host.layoutSubtreeIfNeeded()
                try await Task.sleep(for:.milliseconds(160))
                window.displayIfNeeded()
                let shot=host.bounds
                guard let image=host.bitmapImageRepForCachingDisplay(in:shot) else {throw LaunchFault.damaged}
                host.cacheDisplay(in:shot,to:image)
                guard let png=image.representation(using:.png,properties:[:]),png.count>12000 else {throw LaunchFault.damaged}
                try png.write(to:output.appending(path:"bos-first-"+language+"-"+name+".png"))
                window.contentView=nil
                window.close()
            }
        }
        print("Rendered 60 installer and guide states")
    }
}
