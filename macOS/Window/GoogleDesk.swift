import AppKit
import SwiftUI

enum GoogleSurface:String,CaseIterable,Identifiable {
    case mail,calendar,drive
    var id:String {rawValue}
    var name:String {
        switch self {case .mail:return "Gmail";case .calendar:return "Calendar";case .drive:return "Drive"}
    }
    var icon:String {
        switch self {case .mail:return "envelope";case .calendar:return "calendar";case .drive:return "doc.text"}
    }
    func scope(_ w:ShellLanguage)->String{
        switch self {
        case .mail:return w("Вхідні","Входящие","Inbox","דואר נכנס")
        case .calendar:return w("Наступні 7 днів","Следующие 7 дней","Next 7 days","שבעת הימים הקרובים")
        case .drive:return w("Назва документа","Название документа","Document name","שם המסמך")
        }
    }
}
struct DisplayCard:Decodable,Identifiable {
    let id:String, title:String, caption:String, snippet:String
    let unread:Bool?
}
struct DisplayResult:Decodable {
    var account:String?, hint:String?, company:Bool?, items:[DisplayCard]?, body:String?, error:String?
}

// A native, transient sheet. It never sends a Google record to WebKit,
// an agent, the pasteboard, notifications or a shared company database.
struct GoogleDesk:View {
    @ObservedObject var shell:WindowBridge
    @ObservedObject var station:Station
    @Environment(\.dismiss) private var dismiss
    @ViewState private var service:GoogleSurface = .mail
    @ViewState private var profile:DisplayResult?
    @ViewState private var result:[DisplayCard]?
    @ViewState private var detail:DisplayResult?
    @ViewState private var operation:Task<Void,Never>?
    @ViewState private var query=""
    @ViewState private var searched=""
    @ViewState private var error=""
    private var w:ShellLanguage {shell.words}
    private var loading:Bool {operation != nil}
    private var allowed:Bool {station.ready && !station.restricted && shell.authenticated}
    private var trimmed:String {query.trimmingCharacters(in:.whitespacesAndNewlines)}
    private func clear() {
        operation?.cancel()
        operation=nil
        query="";searched="";error=""
        profile=nil;result=nil;detail=nil
    }
    private func perform(_ stage:String,_ card:DisplayCard?=nil) {
        guard !loading,allowed else {return}
        let account=profile?.account ?? ""
        let request=stage=="profile" ? "" : stage=="search" ? trimmed : searched
        error=""
        if stage=="search" {result=nil;detail=nil}
        operation=Task { @MainActor in
            do{
                let data=try await station.readDisplay(service:service,stage:stage,account:account,
                                                       query:request,selection:card?.id ?? "")
                try Task.checkCancellation()
                guard let key=data.account, AstraAddress.validSeat(key), let rows=data.items, rows.count<=12,
                      rows.allSatisfy({AstraAddress.validSeat($0.id)}), stage=="profile" || account==key else {
                    operation=nil;error=data.error ?? "unavailable"
                    if error=="account" {profile=nil;result=nil;detail=nil}
                    return
                }
                switch stage {
                case "profile": profile=data
                case "search": result=rows;searched=request
                default:
                    guard rows.count==1,rows[0].id==card?.id else {throw LinkError.invalid}
                    detail=data
                }
            }catch{
                if Task.isCancelled{return}
                profile=nil;detail=nil;result=nil
                self.error="auth"
            }
            operation=nil
        }
    }
    private var failure:String {
        switch error {
        case "expired":return w("Список змінився. Повтори пошук.","Список изменился. Повтори поиск.","The list has changed. Search again.","הרשימה השתנתה. יש לחפש שוב.")
        case "account","auth":return w("Перевір вхід через ChatGPT у bOS і Codex на цьому Mac.","Проверь вход через ChatGPT в bOS и Codex на этом Mac.","Check your ChatGPT sign-in in bOS and Codex on this Mac.","יש לבדוק את חשבון ChatGPT ב־bOS וב־Codex במחשב הזה.")
        default:return w("Перевір підключення в застосунках ChatGPT і спробуй знову.","Проверь подключение в приложениях ChatGPT и повтори.","Check the connection in ChatGPT Apps, then try again.","יש לבדוק את החיבור ביישומי ChatGPT ולנסות שוב.")
        }
    }
    private var controls:some View {
        HStack(spacing:6) {
            ForEach(GoogleSurface.allCases) {s in
                Button {
                    if s != service {clear();service=s}
                }label:{
                    Label(s.name,systemImage:s.icon).font(.system(size:13,weight:.medium))
                        .frame(maxWidth:.infinity).padding(.vertical,10).contentShape(Rectangle())
                        .foregroundStyle(s==service ? Color.ink : Color.muted)
                        .background(s==service ? Color.accent.opacity(0.32) : Color.clear,in:RoundedRectangle(cornerRadius:9))
                }.buttonStyle(.plain)
                 .accessibilityAddTraits(service==s ? .isSelected:[])
            }
        }.padding(4).background(Color.surface,in:RoundedRectangle(cornerRadius:13))
    }
    private var intro:some View {
        VStack(alignment:.leading,spacing:15){
            Spacer()
            Image(systemName:"person.badge.shield.checkmark").font(.system(size:30)).foregroundStyle(Color.aqua)
            Text(w("Твій Google у bOS","Твой Google в bOS","Your Google account in bOS","חשבון Google שלך ב־bOS"))
                .font(.system(size:23,weight:.semibold))
            Text(w("Спочатку перевір акаунт, підключений до ChatGPT. Вибрані матеріали відкриються тільки тут, на Mac.",
                   "Сначала проверь аккаунт, подключённый к ChatGPT. Выбранные материалы откроются только здесь, на Mac.",
                   "Check the account linked to ChatGPT first. Selected results open here on this Mac.",
                   "קודם יש לבדוק איזה חשבון מחובר ל־ChatGPT. התוצאות הנבחרות ייפתחו כאן בלבד, ב־Mac."))
                .font(.system(size:14)).lineSpacing(4).foregroundStyle(Color.muted).fixedSize(horizontal:false,vertical:true)
            Button {perform("profile")} label:{
                Label(w("Перевірити акаунт","Проверить аккаунт","Check account","בדיקת חשבון")+" · "+service.name,
                      systemImage:"person.crop.circle").padding(.vertical,3)
            }.buttonStyle(.borderedProminent).tint(Color.accent).controlSize(.large).disabled(!allowed || loading)
            if !allowed {
                Text(station.restricted ? w.pinned : w("Увійди в bOS через ChatGPT на цьому Mac.",
                    "Войди в bOS через ChatGPT на этом Mac.","Sign in to bOS with ChatGPT on this Mac.",
                    "יש להיכנס אל bOS באמצעות ChatGPT ב־Mac הזה.")).foregroundStyle(Color.muted)
            }
            Spacer()
        }.padding(.horizontal,12)
    }
    private func row(_ card:DisplayCard)->some View {
        Button {perform("preview",card)} label:{
            HStack(spacing:12) {
                Circle().fill(card.unread==true ? Color.aqua : Color.plum.opacity(0.4)).frame(width:6,height:6)
                VStack(alignment:.leading,spacing:4) {
                    Text(verbatim:card.title).font(.system(size:14,weight:.semibold)).lineLimit(2)
                    if !card.caption.isEmpty {Text(verbatim:card.caption).font(.caption).foregroundStyle(Color.plum).lineLimit(1)}
                    if !card.snippet.isEmpty {Text(verbatim:card.snippet).foregroundStyle(Color.muted).lineLimit(2)}
                }
                Spacer()
                Image(systemName:"chevron.forward").foregroundStyle(Color.muted)
            }.padding(13).background(Color.surface,in:RoundedRectangle(cornerRadius:12)).contentShape(Rectangle())
        }.buttonStyle(.plain).disabled(loading)
    }
    @ViewBuilder private func contents(_ who:DisplayResult)->some View {
        HStack{
            Image(systemName:"checkmark.shield").foregroundStyle(Color.aqua)
            Text(verbatim:who.hint ?? "Google").lineLimit(1)
            Spacer()
            Text(who.company==true ? "Workspace" : w("Інший домен","Другой домен","Other domain","דומיין אחר"))
                .foregroundStyle(who.company==true ? Color.aqua : Color.orange)
            Button {clear()} label:{Image(systemName:"arrow.triangle.2.circlepath")}.accessibilityLabel(w.retry)
        }.font(.system(size:12,weight:.medium))
        if let detail,let card=detail.items?.first {
            Button {self.detail=nil} label:{Label(service.name,systemImage:"chevron.backward")}.buttonStyle(.borderless)
            ScrollView {
                VStack(alignment:.leading,spacing:12) {
                    Text(verbatim:card.title).font(.title3.bold())
                    Text(verbatim:card.caption).foregroundStyle(Color.plum)
                    Text(verbatim:detail.body.flatMap({$0.isEmpty ? nil : $0}) ?? "—")
                        .lineSpacing(4).font(.system(size:14))
                }.frame(maxWidth:.infinity,alignment:.leading).textSelection(.enabled)
            }
        }else{
            HStack {
                Image(systemName:"magnifyingglass").foregroundStyle(Color.muted)
                TextField(service.scope(w),text:$query)
                    .textFieldStyle(.plain).autocorrectionDisabled(true).onSubmit {if canRead {perform("search")}}
                Button(w("Показати","Показать","Show","הצגה")) {perform("search")}
                  .buttonStyle(.borderedProminent).tint(Color.accent).disabled(!canRead)
            }.padding(10).background(Color.surface,in:RoundedRectangle(cornerRadius:12))
            if let result {
                if result.isEmpty {Text(w("Нічого не знайдено","Ничего не найдено","No results","אין תוצאות")).foregroundStyle(Color.muted)}
                else {
                    Text(service.scope(w)+" · "+w("До 12 результатів","До 12 результатов","Up to 12 results","עד 12 תוצאות"))
                        .font(.caption).foregroundStyle(Color.muted)
                    ScrollView{LazyVStack(spacing:7){ForEach(result){card in row(card)}}}
                }
            }else if !loading {
                Text(w("Натисни «Показати», щоб переглянути дані цього акаунта.",
                       "Нажми «Показать», чтобы открыть данные этого аккаунта.",
                       "Choose Show to read from this account.","כדי לקרוא נתונים מחשבון זה יש לבחור בהצגה."))
                   .foregroundStyle(Color.muted)
            }
            Spacer(minLength:0)
        }
    }
    private var canRead:Bool {
        !loading && allowed && trimmed.utf16.count<=110 && (service != .drive || !trimmed.isEmpty)
    }
    var body:some View {
        VStack(alignment:.leading,spacing:14){
            HStack{
                Text("Google").font(.system(size:22,weight:.semibold))
                Text("· ChatGPT").foregroundStyle(Color.muted)
                Spacer()
                if loading {ProgressView().controlSize(.small)}
                Button {clear();dismiss()} label:{Image(systemName:"xmark.circle.fill").font(.title2)}
                    .accessibilityLabel(w.close).buttonStyle(.plain).keyboardShortcut(.cancelAction)
            }
            controls
            if let profile,allowed {contents(profile)}else{intro}
            if !error.isEmpty {Text(failure).font(.callout).foregroundStyle(Color.orange)}
            Divider()
            Label(w("У журналі bOS видно сервіс, дію та час. Пошук і вміст залишаються поза журналом.",
                    "В журнале bOS видны сервис, действие и время. Поиск и содержимое остаются вне журнала.",
                    "bOS logs service, action and time. Searches and content stay out of the log.",
                    "bOS מתעד את השירות, הפעולה והזמן בלבד. תוכן ושאילתות אינם ביומן."),systemImage:"lock")
                .font(.system(size:12)).lineSpacing(2).foregroundStyle(Color.muted).fixedSize(horizontal:false,vertical:true)
        }.padding(22).frame(width:495,height:501).background(Color.canvas).foregroundStyle(Color.ink)
         .preferredColorScheme(.dark).privacySensitive()
         .onChange(of:station.seatID){_,_ in clear();dismiss()}
         .onReceive(NSWorkspace.shared.notificationCenter.publisher(for:NSWorkspace.screensDidSleepNotification)){_ in clear();dismiss()}
         .onDisappear {clear()}
    }
}
