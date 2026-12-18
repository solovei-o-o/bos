import SwiftUI
import AppKit

struct MessageComposer:View {
    let w:ShellLanguage
    @Binding var draft:String
    var hint:String
    var max:Int
    var blocked=false
    var sending=false
    var stop:(()->Void)?
    var submit:()->Void
    @FocusState private var focused:Bool
    private var available:Bool {
        !blocked && !sending && !draft.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty && draft.utf16.count<=max
    }
    var body:some View {
        VStack(spacing:7) {
            HStack(alignment:.bottom,spacing:11){
                TextField(hint,text:$draft,axis:.vertical)
                    .focused($focused).textFieldStyle(.plain).lineLimit(1...6)
                    .font(.system(size:16)).padding(.vertical,10).padding(.horizontal,5)
                    .onSubmit {if available {submit()}}
                if let stop,sending {
                    NativeAction(label:w("Зупинити","Остановить","Stop","עצירה"),symbol:"stop.fill",compact:true,action:stop)
                }else{
                    NativeAction(label:w.sendText,symbol:"arrow.up",primary:available,compact:true){
                        guard available else{return}
                        submit();focused=true
                    }.disabled(!available).keyboardShortcut(.return,modifiers:.command)
                }
            }.padding(7).background(Color.surface,in:RoundedRectangle(cornerRadius:16))
                .overlay(RoundedRectangle(cornerRadius:16).stroke(focused ? Color.plum:Color.line,lineWidth:focused ? 1.4:1))
            if draft.utf16.count>=max-200 {
                Text("\(draft.utf16.count) / \(max)").font(.caption.monospacedDigit())
                    .foregroundStyle(draft.utf16.count>max ? Color.blush:Color.muted)
            }
        }.onAppear{focused=true}
    }
}

struct DeskBubble<Tail:View>:View {
    let author:String
    let text:String
    let mine:Bool
    var stamp:String?=nil
    var quote:String?=nil
    var checked=false
    var modelReply=false
    @ViewBuilder var tail:()->Tail
    var body:some View{
        HStack(alignment:.bottom,spacing:0) {
            if mine {Spacer(minLength:35)}
            VStack(alignment:.leading,spacing:7) {
                HStack(spacing:8) {
                    if !mine {Text(verbatim:author).font(.system(size:13,weight:.semibold)).foregroundStyle(Color.aqua).lineLimit(1)}
                    if let stamp {Text(stamp).font(.system(size:11)).foregroundStyle(Color.ink.opacity(0.67))}
                    if mine && checked {Image(systemName:"checkmark.circle.fill").font(.caption2).foregroundStyle(Color.aqua)}
                }
                if let quote {
                    Text(verbatim:quote).lineLimit(2).font(.system(size:13)).foregroundStyle(Color.ink.opacity(0.8))
                        .padding(.leading,9).overlay(alignment:.leading){Capsule().fill(Color.plum).frame(width:3)}
                }
                (modelReply ? Text(WorkNote(text).display):Text(verbatim:text))
                    .font(.system(size:15)).lineSpacing(3).fixedSize(horizontal:false,vertical:true)
                    .textSelection(.enabled).multilineTextAlignment(.leading)
                tail()
            }.padding(.horizontal,15).padding(.vertical,11)
                .background(mine ? Color(rgb:0x3a3067):Color.surface,
                    in:UnevenRoundedRectangle(topLeadingRadius:16,bottomLeadingRadius:mine ? 16:5,bottomTrailingRadius:mine ? 5:16,topTrailingRadius:16))
                .frame(maxWidth:670,alignment:mine ? .trailing:.leading)
            if !mine {Spacer(minLength:35)}
        }.frame(maxWidth:.infinity)
    }
}

