import Foundation

struct WalletLink:Decodable {let family:String;let source:String;let slot:Int}
struct TreasuryAddress:Decodable,Identifiable {
    let id:String
    let name:String
    let address:String
    let active:Bool
    let balance:String?
    let link:WalletLink?
}
struct TreasuryIndex:Decodable {
    let workspace:String
    let seat:String
    let wallets:[TreasuryAddress]
    let transfersEnabled:Bool
    func account(_ address:String)->TreasuryAddress? {wallets.first(where:{$0.address==address})}
    func next(_ family:String)throws->Int {
        if let current=account(family)?.link {
            guard current.source=="core",current.slot==0 else {throw WalletFailure.mismatch}
            let slot=wallets.compactMap{$0.link?.family==family ? $0.link?.slot : nil}.max() ?? 0
            guard slot>=0,slot<99999 else {throw WalletFailure.invalid}
            return slot+1
        }
        return 0
    }
}
struct WalletDetails {
    let name:String
    let address:String
    let family:String
    let slot:Int
    let since:String
    var params:[String:Any] {["source":"core","name":name,"address":address,"family":family,"slot":slot,"since":since]}
}
struct PaymentIndex:Decodable {let orders:[WalletInstruction]}
struct OrderAck:Decodable {let ok:Bool}
struct LinkedWallet:Decodable {let id:String}
struct WalletInstruction:Decodable,Identifiable {
    struct Person:Decodable {let name:String}
    let id:String
    let request:String
    let wallet:String
    let revision:Int
    let state:String
    let amount:String
    let recipient:String
    let sender:String
    let fee:Int64
    let vendor:String
    let invoice:String
    let reviewer:Person?
    let proposed:Person
    let quote:TransferReview?
    let canSign:Bool
    func verified(now:Int64)throws->TransferReview {
        guard let quote,canSign,reviewer != nil,state=="quoted",
              quote.amount==amount,quote.recipient==recipient,quote.sender==sender,quote.fee==fee else {throw WalletFailure.invalid}
        _=try quote.digest(now:now)
        return quote
    }
    static func decimal(_ units:String)->String {
        guard (1...78).contains(units.count),units.allSatisfy({$0.isASCII&&$0.isNumber}) else {return "—"}
        let str=String(repeating:"0",count:max(0,7-units.count))+units
        return String(str.dropLast(6))+"."+str.suffix(6)
    }
    var display:String {Self.decimal(amount)+" USDT"}
    var limit:String {Self.decimal(String(fee))+" TRX"}
}
