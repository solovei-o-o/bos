import SwiftUI
import AppKit

struct TelegramBrief:Decodable {
    struct Choice:Decodable {let name,ticket:String}
    struct Room:Decodable,Identifiable {let id,name:String,write,group:Bool,epoch:String}
    struct Line:Decodable,Identifiable {let id,text,author:String,at:Int64,mine,edited:Bool}
    let enabled,linked,canConfigure:Bool,prepared:Bool?
    let bot,stamp:String?,waiting:Bool?,last:Int64?,candidate:Choice?
    let rooms:[Room],lines:[Line]?
}
struct TelegramInvite:Decodable {
    let url:String,until:Int64
    func link(_ bot:String)->URL? {
        guard Double(until)>Date().timeIntervalSince1970*1000,
              bot.range(of:"^[A-Za-z0-9_]{4,32}$",options:.regularExpression) != nil,
              url.hasPrefix("https://t.me/"+bot+"?start=b1_"),
              String(url.suffix(32)).range(of:"^[A-Za-z0-9_-]{32}$",options:.regularExpression) != nil,
              url == "https://t.me/"+bot+"?start=b1_"+String(url.suffix(32)) else {return nil}
        return URL(string:url)
    }
}
struct TelegramSetup:View {
    @ObservedObject var shell:WindowBridge
    @ObservedObject var desk:NativeDesk
    @ViewState private var info:TelegramBrief?
    @ViewState private var invite:TelegramInvite?
    @ViewState private var task:Task<Void,Never>?
    @ViewState private var active=true
    @ViewState private var token=""
    @ViewState private var approved=false
    @ViewState private var loading=false
    @ViewState private var change=false
    @ViewState private var trouble=false
    @ViewState private var showRemoval=false
    @ViewState private var disconnectCompany=false
    private var w:ShellLanguage{shell.words}
    private func load(_ sync:Bool=false){
        guard let user=desk.account,active,!loading,!change else{return}
        loading=true
        let command:[String:Any]=["action":"sync"]
        task=Task {
            defer {loading=false}
            do {
                let result:TelegramBrief=try await user.native(.telegram,sync ? command:nil)
                guard active,!Task.isCancelled,desk.account===user else{return}
                info=result;trouble=false
                if result.linked || result.candidate != nil || result.waiting==false {invite=nil}
            }catch{
                if active && !Task.isCancelled {trouble=true;info=nil}
            }
        }
    }
    private func post(_ data:[String:Any]){
        guard let user=desk.account,!loading,!change,active else{return}
        let kind=data["action"] as? String
        change=true
        task=Task {
            do{
                if kind=="pair" {invite=try await user.native(.telegram,data)}
                else{
                    let _:NativeAck=try await user.native(.telegram,data)
                    if kind=="disconnect" || kind=="unlink" {invite=nil}
                }
                guard active,!Task.isCancelled,desk.account===user else{return}
                change=false;load();desk.inbox.sources.refresh(force:true)
            }catch{if active {change=false;trouble=true}}
        }
    }
    private func link(_ name:String) {
        if let url=invite?.link(name) {NSWorkspace.shared.open(url)}
    }
    private var heading:some View {
        HStack(spacing:10) {
            Image(systemName:"paperplane.circle.fill").font(.system(size:38)).foregroundStyle(Color.sky)
            VStack(alignment:.leading,spacing:3){
                Text("Telegram").font(.system(size:21,weight:.bold))
                if let bot=info?.bot {Text("@"+bot).foregroundStyle(Color.muted)}
            }
            Spacer()
            if change || loading {ProgressView().controlSize(.mini)}
            NativeAction(label:w.refreshData,symbol:"arrow.clockwise",compact:true){load(info?.enabled==true)}.disabled(change || loading)
            if let info,info.enabled {
                Menu {
                    if info.linked {
                        Button(w("Від’єднати мій профіль","Отключить мой профиль","Disconnect my profile","ניתוק הפרופיל שלי")){
                            disconnectCompany=false;showRemoval=true
                        }
                    }
                    if info.canConfigure {
                        Button(w("Вимкнути бота компанії","Отключить бота компании","Disconnect company bot","ניתוק הבוט הארגוני"),role:.destructive){
                            disconnectCompany=true;showRemoval=true
                        }
                    }
                } label:{Image(systemName:"ellipsis.circle")}.menuStyle(.borderlessButton).fixedSize()
            }
        }
    }
    private func setup(_ state:TelegramBrief)->some View{
        ScrollView {
            VStack(alignment:.leading,spacing:18){
                OfficePilot(shell:shell,desk:desk,size:90,acting:change)
                Text(w("Робочі діалоги через бота","Рабочие диалоги через бота","Work conversations via a bot","שיחות עבודה באמצעות בוט")).font(.title2.bold())
                Text(w("Тут доступні нові текстові повідомлення, які бот отримав після підключення. Особисті чати й стару історію Telegram він не читає.",
                  "Доступны новые сообщения, полученные ботом после подключения. Личные чаты и предыдущую историю Telegram бот не читает.",
                  "New text messages the bot receives appear here. Personal Telegram chats and earlier history stay private.",
                  "כאן יוצגו הודעות טקסט חדשות שהבוט קיבל. שיחות פרטיות והיסטוריה קודמת נשארות חסויות.")).foregroundStyle(Color.muted)
                if !state.enabled {
                    if state.canConfigure && state.prepared==true {
                        NativeAction(label:w("Активувати бота компанії","Активировать бота компании","Activate company bot","הפעלת הבוט הארגוני"),symbol:"checkmark.shield",primary:true){post(["action":"activate"])}
                    }else if state.canConfigure {
                        Text(w("Створіть у @BotFather окремого бота для компанії. Токен шифрується на вашому сервері.",
                               "Создайте отдельного бота компании в @BotFather. Токен шифруется на вашем сервере.",
                               "Create a dedicated company bot in @BotFather. The token is encrypted on your server.",
                               "צרו בוט ייעודי לארגון דרך ‎@BotFather. האסימון מוצפן בשרת שלכם."))
                        SecureField("BotFather token",text:$token).textFieldStyle(.roundedBorder)
                        Toggle(w("Це новий бот без інших інтеграцій","Это новый бот без других интеграций","This is a dedicated bot with no other integrations","זהו בוט ייעודי ללא חיבורים נוספים"),isOn:$approved)
                        NativeAction(label:w.connect,symbol:"link",primary:true){
                            let key=token.trimmingCharacters(in:.whitespacesAndNewlines);token="";approved=false
                            post(["action":"connect","token":key,"dedicated":true])
                        }.disabled(!approved || token.isEmpty || change || loading)
                    }else{
                        Text(w("Власник простору ще не підключив бота.","Владелец пока не подключил бота.","The workspace owner hasn’t connected a bot yet.","הבוט טרם חובר על ידי בעלי המרחב."))
                    }
                }else if let candidate=state.candidate {
                    Text(verbatim:candidate.name).font(.title3.bold())
                    NativeAction(label:w("Це мій акаунт","Это мой аккаунт","This is my account","זה החשבון שלי"),symbol:"checkmark.shield",primary:true){post(["action":"confirm","ticket":candidate.ticket])}
                    Button(w("Інший акаунт","Другой аккаунт","Use another account","בחירת חשבון אחר")){post(["action":"pair"])}
                }else if let bot=state.bot,invite?.link(bot) != nil {
                    Text(w("Натисніть Start у Telegram і поверніться сюди. Посилання діє 8 хвилин.","Нажмите Start в Telegram и вернитесь. Ссылка действует 8 минут.","Press Start in Telegram, then return here. The link expires in 8 minutes.","לחצו על Start בטלגרם וחזרו לכאן. הקישור תקף ל־8 דקות."))
                    NativeAction(label:"Telegram · @"+bot,symbol:"arrow.up.forward.app",primary:true){link(bot)}
                }else{
                    NativeAction(label:w("Прив’язати Telegram","Привязать Telegram","Link Telegram","קישור טלגרם"),symbol:"link",primary:true){post(["action":"pair"])}
                }
            }.font(.system(size:16)).lineSpacing(4).padding(.vertical,15).frame(maxWidth:590,alignment:.leading)
        }
    }
    private func rooms(_ value:TelegramBrief)->some View {
        ScrollView {
            VStack(alignment:.leading,spacing:13) {
                Label(w("Під’єднано. Вибери розмову серед чатів.","Подключено. Выбери разговор в чатах.","Connected. Pick a conversation in Chats.","מחובר. בחרו שיחה בצ׳אטים."),systemImage:"checkmark.circle.fill").foregroundStyle(Color.aqua)
                let bot="@"+(value.bot ?? "")
                Text(w("Для групи надайте боту права адміністратора. Адміністратор групи вмикає синхронізацію командою ","Для группы дайте боту права администратора. Администратор группы включает синхронизацию командой ","Make the bot a group admin. A linked group admin starts sync with ","הגדירו את הבוט כמנהל. מנהל מקושר מפעיל סנכרון באמצעות ")+"/bos"+bot)
                Text(w("Кожен учасник приєднується з групи командою ","Участник подключается из группы командой ","Each linked member joins from the group using ","חבר מקושר מצטרף מתוך הקבוצה באמצעות ")+"/bos_join"+bot)
                Text(w("Зупинити синхронізацію групи ","Остановить синхронизацию группы ","Stop group sync with ","עצירת הסנכרון ")+"/bos_off"+bot)
            }.textSelection(.enabled).foregroundStyle(Color.muted).font(.system(size:15)).lineSpacing(4)
        }
    }
    var body:some View {
        VStack(alignment:.leading,spacing:13){
            heading;Divider()
            if trouble {
                Text(w("Telegram не підтвердив дію. Оновіть чат перед повтором.","Telegram не подтвердил действие. Обновите чат перед повтором.","Telegram hasn’t confirmed this action. Refresh before retrying.","טלגרם לא אישר את הפעולה. רעננו לפני ניסיון נוסף.")).foregroundStyle(Color.honey)
            }
            if let value=info {
                if !value.linked {setup(value)}
                else {rooms(value)}
            }else{Spacer()}
        }.padding(18).frame(maxWidth:800).frame(maxWidth:.infinity)
         .task {
             active=true;load()
             while !Task.isCancelled {
                do {try await Task.sleep(for:.seconds(9))}catch{return}
                if NSApp.isActive && (info?.linked==true || info?.waiting==true) {load(true)}
             }
         }
         .onDisappear {active=false;task?.cancel();token="";info=nil;invite=nil}
         .confirmationDialog(disconnectCompany ? w("Видалити зв’язок і локальну історію Telegram для всієї компанії?","Удалить связь и локальную историю Telegram всей компании?","Delete the bot connection and local Telegram history for everyone?","למחוק את החיבור והיסטוריית הטלגרם המקומית לכל החברה?"):w("Від’єднати мій профіль?","Отключить мой профиль?","Disconnect my profile?","לנתק את הפרופיל שלי?"),isPresented:$showRemoval,titleVisibility:.visible) {
             Button(w.remove,role:.destructive){
                 if disconnectCompany,let stamp=info?.stamp {post(["action":"disconnect","stamp":stamp])}
                 else if !disconnectCompany {post(["action":"unlink"])}
             }
             Button(w.cancel,role:.cancel){}
         }
    }
}
