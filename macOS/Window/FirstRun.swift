import SwiftUI
import AppKit

extension ShellLanguage {
    var welcomeGuide:String { self("Налаштування bOS","Настройка bOS","Set up bOS","הגדרת bOS") }
    var openInChatGPT:String { self("Відкрити цей чат у ChatGPT","Открыть этот чат в ChatGPT","Open this chat in ChatGPT","פתיחת השיחה ב־ChatGPT") }
    var syncConsent:String {
        self("Прив’язати «bOS · Installation» і три робочі чати до цього профілю на Mac? Ти бачитимеш ті самі повідомлення тут і в ChatGPT. Команда їх не бачить.",
            "Привязать «bOS · Installation» и три рабочих чата к этому профилю на Mac? Сообщения здесь и в ChatGPT будут общими. Команда их не видит.",
            "Link bOS · Installation and the three work chats to this profile on your Mac? You’ll see the same messages here and in ChatGPT. They stay private from your team.",
            "לקשר את bOS · Installation ושלוש שיחות העבודה לפרופיל זה ב־Mac? אותן הודעות יופיעו כאן וב־ChatGPT. הצוות לא יראה אותן.")
    }
    func guideName(_ step:GuidePage)->String{
        switch step{
        case .domain:self("Домен","Домен","Domain","דומיין")
        case .apps:self("Плагіни","Плагины","Plugins","תוספים")
        case .sync:self("Чати","Чаты","Chats","שיחות")
        }
    }
    func domainName(_ kind:AddressChoice)->String{
        switch kind {
        case .register:self("Новий домен","Новый домен","New domain","דומיין חדש")
        case .existing:self("Маю домен","Есть домен","I have a domain","יש לי דומיין")
        case .local:self("Лише цей Mac","Только этот Mac","Just this Mac","רק ב־Mac הזה")
        }
    }
    func stepTitle(_ step:GuidePage)->String{
        switch step{
        case .domain:self("Де працюватиме команда?","Где будет работать команда?","Where will your team work?","איפה הצוות יעבוד?")
        case .apps:self("Підключи свої інструменти","Подключи свои инструменты","Connect your tools","חיבור הכלים שלך")
        case .sync:self("Продовжимо в ChatGPT","Продолжим в ChatGPT","Continue with ChatGPT","ממשיכים עם ChatGPT")
        }
    }
    func appState(_ code:String?)->String{
        switch code {
        case "available":self("Доступно","Доступно","Available","זמין")
        case "limited":self("Обмежено","Ограничено","Limited","מוגבל")
        case "disabled":self("Вимкнено","Отключено","Disabled","כבוי")
        default:self("Підключити","Подключить","Connect","חיבור")
        }
    }
    func guideIssue(_ code:String)->String {
        switch code {
        case "seat":self("Повтори вхід у компанію.","Повтори вход в компанию.","Sign in to your company again.","היכנסו שוב לחברה.")
        case "changed":self("Акаунт змінився. Повернись до початкового профілю ChatGPT.","Аккаунт сменился. Вернись к исходному профилю ChatGPT.","Switch back to the original ChatGPT profile.","חזרו לפרופיל ChatGPT המקורי.")
        case "profile":self("Увійди у свій платний акаунт ChatGPT на цьому Mac.","Войди в свой платный аккаунт ChatGPT на этом Mac.","Sign in to your paid ChatGPT account on this Mac.","היכנסו לחשבון ChatGPT בתשלום ב־Mac הזה.")
        case "storage":self("Не вдалося зберегти вибір у В’язці ключів.","Не удалось сохранить выбор в Связке ключей.","Could not save this choice in Keychain.","לא ניתן לשמור את הבחירה בצרור המפתחות.")
        case "browser":self("Не вдалося відкрити сторінку. Повтори спробу.","Не удалось открыть страницу. Попробуй снова.","Couldn’t open the page. Try again.","לא ניתן לפתוח את הדף. נסו שוב.")
        case "duplicate":self("Знайдено чати з однаковою назвою. Перевір розділ bOS у ChatGPT.","Найдены чаты с одинаковым названием. Проверь раздел bOS в ChatGPT.","Check for duplicate conversations in the bOS section of ChatGPT.","בדקו אם יש שיחות כפולות באזור bOS ב־ChatGPT.")
        case "policy","conflict","other","modified":self("Перевір плагіни й дозволи в ChatGPT. Чинні налаштування збережено.","Проверь плагины и разрешения в ChatGPT. Настройки сохранены.","Check plugins and permissions in ChatGPT. Existing settings are preserved.","בדקו תוספים והרשאות ב־ChatGPT. ההגדרות הקיימות נשמרו.")
        case "busy":self("Дочекайся відповіді в чаті й повтори.","Дождись ответа в чате и повтори.","Wait for the chat to finish, then retry.","המתינו לסיום השיחה ונסו שוב.")
        case "chat":self("Не вдалося відкрити чати. Перевір акаунт і спробуй ще раз.","Не удалось открыть чаты. Проверь аккаунт и попробуй снова.","Couldn’t open chats. Check your account and retry.","לא ניתן לפתוח את השיחות. בדקו את החשבון ונסו שוב.")
        case "uncertain":self("Чат готовий. Перевір, чи надійшла відповідь, перш ніж повторити запит.","Чат готов. Проверь ответ перед повторным запросом.","Check the conversation for a reply before retrying.","בדקו אם התקבלה תשובה לפני ניסיון נוסף.")
        default:self("Заверши налаштування bOS у ChatGPT.","Заверши настройку bOS в ChatGPT.","Finish setting up bOS in ChatGPT.","השלימו את הגדרת bOS ב־ChatGPT.")
        }
    }
}