enum WorkDestination:String,CaseIterable {
    case plan,studio,mail
    @MainActor func label(_ w:ShellLanguage)->String {
        switch self{
        case .plan:return w("Завдання","Задача","Task","משימה")
        case .studio:return w("Бриф воронки","Бриф воронки","Funnel brief","תדריך למשפך")
        case .mail:return w("Лист","Письмо","Email","דוא״ל")
        }
    }
    var icon:String {self == .plan ? "checklist":self == .studio ? "rectangle.and.pencil.and.ellipsis":"envelope"}
}
struct WorkTransfer:Identifiable {
    let id=UUID(),slot:String
    let kind:WorkDestination
    var title:String,body:String
    init(_ kind:WorkDestination,_ slot:String,_ text:String){
        let note=WorkNote(text)
        self.kind=kind;self.slot=slot
        title=kind == .studio ? "":note.subject
        body=kind == .plan ? note.plan:note.body
    }
    var limit:Int {kind == .studio ? 900:3000}
    var valid:Bool {
        guard UUID(uuidString:slot) != nil,body.utf16.count<=limit,title.utf16.count<=160,
              !title.contains(where:{$0.isNewline}) else{return false}
        if kind == .studio {return title.isEmpty && !body.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty}
        return !title.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty
    }
    var fields:[String:String] {["slot":slot,"kind":kind.rawValue,"title":title,"body":body]}
}
struct WorkEditor:View {
    @ObservedObject var shell:WindowBridge
    @ViewState var item:WorkTransfer
    @ViewState private var failed=false
    @ViewState private var busy=false
    @Environment(\.dismiss) private var dismiss
    private var w:ShellLanguage {shell.words}
    var body:some View {
        VStack(alignment:.leading,spacing:15){
            Label(item.kind.label(w),systemImage:item.kind.icon).font(.title2.bold())
            Text(w("Перегляньте текст із ChatGPT. Форма відкриється без збереження й надсилання.",
                   "Проверьте текст из ChatGPT. Форма откроется без сохранения и отправки.",
                   "Review the text from ChatGPT. The form opens without saving or sending.",
                   "בדקו את הטקסט מ־ChatGPT. הטופס ייפתח ללא שמירה או שליחה."))
                .font(.body).foregroundStyle(Color.muted).fixedSize(horizontal:false,vertical:true)
            if item.kind != .studio {
                Text(w("Назва","Название","Title","כותרת")).foregroundStyle(Color.muted).font(.callout)
                TextField(w("Назва","Название","Title","כותרת"),text:$item.title).textFieldStyle(.roundedBorder)
                if item.title.utf16.count>160 {Text("\(item.title.utf16.count) / 160").foregroundStyle(Color.blush)}
            }
            Text(w("Текст","Текст","Text","תוכן")).foregroundStyle(Color.muted).font(.callout)
            TextEditor(text:$item.body).font(.system(size:15)).scrollContentBackground(.hidden)
                .padding(11).background(Color.surface,in:RoundedRectangle(cornerRadius:14))
                .frame(minHeight:90,idealHeight:184,maxHeight:320)
            HStack {
                if failed {Text(w("Перевірте текст і закрийте інші форми.","Проверьте текст и закройте другие формы.","Check the text and close other forms.","בדקו את הטקסט וסגרו טפסים אחרים.")).foregroundStyle(Color.honey)}
                Spacer()
                Text("\(item.body.utf16.count) / \(item.limit)").monospacedDigit()
                    .foregroundStyle(item.body.utf16.count>item.limit ? Color.blush:Color.muted)
            }
            HStack {
                Button(w("Назад","Назад","Back","חזרה")){dismiss()}.keyboardShortcut(.cancelAction)
                Spacer()
                NativeAction(label:w("Відкрити форму","Открыть форму","Open form","פתיחת טופס"),symbol:"arrow.up.right.square",primary:true){
                    guard !busy else{return}
                    busy=true
                    Task {
                        if await shell.prepare(item){dismiss()}else{failed=true;busy=false}
                    }
                }.disabled(!item.valid || !shell.draftKinds.contains(item.kind) || shell.draftSlot != item.slot)
            }
        }.disabled(busy).frame(minWidth:385,idealWidth:480,maxWidth:540)
            .padding(22).background(Color.canvas).foregroundStyle(Color.ink)
            .environment(\.layoutDirection,shell.locale=="he" ? .rightToLeft:.leftToRight)
    }
}

