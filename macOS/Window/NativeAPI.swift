import Foundation

// The native client never accepts a path, cookie, command or URL from an
// assistant. All reads and mutations use the live selected workspace seat.
enum NativeRoute:Equatable {
    case changes(UUID,String)
    case workActivity
    case arrival, guide, pulse(String?), review, dialogs, history(NativeTarget,Int?), room(String), direct, messenger, telegram, sources, slack
    static func roomOK(_ s:String) -> Bool {
        ["general","buying","finance","operations","tech","calls","garage","adu","management"].contains(s) ||
            (s.hasPrefix("s-") && s.count==38 && UUID(uuidString:String(s.dropFirst(2))) != nil)
    }
    func path() throws -> String {
        switch self {
        case .workActivity: return "/api/bos/work"
        case .arrival: return "/api/team/arrival"
        case .guide: return "/api/team/guide"
        case .pulse(let area):
            guard area == nil || area=="sales" else {throw LinkError.invalid}
            return "/api/team/connected-agent?view=desktop" + (area.map{"&area="+$0} ?? "")
        case .review: return "/api/team/frontier"
        case .changes(let client,let since):
            guard since.isEmpty || NativeChange.valid(since) else {throw LinkError.invalid}
            let tag=client.uuidString.lowercased().replacingOccurrences(of:"-",with:"")
            return "/api/team/chat-watch?client="+tag+"&since="+since
        case .dialogs: return "/api/team/messenger?limit=120"
        case .room(let id):
            guard Self.roomOK(id) else {throw LinkError.invalid}
            return "/api/team/messages?room="+id
        case .history(let target,let before):
            guard target.valid, before.map({$0>0}) ?? true else {throw LinkError.invalid}
            var parts=URLComponents()
            parts.path="/api/team/messenger"
            var params=[URLQueryItem]()
            if let room=target.room {params.append(.init(name:"room",value:room))}
            if let peer=target.peer,let revision=target.revision {
                params.append(.init(name:"peer",value:peer))
                params.append(.init(name:"revision",value:String(revision)))
            }
            if let before {params.append(.init(name:"before",value:String(before)))}
            parts.queryItems=params
            guard let path=parts.string else {throw LinkError.invalid}
            return path.replacingOccurrences(of:"+",with:"%2B")
        case .direct: return "/api/core/comms"
        case .messenger: return "/api/team/messenger"
        case .telegram: return "/api/team/telegram"
        case .sources: return "/api/team/chat-sources"
        case .slack: return "/api/team/slack"
        }
    }
}
struct NativeChange:Decodable {
    let cursor:String
    static func valid(_ token:String)->Bool {
        token.utf8.count == 64 && token.utf8.allSatisfy{(48...57).contains($0) || (97...102).contains($0)}
    }
}
struct NativeTarget:Decodable,Hashable {
    let room:String?,peer:String?,revision:Int?
    var valid:Bool {
        if let room {return peer==nil && revision==nil && NativeRoute.roomOK(room)}
        guard let peer,let revision else {return false}
        return !peer.isEmpty && peer.utf8.count<=260 && revision>=0 &&
            !peer.unicodeScalars.contains(where:{CharacterSet.controlCharacters.contains($0)})
    }
    var json:[String:Any] {
        if let room {return ["room":room]}
        return ["peer":peer ?? "","revision":revision ?? -1]
    }
}
struct NativeDialog:Decodable,Identifiable {
    struct Rights:Decodable {let writers,role:String}
    struct Draft:Decodable {let text:String}
    let to:NativeTarget,label:String,unread:Int
    let thread:String?,preview:String?,sender:String?,muted:Bool,archived:Bool?,space:Rights?,draft:Draft?
    var id:NativeTarget {to}
    var canWrite:Bool {space?.writers != "admins" || space?.role != "member"}
}
struct NativeDialogs:Decodable {let rows:[NativeDialog];let more:Bool}
struct NativeLine:Decodable,Identifiable {
    struct Reply:Decodable {let author,body:String}
    struct Reaction:Decodable {let icon:String;let n:Int;let me:Bool}
    struct File:Decodable {let name:String}
    let id:String,seq:Int,at:String,mine:Bool,author:String,body:String
    let read:Bool,quote:Reply?,reactions:[Reaction],saved:Bool,edited:String?,file:File?
}
struct NativeHistory:Decodable {let row:NativeDialog;let lines:[NativeLine];let older:Bool}
struct NativeAck:Decodable {}
struct NativeReturn:Decodable {
    struct Item:Decodable {let kind,label,at:String;let id,day,room:String?}
    struct Overlap:Decodable {let days,start,end:Int}
    var revision:Int,layout:String,style:String
    let recommended,from,through,away,pilot:String
    var alias,voice:String
    let first,limited,recent,within,direction:Bool
    var firstSetup,gentle,together:Bool
    let messages,tasks,meetings,completed,points:Int
    var remaining:Int
    let direct:Int?
    var next:String?,nextOverlap:Overlap?
    let updates:[Item]
}
struct NativePreset:Decodable {let revision:Int,style:String,layout:String}
struct NativeReview:Decodable,Identifiable {
    let id,action,area,client:String
    let at:Int64
    var screen:WindowBridge.Intent? {
        switch (area,action) {
        case ("work","tasks"):return .plan
        case ("sales","intake"):return .leads
        case ("sales","callbacks"):return .calls
        case ("traffic","sources"):return .traffic
        default:return nil
        }
    }
}
struct NativePulse:Decodable {
    struct Work:Decodable {let open,due,late,blocked,doneDueToday:Int}
    struct Money:Decodable {let pending,review:Int}
    struct Visits:Decodable {let from,through:String;let booked,finished,previous,handoff:Int}
    struct Leads:Decodable {
        let area:String,total,fresh,na,callback,confirmed,due,delta:Int
        let lastSync:String?,stale:Bool,visits:Visits?
    }
    let version:Int,seat,day,asOf:String,allowContext:Bool,visible:[String]
    let work:Work?,requests:Money?,intake:Leads?,reviews:[NativeReview]
    // A user can insert this short, inspectable digest into the composer.
    // Never serialize the whole DTO or any private messages to the model.
    func context(_ topic:Int,_ w:ShellLanguage) -> String? {
        guard version==1,allowContext else {return nil}
        let date=day+" · Europe/Kyiv"
        if topic==0,let c=work {
            return date+"\n"+w("Мій план","Мой план","My plan","התוכנית שלי")+"\n" +
                w("Відкрито","Открыто","Open","פתוחות")+" \(c.open) · " +
                w("На сьогодні","На сегодня","Due today","להיום")+" \(c.due) · " +
                w("Прострочено","Просрочено","Overdue","באיחור")+" \(c.late) · " +
                w("Заблоковано","Заблокировано","Blocked","חסומות")+" \(c.blocked)"
        }
        if topic==1,let f=intake,!f.stale {
            var s=date+" · "+f.area.uppercased()+"\n" +
                w("Заявки","Заявки","Leads","פניות")+" \(f.total) · " +
                w("Зміна від учора","Изменение со вчера","Change vs yesterday","שינוי מאתמול")+" \(f.delta)\n" +
                "NA \(f.na) · callback \(f.callback) · "+w("Підтверджені","Подтверждены","Confirmed","אושרו")+" \(f.confirmed)"
            if let v=f.visits {
                s+="\n\(v.from) – \(v.through) · "+w("Виїзди","Выезды","Completed visits","ביקורים שהושלמו")+" \(v.finished) · " +
                    w("Бронювання без наряду","Брони без наряда","Unassigned bookings","הזמנות ללא שיוך")+" \(v.handoff)"
            }
            return s
        }
        if topic==2 {
            return date+"\n"+w("На мою перевірку надійшло","На мою проверку поступило","Waiting for my review","ממתינות לבדיקה שלי")+" \(reviews.count)"
        }
        return nil
    }
}