struct GuideButtonStyle:ButtonStyle {
    @Environment(\.isEnabled) private var enabled
    func makeBody(configuration:Configuration)->some View{
        configuration.label
            .foregroundStyle(enabled ? Color.white:Color.muted)
            .padding(.horizontal,14).padding(.vertical,6)
            .background(enabled ? Color.accent.opacity(configuration.isPressed ? 0.72:1):Color.surface,in:Capsule())
            .contentShape(Capsule())
    }
}

struct FirstRun:View {
    @ObservedObject var shell:WindowBridge
    @StateObject private var model:GuideModel
    init(shell:WindowBridge,route:GuideStart){
        self.shell=shell
        _model=StateObject(wrappedValue:GuideModel(shell,route))
    }
    var body:some View {
        GuideContent(model:model,w:shell.words)
            .task{await model.start()}
            .onReceive(NotificationCenter.default.publisher(for:NSApplication.didBecomeActiveNotification)){_ in model.onReturn()}
            .onChange(of:shell.offline){_,away in if away {shell.guide=nil}}
    }
}

struct GuideContent:View {
    @ObservedObject var model:GuideModel
    let w:ShellLanguage
    @Environment(\.dismiss) private var dismiss
    @Environment(\.accessibilityReduceMotion) private var reduce
    @ViewState private var repair=false
    private var forward:String {
        switch model.page {
        case .domain:return w("До плагінів","К плагинам","Choose plugins","בחירת תוספים")
        case .apps:return w("До чатів","К чатам","Continue to chats","מעבר לשיחות")
        case .sync:return w("Прив’язати й відкрити","Связать и открыть","Link and open","קישור ופתיחה")
        }
    }
    private var subtitle:String{
        switch model.page{
        case .domain:return w("Створи адресу компанії або спочатку спробуй bOS локально.","Создай адрес компании или сначала попробуй bOS локально.","Choose a company address or start on this Mac.","בחרו כתובת לחברה או התחילו ב־Mac הזה.")
        case .apps:return w("Обери сервіс, надай доступ у ChatGPT і повернися. Я оновлю статус.","Выбери сервис, дай доступ в ChatGPT и вернись. Я обновлю статус.","Choose a service, grant access in ChatGPT and come back. I’ll refresh its status.","בחרו שירות, אשרו גישה ב־ChatGPT וחזרו לכאן. המצב יתעדכן.")
        case .sync:return w("Першою відкриється розмова «bOS · Installation».","Первым откроется чат «bOS · Installation».","Your first conversation will be bOS · Installation.","השיחה הראשונה שתיפתח היא bOS · Installation.")
        }
    }
    private var headline:some View {
        VStack(alignment:.leading,spacing:16){
            HStack(spacing:10){
                Text("bOS").font(.system(size:18,weight:.bold,design:.rounded)).foregroundStyle(Color.ink)
                Rectangle().fill(Color.line).frame(width:1,height:17)
                Text("ChatGPT").font(.system(size:14,weight:.semibold)).foregroundStyle(Color.plum)
                Spacer()
                if model.loading {ProgressView().controlSize(.small)}
                if let name=model.who.email {
                    Text(name).lineLimit(1).truncationMode(.middle).foregroundStyle(Color.muted)
                }
                Button{dismiss()}label:{Image(systemName:"xmark").frame(width:27,height:27).background(Color.surface,in:Circle())}
                    .help(w.close).accessibilityLabel(w.close).keyboardShortcut(.cancelAction).disabled(model.linking)
            }.buttonStyle(.plain)
            HStack(spacing:6) {
                ForEach(model.steps){step in
                    let selected=model.page==step
                    HStack(spacing:8){
                        Image(systemName:step.icon)
                        Text(w.guideName(step)).lineLimit(1)
                    }.font(.system(size:13,weight:.medium))
                     .foregroundStyle(selected ? Color.ink:Color.muted)
                     .frame(maxWidth:.infinity,minHeight:33)
                     .background(selected ? Color.accent.opacity(0.32):Color.clear,in:RoundedRectangle(cornerRadius:9))
                     .accessibilityAddTraits(selected ? .isSelected:[])
                }
            }.padding(3).background(Color.inset,in:RoundedRectangle(cornerRadius:12))
            HStack(spacing:13) {
                Pilot(size:64,animate:!reduce,bright:true,sad:model.issue != nil && !model.authorized)
                    .accessibilityHidden(true)
                VStack(alignment:.leading,spacing:4) {
                    Text(w.stepTitle(model.page)).font(.system(size:24,weight:.semibold)).tracking(-0.45)
                    Text(subtitle).foregroundStyle(Color.muted).lineLimit(2).fixedSize(horizontal:false,vertical:true)
                }.frame(maxWidth:.infinity,alignment:.leading)
            }
        }
    }
    private var address:some View {
        VStack(alignment:.leading,spacing:14) {
            HStack(spacing:9){
                ForEach(AddressChoice.allCases,id:\.self){choice in
                    let on=model.choice==choice
                    Button {model.choice=choice;model.edited()}label:{
                        VStack(alignment:.leading,spacing:10){
                            Image(systemName:choice.icon).font(.system(size:18)).foregroundStyle(on ? Color.plum:Color.muted)
                            Text(w.domainName(choice)).font(.system(size:14,weight:.semibold)).lineLimit(1)
                        }.frame(maxWidth:.infinity,alignment:.leading).padding(14)
                        .background(on ? Color.accent.opacity(0.17):Color.surface,in:RoundedRectangle(cornerRadius:14))
                        .overlay(RoundedRectangle(cornerRadius:14).stroke(on ? Color.plum:Color.line))
                        .contentShape(Rectangle())
                    }.buttonStyle(.plain).accessibilityAddTraits(on ? .isSelected:[])
                }
            }
            if model.choice == .local {
                Label(w("Дані компанії залишаться на цьому Mac. Домен можна додати пізніше через ⇧⌘I.",
                        "Данные компании останутся на этом Mac. Домен можно добавить позже через ⇧⌘I.",
                        "Company data stays on this Mac. Add a domain later with ⇧⌘I.",
                        "נתוני החברה יישארו ב־Mac הזה. אפשר להוסיף דומיין בהמשך עם ⇧⌘I."),systemImage:"lock.shield")
                    .foregroundStyle(Color.muted).padding(.vertical,12)
            }else{
                HStack(spacing:10){
                    Image(systemName:"globe").foregroundStyle(Color.muted)
                    TextField(model.choice == .register ? "yourcompany.com":"team.yourcompany.com",text:$model.field)
                        .textFieldStyle(.plain).font(.system(size:16)).environment(\.layoutDirection,.leftToRight)
                        .onChange(of:model.field){_,_ in model.edited()}
                        .accessibilityLabel(w.guideName(.domain))
                    if !model.field.isEmpty {
                        Image(systemName:model.plan==nil ? "exclamationmark.circle":"checkmark.circle")
                            .foregroundStyle(model.plan==nil ? Color.honey:Color.aqua)
                    }
                }.padding(13).background(Color.inset,in:RoundedRectangle(cornerRadius:12))
                 .overlay(RoundedRectangle(cornerRadius:12).stroke(Color.line))
                if !model.field.isEmpty && model.plan==nil {
                    Text(w("Вкажи назву домену без шляху й параметрів.","Укажи домен без пути и параметров.","Enter a domain without a path or parameters.","הזינו דומיין ללא נתיב או פרמטרים.")).foregroundStyle(Color.honey)
                }
                if model.choice == .register {
                    HStack {
                        Button{model.openRegistrar(false)} label:{Label("Dynadot",systemImage:"arrow.up.right")}
                        Button{model.openRegistrar(true)} label:{Label("Cloudflare",systemImage:"arrow.up.right")}
                        if model.opened && model.copied {Text(w("Скопійовано","Скопировано","Copied","הועתק")).foregroundStyle(Color.aqua)}
                    }.controlSize(.large).disabled(model.plan==nil)
                    Text(w("Кнопка копіює домен і відкриває реєстратора. Встав назву, перевір ціну й підтвердь покупку там. bOS збереже вибрану адресу у В’язці ключів.",
                           "Кнопка копирует домен и открывает регистратора. Вставь имя, проверь цену и подтверди покупку там. bOS сохранит адрес в Связке ключей.",
                           "The button copies the domain and opens the registrar. Paste it, check the price and confirm any purchase there. bOS saves the address in Keychain.",
                           "הכפתור מעתיק את הדומיין ופותח את הרשם. הדביקו את השם, בדקו מחיר ואשרו רכישה שם. הכתובת תישמר בצרור המפתחות.")).foregroundStyle(Color.muted)
                }else{
                    HStack{
                        Button(w("Перевірити bOS","Проверить bOS","Check for bOS","בדיקת bOS")){model.probe()}.controlSize(.large).disabled(model.plan==nil || model.checking)
                        if model.checking {ProgressView().controlSize(.small)}
                        if let ok=model.health{
                            Text(ok ? w("bOS відповідає","bOS отвечает","bOS responded","התקבל מענה מ־bOS"):
                                w("bOS не знайдено","bOS не найден","No bOS response","אין מענה מ־bOS")).foregroundStyle(ok ? Color.aqua:Color.honey)
                        }
                    }
                    Text(w("Перевірка звертається до /_health без облікових даних. Адресу буде збережено у В’язці ключів. Сервер і DNS залишаться без змін.",
                           "Проверка обращается к /_health без данных входа. Адрес сохранится в Связке ключей. Сервер и DNS останутся без изменений.",
                           "Check /_health without credentials. The address is saved in Keychain. Your server and DNS stay unchanged.",
                           "בדיקת ‎/_health ללא פרטי התחברות. הכתובת תישמר בצרור המפתחות. השרת וה־DNS יישארו ללא שינוי.")).foregroundStyle(Color.muted)
                }
            }
        }.fixedSize(horizontal:false,vertical:true)
    }
    private func app(_ plugin:WorkPlugin)->some View{
        let state=model.status.connectors?[plugin.id]
        let present=state=="available"
        let tint:Color=present ? .aqua:state=="disabled" || state=="limited" ? .honey:.plum
        return Button{model.openPlugin(plugin)}label:{
            HStack(spacing:11){
                Image(systemName:plugin.symbol).font(.system(size:16,weight:.medium))
                    .foregroundStyle(Color.plum).frame(width:32,height:32)
                    .background(Color.plum.opacity(0.09),in:RoundedRectangle(cornerRadius:9))
                VStack(alignment:.leading,spacing:3){
                    Text(plugin.title).font(.system(size:14,weight:.medium)).foregroundStyle(Color.ink).lineLimit(1)
                    Text(w.appState(state)).font(.system(size:12)).foregroundStyle(tint)
                }
                Spacer(minLength:2)
                Image(systemName:present ? "checkmark.circle":"arrow.up.right").foregroundStyle(tint)
            }.padding(.horizontal,12).frame(height:59).background(Color.surface,in:RoundedRectangle(cornerRadius:12))
            .overlay(RoundedRectangle(cornerRadius:12).stroke(model.level==plugin ? Color.plum:Color.line))
            .contentShape(Rectangle())
        }.buttonStyle(.plain).accessibilityHint("ChatGPT · "+plugin.title)
    }
    private var plugins:some View{
        VStack(alignment:.leading,spacing:12){
            HStack{
                Text(w("Доступно","Доступно","Available","זמינים")+"  \(model.connected) / \(WorkPlugin.allCases.count)")
                    .font(.system(size:13,weight:.semibold)).foregroundStyle(Color.aqua)
                if let time=model.lastChecked {
                    Text(time,style:.time).font(.system(size:12)).foregroundStyle(Color.muted)
                }
                Spacer()
                Button{Task{await model.check()}} label:{Label(w.refreshData,systemImage:"arrow.clockwise")}
                    .buttonStyle(.plain).disabled(model.loading)
            }
            if model.owner {
                HStack(spacing:8){
                    Button {model.routeTo(.services)} label:{
                        Label(w("Сервіси компанії","Сервисы компании","Company services","שירותי החברה"),systemImage:"server.rack")
                    }.buttonStyle(.link).help("Cloudflare · Workers · Dynadot · GitHub")
                    if let plan=model.plan,plan.choice != .local {
                        Spacer()
                        Button {model.copyAddress()} label:{
                            Label(plan.domain,systemImage:model.copied ? "checkmark":"doc.on.doc").lineLimit(1).truncationMode(.middle)
                        }.buttonStyle(.plain).foregroundStyle(Color.muted)
                            .help(w("Скопіювати домен","Скопировать домен","Copy domain","העתקת הדומיין"))
                    }
                }.font(.system(size:13,weight:.medium))
            }
            if model.status.offline==true {
                Text(w("ChatGPT не повернув статуси. Повтори перевірку.","ChatGPT не вернул статусы. Повтори проверку.","ChatGPT didn’t return app statuses. Refresh to retry.","לא התקבל מצב החיבורים. רעננו כדי לנסות שוב.")).foregroundStyle(Color.honey)
            }
            Text(w("У браузері обери той самий акаунт ChatGPT. Статус показує доступність інструмента. Дозвіл на пошту, файли чи календар підтверджуєш окремо.",
                   "В браузере выбери тот же аккаунт ChatGPT. Статус показывает доступность инструмента. Почту, файлы и календарь разрешаешь отдельно.",
                   "Use the same ChatGPT account in your browser. Status shows tool availability. Approve access to mail, files and calendars separately.",
                   "השתמשו באותו חשבון ChatGPT בדפדפן. המצב מציין זמינות כלי. גישה לדואר, קבצים ולוחות שנה דורשת אישור נפרד."))
                .font(.system(size:12)).foregroundStyle(Color.muted).fixedSize(horizontal:false,vertical:true)
            LazyVGrid(columns:[GridItem(.flexible()),GridItem(.flexible())],spacing:8){
                ForEach(WorkPlugin.allCases){item in app(item)}
                Link(destination:URL(string:"https://chatgpt.com/plugins")!){
                    Label(w("Усі плагіни","Все плагины","All plugins","כל התוספים"),systemImage:"arrow.up.right")
                        .frame(maxWidth:.infinity,minHeight:59).background(Color.inset,in:RoundedRectangle(cornerRadius:12))
                }.foregroundStyle(Color.plum)
            }
        }.padding(.bottom,4)
    }
    private func checkRow(_ text:String,_ symbol:String,_ ready:Bool)->some View{
        HStack(spacing:11){
            Image(systemName:symbol).foregroundStyle(Color.plum).frame(width:20)
            Text(text).font(.system(size:14,weight:.medium))
            Spacer()
            if model.loading {Image(systemName:"ellipsis").foregroundStyle(Color.muted)}
            else {
                Image(systemName:ready ? "checkmark.circle.fill":"exclamationmark.circle")
                    .foregroundStyle(ready ? Color.aqua:Color.honey)
                    .accessibilityLabel(ready ? w.appState("available"):w.appState("limited"))
            }
        }.frame(minHeight:28)
    }
    private var synchronization:some View {
        VStack(alignment:.leading,spacing:12){
            VStack(alignment:.leading,spacing:6){
                checkRow("bOS Work · bOS Connections","puzzlepiece.extension",model.status.installed == ["bos-work","bos-connect"])
                checkRow("Codex · bos-company","point.3.connected.trianglepath.dotted",model.bridge == .linked)
                checkRow("ChatGPT · bOS Workspace   \(model.status.count ?? 0) / 4","bubble.left.and.bubble.right",model.status.count==4)
                Divider()
                HStack {
                    Label("ChatGPT · Dot",systemImage:"circle.dotted").foregroundStyle(Color.ink)
                    Spacer()
                    Link(w("Перевірити в ChatGPT ↗","Проверить в ChatGPT ↗","Check in ChatGPT ↗","בדיקה ב־ChatGPT ↗"),destination:URL(string:"https://chatgpt.com/dots")!)
                        .foregroundStyle(Color.plum)
                }.frame(minHeight:27)
            }.padding(.horizontal,16).padding(.vertical,10).background(Color.surface,in:RoundedRectangle(cornerRadius:13))
            if model.ready {
                Text(w.syncConsent).fixedSize(horizontal:false,vertical:true)
            }else if !model.loading {
                HStack{
                    if model.bridge != .other && model.bridge != .modified && !["policy","conflict","duplicate"].contains(model.issue ?? ""){
                        Button(w("Налаштувати ChatGPT","Настроить ChatGPT","Set up ChatGPT","הגדרת ChatGPT")){repair=true}
                    }else{
                        Button(w("Відкрити ChatGPT","Открыть ChatGPT","Open ChatGPT","פתיחת ChatGPT")){model.signIn()}
                    }
                    Button(w.refreshData){Task{await model.check()}}
                }.controlSize(.large)
            }
            Text(w("Міст додає інструменти bOS у Codex. Для доступу до зведень попроси bos_pair та обери дані й час дії в розділі «Доступ агентів».",
                   "Мост добавляет инструменты bOS в Codex. Для доступа к сводкам запроси bos_pair и выбери данные и срок в разделе «Доступ агентов».",
                   "The bridge adds bOS tools to Codex. For summaries, request bos_pair and choose data and duration under Agent access.",
                   "הגשר מוסיף כלי bOS ל־Codex. לקבלת סיכומים בקשו bos_pair ובחרו נתונים ומשך גישה במסך הגישה לסוכנים."))
                .font(.system(size:12)).foregroundStyle(Color.muted).fixedSize(horizontal:false,vertical:true)
            Button(w.agents){model.routeTo(.agents)}.buttonStyle(.link)
        }
    }
    private var buttons:some View{
        HStack(spacing:12) {
            if model.page != model.steps.first {
                Button(w.back){model.go(model.page == .sync ? .apps:.domain)}.controlSize(.large)
            }else{
                Button(w("Пізніше","Позже","Later","מאוחר יותר")){dismiss()}.buttonStyle(.plain).foregroundStyle(Color.muted)
            }
            Spacer()
            if model.working {
                Text(w("Готую чати…","Готовлю чаты…","Preparing chats…","מכין שיחות…")).foregroundStyle(Color.muted)
            }else if model.loading && model.authorized {
                Text(w("Перевіряю…","Проверяю…","Checking…","בודק…")).foregroundStyle(Color.muted)
            }
            if model.linking {ProgressView().controlSize(.small)}
            if model.authorized {
                Button{model.finish()}label:{
                    HStack(spacing:7){Text(forward);Image(systemName:"arrow.forward")}
                        .fontWeight(.semibold).frame(minHeight:25).padding(.horizontal,4)
                }.buttonStyle(GuideButtonStyle())
                .disabled(!model.canContinue).keyboardShortcut(.defaultAction)
            }else if !model.loading {
                Button(w.retry){Task {await model.check()}}.controlSize(.large)
            }
        }.disabled(model.linking)
    }
    var body:some View {
        VStack(alignment:.leading,spacing:14) {
            headline
            if let code=model.issue, !model.loading && (!model.authorized || model.page == .sync || code=="browser" || code=="storage"){
                Label(w.guideIssue(code),systemImage:"exclamationmark.circle").foregroundStyle(Color.honey)
                    .font(.system(size:13)).fixedSize(horizontal:false,vertical:true)
            }
            ScrollView {
                VStack(alignment:.leading,spacing:12) {
                    if model.authorized {
                        switch model.page {case .domain:address;case .apps:plugins;case .sync:synchronization}
                    }else if model.loading{
                        ProgressView(w("Перевіряю ChatGPT…","Проверяю ChatGPT…","Checking ChatGPT…","בדיקת ChatGPT…")).frame(maxWidth:.infinity,minHeight:150)
                    }else{
                        Button(w("Відкрити ChatGPT","Открыть ChatGPT","Open ChatGPT","פתיחת ChatGPT")){model.signIn()}.controlSize(.large)
                    }
                }.frame(maxWidth:.infinity,alignment:.leading).padding(.horizontal,2).padding(.vertical,2)
            }.id(model.page).disabled(model.linking)
            Divider()
            buttons
        }.font(.system(size:14)).frame(width:580,height:538,alignment:.topLeading)
        .padding(.horizontal,28).padding(.vertical,22)
        .background(LinearGradient(colors:[Color.rail,Color.canvas],startPoint:.topLeading,endPoint:.bottomTrailing))
        .foregroundStyle(Color.ink).preferredColorScheme(.dark).interactiveDismissDisabled(model.linking)
        .environment(\.layoutDirection,w.lang=="he" ? .rightToLeft:.leftToRight)
        .animation(reduce ? nil:.easeInOut(duration:0.18),value:model.page)
        .confirmationDialog(w("Налаштувати bOS для цього профілю ChatGPT?","Настроить bOS для этого профиля ChatGPT?","Set up bOS in this ChatGPT profile?","להגדיר את bOS בפרופיל ChatGPT זה?"),
                            isPresented:$repair,titleVisibility:.visible){
            Button(w.connect){Task {await model.check(create:true)}}
            Button(w.cancel,role:.cancel){}
        }message:{
            Text(w("Додам плагіни bOS, чотири чати та bos-company. У порожній чат налаштування піде перший запит без даних компанії.",
                   "Добавлю плагины bOS, четыре чата и bos-company. В пустой чат настройки уйдёт запрос без данных компании.",
                   "Add bOS plugins, four chats and bos-company. Only an empty setup chat receives the first prompt, with no company data.",
                   "יתווספו תוספי bOS, ארבע שיחות ו־bos-company. בקשה ראשונה ללא נתוני חברה תישלח רק לשיחת הגדרה ריקה."))
        }
    }
}