struct WorkConversation:View {
    @ViewState private var transfer:WorkTransfer?
    @ObservedObject var shell:WindowBridge
    @ObservedObject var desk:NativeDesk
    @ObservedObject var channel:WorkChannel
    private var w:ShellLanguage {shell.words}
    private func message(_ code:String)->String {
        switch code {
        case "unverified","signedOut":
            return w("Увійдіть у застосунок ChatGPT на цьому Mac. Потім натисніть «Повторити».","Войдите в ChatGPT на этом Mac и нажмите «Повторить».","Sign in to ChatGPT on this Mac, then retry.","היכנסו ל־ChatGPT ב־Mac הזה ונסו שוב.")
        case "setup":return w("Відкрийте налаштування bOS, щоб перевірити чотири робочі чати.","Откройте настройку bOS, чтобы проверить четыре рабочих чата.","Open bOS setup to check the four work conversations.","פתחו את הגדרת bOS לבדיקת ארבע שיחות העבודה.")
        case "locked","changed","duplicate":return w("Змінився профіль або набір гілок. Поверніться у свій акаунт ChatGPT.","Изменился профиль или список веток. Вернитесь в свой аккаунт ChatGPT.","The profile or thread set changed. Return to your original ChatGPT profile.","הפרופיל או השיחות השתנו. חזרו לחשבון ChatGPT המקורי.")
        case "uncertain":return w("Немає підтвердження. Оновіть гілку перед повтором.","Нет подтверждения. Обновите ветку перед повтором.","Delivery is unconfirmed. Refresh before trying again.","אין אישור מסירה. רעננו לפני ניסיון נוסף.")
        case "policy":return w("У цьому профілі недоступний безпечний текстовий режим.","В этом профиле недоступен безопасный текстовый режим.","Safe text mode is unavailable in this profile.","מצב טקסט מוגן אינו זמין בפרופיל זה.")
        case "secret":return w("Схоже на ключ або пароль. Вилучіть його з повідомлення.","Похоже на ключ или пароль. Уберите его из сообщения.","This looks like a key or password. Remove it before sending.","ייתכן שההודעה מכילה סיסמה או מפתח. יש להסיר אותם.")
        case "busy":return w("У цій гілці вже триває робота.","В этой ветке уже идёт работа.","This conversation is active.","השיחה כבר פעילה.")
        default:return w("Не вдалося отримати відповідь. Оновіть діалог.","Не удалось получить ответ. Обновите диалог.","No reply yet. Refresh this conversation.","עדיין אין תשובה. רעננו את השיחה.")
        }
    }
    private var suggestions:[String] {
        switch channel.topic {
        case 3:return [
          w("Як підключити Gmail у ChatGPT?","Как подключить Gmail в ChatGPT?","How do I connect Gmail in ChatGPT?","איך מחברים Gmail ב־ChatGPT?"),
          w("Поясни кроки для мого домену.","Объясни шаги для моего домена.","Walk me through domain setup.","איך מגדירים את הדומיין שלי?")]
        case 1:return [
          w("Що змінилося від учора?","Что изменилось со вчера?","What changed since yesterday?","מה השתנה מאתמול?"),
          w("Сформулюй одну гіпотезу й спосіб її перевірити.","Сформулируй одну гипотезу и способ проверки.","Suggest one hypothesis and a way to test it.","הצע השערה אחת ודרך לבדוק אותה.")]
        case 2:return [
          w("Що потребує мого рішення?","Где нужно моё решение?","What needs my decision?","מה דורש החלטה שלי?"),
          w("Склади короткий список перевірок.","Составь короткий список проверок.","Draft a review checklist.","הכן רשימת בדיקות קצרה.")]
        default:return [
          w("З чого розпочати сьогодні?","С чего начать сегодня?","Where should I start today?","מה כדאי לעשות קודם?"),
          w("Допоможи обрати одну просту дію.","Помоги выбрать одно простое действие.","Help me choose one small next step.","עזור לי לבחור צעד קטן אחד.")]
        }
    }
    private func tab(_ i:Int,compact:Bool=false)->some View {
        Button {channel.change(i)} label:{
            HStack {
                Image(systemName:i==0 ? "sun.max":i==1 ? "tray.2":i==3 ? "slider.horizontal.3":"checkmark.diamond").accessibilityHidden(true)
                if !compact || i==channel.topic {Text(w.workName(i)).lineLimit(2).multilineTextAlignment(.leading)}
            }.foregroundStyle(channel.topic==i ? Color.ink:Color.muted)
                .padding(.horizontal,13).frame(minHeight:38)
                .background(channel.topic==i ? Color.plum.opacity(0.15):Color.inset,in:RoundedRectangle(cornerRadius:11))
        }.buttonStyle(.plain).disabled(channel.loading || channel.sending)
            .help(w.workName(i)).accessibilityLabel(w.workName(i))
            .accessibilityAddTraits(channel.topic==i ? .isSelected:[])
    }
    private var header:some View {
        VStack(alignment:.leading,spacing:8){
            HStack(spacing:11) {
                OfficePilot(shell:shell,desk:desk,size:54,acting:channel.sending || channel.live,success:channel.progress=="done")
                VStack(alignment:.leading,spacing:3){
                    Text("ChatGPT Work").font(.system(size:18,weight:.semibold))
                    HStack(spacing:6) {
                        Circle().fill(channel.linked==true ? Color.aqua:Color.muted).frame(width:6,height:6)
                        Text(channel.sending ? w("Готую відповідь","Готовлю ответ","Responding","מכין תשובה"):channel.live ?
                            w("Гілка активна","Ветка активна","Thread active","השיחה פעילה"):w.workBadge)
                            .font(.system(size:13)).foregroundStyle(Color.muted)
                    }
                }
                Spacer()
                if channel.loading {ProgressView().controlSize(.small)}
                if channel.currentThread != nil {
                    Button { Task {await channel.openChatGPT()} } label:{Image(systemName:"arrow.up.forward.app").frame(width:25,height:28)}
                        .help(w.openInChatGPT).accessibilityLabel(w.openInChatGPT).buttonStyle(.plain).disabled(desk.restricted)
                }
                Button {shell.startGuide()} label:{Image(systemName:"slider.horizontal.3").frame(width:25,height:28)}
                    .help(w.welcomeGuide).accessibilityLabel(w.welcomeGuide).buttonStyle(.plain).disabled(desk.restricted)
                NativeAction(label:w.refreshData,symbol:"arrow.clockwise",compact:true){channel.retry()}
                    .disabled(channel.loading || desk.restricted)
            }
            ViewThatFits(in:.horizontal) {
                HStack(spacing:6){ForEach(0..<4,id:\.self){tab($0)}}.fixedSize()
                HStack(spacing:6){ForEach(0..<4,id:\.self){tab($0,compact:true)}}
            }.padding(.vertical,1)
        }
    }
    private func center(_ text:String,_ symbol:String)->some View {
        VStack(spacing:12) {
            Image(systemName:symbol).font(.system(size:34)).foregroundStyle(Color.plum)
            Text(text).lineSpacing(4).multilineTextAlignment(.center).frame(maxWidth:450).font(.system(size:15))
        }.padding()
    }
    private var intro:some View{
        ScrollView {
            VStack(spacing:14){
                if desk.restricted {center(w.pinned,"lock.shield")}
                else if let error=channel.error {
                    center(message(error),"exclamationmark.bubble")
                    NativeAction(label:w.retry,symbol:"arrow.clockwise"){channel.retry()}
                }else if channel.linked==false {
                    if channel.topic==3 {
                        center(w.syncConsent,"lock.shield")
                    }else{
                    center(w("Прив’язати три робочі діалоги ChatGPT на цьому Mac до поточного профілю? Вони будуть доступні тут і в ChatGPT Work. Команда їх не бачить.",
                             "Связать три рабочих диалога ChatGPT на этом Mac с текущим профилем? Они будут доступны здесь и в ChatGPT Work. Команда их не увидит.",
                             "Link the three ChatGPT work conversations on this Mac to the current profile? You’ll see them here and in ChatGPT Work. They stay out of team chat.",
                             "לקשר את שלוש שיחות העבודה ב־Mac הזה לפרופיל הנוכחי? השיחות יוצגו כאן וב־ChatGPT Work ויישארו מחוץ לצ׳אט הצוות."),"lock.shield")
                    }
                    NativeAction(label:w.connect,symbol:"link",primary:true){channel.consent()}.disabled(channel.loading)
                }else{ProgressView()}
                if !desk.restricted {
                    NativeAction(label:w.welcomeGuide,symbol:"slider.horizontal.3"){shell.startGuide()}
                }
                NativeAction(label:w.agents,symbol:"switch.2"){shell.open(.agents)}
            }.frame(maxWidth:.infinity).padding(.vertical,24)
        }.frame(maxHeight:.infinity)
    }
    private var conversation:some View {
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment:.leading,spacing:12){
                    if channel.earlier {Button(w.older){channel.older()}.disabled(channel.loading)}
                    if channel.lines.isEmpty && !channel.sending {
                        VStack(alignment:.leading,spacing:14){
                            Text(w.workName(channel.topic)).font(.title2.bold())
                            Text(w("Введи запит або обери початок. Цифри можна додати окремо й переглянути перед надсиланням.",
                                   "Введи запрос или выбери начало. Цифры можно добавить отдельно и проверить перед отправкой.",
                                   "Write a question or choose a starter. You can review any numbers before sending.",
                                   "אפשר לכתוב שאלה או לבחור פתיח. ניתן לבדוק את הנתונים לפני השליחה.")).foregroundStyle(Color.muted)
                            ForEach(suggestions,id:\.self){ starter in
                                Button {append(starter)} label:{
                                    HStack {Image(systemName:"plus.circle").foregroundStyle(Color.plum);Text(starter).multilineTextAlignment(.leading)}
                                    .padding(10).background(Color.surface,in:RoundedRectangle(cornerRadius:11))
                                }.buttonStyle(.plain)
                            }
                        }.padding(.vertical,24)
                    }
                    ForEach(channel.lines){line in
                        DeskBubble(author:"ChatGPT",text:line.hidden ? w("Приховано чутливі дані","Скрыты конфиденциальные данные","Sensitive content hidden","תוכן רגיש הוסתר"):line.text,mine:line.me,modelReply:!line.hidden && !line.me){
                            if !line.me && !line.hidden && !line.text.isEmpty && !shell.draftKinds.isEmpty && !channel.live && !channel.sending {
                                Menu {
                                    ForEach(shell.draftKinds,id:\.rawValue){kind in
                                        Button{transfer=WorkTransfer(kind,shell.draftSlot,line.text)}label:{
                                            Label(kind.label(w),systemImage:kind.icon)
                                        }
                                    }
                                }label:{
                                    Label(w("Підготувати","Подготовить","Prepare","הכנה"),systemImage:"pencil.and.list.clipboard")
                                        .font(.system(size:13,weight:.semibold)).foregroundStyle(Color.aqua)
                                }.menuStyle(.borderlessButton).fixedSize()
                            }
                        }.id(line.id)
                    }
                    if channel.sending || channel.live {
                        HStack{ProgressView().controlSize(.small);Text(w("Думаю…","Думаю…","Thinking…","חושב…")).foregroundStyle(Color.plum)}
                    }
                    Color.clear.frame(height:1).id("last")
                }.padding(.vertical,9)
            }
            .onAppear{proxy.scrollTo("last",anchor:.bottom)}
            .onChange(of:channel.lines.last?.id){_,_ in
                if let item=channel.lines.last,!item.me,item.text.count>420 {
                    proxy.scrollTo(item.id,anchor:.top)
                }else{proxy.scrollTo("last",anchor:.bottom)}
            }
            .onChange(of:channel.sending){_,active in if active {proxy.scrollTo("last",anchor:.bottom)}}
        }
    }
    private func append(_ text:String) {
        if !channel.draft.isEmpty {channel.draft+="\n"}
        channel.draft+=text
    }
    private func tools(_ compact:Bool,mini:Bool=false)->some View{
            HStack(spacing:7) {
                if channel.topic != 3,desk.canShowContext,let value=desk.snapshot?.context(channel.topic,w){
                    NativeAction(label:w("Додати цифри","Добавить цифры","Insert figures","הוספת נתונים"),symbol:"plus.circle",compact:mini){append(value)}
                        .disabled(channel.draft.contains(value))
                }
                if channel.topic==3 {NativeAction(label:w.welcomeGuide,symbol:"slider.horizontal.3",compact:compact){shell.startGuide()}}
                if channel.topic==0 {NativeAction(label:w.plan,symbol:"checklist",compact:compact){shell.open(.plan)}}
                if channel.topic==1,desk.snapshot?.intake != nil {NativeAction(label:w.report,symbol:"chart.bar",compact:compact){shell.open(.salesReport)}}
                if channel.topic==2 {NativeAction(label:w.activity,symbol:"checkmark.seal",compact:compact){shell.open(.activity)}}
                NativeAction(label:w.agent,symbol:"wand.and.stars",compact:compact){shell.open(.pilot)}
                NativeAction(label:w.agents,symbol:"switch.2",compact:compact){shell.open(.agents)}
            }
    }
    @ViewState private var showTools=false
    @ViewState private var privacy=false
    @ViewState private var dictate=false
    @FocusState private var typing:Bool
    private var canSubmit:Bool{
        !channel.loading && !channel.live && !channel.sending && channel.draft.utf16.count<=6000 && !channel.draft.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty
    }
    private func submit(){
        guard canSubmit else{return}
        if let local=WindowBridge.Intent.shortcut(channel.draft) {
            channel.draft=""
            shell.open(local)
        } else {channel.send();typing=true}
    }
    private var engineLabel:String {
        let model=channel.brain?.model ?? "ChatGPT"
        if model.hasPrefix("gpt-") {return "GPT-"+String(model.dropFirst(4)).replacingOccurrences(of:"-astra",with:" Astra")}
        return model
    }
    private var effort:some View {
        Menu {
            Button(w("Звичайний","Обычный","Standard","רגיל")) {channel.persistent=false}
            if channel.brain?.persistent==true {Button("Persistent") {channel.persistent=true}}
        } label:{
            HStack(spacing:4){
                Text(verbatim:engineLabel).lineLimit(1).truncationMode(.middle)
                if channel.persistent {Text("Persistent").foregroundStyle(Color.purple)}
            }.font(.system(size:13,weight:.medium)).minimumScaleFactor(0.8)
        }.menuStyle(.borderlessButton).fixedSize(horizontal:false,vertical:true)
            .disabled(channel.brain?.persistent != true || channel.sending || channel.live)
    }
    private var prompt:some View {
        VStack(spacing:4){
            TextField(w.messageHint,text:$channel.draft,axis:.vertical)
                .focused($typing).textFieldStyle(.plain).lineLimit(1...6)
                .font(.system(size:16)).padding(.top,5).padding(.horizontal,9)
                .onSubmit {submit()}
            HStack(spacing:7){
                Button{showTools.toggle()}label:{Image(systemName:"plus").frame(width:28,height:32)}
                    .accessibilityLabel(w("Дії","Действия","Actions","פעולות"))
                    .popover(isPresented:$showTools){
                        ViewThatFits(in:.horizontal){tools(false).fixedSize();tools(true).fixedSize();tools(true,mini:true)}.padding()
                    }
                Button{privacy.toggle()}label:{Image(systemName:"exclamationmark.shield").foregroundStyle(Color(red:0.7,green:0.24,blue:0)).frame(width:26,height:32)}
                    .accessibilityLabel(w("Конфіденційність","Конфиденциальность","Privacy","פרטיות"))
                    .popover(isPresented:$privacy){
                        Text(w("До ChatGPT надходить текст повідомлення й додані вами дані. Дії в просторі підтверджуєте ви.",
                            "В ChatGPT уходит текст и добавленные вами данные. Действия в пространстве подтверждаете вы.",
                            "ChatGPT receives your message and the data you insert. You confirm workspace actions.",
                            "רק הטקסט והנתונים שהוספת עוברים ל־ChatGPT. הפעולות במרחב דורשות את אישורך."))
                            .frame(width:255,alignment:.leading).fixedSize(horizontal:false,vertical:true).padding()
                    }
                Spacer(minLength:2)
                effort.frame(maxWidth:212)
                Button{typing=true;dictate.toggle()}label:{Image(systemName:"mic").frame(width:28,height:32)}
                    .accessibilityLabel(w("Диктування","Диктовка","Dictation","הכתבה"))
                    .popover(isPresented:$dictate) {
                        Text(w("Для диктування натисніть клавішу мікрофона на Mac. Перевірте текст перед надсиланням.",
                               "Нажмите клавишу микрофона на Mac. Проверьте текст перед отправкой.",
                               "Press the Dictation key on your Mac. Review the text before sending.",
                               "להכתבה לחצו על מקש המיקרופון ובדקו את הטקסט לפני השליחה."))
                            .frame(width:220).fixedSize(horizontal:false,vertical:true).padding()
                    }
                if channel.sending {
                    Button{channel.stop()}label:{Image(systemName:"stop.fill").frame(width:34,height:34).foregroundStyle(.white).background(.black,in:Circle())}
                        .accessibilityLabel(w("Зупинити","Остановить","Stop","עצירה"))
                }else{
                    Button{submit()}label:{Image(systemName:"arrow.up").frame(width:34,height:34).foregroundStyle(.white).background(.black,in:Circle())}
                        .keyboardShortcut(.return,modifiers:.command).disabled(!canSubmit).accessibilityLabel(w.sendText)
                }
            }.font(.system(size:17,weight:.medium)).buttonStyle(.plain)
            if channel.draft.utf16.count>=5800 {
                Text("\(channel.draft.utf16.count) / 6000").font(.caption.monospacedDigit())
                    .foregroundStyle(channel.draft.utf16.count>6000 ? .red:.gray)
            }
        }.padding(9).foregroundStyle(.black).background(.white,in:RoundedRectangle(cornerRadius:22))
            .overlay(RoundedRectangle(cornerRadius:22).stroke(typing ? Color.plum:Color.line,lineWidth:typing ? 1.5:1))
            .shadow(color:.black.opacity(0.1),radius:5,y:2).environment(\.colorScheme,.light)
            .onAppear{typing=true}
    }
    @ViewBuilder private var footer:some View {
        if let issue=channel.error {Text(message(issue)).font(.callout).foregroundStyle(Color.honey)}
        if let sample=channel.sample,sample.topic==channel.topic {
            HStack{
                Text(verbatim:sample.model)
                Text("· \(String(format:"%.1f",Double(sample.ms)/1000)) s")
                if let i=sample.input,let o=sample.output {Text("· ↑\(i) ↓\(o) "+w("токенів","токенов","tokens","אסימונים"))}
            }.font(.system(size:12,design:.monospaced)).foregroundStyle(Color.muted)
        }
        prompt
    }
    var body:some View{
        VStack(alignment:.leading,spacing:10) {
            header
            Divider()
            if channel.linked==true && !desk.restricted {conversation;footer}else{intro}
        }.padding(.horizontal,17).padding(.vertical,13).frame(maxWidth:900).frame(maxWidth:.infinity)
        .onReceive(NotificationCenter.default.publisher(for:NSApplication.didBecomeActiveNotification)){ _ in channel.refreshIfVisible() }
        .sheet(item:$transfer){item in WorkEditor(shell:shell,item:item)}
        .onChange(of:shell.draftSlot){_,_ in transfer=nil}
        .onChange(of:channel.linked){_,linked in if linked != true {transfer=nil}}
    }
}
