import SwiftUI
import AppKit

struct DesktopBody:View {
    @ObservedObject var shell:WindowBridge
    @ObservedObject var desk:NativeDesk
    let width:CGFloat
    @Environment(\.accessibilityReduceMotion) var reduce
    var visible:Bool {shell.authenticated && !shell.offline && shell.reading==nil && desk.page != nil}
    var split:Bool {visible && desk.docked && (desk.page == .work || desk.page == .chat) && width>=990}
    var body:some View {
        HStack(spacing:0){
            ZStack {
                Stage(web:shell.web)
                    .opacity(shell.offline || shell.reading != nil || (visible && !split) ? 0:1)
                    .allowsHitTesting(!shell.offline && shell.reading==nil && (!visible || split))
                    .accessibilityHidden(visible && !split)
                    .environment(\.layoutDirection,.leftToRight)
                if visible && !split {
                    NativeWindow(shell:shell,desk:desk,split:false)
                        .transition(.opacity)
                }
            }.frame(maxWidth:.infinity,maxHeight:.infinity)
            if split {
                Rectangle().fill(Color.line).frame(width:1)
                NativeWindow(shell:shell,desk:desk,split:true)
                    .frame(width:min(510,max(410,width*0.38)))
                    .transition(.move(edge:.trailing).combined(with:.opacity))
            }
        }
        .animation(reduce || desk.quiet ? nil:.easeOut(duration:0.2),value:split)
        .onReceive(NotificationCenter.default.publisher(for:NSApplication.didBecomeActiveNotification)) { _ in
            if shell.authenticated {desk.engaged(returned:true)}
        }
    }
}

extension ShellLanguage {
    var morning:String {
        let hour=Calendar.current.component(.hour,from:Date())
        if hour<5 {return self("Вітаю","Привет","Welcome back","ברוכים השבים")}
        if hour<12 {return self("Доброго ранку","Доброе утро","Good morning","בוקר טוב")}
        if hour<18 {return self("Добрий день","Добрый день","Good afternoon","צהריים טובים")}
        return self("Добрий вечір","Добрый вечер","Good evening","ערב טוב")
    }
    var today:String {self("Мій день","Мой день","My day","היום שלי")}
    var conversations:String {self("Діалоги","Диалоги","Chats","שיחות")}
    var back:String {self("Назад","Назад","Back","חזרה")}
    var refreshData:String {self("Оновити","Обновить","Refresh","רענון")}
    var messageHint:String {self("Повідомлення…","Сообщение…","Message…","הודעה…")}
    var sendText:String {self("Надіслати","Отправить","Send","שליחה")}
    var workBadge:String {self("Робочі гілки","Рабочие ветки","Work threads","שיחות עבודה")}
    var older:String {self("Попередні повідомлення","Ранние сообщения","Earlier messages","הודעות קודמות")}
    var deskOpen:String {self("Усі інструменти","Все инструменты","All tools","כל הכלים")}
    var viewMode:String {self("Вигляд","Вид","View","תצוגה")}
    func layoutTitle(_ key:String)->String {
        switch key {
        case "focus":return self("Фокус","Фокус","Focus","מיקוד")
        case "decisions":return self("Рішення","Решения","Decisions","החלטות")
        case "detail":return self("Звірка","Сверка","Review","בקרה")
        default:return self("За роллю","По роли","By role","לפי תפקיד")
        }
    }
    var noNetwork:String {self("Дані не оновилися. Перевірте з’єднання.","Данные не обновились. Проверьте соединение.","Couldn’t refresh. Check your connection.","העדכון נכשל. בדקו את החיבור.")}
    func workName(_ i:Int)->String {
        if i==3 {return self("Налаштування","Настройка","Installation","הגדרה")}
        if i==0 {return today}
        if i==1 {return self("Робочі матеріали","Рабочие материалы","Work materials","חומרי עבודה")}
        return self("Рішення й перевірки","Решения и проверки","Decisions and reviews","החלטות ובקרה")
    }
    func reviewTitle(_ action:String)->String {
        switch action {
        case "tasks":return plan
        case "intake":return self("Заявки","Заявки","Leads","פניות")
        case "callbacks":return self("Передзвони","Повторные звонки","Callbacks","שיחות חוזרות")
        case "sources":return self("Джерела","Источники","Sources","מקורות")
        default:return activity
        }
    }
}

extension View {
    func nativeSurface(_ color:Color = .surface)->some View {
        self.padding(18).background(color,in:RoundedRectangle(cornerRadius:18,style:.continuous))
            .overlay(RoundedRectangle(cornerRadius:18,style:.continuous).stroke(Color.line,lineWidth:1))
    }
}
struct NativeAction:View {
    let label:String
    var symbol:String
    var primary=false
    var compact=false
    var action:()->Void
    @ViewState private var hover=false
    var body:some View {
        Button(action:action){
            HStack(spacing:7) {
                Image(systemName:symbol).font(.system(size:14,weight:.semibold))
                if !compact {Text(label).lineLimit(2).font(.system(size:14,weight:.medium))}
            }.frame(minWidth:14,minHeight:18)
                .padding(.horizontal,compact ? 10:14).padding(.vertical,9)
                .foregroundStyle(primary ? Color.white:Color.ink)
                .background(primary ? Color.accent.opacity(hover ? 1:0.9):Color.white.opacity(hover ? 0.13:0.065),in:RoundedRectangle(cornerRadius:11))
                .contentShape(Rectangle())
        }.buttonStyle(.plain).onHover{hover=$0}.accessibilityLabel(label).help(label)
    }
}

