import SwiftUI
import AppKit

struct NativeDay:View {
    @ObservedObject var shell:WindowBridge
    @ObservedObject var desk:NativeDesk
    @Environment(\.accessibilityReduceMotion) private var reduced
    @ViewState private var talk=false
    private var w:ShellLanguage {shell.words}
    private var detail:Bool {desk.style=="detail"}
    private var busy:Bool {desk.loading && desk.snapshot==nil}
    private var greeting:String {
        let name=desk.greeting?.alias ?? ""
        return name.isEmpty ? w.morning:w.morning+", "+name
    }
    private func clock(_ n:Int)->String {String(format:"%02d:%02d",n/60,n%60)}
    private var response:String {
        if desk.celebrating {return w("Ми команда. Рухаємось разом!","Мы команда. Идём вместе!","We’re in this together!","אנחנו צוות, מתקדמים יחד!")}
        if desk.greeting?.firstSetup==true && desk.pace==nil {
            return w("Давай познайомимося. Я допоможу скласти план, підкажу, що змінилося, і покажу, де потрібне твоє рішення.",
                     "Давай познакомимся. Помогу составить план, покажу, что изменилось и где нужно твоё решение.",
                     "Let’s meet. I’ll help plan your day, catch you up and show you where a decision is yours.",
                     "נעים להכיר. נעבור על העדכונים, נתכנן את היום ואציג היכן דרושה החלטה שלך.")
        }
        switch desk.pace {
        case .quiet:return w("Не поспішаймо. Оберемо одну невелику дію. Решта зачекає.","Не спешим. Выберем одно небольшое действие. Остальное подождёт.","Let’s start with one small step. The rest can wait.","נתחיל בצעד קטן אחד. השאר יכול לחכות.")
        case .rested:return w("Радий, що вдалося відпочити. Почнемо з того, що змінилося.","Рад, что удалось отдохнуть. Начнём с изменений.","Glad you had a break. Let’s catch up.","טוב שנחת. נתחיל בעדכונים.")
        case .ready:return desk.style=="decisions" ? w("Перегляньмо, де команда чекає на рішення.","Проверим, где команда ждёт решения.","Let’s see where the team needs a decision.","נבדוק איפה הצוות מחכה להחלטה."):w("Я поруч. Вибери, з чого почнемо.","Я рядом. Выбери, с чего начнём.","I’m here. Choose where to start.","אני כאן. במה נתחיל?")
        case nil:break
        }
        guard let d=desk.greeting else{return w("Готую зведення…","Собираю сводку…","Preparing your brief…","מכין את העדכון…")}
        if d.voice=="silent" {return w.today}
        if !d.within {return w("Зараз поза твоїм графіком. Можемо просто переглянути новини.","Сейчас нерабочее время. Можно просто посмотреть новости.","Outside your usual hours. A quick catch-up is enough.","עכשיו מחוץ לשעות שלך. אפשר פשוט להתעדכן.")}
        if d.gentle {return w("Візьмемо комфортний темп. З чого тобі зручно почати?","Выберем спокойный темп. С чего удобно начать?","Let’s ease in. What feels manageable?","נתקדם בנחת. במה נוח לך להתחיל?")}
        if d.firstSetup {return w("Я твій помічник. Познайомимося й підберемо зручний ритм.","Я твой помощник. Познакомимся и подберём удобный ритм.","I’m your assistant. Let’s get to know each other and find your rhythm.","אני העוזר שלך. נכיר ונבחר קצב נוח.")}
        return w("Ось що змінилося, поки тебе не було.","Вот что изменилось, пока тебя не было.","Here’s what changed while you were away.","אלה העדכונים מהזמן שלא היית כאן.")
    }
    private func pace(_ value:NativeDesk.Pace,_ title:String,_ symbol:String)->some View{
        NativeAction(label:title,symbol:symbol,primary:desk.pace==value){
            desk.pace=desk.pace==value ? nil:value
            if value == .ready {desk.cheer()}
        }
    }
    private var styleMenu:some View {
        Menu {
            ForEach(["auto","focus","decisions","detail"],id:\.self){ v in
                Button {desk.choose(v)} label:{
                    if desk.greeting?.style==v {Label(w.layoutTitle(v),systemImage:"checkmark")}
                    else {Text(w.layoutTitle(v))}
                }
            }
        }label:{
            Label(w.viewMode+" · "+w.layoutTitle(desk.style),systemImage:"slider.horizontal.3").fixedSize()
        }.menuStyle(.borderlessButton).fixedSize().disabled(desk.selecting || desk.greeting==nil)
    }
    private func head(_ narrow:Bool)->some View{
        VStack(alignment:.leading,spacing:15) {
            HStack {
                Text(Date(),format:.dateTime.weekday(.wide).day().month(.wide))
                    .font(.system(size:detail ? 15:13,weight:.medium)).foregroundStyle(Color.muted).lineLimit(1)
                Spacer()
                styleMenu
                NativeAction(label:w.refreshData,symbol:"arrow.clockwise",compact:true){desk.refreshAll()}.disabled(desk.loading)
            }
            HStack(spacing:narrow ? 12:22){
                OfficePilot(shell:shell,desk:desk,size:detail || narrow ? 72:112,acting:busy)
                VStack(alignment:.leading,spacing:7) {
                    if let name=desk.greeting?.pilot,!detail {
                        Text(verbatim:name).font(.system(size:13,weight:.semibold)).foregroundStyle(Color.plum)
                    }
                    Text(verbatim:greeting).font(.system(size:narrow ? 26:38,weight:.bold,design:.rounded)).tracking(-0.7).lineLimit(2).minimumScaleFactor(0.8)
                    Text(response).font(.system(size:detail ? 18:16)).foregroundStyle(Color.ink.opacity(0.85)).fixedSize(horizontal:false,vertical:true)
                }
                Spacer(minLength:1)
            }
            if let value=desk.greeting {
                if value.firstSetup && !desk.restricted {
                    NativeAction(label:w("Почати знайомство","Начать знакомство","Get to know me","נעים להכיר"),symbol:"waveform",primary:true){talk=true}
                }else if !detail && value.voice=="kind" {
                    ViewThatFits(in:.horizontal){
                        HStack(spacing:8){choices}
                        VStack(alignment:.leading,spacing:6){choices}
                    }
                }
                if let interval=value.nextOverlap {
                    HStack(spacing:7){
                        Image(systemName:"person.2")
                        Text(value.together ? w("Спільний час до ","Общее время до ","Shared hours until ","זמן משותף עד ")+clock(interval.end) :
                            w("Спільний час","Общее время","Shared hours","זמן משותף")+" · "+dayName(interval.days)+" "+clock(interval.start)+"–"+clock(interval.end))
                        Text(w("Київ","Киев","Kyiv","קייב")).foregroundStyle(Color.muted)
                    }.font(.system(size:detail ? 15:13)).foregroundStyle(value.together ? Color.aqua:Color.muted)
                }
            }
        }.padding(.bottom,3)
    }
    @ViewBuilder private var choices:some View {
        pace(.ready,w("До роботи","За работу","Let’s start","מתחילים"),"bolt")
        pace(.rested,w("Після відпочинку","После отдыха","I’ve rested","נחתי"),"moon.stars")
        pace(.quiet,w("Повільніше","Помедленнее","Take it slow","לאט יותר"),"leaf")
    }
    private func dayName(_ offset:Int)->String {
        guard offset>0 else{return w("сьогодні","сегодня","today","היום")}
        var c=Calendar(identifier:.gregorian)
        c.timeZone=TimeZone(identifier:"Europe/Kyiv") ?? .current
        let f=DateFormatter()
        f.locale=Locale(identifier:shell.locale);f.timeZone=c.timeZone;f.dateFormat="EEE"
        return f.string(from:c.date(byAdding:.day,value:offset,to:Date()) ?? Date())
    }
    private func section(_ title:String,_ symbol:String,_ action:(()->Void)?=nil)->some View {
        HStack(spacing:10) {
            Image(systemName:symbol).font(.system(size:17,weight:.medium)).foregroundStyle(Color.plum)
            Text(title).font(.system(size:detail ? 19:17,weight:.semibold)).lineLimit(2)
            Spacer(minLength:0)
            if let action {Button(action:action){Image(systemName:"arrow.up.forward").frame(width:29,height:29).contentShape(Rectangle())}.buttonStyle(.plain).help(title).accessibilityLabel(title)}
        }
    }
    private func metric(_ label:String,_ number:Int,_ color:Color = .ink)->some View{
        VStack(alignment:.leading,spacing:3) {
            Text("\(number)").font(.system(size:detail ? 31:28,weight:.semibold,design:.rounded)).monospacedDigit().foregroundStyle(color).lineLimit(1).minimumScaleFactor(0.6)
            Text(label).font(.system(size:detail ? 15:13)).lineLimit(2).foregroundStyle(Color.muted)
        }.frame(maxWidth:.infinity,alignment:.leading).accessibilityElement(children:.combine)
    }
    private func openNews(_ item:NativeReturn.Item) {
        if item.id != nil && !shell.draftSlot.isEmpty {shell.focus(item);return}
        switch item.kind {
        case "chat":desk.show(.chat)
        case "meeting":shell.open(.calendar)
        case "task":shell.open(.plan)
        default:shell.open(.dashboard)
        }
    }
    private func news(_ d:NativeReturn)->some View {
        VStack(alignment:.leading,spacing:15){
            section(d.first || d.limited ? w("За останні 7 днів","За последние 7 дней","Last 7 days","7 הימים האחרונים"):w("Поки тебе не було","Пока тебя не было","While you were away","בזמן שלא היית"),"bell")
            HStack(alignment:.top){
                metric(w("Повідомлень","Сообщений","Messages","הודעות"),d.messages)
                metric(w("Змін задач","Изменений задач","Task updates","עדכוני משימות"),d.tasks)
                metric(w("Зустрічей","Встреч","Meetings","פגישות"),d.meetings)
            }
            if let count=d.direct,count>0 {
                NativeAction(label:w("Особисті непрочитані","Личные непрочитанные","Unread direct messages","הודעות אישיות שלא נקראו")+" · "+String(count),symbol:"envelope.badge"){
                    desk.show(.chat)
                }
            }
            if d.updates.isEmpty && (d.direct ?? 0)==0 {
                Text(w("Усе переглянуто. Нових змін немає.","Вы в курсе. Новых изменений нет.","You’re all caught up.","הכול מעודכן.")).foregroundStyle(Color.muted)
            }else{
                ForEach(Array(d.updates.prefix(desk.pace == .quiet ? 1:4).enumerated()),id:\.offset){_,item in
                    Divider()
                    Button {openNews(item)} label:{
                        HStack(spacing:10) {
                            Image(systemName:item.kind=="chat" ? "bubble.left":item.kind=="meeting" ? "calendar":item.kind=="task" ? "checklist":"flag")
                                .foregroundStyle(Color.aqua).frame(width:16)
                            Text(verbatim:item.label).font(.system(size:detail ? 16:14)).lineLimit(2).multilineTextAlignment(.leading)
                            Spacer(minLength:2)
                            Image(systemName:"chevron.forward").foregroundStyle(Color.muted)
                        }.frame(minHeight:24).contentShape(Rectangle())
                    }.buttonStyle(.plain)
                }
            }
        }.nativeSurface()
    }
    private func plan(_ v:NativeReturn)->some View{
        VStack(alignment:.leading,spacing:13){
            section(w("Наступний крок","Следующий шаг","Next step","הצעד הבא"),"scope"){shell.open(.plan)}
            if let first=v.next {
                Text(verbatim:first).font(.system(size:detail ? 20:18,weight:.medium)).lineLimit(3).textSelection(.enabled)
            }else {
                Text(v.firstSetup ? w("Розкажи асистенту, як хочеш працювати.","Расскажи помощнику, как хочешь работать.","Tell your assistant how you like to work.","אפשר לספר לעוזר איך נוח לך לעבוד.") :
                    w("Можна скласти план разом або відкрити вільний час у календарі.","Можно составить план вместе или посмотреть свободное время.","Plan together or check your calendar for free time.","אפשר לתכנן יחד או לבדוק זמן פנוי ביומן.")).foregroundStyle(Color.muted)
            }
            if let work=desk.snapshot?.work {
                HStack(alignment:.top) {
                    metric(w("У роботі","В работе","Open","פתוחות"),work.open)
                    metric(w("На сьогодні","На сегодня","Due today","להיום"),work.due)
                    metric(w("Прострочено","Просрочено","Overdue","באיחור"),work.late,work.late>0 ? .honey:.ink)
                }
            }
            ViewThatFits {
                HStack{planButtons(v)}
                VStack(alignment:.leading){planButtons(v)}
            }
        }.nativeSurface(Color(rgb:0x211d38))
    }
    @ViewBuilder private func planButtons(_ v:NativeReturn)->some View {
        NativeAction(label:v.firstSetup ? w.plan:w("План на день","План на день","Plan my day","תכנון היום"),symbol:"arrow.right",primary:true){
            if v.firstSetup || desk.restricted {shell.open(.plan)} else {talk=true}
        }
        NativeAction(label:"ChatGPT Work",symbol:"sparkles"){desk.show(.work)}
    }
    private func sales(_ value:NativePulse,_ intake:NativePulse.Leads)->some View {
        VStack(alignment:.leading,spacing:14){
            section(w.report,"chart.bar.xaxis"){shell.open(.report)}
            HStack(spacing:6){
                ForEach(value.visible,id:\.self){ area in
                    Button {desk.refresh(area)} label:{
                        Text(area=="sales" ? "bOS CRM":"bOS Tracker").font(.system(size:14,weight:.medium))
                            .padding(.horizontal,14).frame(height:32)
                            .background(area==intake.area ? Color.plum.opacity(0.17):Color.inset,in:Capsule())
                            .foregroundStyle(area==intake.area ? Color.plum:Color.muted)
                    }.buttonStyle(.plain)
                }
                Spacer(minLength:0)
                if intake.stale || desk.expired {Image(systemName:"exclamationmark.triangle").foregroundStyle(Color.honey)}
            }
            HStack(alignment:.top){
                metric(w("Сьогодні","Сегодня","Today","היום"),intake.total,.aqua)
                metric("NA",intake.na)
                metric(w("Передзвонити","Перезвонить","Callbacks","לחזור"),intake.callback)
            }
            HStack{
                Image(systemName:intake.delta==0 ? "equal":intake.delta>0 ? "arrow.up.right":"arrow.down.right")
                Text("\(abs(intake.delta)) "+w("до вчора на цей час","ко вчера на это время","vs this time yesterday","לעומת אתמול בשעה זו"))
            }.font(.system(size:detail ? 16:13)).foregroundStyle(Color.muted)
            if let week=intake.visits {
                Divider()
                Text(week.from+" – "+week.through).font(.caption.monospaced()).foregroundStyle(Color.muted)
                HStack(alignment:.top){
                    metric(w("Заброньовано","Забронировано","Booked","נקבעו"),week.booked)
                    metric(w("Виїздів","Выездов","Visits done","ביקורים שבוצעו"),week.finished,.aqua)
                    metric(w("Без наряду","Без наряда","Unassigned","טרם שויכו"),week.handoff,week.handoff>0 ? .honey:.ink)
                }
            }
            if let week=intake.visits,week.handoff>0 {
                Button{shell.open(.handoff)}label:{
                  HStack(spacing:10){
                    Image(systemName:"doc.text.magnifyingglass").foregroundStyle(Color.honey)
                    Text(w("Звірити призначення майстра","Сверить назначение мастера","Check technician assignments","בדיקת שיבוץ הטכנאי"))
                        .font(.system(size:detail ? 16:14,weight:.medium))
                    Spacer()
                    Image(systemName:"arrow.forward").foregroundStyle(Color.plum)
                  }.padding(11).background(Color.plum.opacity(0.08),in:RoundedRectangle(cornerRadius:11))
                    .contentShape(Rectangle())
                }.buttonStyle(.plain)
            }
            let sync=intake.lastSync.flatMap{NativeClock.pretty($0,shell.locale)}
            Text((intake.stale || desk.expired ? w("Потрібне оновлення","Нужно обновление","Refresh needed","נדרש עדכון"):w("Синхронізовано","Синхронизировано","Synced","סונכרן"))+" · "+(sync ?? "—"))
                .font(.system(size:detail ? 15:12)).foregroundStyle(intake.stale || desk.expired ? Color.honey:Color.muted)
        }.nativeSurface()
    }
    private func decisions(_ v:NativePulse)->some View {
        VStack(alignment:.leading,spacing:13){
            section(w("Потрібна увага","Требует внимания","Needs attention","דורש תשומת לב"),"checkmark.seal"){shell.open(.activity)}
            if let m=v.requests {
                HStack(alignment:.top){
                    metric(w("Фінансові запити","Финансовые заявки","Pending requests","בקשות ממתינות"),m.pending)
                    metric(w("Моє погодження","Моё согласование","For my review","לאישורי"),m.review,m.review>0 ? .honey:.ink)
                    metric(w("Від агентів","От агентов","Agent requests","מהסוכנים"),v.reviews.count)
                }
            }
            ForEach(v.reviews.prefix(4)) {review in
                Divider()
                VStack(alignment:.leading,spacing:9) {
                    Text(review.client.uppercased()+"  ·  "+w.reviewTitle(review.action)+"  ·  "+review.area.uppercased())
                        .font(.system(size:14,weight:.medium))
                    HStack{
                        NativeAction(label:w("Переглянути","Посмотреть","Open","פתיחה"),symbol:"eye",primary:true){
                            desk.decide(review,open:true,shell:shell)
                        }
                        NativeAction(label:w("Відхилити","Отклонить","Dismiss","דחייה"),symbol:"xmark"){
                            desk.decide(review,open:false,shell:shell)
                        }
                    }.disabled(desk.prompt != nil || review.screen==nil)
                }
            }
            if detail {
                Text(w("Джерело — запити цього простору й журнал агентів.","Источник — заявки этого пространства и журнал агентов.","Source · Workspace requests and agent log.","מקור המידע הוא בקשות סביבת העבודה ויומן הסוכנים."))
                    .font(.system(size:15)).foregroundStyle(Color.muted)
            }
        }.nativeSurface()
    }
    @ViewBuilder private var left:some View{
        if let v=desk.snapshot,desk.style != "focus" {decisions(v)}
        if desk.style=="decisions",let v=desk.snapshot,let leads=v.intake {sales(v,leads)}
        if desk.style != "decisions",let g=desk.greeting {plan(g)}
        if detail,let g=desk.greeting {news(g)}
    }
    @ViewBuilder private var right:some View{
        if !detail,let g=desk.greeting {news(g)}
        if desk.style=="decisions",let g=desk.greeting {plan(g)}
        if desk.style=="focus",let v=desk.snapshot {decisions(v)}
        if desk.style != "decisions",let v=desk.snapshot,let leads=v.intake {sales(v,leads)}
        shortcuts
    }
    private var shortcuts:some View{
        VStack(alignment:.leading,spacing:12){
            section(w("Швидкий доступ","Быстрый доступ","Quick access","גישה מהירה"),"square.grid.2x2"){shell.open(.apps)}
            LazyVGrid(columns:[GridItem(.adaptive(minimum:134),alignment:.leading)],alignment:.leading,spacing:10){
                NativeAction(label:w.plan,symbol:"checklist"){shell.open(.plan)}
                NativeAction(label:w.team,symbol:"person.2"){desk.show(.chat)}
                NativeAction(label:w("Календар","Календарь","Calendar","יומן"),symbol:"calendar"){shell.open(.calendar)}
                NativeAction(label:w("Пошта","Почта","Mail","דואר"),symbol:"envelope"){shell.open(.mail)}
                NativeAction(label:w.agents,symbol:"point.3.connected.trianglepath.dotted"){shell.open(.agents)}
                NativeAction(label:w("Простір","Пространство","Workspace","סביבת עבודה"),symbol:"rectangle.grid.1x2"){shell.open(.dashboard)}
            }
        }.nativeSurface(Color.rail)
    }
    var body:some View {
        GeometryReader { box in
            ScrollView {
                VStack(alignment:.leading,spacing:16){
                    head(box.size.width<680)
                    if desk.failed || desk.restricted {
                        HStack {
                            Image(systemName:"info.circle")
                            Text(desk.restricted ? w.pinned:w.noNetwork).fixedSize(horizontal:false,vertical:true)
                            Spacer()
                            Button(w.retry){desk.refreshAll()}
                        }.padding(13).foregroundStyle(Color.honey).background(Color.honey.opacity(0.09),in:RoundedRectangle(cornerRadius:12))
                    }
                    if busy {ProgressView().progressViewStyle(.linear).tint(Color.plum)}
                    if box.size.width>=790 {
                        HStack(alignment:.top,spacing:18){
                            VStack(alignment:.leading,spacing:16){left}.frame(maxWidth:.infinity)
                            VStack(alignment:.leading,spacing:16){right}.frame(maxWidth:.infinity)
                        }
                    }else{
                        if let g=desk.greeting {news(g)}
                        if let v=desk.snapshot,desk.style != "focus" {decisions(v)}
                        if let g=desk.greeting {plan(g)}
                        if let v=desk.snapshot,let f=v.intake {sales(v,f)}
                        if let v=desk.snapshot,desk.style=="focus" {decisions(v)}
                        shortcuts
                    }
                }.padding(.horizontal,box.size.width<520 ? 14:28).padding(.vertical,17)
                    .frame(maxWidth:1150).frame(maxWidth:.infinity)
            }
            .background(LinearGradient(colors:[Color(rgb:0x151528),Color.canvas],startPoint:.topLeading,endPoint:.bottomTrailing))
        }.environment(\.locale,Locale(identifier:shell.locale))
         .sheet(isPresented:$talk) {
            if let seat=desk.account,!desk.restricted {
                DailyConversation(shell:shell,desk:desk,account:seat)
            }
         }
    }
}
enum NativeClock{
    static func pretty(_ s:String,_ lang:String) -> String?{
        let parser=ISO8601DateFormatter()
        parser.formatOptions=[.withInternetDateTime,.withFractionalSeconds]
        guard let d=parser.date(from:s) ?? ISO8601DateFormatter().date(from:s) else{return nil}
        let f=DateFormatter()
        f.locale=Locale(identifier:lang)
        f.setLocalizedDateFormatFromTemplate(Calendar.current.isDateInToday(d) ? "HHmm":"MMMdHHmm")
        return f.string(from:d)
    }
}
