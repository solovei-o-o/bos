"""Offline checks for the one-way local companion. Synthetic threads only."""
import datetime
import json
from pathlib import Path
import tempfile
import threading
import unittest
from unittest.mock import patch
from importlib.util import spec_from_file_location,module_from_spec

spec = spec_from_file_location('adapter',Path(__file__).with_name('codex-live.py'))
live = module_from_spec(spec)
spec.loader.exec_module(live)
origin = 'https://office.example.test'
# Synthetic UUIDv7 at 2000-01-01 UTC. The adapter resolves the directory from that timestamp.
sid = '00dc6acf-ac00-7000-8000-000000000001'
other = sid[:-1]+'2'

def row(kind, action, when=None):
    date = datetime.datetime.utcnow().isoformat(timespec='milliseconds')+'Z'
    return json.dumps({'timestamp':when or date,'ordinal':1,'type':kind,
         'payload':{'type':action,'private':'test-only secret (do not return)'}},separators=(',',':')).encode()+b'\n'

class Bridge(unittest.TestCase):
    def setUp(self):
        d=tempfile.TemporaryDirectory()
        self.addCleanup(d.cleanup)
        self.root=Path(d.name).resolve()
        folder=self.root/'2000/01/01'
        folder.mkdir(parents=True)
        self.path=folder/('rollout-test-'+sid+'.jsonl')
        self.path.write_bytes(row('event_msg','user_message'))
        self.second=folder/('rollout-test-'+other+'.jsonl')
        self.second.write_bytes(b'')
        self.registry=live.Registry(origin,self.root)
        self.key=self.registry.register(sid)

    def push(self, data, path=None):
        with (path or self.path).open('ab') as f:
            f.write(data)

    def phase(self):
        result=self.registry.get(self.key)
        self.assertEqual({'phase','at'},set(result))
        self.assertIsInstance(result['at'],int)
        return result['phase']

    def test_new_threads_use_separate_panels_over_one_private_socket(self):
        # Exercise the same client and control handler as the profile's
        # "open" command. No Codex sessions, cloud account or signing key.
        with tempfile.TemporaryDirectory(dir='/tmp') as tmp, patch.object(live,'ROOT',Path(tmp)):
            with live.socketserver.UnixStreamServer(str(Path(tmp)/'link.sock'),live.Control) as host:
                host.registry=live.Registry(origin,self.root)
                loop=threading.Thread(target=host.serve_forever,args=(.01,),daemon=True)
                loop.start()
                try:
                    first=live.attach(origin,sid)
                    second=live.attach(origin,other)
                    self.assertNotEqual(first,second)
                    for url,thread in [(first,sid),(second,other)]:
                        self.assertEqual(url,origin+'/crm?view=space&mode=cloud#bos-live='+live.channel(thread))
                        self.assertNotIn(thread,url)
                    self.push(row('event_msg','exec_command_begin'))
                    self.push(row('event_msg','exec_approval_request'),self.second)
                    self.assertEqual(live.attach(origin,sid),first)
                    self.assertEqual(len(host.registry.feeds),2)
                    self.assertEqual(live.pending(host.registry,{self.key},{})[0][1],'acting')
                    self.assertEqual(live.pending(host.registry,{live.channel(other)},{})[0][1],'waiting')
                finally:
                    host.shutdown()
                    loop.join(timeout=1)

    def test_resuming_after_a_pause_does_not_replay_stale_work(self):
        self.push(row('event_msg','exec_command_begin'))
        self.assertEqual(self.phase(),'acting')
        time=self.registry.get(self.key)['at']
        with patch.object(live,'now',return_value=time+150000):
            self.assertEqual(live.pending(self.registry,set(),{}),[])
            resumed=live.pending(self.registry,{self.key},{})
            self.assertEqual(resumed,[[self.key,'ready',time+150000]])
            self.assertEqual(live.pending(self.registry,{self.key},{self.key:time+150000}),[])
            self.assertEqual(live.pending(self.registry,{'a'*32},{}),[])

    def test_new_panel_does_not_wait_for_old_panels_next_poll(self):
        # A second thread registers while the first one is still visible.
        # Simulate the late browser subscription and advance only a fake clock.
        clock=[0.]
        deliveries=[]
        second=live.channel(other)
        class Complete(Exception): pass
        class Device:
            def send(device,rows):
                deliveries.extend((key,clock[0]) for key,_,_ in rows)
                if clock[0]>=.8:
                    return {self.key,second}
                return {self.key}
        def advance(delay):
            clock[0]+=delay
            if any(k==second for k,_ in deliveries) or clock[0]>10:
                raise Complete()
            if len(self.registry.feeds)==1 and deliveries:
                self.registry.register(other)
        with patch.object(live.time,'monotonic',side_effect=lambda:clock[0]), \
                patch.object(self.registry.wake,'wait',side_effect=advance), self.assertRaises(Complete):
            live.pump(self.registry,Device())
        self.assertEqual([k for k,t in deliveries],[self.key,second])
        self.assertLess(deliveries[-1][1]-.8,2)

    def test_skip_history_and_scope(self):
        self.assertEqual(self.phase(),'ready')
        self.assertIsNone(self.registry.get(live.channel(other)))
        second=self.registry.register(other)
        self.assertNotEqual(second,self.key)
        self.push(row('event_msg','task_started'),self.second)
        self.assertEqual(self.registry.get(second)['phase'],'thinking')
        self.assertEqual(self.phase(),'ready')
        for tag,phase in [('function_call','acting'),('function_call_output','checking'),
                          ('reasoning','thinking'),('custom_tool_call','acting'),
                          ('custom_tool_call_output','checking')]:
            self.push(row('response_item',tag))
            self.assertEqual(self.phase(),phase)
        for tag,phase in [('exec_approval_request','waiting'),('task_complete','finished'),
                          ('task_started','thinking'),('turn_aborted','stopped')]:
            self.push(row('event_msg',tag))
            self.assertEqual(self.phase(),phase)
        self.assertEqual(self.registry.get(second)['phase'],'thinking')
        self.assertEqual(self.registry.register(sid),self.key)
        self.assertEqual(self.phase(),'stopped')

    def test_ignore_untrusted_headers_and_split_lines(self):
        self.push(b'not an event\n'+row('event_msg','task_started','2099-12-01T10:00:00Z'))
        self.push(row('event_msg','exec_command_begin','2020-12-01T10:00:00Z'))
        self.push(row('response_item','message'))
        self.assertEqual(self.phase(),'ready')
        data=row('response_item','function_call')
        self.push(data[:-1])
        self.assertEqual(self.phase(),'ready')
        self.push(b'\n')
        self.assertEqual(self.phase(),'acting')
        self.push(b'a'*(3*1024*1024)+b'\n'+row('event_msg','turn_aborted'))
        self.assertEqual(self.phase(),'stopped')

    def test_refuse_substitution(self):
        self.path.unlink()
        self.path.symlink_to(self.second)
        with self.assertRaises(OSError):
            self.registry.get(self.key)
        with self.assertRaises(FileNotFoundError):
            self.registry.register(sid)
        with self.assertRaises(ValueError):
            self.registry.register('../'+sid)

    def test_short_action_keeps_both_real_timestamps_in_order(self):
        base=live.now()
        def append(tag,ms):
            date=datetime.datetime.utcfromtimestamp((base+ms)/1000).isoformat(timespec='milliseconds')+'Z'
            self.push(row('response_item',tag,date))
        append('custom_tool_call',5)
        append('custom_tool_call_output',38)
        with patch.object(live,'now',return_value=base+340):
            events=live.pending(self.registry,{self.key},{self.key:base})
            self.assertEqual(events,[[self.key,'acting',base+5]])
            next_batch=live.pending(self.registry,{self.key},{self.key:events[0][2]})
            self.assertEqual(next_batch,[[self.key,'checking',base+38]])
            self.assertEqual(live.pending(self.registry,{self.key},{self.key:base+38}),[])

    def test_quick_actions_never_delay_prompts_or_replay_old_activity(self):
        base=live.now()
        def append(kind,tag,ms):
            date=datetime.datetime.utcfromtimestamp((base+ms)/1000).isoformat(timespec='milliseconds')+'Z'
            self.push(row(kind,tag,date))
        for i,(tag,final) in enumerate([('exec_approval_request','waiting'),
                                        ('turn_aborted','stopped'),('task_complete','finished')]):
            append('response_item','function_call',i*100+10)
            append('response_item','function_call_output',i*100+30)
            append('event_msg',tag,i*100+35)
            self.assertEqual(live.pending(self.registry,{self.key},{self.key:base})[0][1],final)
        append('response_item','function_call',400)
        append('response_item','function_call_output',410)
        with patch.object(live,'now',return_value=base+15000):
            self.assertEqual(live.pending(self.registry,{self.key},{self.key:base}),
                             [[self.key,'checking',base+410]])

    def test_only_selected_changed_phases_can_leave_the_device(self):
        second = self.registry.register(other)
        self.push(row('response_item','custom_tool_call'))
        self.push(row('event_msg','turn_aborted'),self.second)
        self.assertEqual(live.pending(self.registry, set(), {}),[])
        events = live.pending(self.registry, {self.key,'f'*32}, {})
        self.assertEqual(events,[[self.key,'acting',self.registry.get(self.key)['at']]])
        self.assertNotIn('secret',json.dumps(events))
        self.assertEqual(live.pending(self.registry,{self.key},{self.key:events[0][2]}),[])
        self.assertEqual(live.pending(self.registry,{second},{})[0][1],'stopped')

if __name__=='__main__':
    unittest.main()
