import AppKit
import SwiftUI

extension ShellLanguage {
    var linkOne:String {self("Зв’язати чат","Связать чат","Link chat","קישור שיחה")}
    var separateChat:String {self("В окремий чат","В отдельный чат","Show separately","להציג בנפרד")}
    var hideSource:String {self("Прибрати зі списку","Убрать из списка","Hide from list","הסתרה מהרשימה")}
    var showSource:String {self("Показати в чатах","Показать в чатах","Show in chats","הצגה בשיחות")}
    var chatSources:String {self("Підключення чатів","Подключения чатов","Chat connections","חיבורי צ׳אטים")}
    var onlyYou:String {self("Зв’язок бачиш лише ти на своїх пристроях. Повідомлення залишаються в розмові, звідки вони надійшли.",
        "Связь видна только тебе на твоих устройствах. Сообщения остаются в исходном чате.",
        "Only you see the link on your devices. Messages stay in their original conversation.",
        "רק לך הקישור גלוי במכשירים שלך. ההודעות נשארות בשיחה המקורית.")}
    var linkElsewhere:String {self("Спочатку відокрем цей чат","Сначала отдели этот чат","Separate this chat first","תחילה יש להפריד את השיחה")}
    var noSources:String {self("Підключи перший чат через Telegram","Подключи первый чат через Telegram","Connect your first chat via Telegram","חיבור השיחה הראשונה דרך טלגרם")}
}
struct SourceChoice:Identifiable {
    let id=UUID()
    var from:ChatOrigin?
    var to:NativeDialog?
}
struct SourceSelection:View {
    @ObservedObject var shell:WindowBridge
    @ObservedObject var desk:NativeDesk
    @ObservedObject var inbox:NativeMessenger
    @ObservedObject var sources:NativeSources
    let choice:SourceChoice
    @Environment(\.dismiss) private var dismiss
    @ViewState private var manage=false
    @ViewState private var query=""
    @ViewState private var failed=false
    private var w:ShellLanguage{shell.words}
    private var row:ChatOrigin? {sources.rows.first{$0.id==choice.from?.id}}
    private var destination:NativeDialog? {inbox.dialogs.first{$0.to==choice.to?.to}}
    private func perform(_ item:ChatOrigin,_ to:NativeTarget?=nil,hide:Bool=false) {
        failed=false
        Task { @MainActor in
            if await sources.link(item,to:to,hide:hide){dismiss()}else{failed=true}
        }
    }
    @ViewBuilder private func entry(_ item:ChatOrigin)->some View {
        let target=item.to.flatMap{value in inbox.dialogs.first{$0.to==value}}
        HStack(spacing:10){
            Image(systemName:item.provider.symbol).foregroundStyle(Color.sky)
            VStack(alignment:.leading,spacing:4){
                Text(verbatim:item.name).lineLimit(2).fontWeight(.medium)
                Text(verbatim:item.provider.label+(target.map{" → "+w.room($0)} ?? "")).foregroundStyle(Color.muted).font(.caption)
            }
            Spacer()
            if let destination, item.to==nil {
                Button(w.linkOne){perform(item,destination.to)}
            }else if item.to != nil {
                Button(w.separateChat){perform(item)}.help(target?.to==destination?.to ? w.separateChat:w.linkElsewhere)
            }else if item.hidden==true {
                Button(w.showSource){perform(item)}
            }else {
                Button(w.hideSource){perform(item,hide:true)}
            }
        }.nativeSurface()
    }
    @ViewBuilder private var picker:some View{
        Label(w.onlyYou,systemImage:"lock.fill").font(.callout).foregroundStyle(Color.muted).fixedSize(horizontal:false,vertical:true)
        if let row {
            entry(row)
        }else if let destination {
            Text(w.room(destination)).font(.title3.bold()).lineLimit(1)
        }
        if choice.from==nil {
            HStack{
                Button {manage=true} label:{Label("Telegram",systemImage:"paperplane")}
                if sources.slack != nil {
                    Button {dismiss();shell.open(.team)} label:{Label("Slack",systemImage:"link")}
                }
            }
        }
        TextField(w("Знайти чат","Найти чат","Search chats","חיפוש שיחה"),text:$query)
            .textFieldStyle(.roundedBorder)
        if failed || sources.trouble {
            HStack{Text(w("Онови список підключень","Обнови список подключений","Refresh chat connections","רעננו את רשימת החיבורים")).foregroundStyle(Color.honey)
                Button(w.retry){failed=false;sources.refresh(force:true)}}
        }
        ScrollView{
            LazyVStack(alignment:.leading,spacing:8){
                if choice.from != nil {
                    if let row,row.to==nil {
                        ForEach(inbox.dialogs.filter{query.isEmpty || w.room($0).localizedCaseInsensitiveContains(query)}){dialog in
                            Button {perform(row,dialog.to)} label:{
                                HStack{
                                    Text(verbatim:w.room(dialog)).lineLimit(1)
                                    Spacer()
                                    Image(systemName:"link").foregroundStyle(Color.plum)
                                }.nativeSurface().contentShape(Rectangle())
                            }.buttonStyle(.plain)
                        }
                    }
                }else if choice.to==nil || destination != nil {
                    ForEach(sources.rows.filter{query.isEmpty || $0.name.localizedCaseInsensitiveContains(query)}){entry($0)}
                    if sources.rows.isEmpty && !sources.loading && !sources.trouble {Text(w.noSources).foregroundStyle(Color.muted)}
                }
            }
        }
    }
    var body:some View {
        VStack(alignment:.leading,spacing:14){
            HStack{
                Text(choice.from != nil || choice.to != nil ? w.linkOne:w.chatSources).font(.title2.bold())
                Spacer()
                if sources.loading || sources.updating {ProgressView().controlSize(.small)}
                Button(w.close){dismiss()}.keyboardShortcut(.cancelAction)
            }
            if manage {
                Button {manage=false;sources.refresh(force:true)} label:{Label(w.back,systemImage:"chevron.backward")}
                TelegramSetup(shell:shell,desk:desk)
            }else{picker}
        }.disabled(sources.updating).padding(20).frame(width:426,height:520)
        .interactiveDismissDisabled(sources.updating)
        .background(Color.canvas).foregroundStyle(Color.ink)
        .onDisappear {sources.refresh(force:true)}
    }
}
