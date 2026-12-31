import AppKit
import SwiftUI

extension ShellLanguage {
    func room(_ row:NativeDialog)->String{
        guard row.to.room != nil && row.space==nil else{return row.label}
        switch row.to.room {
        case "general":return self("Загальний","Общий","General","כללי")
        case "buying":return self("Баїнг","Баинг","Buying","רכש מדיה")
        case "finance":return self("Фінанси","Финансы","Finance","כספים")
        case "operations":return self("Операції","Операции","Operations","תפעול")
        case "tech":return self("Розробка","Разработка","Engineering","פיתוח")
        case "calls":return self("Дзвінки","Звонки","Calls","שיחות טלפון")
        case "management":return self("Керівники","Руководители","Management","הנהלה")
        case "adu":return "Group B"
        case "garage":return "Group A"
        default:return row.label
        }
    }
    var replyTo:String {self("Відповісти","Ответить","Reply","תשובה")}
    var fullChat:String {self("Усі функції чату","Все функции чата","Full messenger","הצ׳אט המלא")}
}

struct TeamConversation:View {
    @ObservedObject var shell:WindowBridge
    @ObservedObject var desk:NativeDesk
    @ObservedObject var inbox:NativeMessenger
    @ObservedObject var sources:NativeSources
    @ViewState private var choose:SourceChoice?
    @ViewState private var search=""
    @ViewState private var archive=false
    @ViewState private var atEnd=true
    @ViewState private var waiting=false
    private var w:ShellLanguage {shell.words}
    private var filtered:[NativeDialog] {
        return inbox.dialogs.filter{row in
            ((row.archived==true)==archive) && (search.isEmpty || w.room(row).localizedCaseInsensitiveContains(search) ||
              row.preview?.localizedCaseInsensitiveContains(search)==true)
        }
    }
    private var remote:[ChatOrigin] {
        sources.rows.filter{row in
            !archive && row.hidden != true && row.to==nil && (search.isEmpty ||
            row.name.localizedCaseInsensitiveContains(search) || row.provider.label.localizedCaseInsensitiveContains(search)
            || row.preview?.localizedCaseInsensitiveContains(search)==true)
        }
    }
    private var merged:[FeedItem] {FeedItem.merge(inbox.lines,sources.shared)}
    private func side(_ item:ChatOrigin)->some View{
        HStack(spacing:0){
            Button {inbox.open(item)} label:{
                HStack(spacing:11){
                    Image(systemName:item.provider.symbol).font(.title3).foregroundStyle(Color.sky)
                        .frame(width:42,height:42).background(Color.sky.opacity(0.16),in:Circle())
                    VStack(alignment:.leading,spacing:5){
                        Text(verbatim:item.name).font(.system(size:14,weight:.semibold)).lineLimit(1)
                        Text(verbatim:item.provider.label+(item.preview.map{" · "+$0} ?? ""))
                            .font(.system(size:13)).lineLimit(1).foregroundStyle(Color.muted)
                    }
                    Spacer(minLength:2)
                    if let unread=item.unread,unread>0 {Text("\(unread)").font(.caption.bold()).foregroundStyle(Color.aqua)}
                }.padding(11).contentShape(Rectangle())
            }.buttonStyle(.plain)
            NativeAction(label:w.linkOne,symbol:"link",compact:true){choose=SourceChoice(from:item)}
        }.background(sources.selected?.id==item.id ? Color.plum.opacity(0.14):Color.clear,in:RoundedRectangle(cornerRadius:12))
         .disabled(inbox.writing || sources.writing)
         .contextMenu{Button(w.linkOne){choose=SourceChoice(from:item)}}
    }
    private func avatar(_ row:NativeDialog)->some View {
        let colors:[Color]=row.to.room==nil ? [.sky,.plum]:row.space==nil ? [.aqua,.sky]:[.plum,.blush]
        return ZStack{
            Circle().fill(LinearGradient(colors:colors.map{$0.opacity(0.22)},startPoint:.topLeading,endPoint:.bottomTrailing))
            if row.to.room==nil {Text(String(row.label.prefix(1)).uppercased()).font(.system(size:17,weight:.semibold)).foregroundStyle(colors[0])}
            else{Image(systemName:row.space?.writers=="admins" ? "megaphone":"number").foregroundStyle(colors[0])}
        }.frame(width:42,height:42)
    }
    private func row(_ item:NativeDialog)->some View{
        Button {inbox.select(item)} label:{
            HStack(spacing:11) {
                avatar(item)
                VStack(alignment:.leading,spacing:5){
                    HStack(spacing:6){
                        Text(verbatim:w.room(item)).font(.system(size:14,weight:.semibold)).lineLimit(1)
                        if sources.rows.contains(where:{$0.to==item.to && $0.hidden != true}) {
                            Image(systemName:"link").font(.caption).foregroundStyle(Color.sky).accessibilityLabel(w.linkOne)
                        }
                        if item.muted {Image(systemName:"bell.slash").font(.caption).foregroundStyle(Color.muted)}
                        Spacer(minLength:2)
                        if item.unread>0 {
                            Text("\(item.unread)").font(.caption.bold()).monospacedDigit()
                                .frame(minWidth:19,minHeight:19).padding(.horizontal,3)
                                .foregroundStyle(Color.canvas).background(item.muted ? Color.muted:Color.aqua,in:Capsule())
                        }
                    }
                    Text(verbatim:(item.preview?.isEmpty==false ? item.preview:"") ?? "").font(.system(size:13)).lineLimit(1)
                        .foregroundStyle(Color.muted)
                }
            }.padding(11).background(inbox.current?.to==item.to ? Color.plum.opacity(0.14):Color.clear,in:RoundedRectangle(cornerRadius:12))
                .contentShape(Rectangle())
        }.buttonStyle(.plain).disabled(inbox.writing || sources.writing)
         .contextMenu{Button(w.linkOne){choose=SourceChoice(to:item)}}
    }
    private var list:some View {
        VStack(alignment:.leading,spacing:12){
            HStack {
                Text(w.conversations).font(.system(size:20,weight:.bold)).lineLimit(1).minimumScaleFactor(0.69)
                Spacer()
                if inbox.loading {ProgressView().controlSize(.mini)}
                NativeAction(label:w("Архів","Архив","Archive","ארכיון"),symbol:archive ? "archivebox.fill":"archivebox",compact:true){archive.toggle()}
                NativeAction(label:w.chatSources,symbol:"link.badge.plus",compact:true){choose=SourceChoice()}.disabled(sources.writing)
                NativeAction(label:w.refreshData,symbol:"arrow.clockwise",compact:true){inbox.refresh();sources.refresh(force:true)}
            }
            HStack{
                Image(systemName:"magnifyingglass").foregroundStyle(Color.muted)
                TextField(w("Знайти діалог","Найти диалог","Search chats","חיפוש שיחה"),text:$search).textFieldStyle(.plain)
                if !search.isEmpty {Button {search=""}label:{Image(systemName:"xmark.circle.fill")}.buttonStyle(.plain)}
            }.padding(11).background(Color.surface,in:RoundedRectangle(cornerRadius:10))
            if archive {Text(w("Архів","Архив","Archive","ארכיון")).font(.headline).foregroundStyle(Color.plum)}
            ScrollView{
                LazyVStack(spacing:3){
                    ForEach(remote){item in side(item)}
                    ForEach(filtered){item in row(item)}
                    if !inbox.loading && filtered.isEmpty && remote.isEmpty {
                        Text(inbox.trouble ? w.noNetwork:w("Поки немає діалогів","Пока нет диалогов","No chats here yet","עדיין אין שיחות")).foregroundStyle(Color.muted).padding(.vertical,16)
                    }
                }
            }
            Divider()
            Button {shell.open(.team)} label:{
                HStack{Image(systemName:"square.and.pencil");Text(w.fullChat);Spacer();Image(systemName:"chevron.forward")}
                    .foregroundStyle(Color.plum).padding(9).contentShape(Rectangle())
            }.buttonStyle(.plain)
        }.padding(15).background(Color.rail)
    }
    private func responses(_ line:NativeLine,_ saved:String)->some View{
                    HStack(spacing:6){
                        ForEach(line.reactions,id:\.icon){r in
                            Button {inbox.change(line,reaction:r.icon)} label:{
                                Text(r.icon+" "+String(r.n)).font(.caption)
                                    .padding(.horizontal,8).frame(height:26)
                                    .background((r.me ? Color.plum:Color.white).opacity(0.15),in:Capsule())
                            }.buttonStyle(.plain)
                        }
                        if line.saved {Image(systemName:"bookmark.fill").foregroundStyle(Color.plum).help(saved)}
                    }
    }
    private func message(_ line:NativeLine)->some View {
        let txt=(line.file.map{"📎 "+$0.name+"\n"} ?? "")+line.body
        let saved=w("Збережене","Избранное","Saved","שמורים")
        return DeskBubble(author:line.author,text:txt,mine:line.mine,stamp:NativeClock.pretty(line.at,shell.locale),
                          quote:line.quote.map{$0.author+" · "+$0.body},checked:line.read) {
            if !line.reactions.isEmpty || line.saved {
                ViewThatFits(in:.horizontal) {
                    responses(line,saved).fixedSize()
                    ScrollView(.horizontal,showsIndicators:false) {responses(line,saved)}
                }
            }
        }
        .contextMenu {
            Button {inbox.reply=line}label:{Label(w.replyTo,systemImage:"arrowshape.turn.up.left")}
            Button {inbox.change(line)}label:{Label(saved,systemImage:line.saved ? "bookmark.slash":"bookmark")}
            Divider()
            ForEach(["👍","❤️","🔥","👏","👀","✅"],id:\.self){icon in Button(icon){inbox.change(line,reaction:icon)}}
        }
        .onAppear{inbox.seen(line)}
    }
    private var timeline:some View{
        ScrollViewReader { proxy in
            ScrollView {
                LazyVStack(alignment:.leading,spacing:12){
                    if inbox.older {Button(w.older){inbox.refresh(list:false,previous:true)}.disabled(inbox.loading)}
                    if merged.isEmpty && !inbox.loading && !sources.loading && !inbox.trouble {
                        Text(w("Почніть розмову","Начните разговор","Start a conversation","התחלת שיחה")).foregroundStyle(Color.muted).padding(.top,16)
                    }
                    ForEach(merged){event in
                        switch event {
                        case .internalPost(let line,_):message(line).id(event.id)
                        case .linked(let post):
                            SourceBubble(w:w,post:post){inbox.open(post.origin,reply:post)}.id(event.id)
                        }
                    }
                    Color.clear.frame(height:1).id("end").onAppear{atEnd=true;waiting=false}.onDisappear{atEnd=false}
                }.padding(.vertical,8)
            }.onAppear{proxy.scrollTo("end",anchor:.bottom)}
              .onReceive(NotificationCenter.default.publisher(for:NSWindow.didBecomeKeyNotification)) { _ in
                if atEnd,let line=inbox.lines.last {inbox.seen(line)}
              }
              .onChange(of:merged.last?.id){old,_ in
                if old==nil || atEnd || merged.last?.mine==true {proxy.scrollTo("end",anchor:.bottom)}
                else {waiting=true}
              }.overlay(alignment:.bottomTrailing){
                if waiting || !atEnd {
                    NativeAction(label:w("Униз","Вниз","Latest","לתחתית"),symbol:waiting ? "arrow.down.circle.fill":"arrow.down",primary:waiting,compact:true){proxy.scrollTo("end",anchor:.bottom)}
                }
              }
        }
    }
    @ViewBuilder private func thread(_ dialog:NativeDialog,_ narrow:Bool)->some View{
        VStack(alignment:.leading,spacing:11){
            HStack(spacing:9) {
                if narrow {NativeAction(label:w.back,symbol:"chevron.backward",compact:true){inbox.select(nil)}}
                avatar(dialog)
                Text(verbatim:w.room(dialog)).font(.system(size:18,weight:.semibold)).lineLimit(1)
                Spacer()
                if inbox.loading {ProgressView().controlSize(.mini)}
                NativeAction(label:w.linkOne,symbol:"link",primary:!sources.links.isEmpty,compact:true){choose=SourceChoice(to:dialog)}
                NativeAction(label:w.fullChat,symbol:"bubble.left.and.bubble.right",compact:true){shell.open(.team)}
            }
            if !sources.links.isEmpty {
                ScrollView(.horizontal,showsIndicators:false){
                    HStack{
                        ForEach(sources.links){item in
                            Button{inbox.open(item)}label:{Label(item.provider.label+" · "+item.name,systemImage:item.provider.symbol)}
                                .buttonStyle(.plain).foregroundStyle(Color.sky).font(.caption).help(w.onlyYou)
                        }
                        if sources.trouble {Button(w.retry){sources.refresh(force:true)}}
                    }
                }
            }
            Divider()
            timeline
            if inbox.trouble {
                HStack {Text(w.noNetwork).foregroundStyle(Color.honey);Button(w.retry){inbox.refresh()}}
            }
            if let quote=inbox.reply {
                HStack{
                    VStack(alignment:.leading){
                        Text(verbatim:quote.author).foregroundStyle(Color.aqua).fontWeight(.medium)
                        Text(verbatim:quote.body).lineLimit(1).foregroundStyle(Color.muted)
                    }
                    Spacer()
                    Button {inbox.reply=nil}label:{Image(systemName:"xmark")}
                }.padding(9).background(Color.surface,in:RoundedRectangle(cornerRadius:11))
            }
            if dialog.canWrite {
                MessageComposer(w:w,draft:$inbox.draft,hint:sources.links.isEmpty ? w.messageHint:"bOS · "+w.room(dialog),max:4000,blocked:inbox.trouble,sending:inbox.writing){inbox.submit()}
                    .disabled(inbox.writing)
            }else{
                Label(w("Публікують адміністратори","Пишут администраторы","Only admins can post","רק מנהלים יכולים לפרסם"),systemImage:"lock").foregroundStyle(Color.muted)
            }
        }.padding(16).frame(maxWidth:880).frame(maxWidth:.infinity)
    }
    var body:some View{
        GeometryReader {box in
            let narrow=box.size.width<710
            HStack(spacing:0){
                if !narrow || (inbox.current==nil && sources.selected==nil) {list.frame(width:narrow ? box.size.width:min(340,max(285,box.size.width*0.38)))}
                if !narrow {Rectangle().fill(Color.line).frame(width:1)}
                if let source=sources.selected {
                    SourceThread(shell:shell,sources:sources,item:source,back:{
                        let parent=source.to.flatMap{to in inbox.dialogs.first{$0.to==to}}
                        inbox.select(parent)
                    },manage:{choose=SourceChoice(from:source)}).id(source.id)
                }else if let active=inbox.current {thread(active,narrow).id(active.id)}
                else if !narrow {
                    VStack(spacing:15){
                        OfficePilot(shell:shell,desk:desk,size:105)
                        Text(w("Обери діалог","Выбери диалог","Select a conversation","בחירת שיחה")).font(.title2.weight(.semibold))
                        Text(w("В особистих повідомленнях і групах діють твої робочі права.","В личных сообщениях и группах действуют твои рабочие права.","Direct messages and groups follow your workplace permissions.","ההרשאות שלך חלות גם על שיחות אישיות וקבוצות."))
                            .multilineTextAlignment(.center).foregroundStyle(Color.muted).frame(maxWidth:310)
                    }.frame(maxWidth:.infinity)
                }
            }
        }.sheet(item:$choose){choice in
            SourceSelection(shell:shell,desk:desk,inbox:inbox,sources:sources,choice:choice)
        }
    }
}