struct NativeWindow:View {
    @ObservedObject var shell:WindowBridge
    @ObservedObject var desk:NativeDesk
    let split:Bool
    @Environment(\.accessibilityReduceMotion) private var reduced
    private var w:ShellLanguage {shell.words}
    private func tab(_ key:NativeDesk.Page,_ text:String,_ image:String,_ compact:Bool)->some View {
        let chosen=desk.page==key
        return Button {desk.show(key,dock:split && key != .day)} label:{
            HStack(spacing:7) {
                Image(systemName:image).font(.system(size:14,weight:.medium))
                if !compact {Text(text).font(.system(size:14,weight:chosen ? .semibold:.medium)).lineLimit(1)}
                if key == .chat && shell.messages>0 {
                    Text(String(min(shell.messages,99))).font(.caption.bold().monospacedDigit())
                        .foregroundStyle(Color.canvas).padding(.horizontal,5).frame(minWidth:17,minHeight:17).background(Color.aqua,in:Capsule())
                }
            }.padding(.horizontal,compact ? 8:14).frame(minWidth:30,minHeight:36)
                .foregroundStyle(chosen ? Color.ink:Color.muted)
                .background(chosen ? Color.plum.opacity(0.15):Color.clear,in:RoundedRectangle(cornerRadius:10))
                .contentShape(Rectangle())
        }.buttonStyle(.plain).accessibilityLabel(text).help(text)
            .accessibilityAddTraits(chosen ? .isSelected:[])
    }
    private func bar(_ width:CGFloat)->some View{
        HStack(spacing:width<475 ? 1:5) {
            if width>930 {
                Text("bOS").font(.system(size:18,weight:.bold,design:.rounded)).tracking(-0.5).padding(.trailing,14)
            }
            tab(.day,w.today,"sun.max",width<740)
            tab(.chat,w.team,"bubble.left.and.bubble.right",width<740)
            tab(.work,"ChatGPT Work","sparkles",width<535)
            Spacer(minLength:2)
            if desk.page == .work || desk.page == .chat {
                NativeAction(label:split ? w("Розгорнути","Развернуть","Expand","הרחבה"):w("Поруч із роботою","Рядом с работой","Dock beside workspace","הצמדה למרחב"),
                  symbol:split ? "arrow.up.left.and.arrow.down.right":"sidebar.right",compact:true){
                    desk.docked.toggle()
                    if desk.docked && shell.compact {shell.setSmall(false)}
                }
            }
            if desk.page == .day && width>455 {
                NativeAction(label:w.deskOpen,symbol:"square.grid.2x2",compact:width<920){shell.open(.apps)}
            }
            NativeAction(label:w.close,symbol:"xmark",compact:true){desk.hide()}
                .keyboardShortcut(.escape,modifiers:[])
        }.padding(.horizontal,width<475 ? 8:20).frame(height:58).background(Color.rail)
    }
    var body:some View {
        GeometryReader { box in
            VStack(spacing:0){
                bar(box.size.width)
                Rectangle().fill(Color.line).frame(height:1)
                Group {
                    switch desk.page {
                    case .day:NativeDay(shell:shell,desk:desk)
                    case .work:WorkConversation(shell:shell,desk:desk,channel:desk.work)
                    case .chat:TeamConversation(shell:shell,desk:desk,inbox:desk.inbox,sources:desk.inbox.sources)
                    case nil:EmptyView()
                    }
                }.frame(maxWidth:.infinity,maxHeight:.infinity)
                  .animation(reduced || desk.quiet ? nil:.easeOut(duration:0.16),value:desk.page)
            }
        }.background(Color.canvas)
    }
}

struct OfficePilot:View {
    let shell:WindowBridge
    @ObservedObject var desk:NativeDesk
    var size:CGFloat
    var acting=false
    var success=false
    @Environment(\.accessibilityReduceMotion) private var reduced
    @Environment(\.bosWindowVisible) private var windowVisible
    @ViewState private var pulse=false
    var body:some View {
        let happy=success || desk.celebrating || desk.rested
        let moving = windowVisible && !reduced && !desk.quiet
        Button {desk.cheer()} label:{
            ZStack {
                Circle().fill(RadialGradient(colors:[(happy ? Color.aqua:Color.plum).opacity(0.22),Color.clear],
                    center:.center,startRadius:2,endRadius:size*0.58))
                if acting {
                    Circle().trim(from:0.13,to:0.83).stroke(Color.aqua,style:StrokeStyle(lineWidth:2,lineCap:.round))
                        .rotationEffect(.degrees(pulse && moving ? 360:0))
                        .animation(moving ? .linear(duration:2).repeatForever(autoreverses:false):nil,value:pulse)
                }
                Pilot(pilot:shell.pilot,size:size*0.94,animate:moving,bright:happy || acting,sad:desk.pace == .quiet && !happy)
                    .rotationEffect(.degrees(happy && moving ? -6:0))
                    .scaleEffect(happy && moving ? 1.055:1)
            }.frame(width:size,height:size).contentShape(Circle())
        }.buttonStyle(.plain).task(id:moving && acting){pulse=moving && acting}
            .animation(moving ? .spring(response:0.38,dampingFraction:0.56):nil,value:happy)
            .accessibilityLabel(desk.greeting?.pilot ?? shell.words.agent)
    }
}
