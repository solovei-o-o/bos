// Private installer transport. The sole optional model turn is a fixed,
// text-only greeting in an empty installation chat. Deny interactive calls.
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { once } from 'node:events'

export async function openServer(binary, cwd, {flags=[],notify}={}) {
  const child = spawn(binary, [...flags, 'app-server', '--listen', 'stdio://'], {
    cwd, windowsHide: true, shell: false, stdio: ['pipe','pipe','ignore'],
  })
  const pending = new Map()
  let next = 0
  const send = obj => { if(!child.stdin.destroyed) child.stdin.write(JSON.stringify(obj) + '\n') }
  const rejectAll = () => {
    for (const { fail } of pending.values()) fail(new Error('ChatGPT Work service disconnected'))
    pending.clear()
  }
  child.once('error', rejectAll)
  child.on('exit', rejectAll)
  child.stdin.on('error', rejectAll)
  const input = createInterface({ input:child.stdout })
  input.on('line', line => {
    let message
    try { message = JSON.parse(line) } catch { return }
    if (message.method) {
      if (message.id != null) send({ id:message.id, error:{ code:-32601, message:'Interactive calls are disabled in setup' } })
      else if(notify)notify(message.method,message.params)
      return
    }
    const waiting = pending.get(message.id)
    if (!waiting) return
    pending.delete(message.id)
    if (message.error) waiting.fail(Object.assign(new Error('ChatGPT Work rejected ' + waiting.name),{ code: message.error.code }))
    else waiting.ok(message.result)
  })
  function call(method, params) {
    return new Promise((resolve, reject) => {
      const id = ++next
      const timer = setTimeout(() => {
        pending.delete(id)
        reject(new Error('Timed out waiting for ' + method))
      }, 25000)
      pending.set(id, {
        name: method,
        ok(value) { clearTimeout(timer); resolve(value) },
        fail(error) { clearTimeout(timer); reject(error) },
      })
      send({ id, method, params })
    })
  }
  async function close() {
    if (child.exitCode !== null || child.signalCode !== null) return
    const timer = setTimeout(() => child.kill('SIGKILL'), 3500)
    try {
      const done = once(child, 'exit').catch(() => {})
      child.stdin.end()
      await done
    } finally { clearTimeout(timer); input.close() }
  }
  try {
    await call('initialize', { clientInfo:{ name:'bos_installer', title:'bOS Setup', version:'6.5.0' }, capabilities:{ experimentalApi: true } })
    send({ method:'initialized' })
    return {call,close}
  } catch (error) { await close(); throw error }
}
