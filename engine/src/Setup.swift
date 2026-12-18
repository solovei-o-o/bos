import SwiftUI
import AppKit

enum SetupMode:String,CaseIterable {
    case chatgpt,local,company,restore,demo
    static func choices(_ who:WorkIdentity,stored:Bool)->[SetupMode]{
        if who.free {return [.demo]}
        if who.canCreate {return stored ? [.local,.company]:[.chatgpt,.company,.restore]}
        if who.canJoin {return [.company]}
        return [.chatgpt]
    }
}
struct Setup:View {
    @ObservedObject var boot:BOSBoot
    @ViewState private var mode:SetupMode = .chatgpt
    @ViewState private var recovery=UUID().uuidString.replacingOccurrences(of:"-",with:"")
    @ViewState private var visible=false
    @ViewState private var name=""
    @ViewState private var password=""
    @ViewState private var url=""
    @ViewState private var archive:URL?
    @ViewState private var lang=UserDefaults.standard.string(forKey:"setupLanguage") ?? Locale.current.language.languageCode?.identifier ?? "uk"
    #if BOS_TEST
    init(boot:BOSBoot,language:String="uk",selection:String="local",mismatch:Bool=false) {
        self.boot=boot
        _lang=ViewState(initialValue:language)
        let level:WorkAccess=selection=="free" ? .demo:selection=="member" ? .join:selection=="unknown" ? .unknown:.create
        boot.profile=WorkIdentity(signedIn:true,email:"owner@example.test",owner:String(repeating:"1",count:24),organization:"Acme Studio",access:level)
        if selection=="download" {boot.profile=WorkIdentity(error:"missing")}
        if selection=="signin" {boot.profile=WorkIdentity(signedIn:false)}
        _mode=ViewState(initialValue:SetupMode(rawValue:selection) ?? .chatgpt)
        _name=ViewState(initialValue:"Acme Studio")
        if selection=="member" {_url=ViewState(initialValue:"team.example.test")}
    }
    #endif
    private var choices:[SetupMode] {SetupMode.choices(boot.profile,stored:boot.stored)}
    private var screen:SetupMode {choices.contains(mode) ? mode:choices[0]}
    private var w:ShellLanguage {ShellLanguage(lang)}
    private func label(_ m:SetupMode)->String {
        switch m {
        case .chatgpt:return w("Створити","Создать","Create","יצירה")
        case .demo:return w.demo
        case .local:return w("Цей Mac","Этот Mac","This Mac","ב-Mac הזה")
        case .company:return w("Команда","Команда","Team","צוות")
        case .restore:return w("Відновити","Восстановить","Restore","שחזור")
        }
    }
    private var title:String {
        if boot.busy {return w("Відкриваю простір","Открываю пространство","Opening workspace","פותח סביבת עבודה")}
        switch screen{
        case .demo:return w("Спробуй bOS","Попробуй bOS","Explore bOS","בואו לנסות את bOS")
        case .chatgpt:return boot.profile.canCreate ? w("Твій простір","Твоё пространство","Your workspace","סביבת העבודה שלך") : w("Почнемо з ChatGPT","Начнём с ChatGPT","Start with ChatGPT","מתחילים עם ChatGPT")
        case .company:return w("Вхід у команду","Вход в команду","Join your team","הצטרפות לצוות")
        case .restore:return w("Відновлення копії","Восстановление копии","Restore a backup","שחזור גיבוי")
        case .local:return boot.stored ? w("Ваш простір","Ваше пространство","Your workspace","סביבת העבודה שלך"):
            w("Новий простір","Новое пространство","New workspace","סביבת עבודה חדשה")
        }
    }
    private var valid:Bool {
        guard !boot.workBusy else{return false}
        switch screen {
        case .demo:return boot.profile.free
        case .chatgpt:return !boot.profile.canCreate || (
            name.trimmingCharacters(in:.whitespacesAndNewlines).count>=2 && name.utf16.count<=100 &&
            recovery.trimmingCharacters(in:.whitespacesAndNewlines).count>=16 && recovery.utf16.count<=128 &&
            recovery.lowercased() != boot.profile.email?.lowercased())
        case .company:return boot.profile.canJoin && BOSSite.company(url) != nil
        case .restore:return boot.profile.canCreate && archive != nil && password.trimmingCharacters(in:.whitespacesAndNewlines).count>=20 && password.utf16.count<=256
        case .local:return boot.stored && boot.profile.canCreate
        }
    }
    private func open(){
        guard !boot.busy,valid else {return}
        switch screen {
        case .demo:boot.openDemo()
        case .chatgpt:
            if boot.profile.canCreate {
                boot.createWithChatGPT(company:name,rescue:recovery)
            }else if boot.profile.active {boot.detectProfile()}
            else if boot.profile.error=="download"||boot.profile.error=="client"{
                NSWorkspace.shared.open(ChatGPTInstaller.official)
                boot.workWaiting=true
            }else{boot.detectProfile(launch:true)}
        case .local:boot.openExisting()
        case .company:
            guard let site=BOSSite.company(url) else {return}
            boot.remote(site)
        case .restore:
            if let archive {boot.restore(archive,passphrase:password)}
        }
        password=""
    }
    private func choose(){
        let panel=NSOpenPanel()
        panel.allowsMultipleSelection=false
        panel.canChooseDirectories=false
        panel.canChooseFiles=true
        panel.prompt=label(.restore)
        guard panel.runModal() == .OK,let item=panel.url,item.pathExtension=="bos" else {return}
        archive=item
    }
    private var action:String{
        if screen == .demo {return w("Відкрити демо","Открыть демо","Open demo","פתיחת הדגמה")}
        if screen == .chatgpt {
            if boot.downloading {return w("Завантаження…","Загрузка…","Downloading…","מוריד…")}
            if boot.workBusy {return w("Перевіряю вхід…","Проверяю вход…","Checking sign-in…","בודק כניסה…")}
            if boot.profile.canCreate {return w("Створити простір","Создать пространство","Create workspace","יצירת סביבת עבודה")}
            if boot.profile.active {return w.refreshData}
            if boot.profile.error=="missing" {return w("Завантажити ChatGPT","Скачать ChatGPT","Download ChatGPT","הורדת ChatGPT")}
            if boot.profile.error != nil {return w("Завантаження на сайті OpenAI","Загрузка на сайте OpenAI","Download from OpenAI","הורדה מ־OpenAI")}
            return w("Відкрити ChatGPT","Открыть ChatGPT","Open ChatGPT","פתיחת ChatGPT")
        }
        if screen == .restore {return label(.restore)}
        if screen == .company {return w.connect}
        return w("Відкрити","Открыть","Open","פתיחה")
    }
    private var account:some View{
        HStack(spacing:8){
            Image(systemName:"checkmark.seal.fill").foregroundStyle(Color.aqua)
            Text(boot.profile.email ?? "").lineLimit(1).truncationMode(.middle)
            Spacer()
            Button(w("Змінити","Сменить","Switch","החלפה")){boot.chooseAccount()}.buttonStyle(.link)
            Button{boot.detectProfile()} label:{Image(systemName:"arrow.clockwise")}.buttonStyle(.plain)
                .help(w.refreshData).accessibilityLabel(w.refreshData)
        }.disabled(boot.workBusy)
    }
    @ViewBuilder private var entry:some View {
        if boot.profile.active {account}
        switch screen {
        case .demo:
            Label("ChatGPT Free",systemImage:"play.circle").font(.headline).foregroundStyle(Color.plum)
            Text(w("Спробуй роботу команди у 3D. Усі клієнти й події вигадані. Демо працює на цьому Mac і не підключає акаунтів компанії.",
                "Попробуй работу команды в 3D. Все клиенты и события вымышлены. Демо работает на этом Mac без подключения аккаунтов компании.",
                "Explore a team in 3D with fictional customers and events. The demo runs on this Mac without connecting company accounts.",
                "נסו עבודת צוות בתלת־ממד עם לקוחות ואירועים מדומים. ההדגמה פועלת במחשב הזה ללא חיבור חשבונות החברה."))
            Text(w("Для входу в команду потрібен платний план. Власник створює простір із Pro або вищим планом.",
                "Для входа в команду нужен платный план. Владелец создаёт пространство с Pro или более высоким планом.",
                "Join a team on a paid plan. Create a workspace with Pro or above.",
                "הצטרפות לצוות דורשת מינוי בתשלום. יצירת סביבת עבודה זמינה ב־Pro ומעלה.")).foregroundStyle(Color.muted)
        case .chatgpt:
            if boot.profile.canCreate {
                TextField(w("Назва компанії","Название компании","Company name","שם החברה"),text:$name)
                HStack {
                    if visible { TextField(w("Резервний пароль","Резервный пароль","Recovery password","סיסמת שחזור"),text:$recovery).environment(\.layoutDirection,.leftToRight) }
                    else { SecureField(w("Резервний пароль","Резервный пароль","Recovery password","סיסמת שחזור"),text:$recovery).environment(\.layoutDirection,.leftToRight) }
                    Button{visible.toggle()} label:{Image(systemName:visible ? "eye.slash":"eye")}.buttonStyle(.plain)
                        .help(w("Показати резервний пароль","Показать резервный пароль","Show recovery password","הצגת סיסמת שחזור"))
                }
                Text(w("Збережи резервний пароль для іншого Mac. На цьому Mac доступ захищає В’язка ключів.",
                    "Сохрани резервный пароль для другого Mac. Здесь доступ защищён Связкой ключей.",
                    "Save this password for another Mac. Keychain protects access on this device.",
                    "שמרו את הסיסמה למחשב אחר. הגישה במחשב הזה מוגנת בצרור המפתחות."))
                Text(w("Додам 2 плагіни, bos-company і 4 чати. ChatGPT отримає привітання без даних компанії. Далі обереш домен і підключиш Gmail та інші сервіси.",
                    "Добавлю 2 плагина, bos-company и 4 чата. В ChatGPT уйдёт приветствие без данных компании. Затем выберешь домен и подключишь Gmail и другие сервисы.",
                    "Adds 2 plugins, bos-company and 4 chats. The setup prompt contains no company data. Next, choose a domain and connect Gmail and other tools.",
                    "יתווספו 2 תוספים, bos-company ו־4 שיחות. בקשת הפתיחה לא תכלול נתוני חברה. לאחר מכן נבחר דומיין ונחבר את Gmail ושירותים נוספים."))
                    .font(.system(size:13)).foregroundStyle(Color.muted)
            }else if boot.profile.active {
                Text(w("Не вдалося підтвердити план ChatGPT. Перевір акаунт і онови статус. Демо доступне вгорі.",
                    "Не удалось подтвердить план ChatGPT. Проверь аккаунт и обнови статус. Демо доступно вверху.",
                    "Check the selected ChatGPT account and refresh to verify its plan. You can open the demo above.",
                    "בדקו את חשבון ChatGPT שנבחר ורעננו לאימות המינוי. ההדגמה זמינה למעלה."))
            }else{
                if boot.downloading {
                    ProgressView().controlSize(.small)
                    Text(w("Перевірю підпис OpenAI й відкрию вхід.","Проверю подпись OpenAI и открою вход.","Checking OpenAI’s signature before sign-in.","בודק את החתימה של OpenAI לפני הכניסה."))
                }else if boot.profile.error=="missing" {
                    Text(w("Встановлю ChatGPT з Codex у твою папку «Програми». Завантаження з OpenAI займе близько 720 МБ.",
                     "Установлю ChatGPT с Codex в твою папку «Программы». Загрузка из OpenAI займёт около 720 МБ.",
                     "Install ChatGPT with Codex in your Applications folder. The download from OpenAI is about 720 MB.",
                     "התקנת ChatGPT עם Codex בתיקיית היישומים שלך. גודל ההורדה מ־OpenAI הוא כ־720 מ״ב."))
                }else if boot.profile.error != nil {
                    Text(w("Не вдалося перевірити ChatGPT. Онови застосунок з сайту OpenAI.",
                       "Не удалось проверить ChatGPT. Обнови приложение с сайта OpenAI.",
                       "Couldn’t verify ChatGPT. Update the app from OpenAI.",
                       "לא ניתן לאמת את ChatGPT. עדכנו את היישום מאתר OpenAI."))
                }else{
                    Text(w("Увійди в ChatGPT на цьому Mac і відкрий Codex. Повернися сюди, щоб продовжити.",
                     "Войди в ChatGPT на этом Mac и открой Codex. Вернись сюда, чтобы продолжить.",
                     "Sign in to ChatGPT on this Mac, open Codex, then return here.",
                     "היכנסו ל־ChatGPT ב־Mac הזה ופתחו את Codex. חזרו לכאן כדי להמשיך."))
                }
                if !boot.workBusy {
                    Text(w("Free — демо. Платний акаунт — вхід у команду. Pro і вище — створення простору.",
                    "Free — демо. Платный аккаунт — вход в команду. Pro и выше — создание пространства.",
                    "Free for demo. Paid accounts can join a team. Pro and above can create a workspace.",
                    "הדגמה בחינם, הצטרפות לצוות במינוי בתשלום ויצירת סביבת עבודה ב־Pro ומעלה.")).foregroundStyle(Color.muted)
                    if boot.profile.error != "missing" {Button(w.retry){boot.detectProfile()}.buttonStyle(.link)}
                }
            }
        case .company:
            Text(w("Введіть адресу bOS, яку надав ваш адміністратор.","Введите адрес bOS от вашего администратора.",
                   "Use the bOS address from your administrator.","הזינו כתובת bOS שקיבלתם ממנהל המערכת."))
            TextField("https://team.example.com",text:$url).environment(\.layoutDirection,.leftToRight)
            Text(w("Особистий ChatGPT залишиться твоїм. Після перевірки адреси увійди за доступом від компанії.",
                   "Личный ChatGPT останется твоим. После проверки адреса войди с доступом от компании.",
                   "Your personal ChatGPT stays private. After the address check, sign in with access from your company.",
                   "חשבון ChatGPT האישי נשאר פרטי. לאחר אימות הכתובת היכנסו עם הגישה שקיבלתם מהחברה.")).foregroundStyle(Color.muted)
        case .restore:
            Button(action:choose){
                Label(archive?.lastPathComponent ?? w("Вибрати файл .bos","Выбрать файл .bos","Choose a .bos file","בחירת קובץ ‎.bos"),systemImage:"archivebox")
            }.lineLimit(1)
            SecureField(w("Фраза відновлення","Фраза восстановления","Recovery passphrase","סיסמת שחזור"),text:$password)
            Text(w("Відновляться документи й історія. Зовнішні акаунти потрібно буде під’єднати знову.",
                   "Документы и история вернутся. Внешние аккаунты нужно подключить повторно.",
                   "Restores your documents and history. Reconnect external accounts afterwards.",
                   "המסמכים וההיסטוריה ישוחזרו. יהיה צורך לחבר חשבונות חיצוניים מחדש."))
        case .local:
            Label(w("Підтвердь доступ до зашифрованого простору на цьому Mac.",
                "Подтверди доступ к зашифрованному пространству на этом Mac.",
                "Confirm access to the encrypted workspace on this Mac.","אשרו גישה לסביבת העבודה המוצפנת במחשב הזה."),systemImage:"lock")
        }
    }
    var body:some View {
        ZStack {
            Color.canvas
            Firmament().opacity(0.35).allowsHitTesting(false)
            VStack(spacing:16){
                HStack {
                    Text("bOS").font(.system(size:19,weight:.bold)).tracking(-0.4)
                    if !boot.profile.free {
                    Button(action:boot.openDemo){Label(w.demo,systemImage:"play.circle.fill")}
                        .buttonStyle(.plain).foregroundStyle(Color(rgb:0xb9adff))
                        .disabled(boot.busy || boot.workBusy || boot.downloading)
                    }
                    Spacer()
                    Picker("",selection:$lang) {
                        Text("Українська").tag("uk")
                        Text("English").tag("en")
                        Text("Русский").tag("ru")
                        Text("עברית").tag("he")
                    }.labelsHidden().frame(width:132).onChange(of:lang){_,v in
                        boot.language=v
                        #if !BOS_TEST
                        if ["uk","ru","en","he"].contains(v) {UserDefaults.standard.set(v,forKey:"setupLanguage")}
                        #endif
                    }
                }
                Spacer(minLength:6)
                Pilot(size:96,animate:true,bright:true,sad:boot.failure != nil)
                Text(title).font(.system(size:27,weight:.semibold)).tracking(-0.6)
                if boot.busy {
                    ProgressView().controlSize(.small)
                    Text(w("Перевіряю доступ і захищене з’єднання…","Проверяю доступ и защищённое соединение…","Checking access and secure connection…","בדיקת הגישה והחיבור המאובטח…"))
                        .foregroundStyle(Color.muted)
                }else{
                    if choices.count>1 {
                    Picker("",selection:Binding(get:{screen},set:{mode=$0})) {
                        ForEach(choices,id:\.self){v in Text(label(v)).tag(v)}
                    }.pickerStyle(.segmented).labelsHidden().disabled(boot.downloading)
                        .onChange(of:mode){_,_ in password="";boot.failure=nil}
                    }
                    VStack(alignment:.leading,spacing:11) {entry}
                        .textFieldStyle(.roundedBorder).controlSize(.large).foregroundStyle(.primary)
                        .font(.system(size:14)).fixedSize(horizontal:false,vertical:true)
                    if let problem=boot.failure {
                        Text(boot.message(problem,w)).font(.system(size:13)).foregroundStyle(.orange).fixedSize(horizontal:false,vertical:true)
                    }
                    Button(action:open){Text(action).fontWeight(.semibold).frame(maxWidth:.infinity,minHeight:29)}
                        .buttonStyle(GuideButtonStyle())
                        .keyboardShortcut(.defaultAction).disabled(!valid)
                }
                Spacer(minLength:10)
            }.frame(width:395).padding(.vertical,26)
        }
        .frame(width:492,height:660)
        .preferredColorScheme(.dark)
        .environment(\.layoutDirection,lang=="he" ? .rightToLeft:.leftToRight)
        .onAppear{
            if !["en","ru","uk","he"].contains(lang){lang="uk"}
            boot.language=lang
            if boot.stored {mode = .local}
        }
        .onChange(of:boot.profile){old,v in
            if old.owner != v.owner {name="";archive=nil;url="";password="";recovery=UUID().uuidString.replacingOccurrences(of:"-",with:"");visible=false;boot.failure=nil}
            if name.isEmpty && v.canCreate {name=v.organization ?? ""}
        }
        .onReceive(NotificationCenter.default.publisher(for:NSApplication.didBecomeActiveNotification)){_ in
            if boot.workWaiting || boot.profile.active {boot.detectProfile()}
        }
    }
}
