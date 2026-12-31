import {execFileSync} from 'node:child_process'
import {basename,dirname} from 'node:path'
import {existsSync} from 'node:fs'
import {strict as assert} from 'node:assert'

// Keep the selected file contents and executable bits. Omit the builder's
// identity, Finder data, file flags and extended permissions.
export function pack(folder,archive){
  assert.ok(!existsSync(archive))
  const flags=process.platform==='darwin'?
    ['--no-xattrs','--no-acls','--no-fflags','--uid','0','--gid','0','--uname','root','--gname','root']:
    ['--owner=0','--group=0','--numeric-owner','--no-xattrs','--no-acls','--no-selinux']
  execFileSync('/usr/bin/tar',['-czf',archive,...flags,'-C',dirname(folder),'--',basename(folder)],{
    timeout:600000,env:{PATH:'/usr/bin:/bin',COPYFILE_DISABLE:'1',COPY_EXTENDED_ATTRIBUTES_DISABLE:'1'}
  })
}
