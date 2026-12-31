// Integration test only. Disposable initramfs, no network interface,
// shared filesystems, user home, clipboard or durable host block device.
import Foundation
import Virtualization
import Darwin

final class Observer:NSObject,VZVirtualMachineDelegate {
    func guestDidStop(_ virtualMachine:VZVirtualMachine){exit(0)}
    func virtualMachine(_ virtualMachine:VZVirtualMachine,didStopWithError error:Error) {
        print("Guest failed",error.localizedDescription)
        exit(3)
    }
}
setbuf(stdout,nil)
guard VZVirtualMachine.isSupported,CommandLine.arguments.count==3 else {
    print("Apple virtualization unavailable")
    exit(1)
}
let loader=VZLinuxBootLoader(kernelURL:URL(fileURLWithPath:CommandLine.arguments[1]))
loader.initialRamdiskURL=URL(fileURLWithPath:CommandLine.arguments[2])
loader.commandLine="console=hvc0 rdinit=/init panic=-1 reboot=t loglevel=4 random.trust_cpu=on"
let configuration=VZVirtualMachineConfiguration()
configuration.bootLoader=loader
configuration.cpuCount=2
configuration.memorySize=1536*1024*1024
configuration.entropyDevices=[VZVirtioEntropyDeviceConfiguration()]
let term=VZVirtioConsoleDeviceSerialPortConfiguration()
let pipe=Pipe()
term.attachment=VZFileHandleSerialPortAttachment(fileHandleForReading:pipe.fileHandleForReading,
                                                  fileHandleForWriting:FileHandle.standardOutput)
configuration.serialPorts=[term]
do{try configuration.validate()}catch{print("VM unavailable",error);exit(2)}
let observer=Observer()
let vm=VZVirtualMachine(configuration:configuration)
vm.delegate=observer
DispatchQueue.main.async {
    vm.start{result in
        switch result {
        case .success:print("Linux test VM started")
        case .failure(let err):print("VM unavailable",err);exit(2)
        }
    }
}
DispatchQueue.main.asyncAfter(deadline:.now()+150){print("Timed out");exit(4)}
dispatchMain()
