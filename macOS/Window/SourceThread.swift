import SwiftUI

struct SourceBubble:View {
    let w:ShellLanguage
    let post:RemoteMessage
    let reply:()->Void
    var body:some View{
        DeskBubble(author:post.author,text:post.text,mine:post.mine,
            stamp:NativeClock.pretty(ISO8601DateFormatter().string(from:post.instant),w.lang)){
                HStack(spacing:6){
                    Image(systemName:post.origin.provider.symbol)
                    Text(verbatim:post.origin.provider.label+" · "+post.origin.name)
                        .lineLimit(1).truncationMode(.middle)
                    Button {reply()} label:{Image(systemName:"arrowshape.turn.up.left")}
                        .accessibilityLabel(w.replyTo+" · "+post.origin.provider.label)
                        .buttonStyle(.plain).help(w.replyTo+" · "+post.origin.provider.label)
                }.foregroundStyle(Color.sky).font(.caption)
        }.contextMenu{
            Button(w.replyTo+" · "+post.origin.provider.label){reply()}
        }
    }
}
struct SourceThread:View {
    @ObservedObject var shell:WindowBridge
    @ObservedObject var sources:NativeSources
    let item:ChatOrigin
    let back:()->Void
    let manage:()->Void
    private var w:ShellLanguage {shell.words}
    @ViewState private var confirming=false
    @ViewState private var atEnd=true
    @ViewState private var waiting=false
    private var lines:[RemoteMessage]{sources.direct?.lines ?? []}
    private var name:String {item.provider.label+" · "+item.name}
    @ViewBuilder private var timeline:some View {
        ScrollViewReader{proxy in
            ScrollView{
                LazyVStack(alignment:.leading,spacing:12){
                    if lines.isEmpty && !sources.loading && !sources.trouble {
                        Text(w("Нових повідомлень ще немає","Пока нет новых сообщений","No new messages yet","עדיין אין הודעות חדשות"))
                            .foregroundStyle(Color.muted)
                    }
                    ForEach(lines){post in
                        SourceBubble(w:w,post:post){sources.quote=post}.id(post.id)
                    }
                    Color.clear.frame(height:2).id("bottom").onAppear{atEnd=true;waiting=false}.onDisappear{atEnd=false}
                }.padding(.vertical,8)
            }.onAppear{proxy.scrollTo("bottom",anchor:.bottom)}
             .onChange(of:lines.last?.id){old,_ in
                 if old==nil || atEnd || lines.last?.mine==true {proxy.scrollTo("bottom",anchor:.bottom)}
                 else {waiting=true}
             }.overlay(alignment:.bottomTrailing){
                 if !atEnd || waiting{
                     NativeAction(label:w("Униз","Вниз","Latest","לתחתית"),symbol:"arrow.down",primary:waiting,compact:true){proxy.scrollTo("bottom",anchor:.bottom)}
                 }
             }
        }
    }
    @ViewBuilder private var sendBox:some View {
        if let quote=sources.quote {
            HStack{
                Text(verbatim:quote.author+" · "+quote.text).lineLimit(2)
                Spacer()
                NativeAction(label:w.cancel,symbol:"xmark",compact:true){sources.quote=nil}
            }.nativeSurface()
        }
        if sources.uncertain {
            Text(w("Перевір у чаті, чи повідомлення доставлено.","Проверь в чате, доставлено ли сообщение.","Check delivery in the original chat.","בדקו את המסירה בשיחה המקורית."))
                .foregroundStyle(Color.honey)
        }
        if let page=sources.direct,page.write {
            Label(item.provider == .telegram ? w("Від імені бота ","От имени бота ","Sending as bot ","הודעה בשם הבוט ")+page.display
                  : (page.external ? "Slack Connect · ":"Slack · ")+page.display,systemImage:item.provider.symbol)
                .font(.caption).lineLimit(1).foregroundStyle(page.external ? Color.honey:Color.sky)
            MessageComposer(w:w,draft:$sources.draft,hint:item.provider.label+"…",max:item.provider == .telegram ? 4000:3000,
                            blocked:sources.trouble && sources.direct==nil,sending:sources.writing){
                if page.external {confirming=true}else{sources.send()}
            }.disabled(sources.writing)
        }
    }
    var body:some View {
        VStack(alignment:.leading,spacing:12) {
            HStack(spacing:6){
                NativeAction(label:w.back,symbol:"chevron.backward",compact:true,action:back).disabled(sources.writing)
                VStack(alignment:.leading,spacing:3){
                    Text(verbatim:item.name).lineLimit(1).font(.system(size:16,weight:.semibold))
                    Text(item.provider.label).font(.caption).foregroundStyle(Color.sky)
                }
                Spacer(minLength:0)
                if sources.loading {ProgressView().controlSize(.mini)}
                NativeAction(label:w.linkOne,symbol:"link",compact:true,action:manage).disabled(sources.writing)
                NativeAction(label:w.refreshData,symbol:"arrow.clockwise",compact:true){sources.refresh(force:true)}
            }
            Divider()
            timeline
            if sources.trouble {
                HStack{Text(w.noNetwork).foregroundStyle(Color.honey);Button(w.retry){sources.refresh(force:true)}}
            }
            sendBox
        }.padding(16).frame(maxWidth:880).frame(maxWidth:.infinity)
        .confirmationDialog(w("Надіслати зовнішнім учасникам?","Отправить внешним участникам?","Send to external participants?","לשלוח למשתתפים חיצוניים?"),isPresented:$confirming,titleVisibility:.visible){
            Button(w.sendText+" · "+name){sources.send(approvedExternal:true)}
            Button(w.cancel,role:.cancel){}
        }
    }
}
